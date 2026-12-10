#pragma once

#include <QColor>
#include <QPointF>
#include <QString>
#include <memory>

class QPainter;

namespace microtex {
class Render;
}

namespace limn {

constexpr qreal mathBesideInter = 1.06;

class Formula {
public:
    Formula(const QString &tex, qreal pixelSize, QColor ink, bool arabic = false);
    ~Formula();

    static bool parsesStrictly(const QString &tex, bool arabic = false);

    bool valid() const { return render != nullptr; }
    qreal width() const;
    qreal height() const;
    qreal depth() const;
    qreal ascent() const { return height() - depth(); }
    void setColor(QColor color) { ink = color; }
    void draw(QPainter *painter, QPointF topLeft) const;

private:
    std::shared_ptr<microtex::Render> render;
    QColor ink;
    bool arabic;
};

}
