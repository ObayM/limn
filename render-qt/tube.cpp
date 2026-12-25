#include "tube.h"

#include "palette.h"

#include <QPainterPath>
#include <algorithm>
#include <cmath>
#include <numbers>

namespace limn {

namespace {

const QColor glassInk("#a1a1a1");
const QColor edgeInk("#6b6b6b");
const QColor stopperInk("#2e2e2e");

QColor shadeInk(const QString &name)
{
    if (name == "colourless")
        return lightPalette() ? QColor("#dfe8ef") : QColor("#2a3036");
    static const QHash<QString, QColor> table = {
        {"white", QColor("#efefec")},
        {"milky", QColor("#bebbb3")},
        {"paleyellow", QColor("#e8dd9a")},
        {"yellow", QColor("#f1d12e")},
        {"orange", QColor("#ef8a2b")},
        {"green", QColor("#4fae4c")},
        {"palegreen", QColor("#b4d99b")},
        {"yellowbrown", QColor("#c49a2c")},
        {"reddishbrown", QColor("#c4522a")},
        {"brown", QColor("#8a5a33")},
        {"black", QColor("#000000")},
        {"violet", QColor("#9874dc")},
        {"purple", QColor("#b04cb8")},
        {"blue", QColor("#4f8fe6")},
        {"pink", QColor("#f2a3bb")},
    };
    return table.value(name, glassInk);
}

bool needsEdge(const QString &shade)
{
    return shade == "black" || shade == "brown" || (lightPalette() && (shade == "white" || shade == "milky"));
}

QColor faded(QColor c, double alpha)
{
    c.setAlphaF(float(alpha));
    return c;
}

double clamp01(double v) { return std::isfinite(v) ? std::clamp(v, 0.0, 1.0) : 0; }

struct Geometry {
    explicit Geometry(double size)
        : size(size), outer(0.17 * size), wall(0.025 * size), inner(outer - wall), lip(0.035 * size)
    {
    }
    double surface(double level) const { return wall + clamp01(level) * (0.82 * size - wall); }

    double size, outer, wall, inner, lip;
    double mouth = size;
    double settled = 0.16 * size;
    double ringHalf = 0.022 * size;
    double stripHalf = 0.025 * size;
    double stripTop = 1.1 * size;
    double stripReach = 0.3 * size;
    double stopperTop = 1.07 * size;
    double rise = 1.34 * size;
    double dropperTip = 1.1 * size;
    double dropperTop = 1.52 * size;
};

struct Speck {
    double u, v, r;
};

std::vector<Speck> speckles(int count)
{
    std::vector<Speck> out;
    for (int i = 1; i <= count; i++)
        out.push_back({std::fmod(i * 0.6180339887, 1), std::fmod(i * 0.7548776662 + 0.21, 1), 0.55 + std::fmod(i * 0.3247179572, 1) * 0.9});
    return out;
}

struct Bubble {
    double u, from, r, delay;
};

const Bubble bubbleSet[] = {
    {-0.55, 0.1, 0.9, 0}, {0.1, 0.5, 1.2, 0.35}, {0.55, 0.25, 0.8, 0.7},
    {-0.15, 0.75, 1, 1.05}, {0.35, 0.6, 1.1, 0.2}, {-0.4, 0.35, 0.7, 0.9},
};

struct Part {
    QList<QPolygonF> fill;
    QColor fillColor = Qt::transparent;
    QList<QPolygonF> strokes;
    QColor strokeColor = Qt::transparent;
    double width = 0;
    double opacity = 1;
    int moves = 0;
    double travel = 0;
    double phase = 0;
};

Part filled(const QList<QPolygonF> &fill, const QColor &color, double opacity = 1)
{
    Part p;
    p.fill = fill;
    p.fillColor = color;
    p.opacity = opacity;
    return p;
}

Part stroked(const QList<QPolygonF> &strokes, const QColor &color, double width)
{
    Part p;
    p.strokes = strokes;
    p.strokeColor = color;
    p.width = width;
    return p;
}

QPolygonF loop(QPolygonF p)
{
    if (!p.isEmpty() && !p.isClosed())
        p.append(p.first());
    return p;
}

Part edged(const QPolygonF &shape, const QColor &fill, const QColor &stroke, double width, double opacity = 1)
{
    Part p = filled({shape}, fill, opacity);
    p.strokes = {loop(shape)};
    p.strokeColor = stroke;
    p.width = width;
    return p;
}

QPolygonF clipped(const QPolygonF &shape, const QPolygonF &convex)
{
    double area = 0;
    for (qsizetype i = 0; i < convex.size(); i++) {
        const QPointF a = convex[i], b = convex[(i + 1) % convex.size()];
        area += a.x() * b.y() - b.x() * a.y();
    }
    QPolygonF out = shape;
    if (out.isClosed())
        out.removeLast();
    for (qsizetype i = 0; i < convex.size() && !out.isEmpty(); i++) {
        const QPointF a = convex[i], b = convex[(i + 1) % convex.size()];
        auto side = [&](QPointF p) { return (area > 0 ? 1 : -1) * ((b.x() - a.x()) * (p.y() - a.y()) - (b.y() - a.y()) * (p.x() - a.x())); };
        const QPolygonF in = out;
        out.clear();
        for (qsizetype j = 0; j < in.size(); j++) {
            const QPointF p = in[j], q = in[(j + 1) % in.size()];
            const double sp = side(p), sq = side(q);
            if ((sp >= 0) != (sq >= 0))
                out.append(p + (q - p) * (sp / (sp - sq)));
            if (sq >= 0)
                out.append(q);
        }
    }
    return loop(out);
}

QPolygonF ellipse(QPointF center, double rx, double ry)
{
    QPolygonF out;
    for (int i = 0; i <= 12; i++)
        out.append(center + QPointF(rx * std::cos(i * std::numbers::pi / 6), ry * std::sin(i * std::numbers::pi / 6)));
    return out;
}

struct Tube {
    const Frame &f;
    double x, y, u;
    Geometry g;
    bool hasLevel;
    double level;
    double top;
    QPolygonF interior;

    QPointF at(double dx, double dy) const { return {f.toX(x + dx), f.toY(y + dy)}; }

    QPolygonF round(double radius) const
    {
        QPolygonF out;
        for (int i = 0; i <= 32; i++) {
            const double a = std::numbers::pi * (1 + i / 32.0);
            out.append(at(radius * std::cos(a), g.outer + radius * std::sin(a)));
        }
        return out;
    }

    QPolygonF band(double from, double to) const
    {
        if (!(to > from))
            return {};
        const double r = g.inner;
        return clipped({at(-r, from), at(r, from), at(r, to), at(-r, to)}, interior);
    }

    QList<QPolygonF> specks(const std::vector<Speck> &list, double from, double to, double squash) const
    {
        QList<QPolygonF> out;
        const double r = g.inner;
        for (const Speck &s : list) {
            const QPointF c = at(-r + (0.06 + 0.88 * s.u) * 2 * r, (from + (0.06 + 0.88 * s.v) * (to - from)) * squash);
            const double radius = s.r * 0.012 * g.size * u;
            const QPolygonF dot = clipped(ellipse(c, radius, radius * squash), interior);
            if (dot.size() >= 3)
                out.append(dot);
        }
        return out;
    }

    QPolygonF chord(double h) const
    {
        const double r = g.inner, d = g.outer - h;
        const double half = h >= g.outer ? r : std::sqrt(std::max(0.0, r * r - d * d));
        return half > 0 ? QPolygonF{at(-half, h), at(half, h)} : QPolygonF{};
    }
};

std::vector<Part> liquid(const Object &o, const Scope &s, const Tube &t)
{
    const QPolygonF body = t.band(0, t.top);
    std::vector<Part> out{filled({body}, shadeInk(o.shade))};
    if (!o.turnShade.isEmpty())
        out.push_back(filled({body}, shadeInk(o.turnShade), clamp01(o.mix.number(s))));
    if (o.bubbles.valid()) {
        const bool on = o.bubbles.truthy(s);
        const double reach = std::max(0.0, t.top - t.g.wall - 0.06 * t.g.size);
        for (const Bubble &b : bubbleSet) {
            const QPointF c = t.at(b.u * t.g.inner * 0.8, t.g.wall + b.from * (t.top - t.g.wall));
            Part p = edged(disc(c, b.r * 0.022 * t.g.size * t.u), faded(cardColor(), 0.85), glassInk, 0.75, on ? 1 : 0);
            p.moves = 1;
            p.travel = (1 - b.from) * reach * t.u;
            p.phase = b.delay / 1.5;
            out.push_back(p);
        }
    }
    out.push_back(stroked({{t.at(-t.g.inner, t.top), t.at(t.g.inner, t.top)}}, faded(glassInk, 0.55), 1));
    return out;
}

std::vector<Part> solid(const Object &o, const Scope &s, const Tube &t)
{
    static const std::vector<Speck> cloud = speckles(34), powder = speckles(12);
    const double amount = clamp01(o.amount.number(s));
    const bool settled = !t.hasLevel || o.settled.truthy(s);
    const QColor ink = shadeInk(o.shade);
    const QColor edge = needsEdge(o.shade) ? edgeInk : QColor(Qt::transparent);
    std::vector<Part> out;
    auto dots = [&](const QList<QPolygonF> &list, double opacity) {
        Part p = filled(list, ink, opacity);
        p.strokes = list;
        p.strokeColor = edge;
        p.width = 0.5;
        out.push_back(p);
    };
    if (t.hasLevel) {
        const double shown = settled ? 0 : amount;
        out.push_back(filled({t.band(t.g.wall, t.top)}, faded(ink, 0.45), shown));
        dots(t.specks(cloud, t.g.wall, t.top, 1), shown);
    }
    const double sit = t.g.wall + t.g.settled, squash = 0.3 + 0.7 * amount;
    const double heap = settled && amount > 0 ? 1 : 0;
    Part layer = filled({t.band(0, sit * squash)}, ink, heap);
    if (const QPolygonF top = t.chord(sit * squash); !top.isEmpty())
        layer.strokes = {top};
    layer.strokeColor = edgeInk;
    layer.width = 1.2;
    out.push_back(layer);
    dots(t.specks(powder, 0, sit, squash), heap);
    return out;
}

std::vector<Part> ring(const Object &o, const Scope &s, const Tube &t)
{
    const double mid = (t.g.wall + t.top) / 2;
    return {filled({t.band(mid - t.g.ringHalf, mid + t.g.ringHalf)}, shadeInk(o.shade), o.ringed.truthy(s) ? 0.92 : 0)};
}

std::vector<Part> vapour(const Object &o, const Scope &s, const Tube &t)
{
    return {filled({t.band(t.top, t.g.mouth)}, shadeInk(o.shade), 0.75 * clamp01(o.fumes.number(s)))};
}

std::vector<Part> glass(const Tube &t)
{
    const Geometry &g = t.g;
    const QPolygonF side = QPolygonF{t.at(-g.outer, g.mouth)} + t.round(g.outer) + QPolygonF{t.at(g.outer, g.mouth)};
    return {
        stroked({side}, glassInk, 1.25),
        stroked({{t.at(-g.outer - g.lip, g.mouth), t.at(g.outer + g.lip, g.mouth)}}, glassInk, 1.75),
    };
}

std::vector<Part> strip(const Object &o, const Scope &s, const Tube &t)
{
    const Geometry &g = t.g;
    const double hang = g.mouth - g.stripReach;
    const double bottom = t.hasLevel ? std::max(hang, g.surface(t.level) + 0.06 * g.size) : hang;
    if (!(g.stripTop > bottom))
        return {};
    const QPolygonF box{t.at(-g.stripHalf, g.stripTop), t.at(g.stripHalf, g.stripTop), t.at(g.stripHalf, bottom), t.at(-g.stripHalf, bottom)};
    std::vector<Part> out{filled({box}, shadeInk(o.shade))};
    if (!o.turnShade.isEmpty())
        out.push_back(filled({box}, shadeInk(o.turnShade), clamp01(o.mix.number(s))));
    out.push_back(stroked({loop(box)}, glassInk, 0.9));
    return out;
}

std::vector<Part> flame(const Object &o, const Scope &s, const Tube &t)
{
    using Points = std::array<QPointF, 10>;
    static const Points outer = {{{0, -0.01}, {0.02, -0.09}, {0.075, -0.15}, {0.075, -0.22}, {0.075, -0.28},
                                  {0.04, -0.31}, {0, -0.31}, {-0.04, -0.31}, {-0.075, -0.28}, {-0.075, -0.22}}};
    static const Points inner = {{{0, -0.12}, {0.01, -0.16}, {0.035, -0.19}, {0.035, -0.23}, {0.035, -0.26},
                                  {0.02, -0.28}, {0, -0.28}, {-0.02, -0.28}, {-0.035, -0.26}, {-0.035, -0.23}}};
    auto shape = [&](const Points &p) {
        auto at = [&](int i) { return t.at(p[i].x() * t.g.size, p[i].y() * t.g.size); };
        QPainterPath path(at(0));
        for (int i = 1; i < 10; i += 3)
            path.cubicTo(at(i), at(i + 1), at(i + 2));
        path.closeSubpath();
        return path.toFillPolygon();
    };
    const double on = o.heat.truthy(s) ? 1 : 0;
    return {
        edged(shape(outer), shadeInk("orange"), shadeInk("reddishbrown"), 0.8, on),
        filled({shape(inner)}, shadeInk("yellow"), on),
    };
}

std::vector<Part> delivery(const Object &o, const Tube &t)
{
    const Geometry &g = t.g;
    const double r = g.inner;
    const QPolygonF stopper{t.at(-r * 0.9, g.mouth - 0.05 * g.size), t.at(r * 0.9, g.mouth - 0.05 * g.size),
                            t.at(g.outer + g.lip, g.stopperTop), t.at(-g.outer - g.lip, g.stopperTop)};
    std::vector<Part> out{edged(stopper, stopperInk, glassInk, 1)};
    if (!(o.intoSize > 0))
        return out;
    const double tx = o.into.x() - t.x, ty = o.into.y() - t.y;
    const double rise = std::max(g.rise, ty + o.intoSize * 1.2), end = ty + 0.25 * o.intoSize;
    const double rc = std::min({0.12 * g.size, std::abs(tx) / 2, (rise - g.stopperTop) / 2});
    const double dir = tx >= 0 ? 1 : -1;
    QPainterPath path(t.at(0, g.stopperTop));
    if (rc > 0) {
        path.lineTo(t.at(0, rise - rc));
        path.quadTo(t.at(0, rise), t.at(dir * rc, rise));
        path.lineTo(t.at(tx - dir * rc, rise));
        path.quadTo(t.at(tx, rise), t.at(tx, rise - rc));
    } else {
        path.lineTo(t.at(0, rise));
        path.lineTo(t.at(tx, rise));
    }
    path.lineTo(t.at(tx, end));
    const QPolygonF run = path.toSubpathPolygons().value(0);
    out.push_back(stroked({run}, glassInk, 4));
    out.push_back(stroked({run}, cardColor(), 1.6));
    return out;
}

std::vector<Part> dropper(const Object &o, const Scope &s, const Tube &t)
{
    const Geometry &g = t.g;
    const double wide = 0.04 * g.size, tip = 0.012 * g.size;
    const double shoulder = g.dropperTip + 0.12 * g.size, barrelTop = g.dropperTop - 0.18 * g.size;
    const QPolygonF barrel{t.at(-tip, g.dropperTip), t.at(-wide, shoulder), t.at(-wide, barrelTop),
                           t.at(wide, barrelTop), t.at(wide, shoulder), t.at(tip, g.dropperTip)};
    QPainterPath bulb;
    const double corner = 0.04 * g.size * t.u;
    bulb.addRoundedRect(QRectF(t.at(-0.05 * g.size, g.dropperTop), t.at(0.05 * g.size, g.dropperTop - 0.19 * g.size)), corner, corner);
    const double start = g.dropperTip - 0.03 * g.size;
    Part drop = edged(disc(t.at(0, start), 0.022 * g.size * t.u), shadeInk("colourless"), glassInk, 0.9,
                      o.falls.valid() && o.falls.truthy(s) ? 1 : 0);
    drop.moves = 2;
    drop.travel = std::max(0.0, start - t.top) * t.u;
    return {edged(barrel, cardColor(), glassInk, 1.1), edged(bulb.toFillPolygon(), stopperInk, glassInk, 1.1), drop};
}

QVariantMap toMap(const Part &p)
{
    return {
        {"fill", QVariant::fromValue(p.fill)}, {"fillColor", QVariant::fromValue(p.fillColor)},
        {"strokes", QVariant::fromValue(p.strokes)}, {"strokeColor", QVariant::fromValue(p.strokeColor)},
        {"width", p.width}, {"opacity", p.opacity},
        {"moves", p.moves}, {"travel", p.travel}, {"phase", p.phase},
    };
}

}

void tube(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const double x = o.x.number(c.scope), y = o.y.number(c.scope), size = o.size.number(c.scope);
    const double u = std::abs(f.toX(x + 1) - f.toX(x));
    if (!std::isfinite(x) || !std::isfinite(y) || !(size > 0) || !(u > 0)) {
        it.visible = false;
        return;
    }
    const bool hasLevel = o.level.valid();
    const double level = clamp01(o.level.number(c.scope));
    Tube t{f, x, y, u, Geometry(size), hasLevel, level, 0, {}};
    t.top = hasLevel ? t.g.surface(level) : t.g.wall;
    t.interior = QPolygonF{t.at(-t.g.inner, t.g.mouth)} + t.round(t.g.inner) + QPolygonF{t.at(t.g.inner, t.g.mouth)};

    std::vector<Part> parts;
    if (o.piece == "liquid")
        parts = liquid(o, c.scope, t);
    else if (o.piece == "solid")
        parts = solid(o, c.scope, t);
    else if (o.piece == "ring")
        parts = ring(o, c.scope, t);
    else if (o.piece == "vapour")
        parts = vapour(o, c.scope, t);
    else if (o.piece == "glass")
        parts = glass(t);
    else if (o.piece == "strip")
        parts = strip(o, c.scope, t);
    else if (o.piece == "flame")
        parts = flame(o, c.scope, t);
    else if (o.piece == "delivery")
        parts = delivery(o, t);
    else if (o.piece == "dropper")
        parts = dropper(o, c.scope, t);
    for (Part &p : parts) {
        // Qt's PathMultiline crashes on a line with no points
        p.fill.removeIf([](const QPolygonF &shape) { return shape.isEmpty(); });
        p.strokes.removeIf([](const QPolygonF &shape) { return shape.isEmpty(); });
        it.parts.append(toMap(p));
        for (const QPolygonF &shape : p.fill + p.strokes)
            it.box |= shape.boundingRect();
    }
}

}
