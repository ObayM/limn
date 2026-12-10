#include "scene.h"

#include "artex.h"

#include <QJsonDocument>
#include <QLineF>
#include <cmath>
#include <numeric>

using namespace limn;

namespace {

const double hitRadius = 26;
const double turnPerPixel = 0.5;

double snapRound(double v, double step)
{
    const int decimals = std::clamp(int(-std::floor(std::log10(step))) + 3, 0, 12);
    return QString::number(std::round(v / step) * step, 'f', decimals).toDouble();
}

double eased(const QString &ease, double t)
{
    if (ease == "linear")
        return t;
    if (ease == "easeIn")
        return t * t;
    if (ease == "easeOut")
        return 1 - (1 - t) * (1 - t);
    return t < 0.5 ? 2 * t * t : 1 - std::pow(-2 * t + 2, 2) / 2;
}

double cameraAngle(const Expr &e, const Scope &s, double fallback)
{
    const double v = e.number(s);
    return std::isfinite(v) ? v : fallback;
}

std::vector<double> worldDelta(const Frame &f, const Vec3 &at, const QString &axis, QPointF move)
{
    const QPointF origin = f.project(at);
    auto image = [&](QChar k) {
        Vec3 p = at;
        p[k.unicode() - u'x'] += 1;
        return f.project(p) - origin;
    };
    auto length2 = [](QPointF p) { return p.x() * p.x() + p.y() * p.y(); };
    const double scale2 = (length2(image('x')) + length2(image('y')) + length2(image('z'))) / 2;
    const QPointF a = image(axis[0]);
    if (axis.size() == 1) {
        if (length2(a) < 0.01 * scale2)
            return {};
        return {(move.x() * a.x() + move.y() * a.y()) / length2(a)};
    }
    const QPointF b = image(axis[1]);
    const double det = a.x() * b.y() - a.y() * b.x();
    if (std::abs(det) < 0.1 * scale2)
        return {};
    return {(move.x() * b.y() - move.y() * b.x()) / det, (a.x() * move.y() - a.y() * move.x()) / det};
}

void stack(std::vector<Item> &items)
{
    std::vector<int> order(items.size());
    std::iota(order.begin(), order.end(), 0);
    auto depth = [&](int i) { return std::isnan(items[i].depth) ? 0.0 : items[i].depth; };
    std::stable_sort(order.begin(), order.end(), [&](int a, int b) { return depth(a) < depth(b); });
    for (size_t rank = 0; rank < order.size(); rank++)
        items[order[rank]].layer = int(rank);
}

void fadeFarFaces(std::vector<Item> &items, const std::vector<Object> &objects)
{
    double nearest = -qInf(), farthest = qInf();
    for (size_t i = 0; i < items.size(); i++) {
        if (objects[i].type != "polygon3" || !items[i].visible)
            continue;
        nearest = std::max(nearest, items[i].depth);
        farthest = std::min(farthest, items[i].depth);
    }
    if (!(nearest > farthest))
        return;
    for (size_t i = 0; i < items.size(); i++)
        if (objects[i].type == "polygon3" && items[i].visible)
            items[i].opacity *= 0.4 + 0.6 * (items[i].depth - farthest) / (nearest - farthest);
}

Value fromVariant(const QVariant &v)
{
    if (v.typeId() == QMetaType::Bool)
        return Value::of(v.toBool());
    if (v.typeId() == QMetaType::QString)
        return {Value::Text, 0, v.toString()};
    return Value::of(v.toDouble());
}

}

LimnScene::LimnScene(QObject *parent)
    : QAbstractListModel(parent)
{
    tweenTimer.setInterval(16);
    tweenTimer.setTimerType(Qt::PreciseTimer);
    connect(&tweenTimer, &QTimer::timeout, this, &LimnScene::tick);
    clock.start();
}

int LimnScene::rowCount(const QModelIndex &parent) const
{
    return parent.isValid() ? 0 : int(items.size());
}

QVariant LimnScene::data(const QModelIndex &index, int role) const
{
    if (!index.isValid() || index.row() >= int(items.size()))
        return {};
    const Item &it = items[index.row()];
    switch (role) {
    case KindRole: return it.kind;
    case VisibleRole: return it.visible;
    case OpacityRole: return it.opacity;
    case ColorRole: return it.color;
    case WidthRole: return it.width;
    case DashRole: return it.dash;
    case StrokesRole: return QVariant::fromValue(it.strokes);
    case FillRole: return QVariant::fromValue(it.fill);
    case FillOpacityRole: return it.fillOpacity;
    case AtRole: return it.at;
    case RadiusRole: return it.radius;
    case OpenRole: return it.open;
    case DraggableRole: return it.draggable;
    case HaloRole: return it.halo;
    case GuidesRole: return QVariant::fromValue(it.guides);
    case TextRole: return it.text;
    case TexRole: return it.tex;
    case AnchorRole: return it.anchor;
    case SizeRole: return it.size;
    case LayerRole: return it.layer;
    case FillColorRole: return it.fillColor;
    case LabelShiftRole: return it.labelShift;
    case LabelAtRole: return it.labelAt;
    case PartsRole: return it.parts;
    }
    return {};
}

QHash<int, QByteArray> LimnScene::roleNames() const
{
    return {
        {KindRole, "kind"}, {VisibleRole, "shown"}, {OpacityRole, "alpha"}, {ColorRole, "ink"},
        {WidthRole, "lineWidth"}, {DashRole, "dash"}, {StrokesRole, "strokes"}, {FillRole, "fill"},
        {FillOpacityRole, "fillAlpha"}, {AtRole, "at"}, {RadiusRole, "radius"}, {OpenRole, "open"},
        {DraggableRole, "draggable"}, {HaloRole, "halo"}, {GuidesRole, "guides"}, {TextRole, "label"},
        {TexRole, "tex"}, {AnchorRole, "anchor"}, {SizeRole, "size"}, {LayerRole, "layer"},
        {FillColorRole, "fillInk"}, {LabelShiftRole, "labelShift"},
        {LabelAtRole, "labelAt"}, {PartsRole, "parts"},
    };
}

void LimnScene::setJson(const QString &json)
{
    if (json == source)
        return;
    source = json;
    load();
}

void LimnScene::setNotation(const QString &notation)
{
    if (notation == mathNotation)
        return;
    mathNotation = notation;
    if (!source.isEmpty())
        load();
    emit notationChanged();
}

QString LimnScene::sceneText(const QString &text) const
{
    return mathNotation == u"ar" ? limn::arabicSceneText(text) : text;
}

void LimnScene::setWidth(qreal width)
{
    if (width <= 0 || qFuzzyCompare(width, w))
        return;
    const bool first = w <= 0;
    w = width;
    h = heightFor(width);
    rebuildFrame();
    if (!first || objects.empty()) {
        refresh(false);
        return;
    }
    beginInsertRows({}, 0, int(objects.size()) - 1);
    items.resize(objects.size());
    refresh(true);
    endInsertRows();
}

QVariant LimnScene::grid() const
{
    return QVariant::fromValue(frameAxes.grid);
}

QVariant LimnScene::axes() const
{
    return QVariant::fromValue(frameAxes.lines);
}

QVariant LimnScene::heads() const
{
    return QVariant::fromValue(frameAxes.heads);
}

QVariantList LimnScene::ticks() const
{
    QVariantList out;
    for (const Tick &t : frameAxes.ticks)
        out.append(QVariantMap{{"x", t.at.x()}, {"y", t.at.y()}, {"text", sceneText(t.text)}, {"anchor", t.anchor}, {"title", t.title}});
    return out;
}

void LimnScene::load()
{
    beginResetModel();
    names = {};
    scope.clear();
    state.clear();
    defs.clear();
    objects.clear();
    items.clear();
    tweens.clear();
    tweenTimer.stop();
    controlList.clear();
    controlJson = {};
    skippedTypes.clear();
    problem.clear();
    readoutObject = -1;
    grabbedIndex = -1;
    turning = false;
    cameraAz = Expr(55.0);
    cameraEl = Expr(26.0);
    turnAz.clear();
    turnEl.clear();

    QJsonParseError parseError;
    const QJsonObject root = QJsonDocument::fromJson(source.toUtf8(), &parseError).object();
    const QJsonObject space = root["space"].toObject();
    spaceType = space["type"].toString();
    if (parseError.error != QJsonParseError::NoError)
        problem = parseError.errorString();
    else if (spaceType != "plane" && spaceType != "numberline" && spaceType != "space3")
        problem = QStringLiteral("unsupported space \"%1\"").arg(spaceType);
    if (!problem.isEmpty()) {
        endResetModel();
        emit loaded();
        emit frameChanged();
        return;
    }

    const QJsonObject vars = root["state"].toObject();
    for (auto it = vars.begin(); it != vars.end(); ++it) {
        const QJsonObject def = it.value().toObject();
        StateVar v;
        v.name = it.key();
        v.slot = names.slot(it.key());
        v.boolean = def["type"].toString() == "boolean";
        v.min = def["min"].toDouble(-qInf());
        v.max = def["max"].toDouble(qInf());
        v.step = def["step"].toDouble(0);
        const QJsonValue init = def["init"];
        v.init = init.isBool() ? Value::of(init.toBool()) : init.isString() ? Value{Value::Text, 0, init.toString()} : Value::of(init.toDouble());
        state.push_back(v);
    }
    xSlot = names.slot("x");
    tSlot = names.slot("t");
    const QJsonObject defJson = root["defs"].toObject();
    for (auto it = defJson.begin(); it != defJson.end(); ++it) {
        const int slot = names.slot(it.key());
        defs.emplace_back(slot, Expr::compile(it.value(), names));
    }
    const QJsonArray camera = space["camera"].toArray();
    if (camera.size() == 2) {
        cameraAz = Expr::compile(camera[0], names);
        cameraEl = Expr::compile(camera[1], names);
        auto bound = [&](const QJsonValue &v) {
            const QJsonObject e = v.toObject();
            const StateVar *s = e["k"].toString() == "id" ? stateVar(e["name"].toString()) : nullptr;
            return s && !s->boolean ? s->name : QString();
        };
        turnAz = bound(camera[0]);
        turnEl = bound(camera[1]);
    }

    const QJsonArray xd = space["xDomain"].toArray(), yd = space["yDomain"].toArray(), zd = space["zDomain"].toArray();
    xMin = xd.at(0).toDouble(-5);
    xMax = xd.at(1).toDouble(5);
    yMin = yd.at(0).toDouble(-5);
    yMax = yd.at(1).toDouble(5);
    zMin = zd.at(0).toDouble(-5);
    zMax = zd.at(1).toDouble(5);
    showGrid = space["grid"].toBool();
    showAxes = space["axes"].toBool(true);
    equalAspect = space["aspect"].toString() == "equal";
    altText = space["alt"].toString();
    auto title = [](const QJsonObject &t) {
        const QString unit = t["unit"].toString();
        return t["name"].toString() + (unit.isEmpty() ? QString() : QStringLiteral(" (%1)").arg(unit));
    };
    xTitle = title(space["xAxis"].toObject());
    yTitle = title(space["yAxis"].toObject());

    for (const QJsonValue &o : root["objects"].toArray()) {
        objects.push_back(Object::parse(o.toObject(), names));
        const Object &added = objects.back();
        if (!added.supported() && !skippedTypes.contains(added.type))
            skippedTypes.append(added.type);
        if (readoutObject < 0 && (added.type == "point" || added.type == "point3") && added.drag.on && !added.label.isEmpty())
            readoutObject = int(objects.size()) - 1;
        if (added.type == "slope" && !added.text.isEmpty()) {
            Object rise = added;
            rise.type = QStringLiteral("rise");
            objects.push_back(std::move(rise));
        }
    }
    for (size_t i = 0; readoutObject < 0 && i < objects.size(); i++)
        if (objects[i].type == "label3" && objects[i].fixed)
            readoutObject = int(i);
    parseControls(root["controls"].toArray());

    scope.assign(names.count(), Value::of(std::nan("")));
    for (const StateVar &v : state)
        scope[v.slot] = v.init;
    for (const StateVar &v : state)
        if (!v.boolean && v.init.kind == Value::Number)
            assign(v.name, v.init);
    recomputeDefs();
    if (w > 0) {
        h = heightFor(w);
        items.resize(objects.size());
        rebuildFrame();
        refresh(true);
    }
    endResetModel();
    emit loaded();
}

void LimnScene::parseControls(const QJsonArray &controls)
{
    controlJson = controls;
    for (int i = 0; i < controls.size(); i++) {
        const QJsonObject c = controls[i].toObject();
        const QString as = c["as"].toString();
        const QString bind = c["bind"].toString();
        const StateVar *v = stateVar(bind);
        QVariantMap m{{"as", as}, {"bind", bind}, {"label", sceneText(c["label"].toString(bind))}, {"index", i}};
        const double declaredStep = v && v->step > 0 ? v->step : 0;
        if (as == "slider") {
            const double min = c["min"].toDouble(v && std::isfinite(v->min) ? v->min : 0);
            const double max = c["max"].toDouble(v && std::isfinite(v->max) ? v->max : 100);
            const double fallback = max > min ? (max - min) / 100 : 1;
            m.insert({{"min", min}, {"max", max}, {"step", c["step"].toDouble(declaredStep > 0 ? declaredStep : fallback)}});
        } else if (as == "stepper") {
            m.insert({{"step", c["step"].toDouble(declaredStep > 0 ? declaredStep : 1)}});
        } else if (as != "toggle" && as != "button") {
            if (!skippedTypes.contains(as))
                skippedTypes.append(as);
            continue;
        }
        controlList.append(m);
    }
}

void LimnScene::rebuildFrame()
{
    if (spaceType == "space3")
        frame = Frame::space(w, h, {xMin, yMin, zMin}, {xMax, yMax, zMax}, cameraAngle(cameraAz, scope, 55), cameraAngle(cameraEl, scope, 26));
    else
        frame = spaceType == "numberline" ? Frame::line(w, h, xMin, xMax)
                                          : Frame::plane(w, h, xMin, xMax, yMin, yMax, equalAspect, showGrid);
    frameAxes = drawAxes(frame, showGrid, showAxes, xTitle, yTitle);
    emit frameChanged();
}

QHash<QString, QPointF> LimnScene::pointPositions() const
{
    QHash<QString, QPointF> out;
    for (const Object &o : objects)
        if (o.type == "point" && !o.id.isEmpty())
            out.insert(o.id, {o.x.number(scope), o.y.number(scope)});
    return out;
}

void LimnScene::refresh(bool all)
{
    if (items.size() != objects.size())
        return;
    if (!problem.isEmpty())
        return;
    if (frame.space3 && (cameraAngle(cameraAz, scope, 55) != frame.azimuth || cameraAngle(cameraEl, scope, 26) != frame.elevation))
        rebuildFrame();
    const QHash<QString, QPointF> points = pointPositions();
    const QPointF centre = frame.space3 ? frame.project(figureCentre(objects, scope, frame)) : QPointF();
    const Context context{frame, scope, points, xSlot, tSlot, readoutObject >= 0 ? &objects[readoutObject] : nullptr, centre, showAxes, mathNotation == u"ar"};
    std::vector<Item> next;
    next.reserve(objects.size());
    for (const Object &o : objects)
        next.push_back(buildItem(o, context));
    if (frame.space3) {
        stack(next);
        fadeFarFaces(next, objects);
    }
    for (size_t i = 0; i < objects.size(); i++) {
        if (all) {
            items[i] = std::move(next[i]);
            continue;
        }
        const QList<int> roles = changedRoles(items[i], next[i]);
        if (roles.isEmpty())
            continue;
        items[i] = std::move(next[i]);
        emit dataChanged(index(int(i)), index(int(i)), roles);
    }
    readoutText.clear();
    if (readoutObject >= 0) {
        const Object &o = objects[readoutObject];
        readoutText = isolated(withMinus(sceneText((o.label.isEmpty() ? o.text : o.label).eval(scope))));
    }
    rev++;
    emit valuesChanged();
}

const LimnScene::StateVar *LimnScene::stateVar(const QString &name) const
{
    for (const StateVar &v : state)
        if (v.name == name)
            return &v;
    return nullptr;
}

bool LimnScene::assign(const QString &name, const Value &value)
{
    const StateVar *v = stateVar(name);
    if (!v)
        return false;
    Value next = value;
    if (!v->boolean && next.kind == Value::Number) {
        next.number = std::clamp(next.number, v->min, v->max);
        if (std::isfinite(next.number))
            next.number = QString::number(next.number, 'g', 12).toDouble();
    }
    Value &current = scope[v->slot];
    const bool same = current.kind == next.kind && current.text == next.text
        && (current.number == next.number || (std::isnan(current.number) && std::isnan(next.number)));
    current = next;
    return !same;
}

void LimnScene::recomputeDefs()
{
    for (const auto &[slot, expr] : defs)
        scope[slot] = expr.eval(scope);
}

qreal LimnScene::heightFor(qreal width) const
{
    if (spaceType == "numberline")
        return 112;
    if (spaceType == "space3")
        return std::clamp(std::round(width * 0.55), 240.0, 360.0);
    if (equalAspect)
        return std::clamp(std::round(width * (yMax - yMin) / (xMax - xMin)), 220.0, 460.0);
    return std::clamp(std::round(width * 0.42), 200.0, 330.0);
}

QVariant LimnScene::value(const QString &name) const
{
    const int slot = names.find(name);
    if (slot < 0 || slot >= int(scope.size()))
        return {};
    const Value &v = scope[slot];
    if (v.kind == Value::Boolean)
        return v.number != 0;
    if (v.kind == Value::Text)
        return v.text;
    return v.number;
}

QString LimnScene::format(double number) const
{
    return withMinus(shortNum(number));
}

void LimnScene::set(const QString &name, const QVariant &value)
{
    tweens.remove(name);
    if (!assign(name, fromVariant(value)))
        return;
    recomputeDefs();
    refresh(false);
}

QVariantMap LimnScene::values() const
{
    QVariantMap out;
    for (const StateVar &v : state)
        out.insert(v.name, value(v.name));
    return out;
}

void LimnScene::restore(const QVariantMap &saved)
{
    for (auto it = saved.begin(); it != saved.end(); ++it)
        assign(it.key(), fromVariant(it.value()));
    recomputeDefs();
    refresh(false);
}

int LimnScene::hit(qreal x, qreal y) const
{
    int best = -1;
    double nearest = hitRadius;
    for (size_t i = 0; i < items.size(); i++) {
        const Item &it = items[i];
        if (!it.visible || !it.draggable)
            continue;
        const double d = QLineF(it.at, {x, y}).length();
        if (d <= nearest) {
            nearest = d;
            best = int(i);
        }
    }
    return best;
}

bool LimnScene::grab(qreal x, qreal y)
{
    pointer = {x, y};
    const int i = hit(x, y);
    if (i < 0) {
        turning = turnable();
        return turning;
    }
    grabbedIndex = i;
    grabOffset = QPointF(x, y) - items[i].at;
    const Object &o = objects[i];
    grabAt = {o.x.number(scope), o.y.number(scope), o.z.number(scope)};
    grabStart[0] = value(o.drag.bind).toDouble();
    grabStart[1] = value(o.drag.bindY).toDouble();
    emit grabbedChanged();
    return true;
}

void LimnScene::turn(QPointF to)
{
    const QPointF move = to - pointer;
    pointer = to;
    bool moved = false;
    if (!turnAz.isEmpty()) {
        tweens.remove(turnAz);
        moved |= assign(turnAz, Value::of(value(turnAz).toDouble() - move.x() * turnPerPixel));
    }
    if (!turnEl.isEmpty()) {
        tweens.remove(turnEl);
        moved |= assign(turnEl, Value::of(std::clamp(value(turnEl).toDouble() + move.y() * turnPerPixel, -90.0, 90.0)));
    }
    if (!moved)
        return;
    recomputeDefs();
    refresh(false);
}

void LimnScene::drag3(QPointF to)
{
    const Drag &d = objects[grabbedIndex].drag;
    const std::vector<double> delta = worldDelta(frame, grabAt, d.axis, to - pointer);
    const QString binds[] = {d.bind, d.bindY};
    const double snaps[] = {d.snapX, d.snapY};
    bool moved = false;
    for (size_t k = 0; k < delta.size(); k++) {
        if (binds[k].isEmpty())
            continue;
        tweens.remove(binds[k]);
        const double v = grabStart[k] + delta[k];
        moved |= assign(binds[k], Value::of(snaps[k] > 0 ? snapRound(v, snaps[k]) : v));
    }
    if (!moved)
        return;
    recomputeDefs();
    refresh(false);
}

void LimnScene::drag(qreal x, qreal y)
{
    if (turning) {
        turn({x, y});
        return;
    }
    if (grabbedIndex < 0)
        return;
    if (frame.space3) {
        drag3({x, y});
        return;
    }
    const Drag &d = objects[grabbedIndex].drag;
    const QPointF p = QPointF(x, y) - grabOffset;
    double dataX = frame.fromX(p.x()), dataY = frame.fromY(p.y());
    tweens.remove(d.bind);
    tweens.remove(d.bindY);
    bool moved = false;
    if (!d.along.isEmpty()) {
        for (const Object &ref : objects) {
            if (ref.id != d.along)
                continue;
            if (ref.type == "circle") {
                moved = assign(d.bind, Value::of(std::atan2(dataY - ref.y.number(scope), dataX - ref.x.number(scope))));
            } else if (ref.type == "line" && ref.x1.valid() && ref.x2.valid()) {
                const double x1 = ref.x1.number(scope), y1 = ref.y1.number(scope);
                const double dx = ref.x2.number(scope) - x1, dy = ref.y2.number(scope) - y1;
                const double len2 = dx * dx + dy * dy;
                const double t = len2 == 0 ? 0 : ((dataX - x1) * dx + (dataY - y1) * dy) / len2;
                moved = assign(d.bind, Value::of(std::clamp(t, 0.0, 1.0)));
            }
            break;
        }
    } else {
        if (d.snapX > 0)
            dataX = snapRound(dataX, d.snapX);
        if (d.snapY > 0)
            dataY = snapRound(dataY, d.snapY);
        if (d.axis == "x" || d.axis == "xy")
            moved |= assign(d.bind, Value::of(dataX));
        if (d.axis == "y")
            moved |= assign(d.bind, Value::of(dataY));
        if (d.axis == "xy" && !d.bindY.isEmpty())
            moved |= assign(d.bindY, Value::of(dataY));
    }
    if (!moved)
        return;
    recomputeDefs();
    refresh(false);
}

void LimnScene::release()
{
    turning = false;
    if (grabbedIndex < 0)
        return;
    grabbedIndex = -1;
    emit grabbedChanged();
}

void LimnScene::press(int control)
{
    const QJsonObject c = controlJson.at(control).toObject();
    const QJsonObject sets = c["set"].toObject();
    for (auto it = sets.begin(); it != sets.end(); ++it) {
        tweens.remove(it.key());
        assign(it.key(), it.value().isBool() ? Value::of(it.value().toBool()) : Value::of(it.value().toDouble()));
    }
    const QJsonObject steps = c["step"].toObject();
    for (auto it = steps.begin(); it != steps.end(); ++it)
        assign(it.key(), Value::of(value(it.key()).toDouble() + it.value().toDouble()));
    if (c.contains("toggle"))
        assign(c["toggle"].toString(), Value::of(!value(c["toggle"].toString()).toBool()));
    const QJsonObject targets = c["animate"].toObject();
    for (auto it = targets.begin(); it != targets.end(); ++it)
        tweens.insert(it.key(), {value(it.key()).toDouble(), it.value().toDouble(), clock.elapsed(), c["duration"].toDouble(600), c["ease"].toString("easeInOut")});
    if (!tweens.isEmpty())
        tweenTimer.start();
    recomputeDefs();
    refresh(false);
}

void LimnScene::tick()
{
    const qint64 now = clock.elapsed();
    for (auto it = tweens.begin(); it != tweens.end();) {
        const Tween &t = it.value();
        const double p = t.duration <= 0 ? 1 : std::min(1.0, (now - t.start) / t.duration);
        assign(it.key(), Value::of(t.from + (t.to - t.from) * eased(t.ease, p)));
        it = p >= 1 ? tweens.erase(it) : std::next(it);
    }
    if (tweens.isEmpty())
        tweenTimer.stop();
    recomputeDefs();
    refresh(false);
}
