#pragma once

#include "frame.h"
#include "text.h"

#include <QColor>
#include <QHash>
#include <QJsonObject>
#include <QList>
#include <QPolygonF>

namespace limn {

enum ItemRole {
    KindRole = Qt::UserRole + 1,
    VisibleRole,
    OpacityRole,
    ColorRole,
    WidthRole,
    DashRole,
    StrokesRole,
    FillRole,
    FillOpacityRole,
    AtRole,
    RadiusRole,
    OpenRole,
    DraggableRole,
    GuidesRole,
    TextRole,
    TexRole,
    AnchorRole,
    SizeRole,
    LayerRole,
    FillColorRole,
    LabelShiftRole,
    LabelAtRole,
    PartsRole,
    SourceRole,
    BoxRole,
    PulseRole,
    MixedRole,
    PartRole,
};

struct Item {
    QString kind;
    bool visible = false;
    double opacity = 1;
    QColor color;
    double width = 4;
    int dash = 0;
    QList<QPolygonF> strokes;
    QPolygonF fill;
    double fillOpacity = 0;
    QColor fillColor;
    QPointF at;
    double radius = 0;
    bool open = false;
    bool draggable = false;
    QList<QPolygonF> guides;
    QString text;
    bool tex = false;
    bool mixed = false;
    int anchor = 0;
    double size = 14;
    QPointF labelShift;
    QPointF labelAt;
    QVariantList parts;
    QString source;
    QRectF box;
    double pulse = 1;
    QVariantMap part;
    int layer = 0;
    double depth = 0;
};

struct Drag {
    bool on = false;
    QString axis = QStringLiteral("xy");
    QString bind;
    QString bindY;
    QString along;
    double snapX = 0;
    double snapY = 0;
};

struct CircuitPart {
    QString kind;
    QPointF from, to, to2;
    bool forked = false;
    Expr emf, rin, inner, ohm, closed, thrown, open;
    QString bind;
    double full = 0;
    bool blind = false;
    int circuit = -1;
};

struct Object {
    QString type;
    QString id;
    QString color;
    QString fill;
    double width = -1;
    double opacity = -1;
    int dash = 0;
    Expr visibleIf, alpha;
    Expr x, y, x1, y1, x2, y2, r, w, h, start, end, slope, rotate, unit;
    Expr expr, lower, from, to, where, xExpr, yExpr;
    Expr z, z1, z2, ax, ay, az, bx, by, bz, nx, ny, nz, tx, ty, size, draw;
    QString piece, shade, turnShade;
    Expr level, mix, bubbles, amount, settled, fumes, ringed, heat, falls;
    QPointF into;
    double intoSize = 0;
    std::vector<std::pair<Expr, Expr>> points;
    std::vector<std::array<Expr, 3>> points3;
    QString through;
    QString src;
    QStringList group;
    LiveText label;
    LiveText text;
    bool tex = false;
    bool open = false;
    bool arrow = false;
    bool guides = false;
    bool fixed = false;
    bool square = false;
    bool flip = false;
    bool over = false;
    double offset = 14;
    double pad = 0;
    double radius = 7;
    double fontSize = -1;
    double fitWidth = 0;
    double fitChars = 0;
    int anchor = 0;
    QPointF labelOffset;
    double tFrom = 0;
    double tTo = 1;
    int steps = 240;
    Drag drag;
    CircuitPart part;

    static Object parse(const QJsonObject &json, Names &names);
    bool supported() const;
    bool named(const QStringList &ids) const;
};

class Circuit;

struct Context {
    const Frame &frame;
    const Scope &scope;
    const QHash<QString, QPointF> &points;
    int xSlot;
    int tSlot;
    const Object *readout;
    QPointF centre;
    bool axes;
    bool arabic;
    bool everything = false;
    const Circuit *circuit = nullptr;
};

Vec3 figureCentre(const std::vector<Object> &objects, const Scope &s, const Frame &f);
Item buildItem(const Object &o, const Context &c);
QList<int> changedRoles(const Item &a, const Item &b);

}
