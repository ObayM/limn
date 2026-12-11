#pragma once

#include <QList>
#include <QPolygonF>
#include <QString>
#include <array>
#include <vector>

namespace limn {

struct CategoryTick {
    double x;
    QString label;
};

struct Tick {
    QPointF at;
    QString text;
    int anchor = 0;
    bool title = false;
};

using Vec3 = std::array<double, 3>;

struct Frame {
    bool numberline = false;
    bool space3 = false;
    bool chart = false;
    double W = 0, H = 0;
    double xMin = 0, xMax = 1, yMin = 0, yMax = 1;
    double padX = 0, padY = 0, sx = 1, sy = 1;
    double left = 0, top = 0, right = 0, bottom = 0;
    double zMin = 0, zMax = 1;
    double azimuth = 0, elevation = 0;
    Vec3 across{}, up{}, toward{};
    double uMin = 0, vMin = 0;
    std::vector<CategoryTick> categories;
    int categoryRows = 1;

    static Frame plane(double W, double H, double xMin, double xMax, double yMin, double yMax, bool equal, bool grid,
                       const std::vector<CategoryTick> &categories = {}, bool chart = false, bool xTitled = false,
                       bool yTitled = false);
    static Frame line(double W, double H, double xMin, double xMax);
    static Frame space(double W, double H, const Vec3 &lo, const Vec3 &hi, double azimuth, double elevation);

    double toX(double x) const { return padX + (x - xMin) * sx; }
    double toY(double y) const { return numberline ? H / 2 : H - padY - (y - yMin) * sy; }
    double fromX(double px) const { return xMin + (px - padX) / sx; }
    double fromY(double py) const { return numberline ? 0 : yMin + (H - padY - py) / sy; }
    double axisX() const;
    double axisY() const;
    double scale() const { return sx; }
    QPointF project(const Vec3 &p) const;
    double depth(const Vec3 &p) const;
};

struct Axes {
    QList<QPolygonF> grid;
    QList<QPolygonF> lines;
    QList<QPolygonF> heads;
    std::vector<Tick> ticks;
};

QPolygonF disc(QPointF center, double radius);
Axes drawAxes(const Frame &f, bool grid, bool axes, const QString &xTitle, const QString &yTitle);

}
