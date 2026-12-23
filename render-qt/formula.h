#pragma once

#include <QColor>
#include <QPointF>
#include <QSizeF>
#include <QString>
#include <memory>
#include <vector>

class QPainter;

namespace microtex {
class Render;
}

namespace limn {

constexpr qreal mathBesideInter = 1.06;

class Formula {
public:
    Formula(const QString &tex, qreal pixelSize, QColor ink, bool arabic = false, const QString &names = {});
    ~Formula();

    static bool parsesStrictly(const QString &tex, bool arabic = false);

    bool valid() const { return whole != nullptr; }
    void fit(qreal width);
    qreal width() const { return size.width(); }
    qreal height() const { return size.height(); }
    qreal depth() const { return size.height() - top; }
    qreal ascent() const { return top; }
    void setColor(QColor color) { ink = color; }
    void draw(QPainter *painter, QPointF topLeft) const;

private:
    struct Line {
        std::shared_ptr<microtex::Render> render;
        QPointF at;
    };

    void place(const std::vector<std::shared_ptr<microtex::Render>> &renders);
    std::vector<std::shared_ptr<microtex::Render>> brokenTo(qreal width) const;

    QString source;
    qreal pixelSize;
    std::shared_ptr<microtex::Render> whole;
    std::vector<Line> lines;
    QSizeF size;
    qreal top = 0;
    qreal shrink = 1;
    QColor ink;
    bool arabic;
};

}
