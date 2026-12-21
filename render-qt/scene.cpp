#include "scene.h"

#include "artex.h"
#include "palette.h"

#include <QJsonDocument>
#include <QLineF>
#include <cmath>
#include <numeric>

using namespace limn;

namespace {

const QColor faceText("#111111");
const double hitRadius = 26;
const double turnPerPixel = 0.5;
const double focusDim = 0.34;
const double fitPad = 10;
const double dimMs = 300;
const double pulseMs = 900;
const int pulses = 2;
const double pulseGrowth = 0.12;
const double ringPad = 8;
const QString stepKey = QStringLiteral("#step");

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

void inkLabelsOnFaces(std::vector<Item> &items, const std::vector<Object> &objects)
{
    for (size_t i = 0; i < items.size(); i++) {
        if (objects[i].type != "label" || !objects[i].color.isEmpty() || !items[i].visible)
            continue;
        const QPointF middle = items[i].box.center();
        for (size_t j = 0; j < i; j++)
            if (items[j].visible && items[j].fillOpacity == 1 && items[j].fillColor.lightnessF() > 0.5 && objects[j].type != "vector"
                && items[j].fill.containsPoint(middle, Qt::OddEvenFill)) {
                items[i].color = faceText;
                break;
            }
    }
}

QStringList idList(const QJsonValue &v)
{
    QStringList out;
    for (const QJsonValue &id : v.toArray())
        out.append(id.toString());
    return out;
}

Value fromJson(const QJsonValue &v)
{
    return v.isBool() ? Value::of(v.toBool()) : Value::of(v.toDouble());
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
    case SourceRole: return it.source;
    case BoxRole: return it.box;
    case PulseRole: return it.pulse;
    case MixedRole: return it.mixed;
    case PartRole: return it.part;
    }
    return {};
}

QHash<int, QByteArray> LimnScene::roleNames() const
{
    return {
        {KindRole, "kind"}, {VisibleRole, "shown"}, {OpacityRole, "alpha"}, {ColorRole, "ink"},
        {WidthRole, "lineWidth"}, {DashRole, "dash"}, {StrokesRole, "strokes"}, {FillRole, "fill"},
        {FillOpacityRole, "fillAlpha"}, {AtRole, "at"}, {RadiusRole, "radius"}, {OpenRole, "open"},
        {DraggableRole, "draggable"}, {GuidesRole, "guides"}, {TextRole, "label"},
        {TexRole, "tex"}, {AnchorRole, "anchor"}, {SizeRole, "size"}, {LayerRole, "layer"},
        {FillColorRole, "fillInk"}, {LabelShiftRole, "labelShift"},
        {LabelAtRole, "labelAt"}, {PartsRole, "parts"}, {SourceRole, "source"},
        {BoxRole, "box"}, {PulseRole, "pulse"}, {MixedRole, "mixed"}, {PartRole, "part"},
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
    fitContent();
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
    circuit = {};
    items.clear();
    tweens.clear();
    tweenTimer.stop();
    timeline.clear();
    spotlights.clear();
    stepIndex = 0;
    surroundIds.clear();
    ringList.clear();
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
    else if (spaceType != "plane" && spaceType != "numberline" && spaceType != "space3" && spaceType != "circuit")
        problem = QStringLiteral("unsupported space \"%1\"").arg(spaceType);
    if (!problem.isEmpty()) {
        endResetModel();
        emit loaded();
        emit frameChanged();
        emit stepChanged();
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
        v.kept = def["keep"].toBool() || def.contains("clock");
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
    authored = QRectF(QPointF(xMin, yMin), QPointF(xMax, yMax));
    showGrid = space["grid"].toBool();
    chart = space["chart"].toBool();
    showAxes = space["axes"].toBool(true);
    equalAspect = space["aspect"].toString() == "equal";
    altText = space["alt"].toString();
    auto title = [](const QJsonObject &t) {
        const QString unit = t["unit"].toString();
        return t["name"].toString() + (unit.isEmpty() ? QString() : QStringLiteral(" (%1)").arg(unit));
    };
    xTitle = title(space["xAxis"].toObject());
    yTitle = title(space["yAxis"].toObject());
    xTicks.clear();
    for (const QJsonValue &t : space["xTicks"].toArray())
        xTicks.push_back({t["x"].toDouble(), t["label"].toString()});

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
    circuit.load(objects, space, names);
    for (size_t i = 0; readoutObject < 0 && i < objects.size(); i++)
        if (objects[i].type == "label3" && objects[i].fixed)
            readoutObject = int(i);
    parseControls(root["controls"].toArray());
    parseTimeline(root["timeline"].toArray());

    scope.assign(names.count(), Value::of(std::nan("")));
    for (const StateVar &v : state)
        scope[v.slot] = v.init;
    for (const StateVar &v : state)
        if (!v.boolean && v.init.kind == Value::Number)
            assign(v.name, v.init);
    spotlights.assign(objects.size(), {});
    if (!timeline.empty()) {
        setMany(foldTo(0));
        attend(timeline.front());
    }
    measureCircuit();
    recomputeDefs();
    if (w > 0) {
        fitContent();
        h = heightFor(w);
        items.resize(objects.size());
        rebuildFrame();
        refresh(true);
    }
    endResetModel();
    emit loaded();
    emit stepChanged();
}

void LimnScene::parseTimeline(const QJsonArray &steps)
{
    for (const QJsonValue &v : steps) {
        const QJsonObject s = v.toObject();
        Step step;
        step.narrate = s["narrate"].toString();
        step.hint = s["hint"].toString();
        step.ease = s["ease"].toString(QStringLiteral("easeInOut"));
        step.duration = s["duration"].toDouble(600);
        step.set = s["set"].toObject();
        step.animate = s["animate"].toObject();
        step.wait = Expr::compile(s["wait"], names);
        step.indicate = idList(s["indicate"]);
        step.focus = idList(s["focus"]);
        step.surround = idList(s["surround"]);
        timeline.push_back(step);
    }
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
                                          : Frame::plane(w, h, xMin, xMax, yMin, yMax, equalAspect, showGrid, xTicks, chart, !xTitle.isEmpty(), !yTitle.isEmpty());
    frameAxes = drawAxes(frame, showGrid, showAxes, xTitle, yTitle);
    emit frameChanged();
}

void LimnScene::fitContent()
{
    const bool diagram = spaceType == "plane" && !showAxes && !showGrid && !chart && xTicks.empty();
    const bool held = std::any_of(objects.begin(), objects.end(), [](const Object &o) { return o.drag.on; });
    if (!diagram || held || objects.empty())
        return;
    const Scope live = scope;
    std::vector<Scope> looks = {live};
    for (int i = 0; i < steps(); i++) {
        Scope look = live;
        const QHash<QString, Value> folded = foldTo(i);
        for (auto it = folded.begin(); it != folded.end(); ++it)
            if (const StateVar *v = stateVar(it.key()))
                look[v->slot] = it.value();
        looks.push_back(look);
    }
    for (const StateVar &v : state) {
        if (v.boolean || !std::isfinite(v.min) || !std::isfinite(v.max))
            continue;
        for (double edge : {v.min, v.max}) {
            Scope look = live;
            look[v.slot] = Value::of(edge);
            looks.push_back(look);
        }
    }
    xMin = authored.left();
    xMax = authored.right();
    yMin = authored.top();
    yMax = authored.bottom();
    for (int pass = 0; pass < 3; pass++) {
        const Frame f = Frame::plane(w, heightFor(w), xMin, xMax, yMin, yMax, equalAspect, false);
        QRectF box;
        for (const Scope &look : looks) {
            scope = look;
            recomputeDefs();
            const QHash<QString, QPointF> points = pointPositions();
            const Context context{f, scope, points, xSlot, tSlot, nullptr, {}, false, mathNotation == u"ar", true};
            for (const Object &o : objects)
                box |= buildItem(o, context).box;
        }
        scope = live;
        if (box.isEmpty())
            break;
        box.adjust(-fitPad, -fitPad, fitPad, fitPad);
        const QRectF found = QRectF(QPointF(f.fromX(box.left()), f.fromY(box.bottom())), QPointF(f.fromX(box.right()), f.fromY(box.top()))) & authored;
        if (found.width() <= 0 || found.height() <= 0)
            break;
        xMin = found.left();
        xMax = found.right();
        yMin = found.top();
        yMax = found.bottom();
    }
    recomputeDefs();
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
    const Context context{frame, scope, points, xSlot, tSlot, readoutObject >= 0 ? &objects[readoutObject] : nullptr, centre, showAxes, mathNotation == u"ar", false, &circuit};
    std::vector<Item> next;
    next.reserve(objects.size());
    for (const Object &o : objects)
        next.push_back(buildItem(o, context));
    if (frame.space3) {
        stack(next);
        fadeFarFaces(next, objects);
    } else {
        inkLabelsOnFaces(next, objects);
    }
    spotlight(next);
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
    surround();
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
    circuit.solve(scope);
}

void LimnScene::measureCircuit()
{
    if (circuit.empty())
        return;
    Scope init(names.count(), Value::of(std::nan("")));
    for (const StateVar &v : state)
        init[v.slot] = v.init;
    std::vector<Scope> reach = {init};
    for (const bool high : {true, false}) {
        Scope pushed = init;
        for (const StateVar &v : state)
            if (!v.boolean && v.init.kind == Value::Number && std::isfinite(high ? v.max : v.min))
                pushed[v.slot] = Value::of(high ? v.max : v.min);
        reach.push_back(pushed);
    }
    const size_t bases = reach.size();
    for (const StateVar &v : state)
        if (v.boolean)
            for (size_t i = 0; i < bases; i++) {
                Scope flipped = reach[i];
                flipped[v.slot] = Value::of(!flipped[v.slot].truthy());
                reach.push_back(flipped);
            }
    circuit.measure(reach);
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
    if (!timeline.empty())
        out.insert(stepKey, stepIndex);
    return out;
}

void LimnScene::restore(const QVariantMap &saved)
{
    if (saved.contains(stepKey) && !timeline.empty()) {
        stepIndex = std::clamp(saved[stepKey].toInt(), 0, steps() - 1);
        attend(timeline[stepIndex]);
        emit stepChanged();
    }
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
    if (objects[i].type == u"part") {
        set(objects[i].part.bind, !value(objects[i].part.bind).toBool());
        return true;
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
    if (tweens.isEmpty() && !spotlightMoving(now))
        tweenTimer.stop();
    recomputeDefs();
    refresh(false);
}

QString LimnScene::narration() const
{
    return timeline.empty() ? QString() : timeline[stepIndex].narrate;
}

QString LimnScene::hint() const
{
    return timeline.empty() ? QString() : timeline[stepIndex].hint;
}

bool LimnScene::waiting() const
{
    if (stepIndex >= steps() - 1)
        return false;
    const Expr &wait = timeline[stepIndex].wait;
    return wait.valid() && !wait.truthy(scope);
}

void LimnScene::setMotion(bool motion)
{
    if (motion == moving)
        return;
    moving = motion;
    emit motionChanged();
}

void LimnScene::setLight(bool light)
{
    if (light == lit)
        return;
    lit = light;
    setLightPalette(light);
    refresh(false);
    emit lightChanged();
}

void LimnScene::setImageFolder(const QUrl &folder)
{
    if (folder == imageBase)
        return;
    imageBase = folder;
    emit imagesChanged();
}

void LimnScene::setNetwork(bool allowed)
{
    if (allowed == networkImages)
        return;
    networkImages = allowed;
    emit imagesChanged();
}

bool LimnScene::pictured() const
{
    return std::any_of(objects.begin(), objects.end(), [](const limn::Object &o) { return o.type == u"image"; });
}

QPointF LimnScene::toScene(qreal x, qreal y) const
{
    return {frame.fromX(x), frame.fromY(y)};
}

QPointF LimnScene::toPixel(qreal x, qreal y) const
{
    return {frame.toX(x), frame.toY(y)};
}

QUrl LimnScene::imageUrl(const QString &src) const
{
    if (src.startsWith(QStringLiteral("data:image/"), Qt::CaseInsensitive))
        return QUrl(src);
    auto remote = [](const QUrl &url) { return url.scheme() == u"http" || url.scheme() == u"https"; };
    if (!src.startsWith('/')) {
        const QUrl url(src);
        return remote(url) && networkImages ? url : QUrl();
    }
    if (imageBase.isEmpty())
        return {};
    QUrl folder = imageBase;
    if (!folder.path().endsWith('/'))
        folder.setPath(folder.path() + '/');
    QUrl relative;
    relative.setPath(src.mid(1));
    const QUrl url = folder.resolved(relative);
    const bool inside = url.scheme() == folder.scheme() && url.host() == folder.host() && url.path().startsWith(folder.path());
    return inside && (!remote(url) || networkImages) ? url : QUrl();
}

void LimnScene::go(int target)
{
    if (timeline.empty())
        return;
    const int next = std::clamp(target, 0, steps() - 1);
    playTo(stepIndex, next);
    stepIndex = next;
    recomputeDefs();
    refresh(false);
    emit stepChanged();
}

QHash<QString, Value> LimnScene::foldTo(int step) const
{
    QHash<QString, Value> out;
    for (const StateVar &v : state)
        if (v.boolean || (v.init.kind == Value::Number && !v.kept))
            out.insert(v.name, v.init);
    for (int i = 0; i <= step && i < steps(); i++)
        for (const QJsonObject &values : {timeline[i].set, timeline[i].animate})
            for (auto it = values.begin(); it != values.end(); ++it)
                out.insert(it.key(), fromJson(it.value()));
    return out;
}

void LimnScene::setMany(const QHash<QString, Value> &values)
{
    for (auto it = values.begin(); it != values.end(); ++it) {
        tweens.remove(it.key());
        assign(it.key(), it.value());
    }
}

void LimnScene::animate(const QHash<QString, double> &targets, double duration, const QString &ease)
{
    const qint64 now = clock.elapsed();
    for (auto it = targets.begin(); it != targets.end(); ++it) {
        const StateVar *v = stateVar(it.key());
        if (!moving || !v) {
            tweens.remove(it.key());
            assign(it.key(), Value::of(it.value()));
            continue;
        }
        const Value &current = scope[v->slot];
        tweens.insert(it.key(), {current.kind == Value::Number ? current.number : 0, it.value(), now, duration, ease});
    }
    if (!tweens.isEmpty())
        tweenTimer.start();
}

void LimnScene::playTo(int from, int next)
{
    const QHash<QString, Value> target = foldTo(next);
    if (std::abs(next - from) != 1) {
        setMany(target);
    } else {
        const Step &by = timeline[next > from ? next : from];
        QHash<QString, Value> flips;
        QHash<QString, double> numbers;
        for (auto it = target.begin(); it != target.end(); ++it) {
            if (it.value().kind == Value::Number)
                numbers.insert(it.key(), it.value().number);
            else
                flips.insert(it.key(), it.value());
        }
        setMany(flips);
        animate(numbers, by.duration, by.ease);
    }
    attend(timeline[next]);
}

void LimnScene::attend(const Step &step)
{
    const qint64 now = clock.elapsed();
    spotlights.resize(objects.size());
    for (size_t i = 0; i < objects.size(); i++) {
        Spotlight &s = spotlights[i];
        const bool lit = objects[i].named(step.indicate);
        const double dim = !lit && !step.focus.isEmpty() && !objects[i].named(step.focus) ? focusDim : 1;
        if (lit && !s.lit)
            s.litAt = now;
        s.lit = lit;
        if (dim != s.dimTo) {
            s.dimFrom = shade(s, now);
            s.dimTo = dim;
            s.dimAt = now;
        }
    }
    surroundIds = step.surround;
    if (moving && spotlightMoving(now))
        tweenTimer.start();
}

double LimnScene::shade(const Spotlight &s, qint64 now) const
{
    const double p = (now - s.dimAt) / dimMs;
    if (!moving || p >= 1)
        return s.dimTo;
    return s.dimFrom + (s.dimTo - s.dimFrom) * eased(QStringLiteral("easeInOut"), p);
}

double LimnScene::pulse(const Spotlight &s, qint64 now) const
{
    const double t = (now - s.litAt) / pulseMs;
    if (!moving || !s.lit || t >= pulses)
        return 1;
    const double phase = 2 * (t - std::floor(t));
    const double grow = eased(QStringLiteral("easeOut"), phase < 1 ? phase : phase - 1);
    return 1 + pulseGrowth * (phase < 1 ? grow : 1 - grow);
}

bool LimnScene::spotlightMoving(qint64 now) const
{
    if (!moving)
        return false;
    for (const Spotlight &s : spotlights)
        if ((s.lit && now - s.litAt < pulseMs * pulses) || (s.dimFrom != s.dimTo && now - s.dimAt < dimMs))
            return true;
    return false;
}

void LimnScene::spotlight(std::vector<Item> &next) const
{
    const qint64 now = clock.elapsed();
    for (size_t i = 0; i < next.size() && i < spotlights.size(); i++) {
        next[i].opacity *= shade(spotlights[i], now);
        next[i].pulse = pulse(spotlights[i], now);
    }
}

void LimnScene::surround()
{
    ringList.clear();
    for (const QString &id : surroundIds) {
        QRectF box;
        for (size_t i = 0; i < items.size(); i++)
            if (items[i].visible && objects[i].named({id}))
                box |= items[i].box;
        ringList.append(box.isNull() ? QRectF() : box.adjusted(-ringPad, -ringPad, ringPad, ringPad));
    }
}
