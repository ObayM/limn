#include "frame.h"

#include "text.h"

#include <QFontMetricsF>
#include <QLineF>
#include <algorithm>
#include <cmath>
#include <numbers>

namespace limn {

namespace {

const double plotPad = 16;
const double linePad = 24;
const double chartLeft = 28;
const double chartTop = 42;
const double categoryBelow = 28;
const double categoryRow = 14;
const double categoryTitle = 18;

const QFontMetricsF &tickMetrics()
{
    static const QFontMetricsF metrics = [] {
        QFont font(QStringLiteral("Inter"));
        font.setPixelSize(12);
        return QFontMetricsF(font);
    }();
    return metrics;
}

double categorySlot(const Frame &f)
{
    return (f.W - f.left - plotPad) / (f.xMax - f.xMin);
}

QString categoryText(const Frame &f, const QString &label)
{
    return tickMetrics().elidedText(label, Qt::ElideRight, f.categoryRows * categorySlot(f) - 6);
}

QString tickText(double v, double step)
{
    const int digits = std::clamp(int(-std::floor(std::log10(step))) + 1, 0, 12);
    return withMinus(shortNum(QString::number(v, 'f', digits).toDouble()));
}

std::vector<double> stops(double lo, double hi, double step)
{
    std::vector<double> out;
    for (double t = std::ceil(lo / step) * step; t <= hi + step * 1e-9; t += step)
        out.push_back(std::abs(t) < step * 1e-6 ? 0 : t);
    return out;
}

double niceStep(double lo, double hi, double most)
{
    const double pow = std::pow(10.0, std::floor(std::log10((hi - lo) / most)));
    for (double m : {1.0, 2.0, 5.0, 10.0, 20.0, 50.0})
        if (double(stops(lo, hi, m * pow).size()) <= most)
            return m * pow;
    return 100 * pow;
}

double xStep(const Frame &f)
{
    return niceStep(f.xMin, f.xMax, f.W < 420 ? 4 : 6);
}

double yStep(const Frame &f)
{
    return niceStep(f.yMin, f.yMax, f.H < 260 ? 4 : 6);
}

double crisp(double v)
{
    return std::round(v - 0.5) + 0.5;
}

double dot3(const Vec3 &a, const Vec3 &b)
{
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

std::vector<double> unitMarks(double lo, double hi)
{
    const double span = hi - lo, step = span > 12 ? 5 : span > 6 ? 2 : 1;
    std::vector<double> out;
    for (double v = std::ceil(lo / step) * step; v <= hi + 1e-9; v += step)
        if (std::abs(v) > 1e-9)
            out.push_back(v);
    return out;
}

double labelEvery(double lo, double hi, double unitPx)
{
    const double span = hi - lo, step = span > 12 ? 5 : span > 6 ? 2 : 1;
    for (double m : {1.0, 2.0, 5.0, 10.0})
        if (m * step * unitPx >= 20)
            return m * step;
    return 0;
}

Axes axes3(const Frame &f, bool numbered)
{
    Axes out;
    const double lo[] = {f.xMin, f.yMin, f.zMin}, hi[] = {f.xMax, f.yMax, f.zMax};
    const double head = 9, spread = std::numbers::pi / 8;
    QPointF from[3], to[3], along[3], letter[3];
    for (int k = 0; k < 3; k++) {
        Vec3 a{}, b{};
        a[k] = lo[k];
        b[k] = hi[k];
        from[k] = f.project(a);
        to[k] = f.project(b);
        const QPointF d = to[k] - from[k];
        const double len = std::hypot(d.x(), d.y());
        along[k] = len > 0 ? d / len : QPointF(1, 0);
        const QPointF past = to[k] + 12 * along[k] + QPointF(0, 4);
        letter[k] = {std::clamp(past.x(), 8.0, f.W - 8), std::clamp(past.y(), 14.0, f.H - 5)};
        out.ticks.push_back({letter[k], QString(QChar(u'x' + k)), 1, true});
    }
    auto nearLetter = [&](QPointF p) {
        for (int j = 0; j < 3; j++)
            if (QLineF(letter[j], p + QPointF(0, 4)).length() < 18)
                return true;
        return false;
    };
    for (int k = 0; k < 3; k++) {
        if (QLineF(from[k], to[k]).length() < head)
            continue;
        const QPointF u = along[k], tip = to[k];
        const double angle = std::atan2(u.y(), u.x());
        auto back = [&](double turn) { return tip - head * QPointF(std::cos(angle + turn), std::sin(angle + turn)); };
        out.lines.append(QPolygonF{from[k], tip - head * std::cos(spread) * u});
        out.heads.append(QPolygonF{tip, back(-spread), back(spread), tip});
        const double unitPx = std::hypot(tip.x() - from[k].x(), tip.y() - from[k].y()) / (hi[k] - lo[k]);
        const double every = numbered ? labelEvery(lo[k], hi[k], unitPx) : 0;
        const QPointF n(-u.y(), u.x());
        const double side = 2 * n.y() - n.x() >= 0 ? 1 : -1;
        for (double v : unitMarks(lo[k], hi[k])) {
            Vec3 p{};
            p[k] = v;
            const QPointF at = f.project(p);
            out.heads.append(disc(at, 2));
            if (!(every > 0) || std::abs(v / every - std::round(v / every)) > 1e-9 || (hi[k] - v) * unitPx < 14)
                continue;
            const QPointF place = at + side * 12 * n;
            if (!nearLetter(place))
                out.ticks.push_back({place + QPointF(0, 4), withMinus(shortNum(v)), 1, false});
        }
    }
    return out;
}

}

Frame Frame::plane(double W, double H, double xMin, double xMax, double yMin, double yMax, bool equal, bool grid,
                   const std::vector<CategoryTick> &categories, bool chart, bool xTitled, bool yTitled)
{
    Frame f;
    f.W = W;
    f.H = H;
    f.xMin = xMin;
    f.xMax = xMax;
    f.yMin = yMin;
    f.yMax = yMax;
    f.categories = categories;
    f.chart = chart || !categories.empty();
    const double sy = yStep(f);
    double widest = 0;
    for (double t : stops(yMin, yMax, sy))
        widest = std::max(widest, tickMetrics().horizontalAdvance(tickText(t, sy)));
    f.left = f.chart ? std::max(chartLeft, std::ceil(widest) + 14) : grid && xMin >= 0 ? 40 : plotPad;
    const double slot = categorySlot(f);
    f.categoryRows = std::any_of(categories.begin(), categories.end(), [&](const CategoryTick &t) { return tickMetrics().horizontalAdvance(t.label) > slot - 6; }) ? 2 : 1;
    const double chartRoom = categoryBelow + (f.categoryRows - 1) * categoryRow + (xTitled ? categoryTitle : 0);
    f.top = f.chart && yTitled ? chartTop : plotPad;
    f.right = W - plotPad;
    f.bottom = H - (f.chart ? chartRoom : grid && yMin >= 0 ? 28 : plotPad);
    const double innerW = f.right - f.left, innerH = f.bottom - f.top;
    f.sx = equal ? std::min(innerW / (xMax - xMin), innerH / (yMax - yMin)) : innerW / (xMax - xMin);
    f.sy = equal ? f.sx : innerH / (yMax - yMin);
    f.padX = f.left + (innerW - f.sx * (xMax - xMin)) / 2;
    f.padY = H - f.bottom + (innerH - f.sy * (yMax - yMin)) / 2;
    return f;
}

Frame Frame::line(double W, double H, double xMin, double xMax)
{
    Frame f;
    f.numberline = true;
    f.W = W;
    f.H = H;
    f.xMin = xMin;
    f.xMax = xMax;
    f.padX = linePad;
    f.sx = (W - 2 * linePad) / (xMax - xMin);
    return f;
}

Frame Frame::space(double W, double H, const Vec3 &lo, const Vec3 &hi, double azimuth, double elevation)
{
    Frame f;
    f.space3 = true;
    f.W = W;
    f.H = H;
    f.xMin = lo[0];
    f.xMax = hi[0];
    f.yMin = lo[1];
    f.yMax = hi[1];
    f.zMin = lo[2];
    f.zMax = hi[2];
    f.azimuth = azimuth;
    f.elevation = elevation;
    const double a = azimuth * std::numbers::pi / 180, e = elevation * std::numbers::pi / 180;
    f.across = {-std::sin(a), std::cos(a), 0};
    f.up = {-std::cos(a) * std::sin(e), -std::sin(a) * std::sin(e), std::cos(e)};
    f.toward = {std::cos(a) * std::cos(e), std::sin(a) * std::cos(e), std::sin(e)};
    f.uMin = f.vMin = qInf();
    double uMax = -qInf(), vMax = -qInf();
    for (double x : {lo[0], hi[0]})
        for (double y : {lo[1], hi[1]})
            for (double z : {lo[2], hi[2]}) {
                const double u = dot3({x, y, z}, f.across), v = dot3({x, y, z}, f.up);
                f.uMin = std::min(f.uMin, u);
                f.vMin = std::min(f.vMin, v);
                uMax = std::max(uMax, u);
                vMax = std::max(vMax, v);
            }
    const double innerW = W - 2 * plotPad, innerH = H - 2 * plotPad;
    const double spanU = uMax - f.uMin > 0 ? uMax - f.uMin : 1, spanV = vMax - f.vMin > 0 ? vMax - f.vMin : 1;
    f.sx = f.sy = std::min(innerW / spanU, innerH / spanV);
    f.padX = plotPad + (innerW - f.sx * spanU) / 2;
    f.padY = plotPad + (innerH - f.sy * spanV) / 2;
    return f;
}

QPointF Frame::project(const Vec3 &p) const
{
    return {padX + (dot3(p, across) - uMin) * sx, H - padY - (dot3(p, up) - vMin) * sy};
}

double Frame::depth(const Vec3 &p) const
{
    return std::round(dot3(p, toward) * 1e6) / 1e6;
}

QPolygonF disc(QPointF center, double radius)
{
    QPolygonF out;
    for (int i = 0; i <= 12; i++)
        out.append(center + radius * QPointF(std::cos(i * std::numbers::pi / 6), std::sin(i * std::numbers::pi / 6)));
    return out;
}

double Frame::axisX() const { return toX(std::clamp(0.0, xMin, xMax)); }

double Frame::axisY() const { return toY(std::clamp(0.0, yMin, yMax)); }

Axes drawAxes(const Frame &f, bool grid, bool axes, const QString &xTitle, const QString &yTitle)
{
    if (f.space3)
        return axes ? axes3(f, grid) : Axes{};
    Axes out;
    if (f.numberline) {
        const double mid = crisp(f.H / 2);
        out.lines.append(QPolygonF{{0, mid}, {f.W, mid}});
        const double step = niceStep(f.xMin, f.xMax, std::clamp(std::floor(f.W / 110), 4.0, 10.0));
        for (double t : stops(f.xMin, f.xMax, step)) {
            const double X = f.toX(t);
            out.lines.append(QPolygonF{{crisp(X), mid - 5}, {crisp(X), mid + 5}});
            out.ticks.push_back({{X, mid + 22}, tickText(t, step), 1, false});
        }
        if (!xTitle.isEmpty())
            out.ticks.push_back({{f.W - 8, mid - 14}, xTitle, 2, true});
        return out;
    }

    const double top = f.top, bottom = f.bottom, left = f.left, right = f.right;
    const double ax = f.axisX(), ay = f.axisY();
    if (grid || f.chart) {
        const double sx = xStep(f), sy = yStep(f);
        const bool xBelow = ay <= f.H - 22;
        const bool yRight = !f.chart && ax < 30;
        const double xAt = f.chart ? bottom + 18 : xBelow ? ay + 18 : ay - 8;
        const double yAt = f.chart ? left - 8 : yRight ? ax + 8 : ax - 8;
        for (double t : f.categories.empty() ? stops(f.xMin, f.xMax, sx) : std::vector<double>{}) {
            const double X = f.toX(t);
            if (grid)
                out.grid.append(QPolygonF{{crisp(X), top}, {crisp(X), bottom}});
            if (t != 0 || f.chart)
                out.ticks.push_back({{X, xAt}, tickText(t, sx), 1, false});
        }
        for (double t : stops(f.yMin, f.yMax, sy)) {
            const double Y = f.toY(t);
            if (grid)
                out.grid.append(QPolygonF{{left, crisp(Y)}, {right, crisp(Y)}});
            if (t != 0 || f.chart)
                out.ticks.push_back({{yAt, Y + 4}, tickText(t, sy), yRight ? 0 : 2, false});
        }
    }
    if (axes) {
        if (f.chart || (f.xMin <= 0 && f.xMax >= 0))
            out.lines.append(QPolygonF{{crisp(ax), bottom}, {crisp(ax), top}});
        if (f.chart || (f.yMin <= 0 && f.yMax >= 0))
            out.lines.append(QPolygonF{{left, crisp(ay)}, {right, crisp(ay)}});
    }
    for (size_t k = 0; k < f.categories.size(); k++)
        out.ticks.push_back({{f.toX(f.categories[k].x), f.toY(f.yMin) + 17 + double(k % f.categoryRows) * categoryRow}, categoryText(f, f.categories[k].label), 1, false});
    if (!xTitle.isEmpty() && f.chart)
        out.ticks.push_back({{(left + right) / 2, f.H - 6}, xTitle, 1, true});
    else if (!xTitle.isEmpty())
        out.ticks.push_back({{right - 4, ay - top >= 24 ? ay - 10 : ay + 24}, xTitle, 2, true});
    if (!yTitle.isEmpty() && f.chart)
        out.ticks.push_back({{8, 22}, yTitle, 0, true});
    else if (!yTitle.isEmpty()) {
        const bool titleRight = ax < right - 80;
        out.ticks.push_back({{titleRight ? ax + 12 : ax - 12, top + 10}, yTitle, titleRight ? 0 : 2, true});
    }
    return out;
}

}
