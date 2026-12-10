#include "formula.h"

#include "artex.h"
#include "palette.h"

#include <QFile>
#include <QFontMetricsF>
#include <QHash>
#include <QImage>
#include <QPainter>
#include <QPainterPath>
#include <core/formula.h>
#include <core/parser.h>
#include <graphic_qt.h>
#include <microtex.h>
#include <otf/glyph.h>
#include <unimath/math_type.h>
#include <unimath/uni_font.h>

namespace limn {

namespace {

const qreal oversample = 4;
const qsizetype cacheLimit = 512;

bool needsReadableText(const QString &text)
{
    return std::any_of(text.begin(), text.end(), [](QChar c) { return c.script() == QChar::Script_Arabic || c == QChar(0x200D); });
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
        : text(QString::fromStdString(src))
    {
        font.setFamilies({QStringLiteral("Inter"), QStringLiteral("IBM Plex Sans Arabic")});
        font.setPixelSize(int(size));
        font.setBold(microtex::isBold(style));
        font.setItalic(microtex::isItalic(style));
    }

    void getBounds(microtex::Rect &r) override
    {
        const QRectF bounds = QFontMetricsF(font).boundingRect(text);
        r.x = bounds.left();
        r.y = bounds.top();
        r.w = bounds.width();
        r.h = bounds.height();
    }

    void draw(microtex::Graphics2D &g2, float x, float y) override
    {
        QPainter *painter = static_cast<microtex::Graphics2D_qt &>(g2).getQPainter();
        painter->save();
        painter->setFont(font);
        if (painter->worldTransform().m11() < 0)
            flipInPlace(painter, x + QFontMetricsF(font).boundingRect(text).center().x());
        painter->drawText(QPointF(x, y), text);
        painter->restore();
    }

private:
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

QString shaped(const QString &tex, bool arabic)
{
    return texWithColors(arabic ? arabicTex(tex) : tex);
}

std::shared_ptr<microtex::Render> parse(const QString &tex, qreal pixelSize)
{
    if (tex.trimmed().isEmpty())
        return nullptr;
    ensureMicroTeX();
    const float px = float(pixelSize * oversample);
    try {
        return std::shared_ptr<microtex::Render>(microtex::MicroTeX::parse(tex.toStdString(), 0, px, px / 3, microtex::black, false));
    } catch (...) {
        return nullptr;
    }
}

std::shared_ptr<microtex::Render> parsed(const QString &tex, qreal pixelSize)
{
    static QHash<std::pair<QString, qreal>, std::shared_ptr<microtex::Render>> known;
    const std::pair key(tex, pixelSize);
    if (const auto hit = known.constFind(key); hit != known.cend())
        return *hit;
    if (known.size() >= cacheLimit)
        known.clear();
    return *known.insert(key, parse(tex, pixelSize));
}

}

Formula::Formula(const QString &tex, qreal pixelSize, QColor ink, bool arabic)
    : render(parsed(shaped(tex, arabic), pixelSize))
    , ink(ink)
    , arabic(arabic)
{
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

qreal Formula::width() const
{
    return render ? render->getWidth() / oversample : 0;
}

qreal Formula::height() const
{
    return render ? render->getHeight() / oversample : 0;
}

qreal Formula::depth() const
{
    return render ? render->getDepth() / oversample : 0;
}

void Formula::draw(QPainter *painter, QPointF topLeft) const
{
    if (!render)
        return;
    painter->save();
    painter->setRenderHint(QPainter::Antialiasing);
    painter->translate(topLeft);
    painter->scale(1 / oversample, 1 / oversample);
    render->setForeground(ink.rgba());
    if (arabic) {
        painter->translate(render->getWidth(), 0);
        painter->scale(-1, 1);
        ArabicGraphics g(painter);
        render->draw(g, 0, 0);
    } else {
        microtex::Graphics2D_qt g(painter);
        render->draw(g, 0, 0);
    }
    painter->restore();
}

}
