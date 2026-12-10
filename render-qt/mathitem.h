#pragma once

#include <QQuickPaintedItem>
#include <QtQml/qqmlregistration.h>
#include <memory>

namespace limn {
class Formula;
}

class LimnMath : public QQuickPaintedItem {
    Q_OBJECT
    QML_ELEMENT
    Q_PROPERTY(QString tex READ tex WRITE setTex NOTIFY texChanged)
    Q_PROPERTY(QColor color READ color WRITE setColor NOTIFY colorChanged)
    Q_PROPERTY(qreal size READ size WRITE setSize NOTIFY sizeChanged)
    Q_PROPERTY(bool valid READ valid NOTIFY layoutChanged)

public:
    explicit LimnMath(QQuickItem *parent = nullptr);
    ~LimnMath() override;

    QString tex() const { return source; }
    void setTex(const QString &tex);
    QColor color() const { return ink; }
    void setColor(const QColor &color);
    qreal size() const { return pixelSize; }
    void setSize(qreal size);
    bool valid() const;

    void paint(QPainter *painter) override;

signals:
    void texChanged();
    void colorChanged();
    void sizeChanged();
    void layoutChanged();

private:
    void relayout();

    QString source;
    QColor ink = Qt::white;
    qreal pixelSize = 18;
    std::unique_ptr<limn::Formula> formula;
};
