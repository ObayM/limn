#include "objects.h"

#include "artex.h"
#include "circuit.h"
#include "formula.h"
#include "palette.h"
#include "tube.h"

#include <QFontMetricsF>
#include <QJsonArray>
#include <QLineF>
#include <QPainterPath>
#include <QRegularExpression>
#include <algorithm>
#include <cmath>
#include <numbers>
#include <unordered_map>

namespace limn {

namespace {

const double solidFrom = 0.5;
const double outlineBelow = 0.02;
const double rimFrom = 36;
const double areaFill = 0.24;
const double guideFill = 0.1;
const double dotRadius = 10;
const QColor slate("#2e2e2e");
const QColor slateRim("#5a5a5a");
const double fitGlyph = 0.62;
const double fitGap = 4;
const double fitMin = 8;
const double labelEdge = 3;

QString kindOf(const QString &type)
{
    static const QHash<QString, QString> kinds = {
        {"curve", "shape"}, {"area", "shape"}, {"line", "shape"}, {"circle", "shape"},
        {"polygon", "shape"}, {"rect", "shape"}, {"vector", "shape"}, {"arc", "shape"},
        {"point", "dot"}, {"label", "text"}, {"atom", "text"},
        {"point3", "dot"}, {"segment3", "mark"}, {"polygon3", "shape"}, {"plane3", "mark"},
        {"label3", "text"}, {"arc3", "mark"},
        {"angle", "mark"}, {"dimension", "mark"}, {"brace", "mark"}, {"callout", "mark"},
        {"slope", "mark"}, {"rise", "mark"}, {"highlight", "shape"}, {"tube", "tube"},
        {"image", "image"}, {"part", "part"},
    };
    return kinds.value(type);
}

bool finite(QPointF p) { return std::isfinite(p.x()) && std::isfinite(p.y()); }

bool clip(QPointF &a, QPointF &b, const QRectF &r)
{
    double t0 = 0, t1 = 1;
    const double dx = b.x() - a.x(), dy = b.y() - a.y();
    const double p[] = {-dx, dx, -dy, dy};
    const double q[] = {a.x() - r.left(), r.right() - a.x(), a.y() - r.top(), r.bottom() - a.y()};
    for (int i = 0; i < 4; i++) {
        if (p[i] == 0) {
            if (q[i] < 0)
                return false;
            continue;
        }
        const double t = q[i] / p[i];
        if (p[i] < 0)
            t0 = std::max(t0, t);
        else
            t1 = std::min(t1, t);
    }
    if (t0 > t1)
        return false;
    const QPointF start = a;
    a = start + QPointF(dx, dy) * t0;
    b = start + QPointF(dx, dy) * t1;
    return true;
}

QPointF rotateAbout(QPointF p, QPointF origin, double degrees)
{
    if (!degrees || !std::isfinite(degrees))
        return p;
    const double a = degrees * std::numbers::pi / 180, c = std::cos(a), s = std::sin(a);
    const QPointF d = p - origin;
    return origin + QPointF(d.x() * c - d.y() * s, d.x() * s + d.y() * c);
}

QPolygonF closed(QPolygonF p)
{
    if (!p.isEmpty())
        p.append(p.first());
    return p;
}

void outline(Item &it, const QPolygonF &shape, const Object &o, double faint = 0, const QPolygonF &rim = {})
{
    for (const QPointF &p : shape)
        if (!finite(p)) {
            it.visible = false;
            return;
        }
    it.fill = shape;
    if (faint == 0 && !o.dash && (o.opacity < 0 || o.opacity >= solidFrom)) {
        const QRectF box = shape.boundingRect();
        const bool rimmed = std::min(box.width(), box.height()) >= rimFrom;
        const bool casing = rimmed && o.color == "neutral" && o.opacity < 0;
        it.fillOpacity = 1;
        if (o.fill.isEmpty()) {
            it.fillColor = casing ? slate : it.color;
            it.color = casing ? slateRim : rimColor(it.color);
        }
        if (rimmed)
            it.strokes = {closed(rim.isEmpty() ? shape : rim)};
        return;
    }
    const bool tinted = faint == 0 && o.opacity > outlineBelow;
    it.fillOpacity = tinted ? std::clamp(o.opacity * 1.3, 0.1, 0.34) : o.opacity >= 0 ? o.opacity : faint > 0 ? faint : guideFill;
    if (tinted ? o.width > 0 : o.width != 0)
        it.strokes = {closed(shape)};
}

void curve(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    Scope s = c.scope;
    const bool parametric = o.xExpr.valid();
    const int n = std::clamp(parametric ? o.steps : 240, 2, 2000);
    const double a0 = parametric ? o.tFrom : f.xMin, a1 = parametric ? o.tTo : f.xMax;
    const double far = 10 * f.H;
    const QRectF plot(QPointF(f.toX(f.xMin), f.toY(f.yMax)), QPointF(f.toX(f.xMax), f.toY(f.yMin)));
    QPolygonF run;
    double prevY = std::nan("");
    QPointF end(std::nan(""), 0);
    auto lift = [&] {
        if (run.size() >= 2)
            it.strokes.append(run);
        run.clear();
        prevY = std::nan("");
    };
    for (int i = 0; i <= n; i++) {
        const double a = a0 + i * (a1 - a0) / n;
        double x = a, y;
        if (parametric) {
            s[c.tSlot] = Value::of(a);
            x = o.xExpr.number(s);
            y = o.yExpr.number(s);
        } else {
            s[c.xSlot] = Value::of(a);
            if (o.where.valid() && !o.where.truthy(s)) {
                lift();
                continue;
            }
            y = o.expr.number(s);
        }
        const QPointF P(f.toX(x), f.toY(y));
        if (!finite(P) || P.y() < -far || P.y() > f.H + far) {
            lift();
            continue;
        }
        if (!std::isnan(prevY) && std::abs(P.y() - prevY) > f.H - 32)
            lift();
        run.append(P);
        prevY = P.y();
        if (plot.contains(P))
            end = P;
    }
    lift();
    if (!o.label.isEmpty() && finite(end)) {
        it.text = o.label.eval(c.scope);
        it.at = end + QPointF(6, -10);
    }
}

void area(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    Scope s = c.scope;
    const double from = o.from.valid() ? o.from.number(s) : f.xMin;
    const double to = o.to.valid() ? o.to.number(s) : f.xMax;
    const double lo = std::max(f.xMin, std::min(from, to)), hi = std::min(f.xMax, std::max(from, to));
    if (!(hi > lo)) {
        it.visible = false;
        return;
    }
    QPolygonF top, bottom;
    const int n = 240;
    for (int i = 0; i <= n; i++) {
        const double x = lo + i * (hi - lo) / n;
        s[c.xSlot] = Value::of(x);
        const double yTop = o.expr.number(s);
        const double yBottom = o.lower.valid() ? o.lower.number(s) : 0;
        if (!std::isfinite(yTop) || !std::isfinite(yBottom))
            continue;
        top.append({f.toX(x), f.toY(yTop)});
        bottom.prepend({f.toX(x), f.toY(yBottom)});
    }
    if (top.size() < 2) {
        it.visible = false;
        return;
    }
    it.fill = top + bottom;
    it.fillOpacity = o.opacity >= 0 ? o.opacity : areaFill;
}

void line(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const Scope &s = c.scope;
    double x1, y1, x2, y2;
    if (!o.through.isEmpty() && o.slope.valid()) {
        if (!c.points.contains(o.through)) {
            it.visible = false;
            return;
        }
        const QPointF anchor = c.points.value(o.through);
        const double m = o.slope.number(s);
        x1 = f.xMin;
        y1 = anchor.y() + m * (f.xMin - anchor.x());
        x2 = f.xMax;
        y2 = anchor.y() + m * (f.xMax - anchor.x());
    } else {
        x1 = o.x1.valid() ? o.x1.number(s) : 0;
        y1 = o.y1.valid() ? o.y1.number(s) : 0;
        x2 = o.x2.valid() ? o.x2.number(s) : 0;
        y2 = o.y2.valid() ? o.y2.number(s) : 0;
    }
    QPointF a(f.toX(x1), f.toY(y1)), b(f.toX(x2), f.toY(y2));
    if (!finite(a) || !finite(b) || !clip(a, b, QRectF(-f.W, -f.H, 3 * f.W, 3 * f.H))) {
        it.visible = false;
        return;
    }
    it.strokes = {QPolygonF{a, b}};
}

void circle(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const double x = o.x.number(c.scope), y = o.y.number(c.scope), r = o.r.number(c.scope);
    const QPointF center(f.toX(x), f.toY(y));
    const double across = std::abs(f.toX(x + r) - center.x()), tall = std::abs(f.toY(y + r) - center.y());
    const double rx = c.axes ? across : std::sqrt(across * tall), ry = c.axes ? tall : rx;
    auto ring = [&](double inset) {
        QPolygonF out;
        const int n = 96;
        for (int i = 0; i < n; i++) {
            const double a = 2 * std::numbers::pi * i / n;
            out.append(center + QPointF((rx - inset) * std::cos(a), (inset - ry) * std::sin(a)));
        }
        return out;
    };
    outline(it, ring(0), o, 0, ring(it.width / 2));
}

void polygon(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const double turn = o.rotate.valid() ? o.rotate.number(c.scope) : 0;
    QPolygonF data;
    for (const auto &[xe, ye] : o.points)
        data.append({xe.number(c.scope), ye.number(c.scope)});
    if (data.isEmpty()) {
        it.visible = false;
        return;
    }
    QPolygonF shape;
    for (const QPointF &p : data) {
        const QPointF q = rotateAbout(p, data.first(), turn);
        shape.append({f.toX(q.x()), f.toY(q.y())});
    }
    outline(it, shape, o);
}

QPolygonF roundedBox(const QRectF &r)
{
    const double radius = std::min(6.0, std::min(r.width(), r.height()) * 0.16);
    const QPointF centres[] = {r.topRight() + QPointF(-radius, radius), r.bottomRight() + QPointF(-radius, -radius),
                               r.bottomLeft() + QPointF(radius, -radius), r.topLeft() + QPointF(radius, radius)};
    QPolygonF out;
    for (int k = 0; k < 4; k++)
        for (int i = 0; i <= 4; i++) {
            const double a = (k - 1 + i / 4.0) * std::numbers::pi / 2;
            out.append(centres[k] + radius * QPointF(std::cos(a), std::sin(a)));
        }
    return out;
}

void rect(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const double x = o.x.number(c.scope), y = o.y.number(c.scope);
    const double w = o.w.number(c.scope), h = o.h.number(c.scope);
    const double turn = o.rotate.valid() ? o.rotate.number(c.scope) : 0;
    if (turn == 0) {
        const QRectF box = QRectF(QPointF(f.toX(x), f.toY(y + h)), QPointF(f.toX(x + w), f.toY(y))).normalized();
        const double inset = it.width / 2;
        outline(it, roundedBox(box), o, 0, roundedBox(box.adjusted(inset, inset, -inset, -inset)));
        return;
    }
    QPolygonF shape;
    for (const QPointF &p : {QPointF(x, y), QPointF(x + w, y), QPointF(x + w, y + h), QPointF(x, y + h)}) {
        const QPointF q = rotateAbout(p, {x, y}, turn);
        shape.append({f.toX(q.x()), f.toY(q.y())});
    }
    outline(it, shape, o);
}

void arrow(Item &it, QPointF a, QPointF b)
{
    const double length = QLineF(a, b).length(), round = it.width / 2;
    if (length < 1) {
        it.strokes = {QPolygonF{a, b}};
        return;
    }
    const QPointF along = (b - a) / length, across(-along.y(), along.x());
    const QPointF tip = b - round * along, base = tip - std::min(12.0, std::max(0.0, length - round)) * along;
    QPainterPath head;
    head.addPolygon(QPolygonF{tip, base + 6.5 * across, base - 6.5 * across, tip});
    QPainterPathStroker rounded;
    rounded.setWidth(it.width);
    rounded.setJoinStyle(Qt::RoundJoin);
    it.strokes = {QPolygonF{a, base}};
    it.fill = rounded.createStroke(head).united(head).toFillPolygon();
    it.fillOpacity = 1;
}

void vector(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const QPointF a(f.toX(o.x1.number(c.scope)), f.toY(o.y1.number(c.scope)));
    const QPointF b(f.toX(o.x2.number(c.scope)), f.toY(o.y2.number(c.scope)));
    if (!finite(a) || !finite(b)) {
        it.visible = false;
        return;
    }
    arrow(it, a, b);
}

void arc(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const double x = o.x.number(c.scope), y = o.y.number(c.scope), r = o.r.number(c.scope);
    const double from = o.start.number(c.scope) * std::numbers::pi / 180;
    const double to = o.end.number(c.scope) * std::numbers::pi / 180;
    const QPointF center(f.toX(x), f.toY(y));
    const double rp = std::abs(f.toX(x + r) - center.x());
    if (!finite(center) || !std::isfinite(rp) || !std::isfinite(from) || !std::isfinite(to)) {
        it.visible = false;
        return;
    }
    const int n = int(std::clamp(std::abs(to - from) / (std::numbers::pi / 60), 8.0, 720.0));
    QPolygonF run;
    for (int i = 0; i <= n; i++) {
        const double a = from + (to - from) * i / n;
        run.append(center + QPointF(rp * std::cos(a), -rp * std::sin(a)));
    }
    it.strokes = {run};
}

void point(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    it.at = {f.toX(o.x.number(c.scope)), f.toY(o.y.number(c.scope))};
    if (!finite(it.at)) {
        it.visible = false;
        return;
    }
    it.draggable = o.drag.on;
    it.open = o.open;
    it.radius = dotRadius * (it.draggable ? 1 : std::clamp(o.radius / 7, 0.6, 1.4));
    it.anchor = f.numberline ? 1 : 0;
    it.labelAt = it.anchor == 1 ? QPointF(it.at.x(), it.at.y() - it.radius - 10) : QPointF(it.at.x() + it.radius + 6, it.at.y() - it.radius - 4);
    if (it.draggable && !f.numberline && c.axes)
        it.guides = {QPolygonF{it.at, {it.at.x(), f.axisY()}}, QPolygonF{it.at, {f.axisX(), it.at.y()}}};
    if (!o.label.isEmpty() && !(it.draggable && c.readout))
        it.text = o.label.eval(c.scope);
}

void label(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    it.at = {f.toX(o.x.number(c.scope)), f.numberline ? f.H / 2 - 28 : f.toY(o.y.number(c.scope))};
    if (!finite(it.at)) {
        it.visible = false;
        return;
    }
    it.text = o.text.eval(c.scope);
    it.tex = o.tex;
    it.anchor = f.numberline ? 1 : o.anchor;
    it.size = o.fontSize > 0 ? (o.fontSize <= 12 ? 14 : std::max(16.0, o.fontSize)) : o.tex ? 19 : f.numberline ? 12 : 16;
    if (o.fitChars > 0 && !o.tex) {
        const double room = std::abs(f.toX(o.fitWidth) - f.toX(0)) - fitGap;
        it.size = std::round(std::max(fitMin, std::min(it.size, room / (o.fitChars * fitGlyph))) * 1000) / 1000;
    }
    if (o.color.isEmpty())
        it.color = inkColor();
}

double glyphWidth(QChar ch)
{
    if (QStringLiteral("ilIjtf1").contains(ch))
        return 0.34;
    if (ch == '+' || ch == '-')
        return 0.5;
    if (ch.isDigit())
        return 0.58;
    if (ch.isLower())
        return 0.55;
    return ch == 'M' || ch == 'W' ? 0.88 : 0.68;
}

QString atomText(const QString &text)
{
    static const QRegularExpression parts(QStringLiteral("^(\\*|[A-Z][a-z]?)(H)?(\\d+)?(\\d*[+-])?$"));
    const auto m = parts.match(text);
    if (!m.hasMatch() || (m.hasCaptured(3) && !m.hasCaptured(2)))
        return text;
    static const QString lower = QStringLiteral("₀₁₂₃₄₅₆₇₈₉");
    static const QString upper = QStringLiteral("⁰¹²³⁴⁵⁶⁷⁸⁹");
    QString out = m.captured(1) + m.captured(2);
    for (QChar d : m.captured(3))
        out += lower[d.digitValue()];
    for (QChar ch : m.captured(4))
        out += ch == '+' ? QChar(u'⁺') : ch == '-' ? QChar(u'⁻') : upper[ch.digitValue()];
    return out;
}

void atom(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const double x = o.x.number(c.scope), y = o.y.number(c.scope);
    const QPointF at(f.toX(x), f.toY(y));
    const double font = 0.4 * std::abs(f.toX(x + o.unit.number(c.scope)) - at.x());
    // Limn's compiler gaps each bond by its own glyph width table, which Inter overruns by about 8%.
    const double size = 0.92 * font;
    if (!finite(at) || !(size > 0)) {
        it.visible = false;
        return;
    }
    const QString text = o.text.eval(c.scope);
    static const QRegularExpression symbol(QStringLiteral("^(\\*|[A-Z][a-z]?)"));
    const auto m = symbol.match(text);
    double first = 0;
    for (QChar ch : m.hasMatch() ? m.captured(1) : text.left(1))
        first += glyphWidth(ch);
    it.at = {at.x() - first / 2 * font, at.y() + 0.36 * size};
    it.text = atomText(text);
    it.size = size;
}

Vec3 vec3(const Expr &x, const Expr &y, const Expr &z, const Scope &s)
{
    return {x.number(s), y.number(s), z.number(s)};
}

bool finite3(const Vec3 &p)
{
    return std::isfinite(p[0]) && std::isfinite(p[1]) && std::isfinite(p[2]);
}

Vec3 step(const Vec3 &p, const Vec3 &d, double by)
{
    return {p[0] + d[0] * by, p[1] + d[1] * by, p[2] + d[2] * by};
}

Vec3 cross(const Vec3 &a, const Vec3 &b)
{
    return {a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]};
}

double length3(const Vec3 &v)
{
    return std::hypot(v[0], v[1], v[2]);
}

Vec3 toward(const Vec3 &from, const Vec3 &to)
{
    const Vec3 d{to[0] - from[0], to[1] - from[1], to[2] - from[2]};
    const double n = length3(d);
    return {d[0] / n, d[1] / n, d[2] / n};
}

double drawn(const Object &o, const Scope &s)
{
    if (!o.draw.valid())
        return 1;
    const double d = o.draw.number(s);
    return std::isfinite(d) ? std::clamp(d, 0.0, 1.0) : 0;
}

QPolygonF partial(const QPolygonF &run, double k)
{
    double total = 0;
    for (qsizetype i = 1; i < run.size(); i++)
        total += QLineF(run[i - 1], run[i]).length();
    double left = total * k;
    QPolygonF out{run.first()};
    for (qsizetype i = 1; i < run.size(); i++) {
        const double piece = QLineF(run[i - 1], run[i]).length();
        if (piece >= left) {
            out.append(run[i - 1] + (run[i] - run[i - 1]) * (piece > 0 ? left / piece : 0));
            break;
        }
        out.append(run[i]);
        left -= piece;
    }
    return out;
}

QPointF notePlace(Item &it, QPointF p, QPointF away, double gap)
{
    it.anchor = away.x() > 0.35 ? 0 : away.x() < -0.35 ? 2 : 1;
    return p + away * (gap + std::abs(away.y()) * it.size * 0.5) + QPointF(0, 0.35 * it.size);
}

void noteText(Item &it, QPointF p, QPointF away, double gap, const QString &text)
{
    it.at = notePlace(it, p, away, gap);
    it.text = text;
}

QPointF insidePlot(const Frame &f, QPointF baseline, double size)
{
    return {baseline.x(), std::clamp(baseline.y(), size + 2, f.H - 4)};
}

QPointF awayFrom(QPointF p, QPointF centre)
{
    const QPointF d = p - centre;
    const double reach = std::hypot(d.x(), d.y());
    return reach < 12 ? QPointF(0, 1) : d / reach;
}

QPointF clearOfAxes(const Frame &f, const Vec3 &p, QPointF away)
{
    const double lo[] = {f.xMin, f.yMin, f.zMin}, hi[] = {f.xMax, f.yMax, f.zMax};
    QList<QPointF> rays;
    for (int k = 0; k < 3; k++) {
        if (p[(k + 1) % 3] != 0 || p[(k + 2) % 3] != 0)
            continue;
        Vec3 next = p;
        next[k] += 1;
        const QPointF along = f.project(next) - f.project(p);
        const double length = std::hypot(along.x(), along.y());
        if (length < 1)
            continue;
        if (p[k] < hi[k])
            rays.append(along / length);
        if (p[k] > lo[k])
            rays.append(-along / length);
    }
    QPointF best = away;
    double bestScore = -qInf();
    for (int i = 0; i < 24 && !rays.isEmpty(); i++) {
        const QPointF way(std::cos(i * std::numbers::pi / 12), std::sin(i * std::numbers::pi / 12));
        double gap = std::numbers::pi;
        for (const QPointF &ray : rays)
            gap = std::min(gap, std::acos(std::clamp(QPointF::dotProduct(way, ray), -1.0, 1.0)));
        const double score = gap + 0.25 * QPointF::dotProduct(way, away);
        if (score > bestScore) {
            bestScore = score;
            best = way;
        }
    }
    return best;
}

void point3(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const Vec3 p = vec3(o.x, o.y, o.z, c.scope);
    it.at = f.project(p);
    it.depth = f.depth(p);
    if (!finite3(p)) {
        it.visible = false;
        return;
    }
    it.draggable = o.drag.on;
    it.open = o.open;
    it.radius = dotRadius * (it.draggable ? 1 : std::clamp(o.radius / 7, 0.6, 1.4));
    if (o.guides) {
        const QPointF foot = f.project({p[0], p[1], 0});
        it.guides = {QPolygonF{it.at, foot}, QPolygonF{foot, f.project({p[0], 0, 0})}, QPolygonF{foot, f.project({0, p[1], 0})}};
    }
    if (!o.label.isEmpty() && !(it.draggable && c.readout)) {
        it.text = o.label.eval(c.scope);
        it.size = 13;
        it.labelAt = insidePlot(f, notePlace(it, it.at, clearOfAxes(f, p, awayFrom(it.at, c.centre)), it.radius + 10), it.size);
    }
}

void segment3(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const Vec3 a = vec3(o.x1, o.y1, o.z1, c.scope), to = vec3(o.x2, o.y2, o.z2, c.scope);
    if (!finite3(a) || !finite3(to)) {
        it.visible = false;
        return;
    }
    const double k = drawn(o, c.scope);
    const QPointF A = f.project(a), B = f.project({a[0] + (to[0] - a[0]) * k, a[1] + (to[1] - a[1]) * k, a[2] + (to[2] - a[2]) * k});
    it.depth = (f.depth(a) + f.depth(to)) / 2;
    if (o.arrow)
        arrow(it, A, B);
    else
        it.strokes = {QPolygonF{A, B}};
    if (o.label.isEmpty())
        return;
    const QPointF mid = (A + B) / 2, along = B - A;
    const double length = std::hypot(along.x(), along.y());
    QPointF n = length < 1 ? awayFrom(mid, c.centre) : QPointF(-along.y(), along.x()) / length;
    const double fromCentre = QPointF::dotProduct(n, mid - c.centre), upRight = n.x() - n.y();
    if ((std::abs(fromCentre) < 4 ? upRight : fromCentre) < 0)
        n = -n;
    it.size = 13;
    noteText(it, mid, n, 10, o.label.eval(c.scope));
    it.at = insidePlot(f, it.at, it.size);
}

void polygon3(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    QPolygonF shape;
    double depth = 0;
    for (const auto &[x, y, z] : o.points3) {
        const Vec3 p = vec3(x, y, z, c.scope);
        shape.append(f.project(p));
        depth += f.depth(p);
    }
    if (shape.isEmpty()) {
        it.visible = false;
        return;
    }
    it.depth = depth / shape.size();
    const double k = drawn(o, c.scope);
    if (k >= 1) {
        outline(it, shape, o, 0.08);
        return;
    }
    for (const QPointF &p : shape)
        if (!finite(p)) {
            it.visible = false;
            return;
        }
    it.strokes = {partial(closed(shape), k)};
}

void plane3(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const Vec3 n = vec3(o.nx, o.ny, o.nz, c.scope), center = vec3(o.x, o.y, o.z, c.scope);
    const double half = o.size.valid() ? o.size.number(c.scope) : 3;
    if (!finite3(n) || !finite3(center) || !(length3(n) > 1e-9) || !std::isfinite(half)) {
        it.visible = false;
        return;
    }
    Vec3 across = cross(n, std::abs(n[0]) < 0.9 ? Vec3{1, 0, 0} : Vec3{0, 1, 0});
    if (!(length3(across) > 1e-9))
        across = cross(n, {0, 1, 0});
    across = toward({0, 0, 0}, across);
    const Vec3 up = toward({0, 0, 0}, cross(n, across));
    QPolygonF shape;
    const int corners[4][2] = {{1, 1}, {-1, 1}, {-1, -1}, {1, -1}};
    for (const auto &[a, b] : corners)
        shape.append(f.project(step(step(center, across, half * a), up, half * b)));
    outline(it, shape, o, 0.10);
    it.depth = f.depth(center);
    if (!o.label.isEmpty()) {
        it.text = o.label.eval(c.scope);
        it.size = 13;
        it.at = f.project(center) + QPointF(0, 0.35 * it.size);
        it.anchor = 1;
    }
}

void label3(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    if (&o == c.readout) {
        it.visible = false;
        return;
    }
    if (o.fixed) {
        const double u = o.x.number(c.scope), v = o.y.number(c.scope);
        it.at = {u * f.W, v * f.H};
        it.anchor = u < 1.0 / 3 ? 0 : u > 2.0 / 3 ? 2 : 1;
        it.depth = qInf();
    } else {
        const Vec3 p = vec3(o.x, o.y, o.z, c.scope);
        it.at = f.project(p);
        it.anchor = 1;
        it.depth = f.depth(p);
    }
    if (!finite(it.at)) {
        it.visible = false;
        return;
    }
    it.text = o.text.eval(c.scope);
    it.tex = o.tex;
    it.size = o.fontSize > 0 ? o.fontSize : o.tex ? 16 : 13;
    if (o.color.isEmpty())
        it.color = o.tex ? inkColor() : paletteColor("neutral");
}

void note(const Object &o, Item &it)
{
    if (o.color.isEmpty())
        it.color = paletteColor("neutral");
}

void arc3(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const Vec3 v = vec3(o.x, o.y, o.z, c.scope), a = vec3(o.ax, o.ay, o.az, c.scope), b = vec3(o.bx, o.by, o.bz, c.scope);
    const double la = std::hypot(a[0] - v[0], a[1] - v[1], a[2] - v[2]);
    const double lb = std::hypot(b[0] - v[0], b[1] - v[1], b[2] - v[2]);
    if (!finite3(v) || !finite3(a) || !finite3(b) || !(la > 1e-9) || !(lb > 1e-9)) {
        it.visible = false;
        return;
    }
    const Vec3 u = toward(v, a), w = toward(v, b);
    const double cosine = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
    const Vec3 perp = step(w, u, -cosine);
    const double sine = length3(perp);
    const double r = o.r.valid() ? o.r.number(c.scope) : std::min(la, lb) / 3;
    if (!(sine > 1e-9) || !(r > 0) || !std::isfinite(r)) {
        it.visible = false;
        return;
    }
    const Vec3 n = toward({0, 0, 0}, perp);
    const double theta = std::atan2(sine, cosine), k = 0.6 * r;
    auto at = [&](double t, double by) { return step(step(v, u, by * std::cos(t)), n, by * std::sin(t)); };
    QPolygonF run;
    if (o.square) {
        run = {f.project(step(v, u, k)), f.project(step(step(v, u, k), w, k)), f.project(step(v, w, k))};
    } else {
        const int steps = std::max(2, int(std::ceil(theta / (std::numbers::pi / 36))));
        for (int i = 0; i <= steps; i++)
            run.append(f.project(at(theta * i / steps, r)));
    }
    it.strokes = {run};
    it.depth = f.depth(at(theta / 2, r));
    note(o, it);
    if (o.label.isEmpty())
        return;
    const QPointF origin = f.project(v), mid = f.project(at(theta / 2, o.square ? k : r));
    const double reach = QLineF(origin, mid).length();
    const QPointF away = reach > 0.5 ? (mid - origin) / reach : QPointF(0, -1);
    it.tex = true;
    noteText(it, mid, away, 6, o.label.eval(c.scope));
}

QPointF screen(const Frame &f, const Expr &x, const Expr &y, const Scope &s)
{
    return {f.toX(x.number(s)), f.toY(y.number(s))};
}

void angle(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const QPointF v = screen(f, o.x, o.y, c.scope), a = screen(f, o.ax, o.ay, c.scope), b = screen(f, o.bx, o.by, c.scope);
    const double la = QLineF(v, a).length(), lb = QLineF(v, b).length();
    if (!finite(v) || !finite(a) || !finite(b) || la < 1 || lb < 1) {
        it.visible = false;
        return;
    }
    const QPointF ua = (a - v) / la, ub = (b - v) / lb;
    const double r = o.r.valid() ? o.r.number(c.scope) : 24, k = 0.6 * r;
    if (!(r > 0) || !std::isfinite(r)) {
        it.visible = false;
        return;
    }
    const double turn = std::atan2(ua.x() * ub.y() - ua.y() * ub.x(), ua.x() * ub.x() + ua.y() * ub.y());
    const double start = std::atan2(ua.y(), ua.x());
    QPolygonF run;
    if (o.square) {
        run = {v + ua * k, v + ua * k + ub * k, v + ub * k};
    } else {
        const int steps = int(std::clamp(std::abs(turn) / (std::numbers::pi / 60), 8.0, 120.0));
        for (int i = 0; i <= steps; i++)
            run.append(v + r * QPointF(std::cos(start + turn * i / steps), std::sin(start + turn * i / steps)));
    }
    it.strokes = {run};
    note(o, it);
    const QPointF mid(std::cos(start + turn / 2), std::sin(start + turn / 2));
    if (!o.label.isEmpty())
        noteText(it, v + mid * (o.square ? k : r), mid, 6, o.label.eval(c.scope));
}

bool span(const Object &o, const Context &c, QPointF &a, QPointF &b, QPointF &along, QPointF &out, bool flip)
{
    a = screen(c.frame, o.x1, o.y1, c.scope);
    b = screen(c.frame, o.x2, o.y2, c.scope);
    const double len = QLineF(a, b).length();
    if (!finite(a) || !finite(b) || len < 1)
        return false;
    along = (b - a) / len;
    out = QPointF(along.y(), -along.x()) * (flip ? -1 : 1);
    return true;
}

void dimension(const Object &o, const Context &c, Item &it)
{
    QPointF a, b, along, n;
    if (!span(o, c, a, b, along, n, o.offset < 0)) {
        it.visible = false;
        return;
    }
    a += n * std::abs(o.offset);
    b += n * std::abs(o.offset);
    it.strokes = {QPolygonF{a, b}, QPolygonF{a - 5 * n, a + 5 * n}, QPolygonF{b - 5 * n, b + 5 * n}};
    note(o, it);
    if (!o.label.isEmpty())
        noteText(it, (a + b) / 2, n, 8, o.label.eval(c.scope));
}

void bend(QPolygonF &run, QPointF control, QPointF end)
{
    const QPointF start = run.last();
    for (int i = 1; i <= 8; i++) {
        const double t = i / 8.0;
        run.append((1 - t) * (1 - t) * start + 2 * (1 - t) * t * control + t * t * end);
    }
}

void brace(const Object &o, const Context &c, Item &it)
{
    QPointF a, b, u, n;
    if (!span(o, c, a, b, u, n, o.flip)) {
        it.visible = false;
        return;
    }
    const double q = std::min(5.0, QLineF(a, b).length() / 4);
    const QPointF mid = (a + b) / 2, tip = mid + 2 * q * n, lift = q * n;
    QPolygonF run{a};
    bend(run, a + lift, a + q * u + lift);
    run.append(mid - q * u + lift);
    bend(run, mid + lift, tip);
    bend(run, mid + lift, mid + q * u + lift);
    run.append(b - q * u + lift);
    bend(run, b + lift, b);
    it.strokes = {run};
    note(o, it);
    if (!o.label.isEmpty())
        noteText(it, tip, n, 8, o.label.eval(c.scope));
}

bool slopeCorner(const Object &o, const Context &c, QPointF &a, QPointF &b, QPointF &corner)
{
    a = screen(c.frame, o.x1, o.y1, c.scope);
    b = screen(c.frame, o.x2, o.y2, c.scope);
    corner = o.over ? QPointF(a.x(), b.y()) : QPointF(b.x(), a.y());
    return finite(a) && finite(b) && std::abs(b.x() - a.x()) >= 1 && std::abs(b.y() - a.y()) >= 1;
}

void slope(const Object &o, const Context &c, Item &it)
{
    QPointF a, b, k;
    if (!slopeCorner(o, c, a, b, k)) {
        it.visible = false;
        return;
    }
    it.strokes = {QPolygonF{a, k, b}};
    note(o, it);
    if (!o.label.isEmpty())
        noteText(it, {(a.x() + b.x()) / 2, k.y()}, {0, (a.y() + b.y()) / 2 > k.y() ? -1.0 : 1.0}, 8, o.label.eval(c.scope));
}

void rise(const Object &o, const Context &c, Item &it)
{
    QPointF a, b, k;
    if (!slopeCorner(o, c, a, b, k)) {
        it.visible = false;
        return;
    }
    note(o, it);
    noteText(it, {k.x(), (a.y() + b.y()) / 2}, {(a.x() + b.x()) / 2 > k.x() ? -1.0 : 1.0, 0}, 8, o.text.eval(c.scope));
}

void highlight(const Object &o, const Context &c, Item &it)
{
    const QPointF a = screen(c.frame, o.x1, o.y1, c.scope), b = screen(c.frame, o.x2, o.y2, c.scope);
    if (!finite(a) || !finite(b)) {
        it.visible = false;
        return;
    }
    const QRectF box = QRectF(a, b).normalized().adjusted(-o.pad, -o.pad, o.pad, o.pad);
    const double r = std::min({6.0, box.width() / 2, box.height() / 2});
    QPainterPath path;
    path.addRoundedRect(box, r, r);
    it.fill = path.toFillPolygon();
    if (o.color.isEmpty())
        it.color = paletteColor("neutral");
    it.fillOpacity = o.opacity >= 0 ? o.opacity : 0.1;
}

void callout(const Object &o, const Context &c, Item &it)
{
    const QPointF p = screen(c.frame, o.x, o.y, c.scope), t = screen(c.frame, o.tx, o.ty, c.scope);
    if (!finite(p) || !finite(t)) {
        it.visible = false;
        return;
    }
    it.size = o.fontSize > 0 ? o.fontSize : 14;
    const double dx = t.x() - p.x(), dy = t.y() - p.y();
    auto sign = [](double v) { return double((v > 0) - (v < 0)); };
    const bool sideways = std::abs(dx) > 8;
    const QPointF from = sideways ? QPointF(p.x() + sign(dx) * 6, p.y()) : QPointF(p.x(), p.y() + sign(dy) * it.size * 0.75);
    const double reach = QLineF(from, t).length();
    if (std::hypot(dx, dy) > 12)
        it.strokes = {QPolygonF{from, reach > 4 ? t + (from - t) / reach * 3 : t}};
    it.fill = disc(t, 3);
    it.fillOpacity = 1;
    note(o, it);
    it.text = o.text.eval(c.scope);
    it.at = p + QPointF(0, 0.35 * it.size);
    it.anchor = !sideways ? 1 : dx < 0 ? 0 : 2;
}

void image(const Object &o, const Context &c, Item &it)
{
    const Frame &f = c.frame;
    const double x = o.x.number(c.scope), y = o.y.number(c.scope);
    const double w = o.w.number(c.scope), h = o.h.number(c.scope);
    const QPointF corner(f.toX(x), f.toY(y + h));
    const QSizeF size(std::abs(f.toX(x + w) - corner.x()), std::abs(f.toY(y) - corner.y()));
    const double shown = drawn(o, c.scope);
    if (!finite(corner) || !std::isfinite(size.width()) || !std::isfinite(size.height()) || shown <= 0) {
        it.visible = false;
        return;
    }
    it.at = corner;
    it.box = {corner, size};
    it.text = o.text.eval(c.scope);
    it.source = o.src;
    it.opacity *= shown * (o.opacity >= 0 ? o.opacity : 1);
}

QString texGlyphs(QString tex)
{
    static const QRegularExpression command(QStringLiteral("\\\\[A-Za-z]+"));
    static const QRegularExpression markup(QStringLiteral("[{}^_\\\\]"));
    return tex.replace(command, QStringLiteral("x")).remove(markup);
}

const QFontMetricsF &metricsFor(double size, bool medium)
{
    static std::unordered_map<int, QFontMetricsF> cache;
    const int pixels = std::max(1, int(std::round(size)));
    const int key = pixels * 2 + medium;
    auto found = cache.find(key);
    if (found == cache.end()) {
        QFont font(QStringLiteral("Inter"));
        font.setPixelSize(pixels);
        if (medium)
            font.setWeight(QFont::Medium);
        found = cache.emplace(key, QFontMetricsF(font)).first;
    }
    return found->second;
}

QRectF textBox(const QString &text, bool tex, QPointF baseline, double size, int anchor, bool medium)
{
    const QFontMetricsF &metrics = metricsFor(size, medium);
    const QStringList lines = (tex ? texGlyphs(text) : text).split(u'\n');
    double width = 0;
    for (const QString &line : lines)
        width = std::max(width, metrics.horizontalAdvance(line));
    return {baseline.x() - width * anchor / 2, baseline.y() - metrics.ascent(), width,
            metrics.ascent() + metrics.descent() + double(lines.size() - 1) * metrics.lineSpacing()};
}

QString wrapped(const QString &text, double size, double room)
{
    const QFontMetricsF &metrics = metricsFor(size, true);
    if (metrics.horizontalAdvance(text) <= room)
        return text;
    QStringList lines;
    QString line;
    for (const QString &word : text.split(u' ', Qt::SkipEmptyParts)) {
        const QString next = line.isEmpty() ? word : line + u' ' + word;
        if (!line.isEmpty() && metrics.horizontalAdvance(next) > room) {
            lines.append(line);
            line = word;
        } else {
            line = next;
        }
    }
    lines.append(line);
    return lines.join(u'\n');
}

QRectF bounds(const Item &it)
{
    if (it.kind == "image" || it.kind == "tube")
        return it.box;
    QRectF box = it.box;
    for (const QPolygonF &p : it.strokes)
        box |= p.boundingRect();
    for (const QPolygonF &p : it.guides)
        box |= p.boundingRect();
    if (!it.fill.isEmpty())
        box |= it.fill.boundingRect();
    if (it.kind == "dot") {
        const double r = it.draggable ? it.radius + 7 : it.radius;
        box |= QRectF(it.at.x() - r, it.at.y() - r, 2 * r, 2 * r);
        if (!it.text.isEmpty())
            box |= textBox(it.text, false, it.labelAt + it.labelShift, 16, it.anchor, true);
    } else if (!it.text.isEmpty()) {
        const bool plain = it.kind == "shape";
        box |= textBox(it.text, it.tex || it.mixed, it.kind == "part" ? it.labelAt : it.at, plain ? 16 : it.size, plain ? 0 : it.anchor, true);
    }
    return box;
}

void readSnap(const QJsonValue &snap, Drag &d)
{
    if (snap.isDouble()) {
        d.snapX = d.snapY = snap.toDouble();
    } else if (snap.isArray()) {
        d.snapX = snap.toArray().at(0).toDouble();
        d.snapY = snap.toArray().at(1).toDouble();
    } else if (snap.toString() == "grid") {
        d.snapX = d.snapY = 1;
    }
}

}

Object Object::parse(const QJsonObject &json, Names &names)
{
    Object o;
    o.type = json["type"].toString();
    o.id = json["id"].toString();
    o.color = json["color"].toString();
    o.fill = json["fill"].toString();
    o.width = json["strokeWidth"].toDouble(-1);
    o.opacity = json["opacity"].toDouble(-1);
    const QString style = json["style"].toString();
    o.dash = style == "dashed" || (style.isEmpty() && o.type == "slope") ? 1 : style == "dotted" ? 2 : 0;
    auto compile = [&](const char *key) { return Expr::compile(json[QLatin1String(key)], names); };
    o.visibleIf = compile("visibleIf");
    o.alpha = compile("alpha");
    o.x = compile("x");
    o.y = compile("y");
    o.x1 = compile("x1");
    o.y1 = compile("y1");
    o.x2 = compile("x2");
    o.y2 = compile("y2");
    o.r = compile("r");
    o.w = compile("w");
    o.h = compile("h");
    o.start = compile("start");
    o.end = compile("end");
    o.slope = compile("slope");
    o.rotate = compile("rotate");
    o.unit = compile("unit");
    o.expr = compile("expr");
    o.lower = compile("lower");
    o.from = compile("from");
    o.to = compile("to");
    o.where = compile("where");
    o.xExpr = compile("xExpr");
    o.yExpr = compile("yExpr");
    o.z = compile("z");
    o.z1 = compile("z1");
    o.z2 = compile("z2");
    o.ax = compile("ax");
    o.ay = compile("ay");
    o.az = compile("az");
    o.bx = compile("bx");
    o.by = compile("by");
    o.bz = compile("bz");
    o.nx = compile("nx");
    o.ny = compile("ny");
    o.nz = compile("nz");
    o.tx = compile("tx");
    o.ty = compile("ty");
    o.size = compile("size");
    o.draw = compile("draw");
    if (o.type == "tube") {
        o.piece = json["piece"].toString();
        o.shade = json[o.piece].toString();
        o.turnShade = json[o.piece == "strip" ? "stripTurn" : "turn"].toString();
        o.level = compile("level");
        o.mix = compile(o.piece == "strip" ? "stripMix" : "mix");
        o.bubbles = compile("bubbles");
        o.amount = compile("amount");
        o.settled = compile("settled");
        o.fumes = compile("fumes");
        o.ringed = compile("ringed");
        o.heat = compile("heat");
        o.falls = compile("falls");
        const QJsonObject into = json["to"].toObject();
        o.into = {into["x"].toDouble(), into["y"].toDouble()};
        o.intoSize = into["size"].toDouble();
    }
    if (o.type == "part") {
        auto at = [&](const char *key) {
            const QJsonArray p = json[QLatin1String(key)].toArray();
            return QPointF(p.at(0).toDouble(), p.at(1).toDouble());
        };
        o.part.kind = json["kind"].toString();
        o.part.from = at("from");
        o.part.to = at("to");
        o.part.to2 = at("to2");
        o.part.forked = json["to2"].isArray();
        o.part.emf = compile("emf");
        o.part.rin = compile("rin");
        o.part.inner = compile("inner");
        o.part.ohm = compile("ohm");
        o.part.closed = compile("closed");
        o.part.thrown = compile("thrown");
        o.part.open = compile("open");
        o.part.bind = json["bind"].toString();
        o.part.full = json["full"].toDouble();
        o.part.blind = json["blind"].toBool();
        o.part.circuit = json["circuit"].toInt(-1);
    }
    const bool space3 = o.type.endsWith('3');
    for (const QJsonValue &p : json["points"].toArray()) {
        auto at = [&](int i) { return Expr::compile(p.toArray().at(i), names); };
        if (space3)
            o.points3.push_back({at(0), at(1), at(2)});
        else
            o.points.emplace_back(at(0), at(1));
    }
    if (json["through"].isArray()) {
        const QJsonArray t = json["through"].toArray();
        o.x = Expr::compile(t.at(0), names);
        o.y = Expr::compile(t.at(1), names);
        o.z = Expr::compile(t.at(2), names);
    } else {
        o.through = json["through"].toString();
    }
    o.src = json["src"].toString();
    for (const QJsonValue &g : json["group"].toArray())
        o.group.append(g.toString());
    if (json.contains("label"))
        o.label = LiveText::compile(json["label"], names);
    if (json.contains("text"))
        o.text = LiveText::compile(json["text"], names);
    if (json.contains("alt"))
        o.text = LiveText::compile(json["alt"], names);
    if (json.contains("run"))
        o.label = LiveText::compile(json["run"], names);
    if (json.contains("rise"))
        o.text = LiveText::compile(json["rise"], names);
    o.tex = json["tex"].toBool();
    o.open = json["open"].toBool();
    o.arrow = json["arrow"].toBool();
    o.guides = json["guides"].toBool();
    o.fixed = json["fixed"].toBool();
    o.square = json["right"].toBool();
    o.flip = json["flip"].toBool();
    o.over = json["over"].toBool();
    o.pad = json["pad"].toDouble();
    o.offset = json["offset"].toDouble(14);
    const QJsonArray shift = json["labelOffset"].toArray();
    if (shift.size() == 2)
        o.labelOffset = {shift[0].toDouble(), shift[1].toDouble()};
    o.radius = json["r"].toDouble(o.type == "point3" ? 5 : 7);
    o.fontSize = json["fontSize"].toDouble(-1);
    const QJsonObject fit = json["fit"].toObject();
    o.fitWidth = fit["w"].toDouble();
    o.fitChars = fit["chars"].toDouble();
    const QString anchor = json["anchor"].toString();
    o.anchor = anchor == "middle" ? 1 : anchor == "end" ? 2 : 0;
    const QJsonArray t = json["tDomain"].toArray();
    if (t.size() == 2) {
        o.tFrom = t[0].toDouble();
        o.tTo = t[1].toDouble();
    }
    o.steps = json["tSteps"].toInt(240);
    if (json["draggable"].isObject()) {
        const QJsonObject d = json["draggable"].toObject();
        o.drag.on = true;
        o.drag.axis = d["axis"].toString(QStringLiteral("xy"));
        o.drag.bind = d["bind"].toString();
        o.drag.bindY = d[d.contains("bind2") ? "bind2" : "bindY"].toString();
        o.drag.along = d["along"].toObject()["ref"].toString();
        readSnap(d["snap"], o.drag);
    }
    return o;
}

bool Object::supported() const
{
    return !kindOf(type).isEmpty();
}

bool Object::named(const QStringList &ids) const
{
    const QString base = id.section('#', 0, 0);
    for (const QString &n : ids)
        if (n == base || group.contains(n))
            return true;
    return false;
}

Vec3 figureCentre(const std::vector<Object> &objects, const Scope &s, const Frame &f)
{
    Vec3 lo{qInf(), qInf(), qInf()}, hi{-qInf(), -qInf(), -qInf()};
    auto add = [&](const Vec3 &p) {
        if (!finite3(p))
            return;
        for (int k = 0; k < 3; k++) {
            lo[k] = std::min(lo[k], p[k]);
            hi[k] = std::max(hi[k], p[k]);
        }
    };
    for (const Object &o : objects) {
        if (o.type == "point3" || o.type == "plane3")
            add(vec3(o.x, o.y, o.z, s));
        if (o.type == "segment3") {
            add(vec3(o.x1, o.y1, o.z1, s));
            add(vec3(o.x2, o.y2, o.z2, s));
        }
        for (const auto &[x, y, z] : o.points3)
            add(vec3(x, y, z, s));
    }
    if (!finite3(lo))
        return {(f.xMin + f.xMax) / 2, (f.yMin + f.yMax) / 2, (f.zMin + f.zMax) / 2};
    return {(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2};
}

Item buildItem(const Object &o, const Context &c)
{
    Item it;
    it.kind = kindOf(o.type);
    if (it.kind.isEmpty())
        return it;
    it.color = paletteColor(o.color);
    it.dash = o.dash;
    it.visible = c.everything || !o.visibleIf.valid() || o.visibleIf.truthy(c.scope);
    if (o.alpha.valid()) {
        const double a = o.alpha.number(c.scope);
        it.opacity = std::isfinite(a) ? std::clamp(a, 0.0, 1.0) : 0;
        it.visible = it.visible && (c.everything || it.opacity >= 0.01);
    }
    if (c.frame.space3 && drawn(o, c.scope) <= 0)
        it.visible = false;
    if (!it.visible)
        return it;
    static const QHash<QString, void (*)(const Object &, const Context &, Item &)> builders = {
        {"curve", curve}, {"area", area}, {"line", line}, {"circle", circle}, {"polygon", polygon},
        {"rect", rect}, {"vector", vector}, {"arc", arc}, {"point", point}, {"label", label},
        {"atom", atom}, {"point3", point3}, {"segment3", segment3}, {"polygon3", polygon3},
        {"plane3", plane3}, {"label3", label3}, {"arc3", arc3}, {"angle", angle},
        {"dimension", dimension}, {"brace", brace}, {"callout", callout},
        {"slope", slope}, {"rise", rise}, {"highlight", highlight}, {"tube", tube},
        {"image", image}, {"part", part},
    };
    builders.value(o.type)(o, c, it);
    if (!it.visible) {
        Item hidden;
        hidden.kind = it.kind;
        return hidden;
    }
    if (!it.fillColor.isValid())
        it.fillColor = o.fill.isEmpty() ? it.color : paletteColor(o.fill);
    it.labelShift = o.labelOffset;
    static const QRegularExpression inlineMath(QStringLiteral("\\$[^$]+\\$"));
    static const QRegularExpression digit(QStringLiteral("[\\d²³]"));
    const bool named = (it.kind == "dot" || it.kind == "shape") && it.text.contains(digit);
    if (const QString tex = c.arabic && !it.tex && (named || it.kind == "text" || it.kind == "mark") && o.type != "atom" ? sceneTex(it.text) : QString(); !tex.isEmpty()) {
        it.tex = true;
        it.text = tex;
        it.size *= mathBesideInter;
    }
    it.mixed = !it.tex && (it.kind == "text" || it.kind == "mark") && it.text.contains(inlineMath);
    if (!it.tex && !it.mixed && it.kind != "image") {
        const QString shown = withMinus(c.arabic && o.type != "atom" ? arabicSceneText(it.text) : it.text);
        it.text = isolated(o.type == "label" ? wrapped(shown, it.size, c.frame.W - 2 * labelEdge) : shown);
    }
    it.box = bounds(it);
    return it;
}

QList<int> changedRoles(const Item &a, const Item &b)
{
    QList<int> roles;
    auto check = [&](bool differs, int role) {
        if (differs)
            roles.append(role);
    };
    check(a.kind != b.kind, KindRole);
    check(a.visible != b.visible, VisibleRole);
    check(a.opacity != b.opacity, OpacityRole);
    check(a.color != b.color, ColorRole);
    check(a.width != b.width, WidthRole);
    check(a.dash != b.dash, DashRole);
    check(a.strokes != b.strokes, StrokesRole);
    check(a.fill != b.fill, FillRole);
    check(a.fillOpacity != b.fillOpacity, FillOpacityRole);
    check(a.at != b.at, AtRole);
    check(a.radius != b.radius, RadiusRole);
    check(a.open != b.open, OpenRole);
    check(a.draggable != b.draggable, DraggableRole);
    check(a.guides != b.guides, GuidesRole);
    check(a.text != b.text, TextRole);
    check(a.tex != b.tex, TexRole);
    check(a.anchor != b.anchor, AnchorRole);
    check(a.size != b.size, SizeRole);
    check(a.layer != b.layer, LayerRole);
    check(a.fillColor != b.fillColor, FillColorRole);
    check(a.labelShift != b.labelShift, LabelShiftRole);
    check(a.labelAt != b.labelAt, LabelAtRole);
    check(a.parts != b.parts, PartsRole);
    check(a.source != b.source, SourceRole);
    check(a.box != b.box, BoxRole);
    check(a.pulse != b.pulse, PulseRole);
    check(a.mixed != b.mixed, MixedRole);
    check(a.part != b.part, PartRole);
    return roles;
}

}
