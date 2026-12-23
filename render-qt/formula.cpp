#include "formula.h"

#include "artex.h"
#include "palette.h"

#include <QFile>
#include <QFontDatabase>
#include <QFontMetricsF>
#include <QHash>
#include <QImage>
#include <QPainter>
#include <QPainterPath>
#include <QRegularExpression>
#include <QSet>
#include <core/formula.h>
#include <core/parser.h>
#include <env/env.h>
#include <graphic_qt.h>
#include <microtex.h>
#include <otf/glyph.h>
#include <unimath/math_type.h>
#include <unimath/uni_font.h>
#include <functional>
#include <utility>

namespace limn {

namespace {

const qreal oversample = 4;
const qsizetype cacheLimit = 512;
const float arabicScripts = 1.25f;
const qreal arabicSize = 1.12;
const qreal continuationIndent = 1.2;
const qreal lineGap = 0.55;
const QString displayStyle = QStringLiteral("\\displaystyle ");

bool hasArabic(const QString &text)
{
    return std::any_of(text.begin(), text.end(), [](QChar c) { return c >= QChar(0x0600) && c <= QChar(0x06FF); });
}

bool needsReadableText(const QString &text)
{
    return hasArabic(text) || text.contains(QChar(0x200D));
}

void flipInPlace(QPainter *painter, qreal centre)
{
    painter->translate(centre, 0);
    painter->scale(-1, 1);
    painter->translate(-centre, 0);
}

class ReadableText : public microtex::TextLayout {
public:
    ReadableText(const std::string &src, microtex::FontStyle style, float size)
        : text(QString::fromStdString(src).remove(QChar(0x200D)))
    {
        const bool arabic = hasArabic(text);
        font.setFamilies({arabic ? QStringLiteral("Noto Sans Arabic") : QStringLiteral("Inter")});
        font.setPixelSize(designSize);
        font.setHintingPreference(QFont::PreferNoHinting);
        scale = size * (arabic ? arabicSize : 1) / designSize;
        font.setBold(microtex::isBold(style));
        font.setItalic(microtex::isItalic(style));
    }

    void getBounds(microtex::Rect &r) override
    {
        const bool number = std::all_of(text.begin(), text.end(), [](QChar c) { return c.isDigit() || c == QChar(0x066B); });
        const QRectF drawn = inkOf(number ? QStringLiteral("٠١٢٣٤٥٦٧٨٩") : text);
        const qreal tail = number ? 0 : std::max(0.0, -drawn.left());
        r.x = 0;
        r.y = drawn.top() * scale;
        r.w = (QFontMetricsF(font).horizontalAdvance(text) + tail) * scale;
        r.h = drawn.height() * scale;
    }

    void draw(microtex::Graphics2D &g2, float x, float y) override
    {
        QPainter *painter = static_cast<microtex::Graphics2D_qt &>(g2).getQPainter();
        painter->save();
        painter->setFont(font);
        painter->translate(x, y);
        painter->scale(scale, scale);
        if (painter->worldTransform().m11() < 0)
            flipInPlace(painter, QFontMetricsF(font).horizontalAdvance(text) / 2);
        painter->drawText(QPointF(), text);
        painter->restore();
    }

private:
    static constexpr int designSize = 100;

    // QFontMetricsF leaves out marks the font places above a letter, like the hamza on أ.
    QRectF inkOf(const QString &shownText) const
    {
        QPainterPath path;
        path.addText(QPointF(), font, shownText);
        return path.boundingRect();
    }

    qreal scale = 1;
    QFont font;
    QString text;
};

class ReadableTextFactory : public microtex::PlatformFactory_qt {
public:
    microtex::sptr<microtex::TextLayout> createTextLayout(const std::string &src, microtex::FontStyle style, float size) override
    {
        if (needsReadableText(QString::fromStdString(src)))
            return microtex::sptrOf<ReadableText>(src, style, size);
        return PlatformFactory_qt::createTextLayout(src, style, size);
    }
};

void ensureMicroTeX()
{
    static const QByteArray clm = [] {
        QFile file(QStringLiteral(":/qt/qml/Limn/fonts/FiraMath-Regular.clm2"));
        return file.open(QIODevice::ReadOnly) ? file.readAll() : QByteArray();
    }();
    static const bool ready = [] {
        const microtex::FontSrcData font(size_t(clm.size()), reinterpret_cast<const unsigned char *>(clm.constData()));
        microtex::MicroTeX::init(font);
        QFontDatabase::addApplicationFont(QStringLiteral(":/qt/qml/Limn/fonts/NotoSansArabic-Regular.ttf"));
        microtex::PlatformFactory::registerFactory("qt", std::make_unique<ReadableTextFactory>());
        microtex::PlatformFactory::activate("qt");
        microtex::MathVersion::setMathStyle(microtex::MathStyle::upright);
        return true;
    }();
    Q_UNUSED(ready);
}

enum class Glyph { mirrored, upright, digit };

class PathIds : public microtex::Graphics2D_qt {
public:
    explicit PathIds(QPainter *painter)
        : Graphics2D_qt(painter)
    {
    }

    bool beginPath(microtex::i32 id) override
    {
        last = id;
        return true;
    }

    void fillPath(microtex::i32) override {}

    microtex::i32 last = -1;
};

const QHash<microtex::i32, Glyph> &glyphKinds()
{
    static const QHash<microtex::i32, Glyph> kinds = [] {
        QHash<microtex::i32, Glyph> out;
        QImage image(1, 1, QImage::Format_ARGB32_Premultiplied);
        QPainter painter(&image);
        PathIds ids(&painter);
        const microtex::Otf &otf = microtex::FontContext::getFont(0)->otf();
        const auto add = [&](char32_t from, char32_t to, Glyph kind) {
            for (char32_t c = from; c <= to; c++) {
                if (const microtex::Glyph *glyph = otf.glyphOfUnicode(c)) {
                    ids.last = -1;
                    glyph->path().draw(ids);
                    if (ids.last >= 0)
                        out.insert(ids.last, kind);
                }
            }
        };
        add(U'0', U'9', Glyph::digit);
        add(U'.', U'.', Glyph::digit);
        add(0x1D7CE, 0x1D7FF, Glyph::digit);
        add(U'A', U'Z', Glyph::upright);
        add(U'a', U'z', Glyph::upright);
        add(0x2032, 0x2034, Glyph::upright);
        add(0x0391, 0x03C9, Glyph::upright);
        add(0x03D0, 0x03F6, Glyph::upright);
        add(0x1D400, 0x1D7CB, Glyph::upright);
        for (char32_t c : {U'%', U'?', U'&', U'#', U'@', U'$', char32_t(0x2202), char32_t(0x2113)})
            add(c, c, Glyph::upright);
        return out;
    }();
    return kinds;
}

class ArabicGraphics : public microtex::Graphics2D_qt {
public:
    explicit ArabicGraphics(QPainter *painter)
        : Graphics2D_qt(painter)
    {
    }

    ~ArabicGraphics() override { flush(); }

    void setColor(microtex::color c) override
    {
        flush();
        Graphics2D_qt::setColor(c);
    }

    bool beginPath(microtex::i32 id) override
    {
        pathId = id;
        path = QPainterPath();
        return false;
    }

    void moveTo(float x, float y) override { path.moveTo(x, y); }
    void lineTo(float x, float y) override { path.lineTo(x, y); }
    void cubicTo(float x1, float y1, float x2, float y2, float x3, float y3) override { path.cubicTo(x1, y1, x2, y2, x3, y3); }
    void quadTo(float x1, float y1, float x2, float y2) override { path.quadTo(x1, y1, x2, y2); }
    void closePath() override { path.closeSubpath(); }

    void fillPath(microtex::i32) override
    {
        QPainter *painter = getQPainter();
        const Glyph kind = glyphKinds().value(pathId, Glyph::mirrored);
        if (kind == Glyph::mirrored) {
            flush();
            painter->fillPath(path, brush());
            return;
        }
        const QPainterPath placed = painter->worldTransform().map(path);
        if (kind == Glyph::upright) {
            flush();
            fillUpright(placed);
            return;
        }
        if (!number.isEmpty() && !continuesNumber(placed.boundingRect()))
            flush();
        number.addPath(placed);
    }

    void drawGlyph(microtex::u16 glyph, float x, float y) override
    {
        flush();
        Graphics2D_qt::drawGlyph(glyph, x, y);
    }

    void drawLine(float x1, float y1, float x2, float y2) override
    {
        flush();
        Graphics2D_qt::drawLine(x1, y1, x2, y2);
    }

    void drawRect(float x, float y, float w, float h) override
    {
        flush();
        Graphics2D_qt::drawRect(x, y, w, h);
    }

    void fillRect(float x, float y, float w, float h) override
    {
        flush();
        Graphics2D_qt::fillRect(x, y, w, h);
    }

    void drawRoundRect(float x, float y, float w, float h, float rx, float ry) override
    {
        flush();
        Graphics2D_qt::drawRoundRect(x, y, w, h, rx, ry);
    }

    void fillRoundRect(float x, float y, float w, float h, float rx, float ry) override
    {
        flush();
        Graphics2D_qt::fillRoundRect(x, y, w, h, rx, ry);
    }

    void flush()
    {
        if (number.isEmpty())
            return;
        fillUpright(number);
        number = QPainterPath();
    }

private:
    QBrush brush() const
    {
        const microtex::color c = getColor();
        return QColor(microtex::color_r(c), microtex::color_g(c), microtex::color_b(c), microtex::color_a(c));
    }

    bool continuesNumber(const QRectF &glyph) const
    {
        const QRectF run = number.boundingRect();
        const qreal size = std::max(run.height(), glyph.height());
        const qreal gap = run.left() - glyph.right();
        return gap > -0.3 * size && gap < 0.5 * size && std::abs(run.bottom() - glyph.bottom()) < 0.25 * size;
    }

    void fillUpright(const QPainterPath &placed)
    {
        QPainter *painter = getQPainter();
        painter->save();
        painter->resetTransform();
        flipInPlace(painter, placed.boundingRect().center().x());
        painter->fillPath(placed, brush());
        painter->restore();
    }

    QPainterPath path;
    QPainterPath number;
    microtex::i32 pathId = -1;
};

QString shaped(const QString &tex, bool arabic, const QString &names = {})
{
    static const QRegularExpression tag(QStringLiteral(R"(\\tag\*?\{([^{}]*)\})"));
    static const QRegularExpression space(QStringLiteral(R"(\\space(?![A-Za-z]))"));
    static const QRegularExpression relax(QStringLiteral(R"(\\relax(?![A-Za-z])\s*)"));
    const QString plain = QString(tex).remove(relax).replace(tag, QStringLiteral("\\qquad(\\1)")).replace(space, QStringLiteral("\\ ")).replace(QStringLiteral("\\overgroup"), QStringLiteral("\\overparen"));
    static const QRegularExpression leading(QStringLiteral(R"((?<![\w}\]\^])\{\}(?=\s*[\^_]))"));
    return texWithColors(QString(arabic ? arabicTex(plain, names) : plain).replace(leading, QStringLiteral("\\mathord{}")));
}

enum class Break { relation, sum };

QStringList texPieces(const QString &tex, Break at)
{
    static const QRegularExpression token(QStringLiteral(R"(\\[A-Za-z]+|\\.|.)"), QRegularExpression::DotMatchesEverythingOption);
    static const QSet<QString> relations = {
        QStringLiteral("="), QStringLiteral("\\approx"), QStringLiteral("\\simeq"), QStringLiteral("\\equiv"), QStringLiteral("\\Rightarrow"),
        QStringLiteral("\\implies"), QStringLiteral("\\iff"), QStringLiteral("\\Leftrightarrow"), QStringLiteral("\\therefore"),
        QStringLiteral("\\quad"), QStringLiteral("\\qquad"),
    };
    static const QSet<QString> sums = {QStringLiteral("+"), QStringLiteral("-"), QStringLiteral("\\pm"), QStringLiteral("\\to"), QStringLiteral("\\rightarrow")};
    static const QSet<QString> openers = {QStringLiteral("{"), QStringLiteral("("), QStringLiteral("["), QStringLiteral("\\left"), QStringLiteral("\\begin")};
    static const QSet<QString> closers = {QStringLiteral("}"), QStringLiteral(")"), QStringLiteral("]"), QStringLiteral("\\right"), QStringLiteral("\\end")};
    const QSet<QString> &breaks = at == Break::relation ? relations : sums;
    QStringList pieces{QString()};
    int depth = 0;
    bool fence = false;
    bool started = false;
    for (const QRegularExpressionMatch &match : token.globalMatch(tex)) {
        const QString piece = match.captured();
        const bool wasFence = std::exchange(fence, piece == u"\\left" || piece == u"\\right");
        if (!wasFence && openers.contains(piece)) {
            ++depth;
        } else if (!wasFence && closers.contains(piece)) {
            depth = std::max(0, depth - 1);
        } else if (depth == 0 && started && breaks.contains(piece)) {
            pieces.append(QString());
            started = false;
        }
        const bool gap = piece == u"\\quad" || piece == u"\\qquad";
        pieces.last() += piece;
        started = started || !(gap || piece.trimmed().isEmpty() || breaks.contains(piece));
    }
    return pieces;
}

std::shared_ptr<microtex::Render> parse(const QString &tex, qreal pixelSize, bool arabic)
{
    if (tex.trimmed().isEmpty())
        return nullptr;
    ensureMicroTeX();
    const float px = float(pixelSize * oversample);
    microtex::Env::setScriptBoost(arabic ? arabicScripts : 1);
    try {
        return std::shared_ptr<microtex::Render>(microtex::MicroTeX::parse(tex.toStdString(), 0, px, px / 3, microtex::black, false));
    } catch (...) {
        return nullptr;
    }
}

std::shared_ptr<microtex::Render> parsed(const QString &tex, qreal pixelSize, bool arabic)
{
    static QHash<std::pair<QString, std::pair<qreal, bool>>, std::shared_ptr<microtex::Render>> known;
    const std::pair key(tex, std::pair(pixelSize, arabic));
    if (const auto hit = known.constFind(key); hit != known.cend())
        return *hit;
    if (known.size() >= cacheLimit)
        known.clear();
    return *known.insert(key, parse(tex, pixelSize, arabic));
}

}

Formula::Formula(const QString &tex, qreal pixelSize, QColor ink, bool arabic, const QString &names)
    : source(shaped(tex, arabic, names))
    , pixelSize(pixelSize)
    , whole(parsed(source, pixelSize, arabic))
    , ink(ink)
    , arabic(arabic)
{
    if (whole)
        place({whole});
}

Formula::~Formula() = default;

bool Formula::parsesStrictly(const QString &tex, bool arabic)
{
    static QHash<QString, bool> known;
    const QString source = shaped(tex, arabic);
    if (const auto hit = known.constFind(source); hit != known.cend())
        return *hit;
    ensureMicroTeX();
    bool parses = true;
    try {
        microtex::Formula base;
        const microtex::Parser strict(false, "", &base);
        const microtex::Formula probe(strict, source.toStdString(), true, true);
    } catch (...) {
        parses = false;
    }
    if (known.size() >= cacheLimit)
        known.clear();
    known.insert(source, parses);
    return parses;
}

void Formula::place(const std::vector<std::shared_ptr<microtex::Render>> &renders)
{
    const qreal indent = renders.size() > 1 ? pixelSize * continuationIndent : 0;
    qreal widest = 0;
    for (size_t i = 0; i < renders.size(); i++)
        widest = std::max(widest, renders[i]->getWidth() / oversample + (i > 0 ? indent : 0));
    lines.clear();
    qreal y = 0;
    for (size_t i = 0; i < renders.size(); i++) {
        const qreal inset = i > 0 ? indent : 0;
        lines.push_back({renders[i], {arabic ? widest - inset - renders[i]->getWidth() / oversample : inset, y}});
        y += renders[i]->getHeight() / oversample + pixelSize * lineGap;
    }
    size = {widest, y - pixelSize * lineGap};
    top = (renders.front()->getHeight() - renders.front()->getDepth()) / oversample;
    shrink = 1;
}

void Formula::fit(qreal width)
{
    if (!whole)
        return;
    place(whole->getWidth() / oversample <= width ? std::vector{whole} : brokenTo(width));
    if (size.width() > width && width > 0) {
        shrink = width / size.width();
        size *= shrink;
        top *= shrink;
    }
}

std::vector<std::shared_ptr<microtex::Render>> Formula::brokenTo(qreal width) const
{
    const QString style = source.startsWith(displayStyle) ? displayStyle : QString();
    const auto renderOf = [&](const QString &piece) { return parsed(style + piece, pixelSize, arabic); };
    const auto fits = [&](const QString &piece, bool first) {
        const auto render = renderOf(piece);
        return render && render->getWidth() / oversample + (first ? 0 : pixelSize * continuationIndent) <= width;
    };
    static const QRegularExpression leadingGap(QStringLiteral(R"(^(?:\s|\\q?quad(?![A-Za-z]))+)"));
    QStringList rows;
    const auto fill = [&](const QStringList &pieces, auto &&split) -> void {
        bool open = false;
        for (const QString &cut : pieces) {
            const QString piece = open ? cut : QString(cut).remove(leadingGap);
            if (open && fits(rows.last() + piece, rows.size() == 1)) {
                rows.last() += piece;
            } else if (fits(piece, rows.isEmpty()) || !split) {
                rows.append(QString(piece).remove(leadingGap));
                open = true;
            } else {
                split(piece);
                open = true;
            }
        }
    };
    const auto atSums = [&](const QString &piece) {
        const std::function<void(const QString &)> none;
        fill(texPieces(piece, Break::sum), none);
    };
    fill(texPieces(source.mid(style.size()), Break::relation), std::function<void(const QString &)>(atSums));
    std::vector<std::shared_ptr<microtex::Render>> out;
    for (const QString &row : rows) {
        const auto render = renderOf(row);
        if (!render)
            return {whole};
        out.push_back(render);
    }
    return out;
}

void Formula::draw(QPainter *painter, QPointF topLeft) const
{
    for (const Line &line : lines) {
        painter->save();
        painter->setRenderHint(QPainter::Antialiasing);
        painter->translate(topLeft + line.at * shrink);
        painter->scale(shrink / oversample, shrink / oversample);
        line.render->setForeground(ink.rgba());
        if (arabic) {
            painter->translate(line.render->getWidth(), 0);
            painter->scale(-1, 1);
            ArabicGraphics g(painter);
            line.render->draw(g, 0, 0);
        } else {
            microtex::Graphics2D_qt g(painter);
            line.render->draw(g, 0, 0);
        }
        painter->restore();
    }
}

}
