#include "formula.h"

#include "palette.h"

#include <QFile>
#include <QHash>
#include <QPainter>
#include <core/formula.h>
#include <core/parser.h>
#include <graphic_qt.h>
#include <microtex.h>
#include <unimath/math_type.h>

namespace limn {

namespace {

const qreal oversample = 4;
const qsizetype cacheLimit = 512;

void ensureMicroTeX()
{
    static const QByteArray clm = [] {
        QFile file(QStringLiteral(":/qt/qml/Limn/fonts/FiraMath-Regular.clm2"));
        return file.open(QIODevice::ReadOnly) ? file.readAll() : QByteArray();
    }();
    static const bool ready = [] {
        const microtex::FontSrcData font(size_t(clm.size()), reinterpret_cast<const unsigned char *>(clm.constData()));
        microtex::MicroTeX::init(font);
        microtex::PlatformFactory::registerFactory("qt", std::make_unique<microtex::PlatformFactory_qt>());
        microtex::PlatformFactory::activate("qt");
        microtex::MathVersion::setMathStyle(microtex::MathStyle::upright);
        return true;
    }();
    Q_UNUSED(ready);
}

std::shared_ptr<microtex::Render> parse(const QString &tex, qreal pixelSize)
{
    if (tex.trimmed().isEmpty())
        return nullptr;
    ensureMicroTeX();
    const float px = float(pixelSize * oversample);
    try {
        return std::shared_ptr<microtex::Render>(microtex::MicroTeX::parse(texWithColors(tex).toStdString(), 0, px, px / 3, microtex::black, false));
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

Formula::Formula(const QString &tex, qreal pixelSize, QColor ink)
    : render(parsed(tex, pixelSize))
    , ink(ink)
{
}

Formula::~Formula() = default;

bool Formula::parsesStrictly(const QString &tex)
{
    static QHash<QString, bool> known;
    if (const auto hit = known.constFind(tex); hit != known.cend())
        return *hit;
    ensureMicroTeX();
    bool parses = true;
    try {
        microtex::Formula base;
        const microtex::Parser strict(false, "", &base);
        const microtex::Formula probe(strict, texWithColors(tex).toStdString(), true, true);
    } catch (...) {
        parses = false;
    }
    if (known.size() >= cacheLimit)
        known.clear();
    known.insert(tex, parses);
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
    microtex::Graphics2D_qt g(painter);
    render->draw(g, 0, 0);
    painter->restore();
}

}
