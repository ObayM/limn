#pragma once

#include <QFont>
#include <QQuickPaintedItem>
#include <QtQml/qqmlregistration.h>
#include <memory>

class QTextDocument;

namespace limn {
class MathLayout;
}

class LimnMathText : public QQuickPaintedItem {
    Q_OBJECT
    QML_ELEMENT
    Q_PROPERTY(QString text READ text WRITE setText NOTIFY textChanged)
    Q_PROPERTY(QFont font READ font WRITE setFont NOTIFY fontChanged)
    Q_PROPERTY(QColor color READ color WRITE setColor NOTIFY colorChanged)
    Q_PROPERTY(qreal lineHeight READ lineHeight WRITE setLineHeight NOTIFY lineHeightChanged)
    Q_PROPERTY(QString notation READ notation WRITE setNotation NOTIFY notationChanged)

public:
    explicit LimnMathText(QQuickItem *parent = nullptr);
    ~LimnMathText() override;

    QString text() const { return source; }
    void setText(const QString &text);
    QFont font() const { return textFont; }
    void setFont(const QFont &font);
    QColor color() const { return ink; }
    void setColor(const QColor &color);
    qreal lineHeight() const { return lineFactor; }
    void setLineHeight(qreal factor);
    QString notation() const { return mathNotation; }
    void setNotation(const QString &notation);

    void paint(QPainter *painter) override;

signals:
    void textChanged();
    void fontChanged();
    void colorChanged();
    void lineHeightChanged();
    void notationChanged();

protected:
    void componentComplete() override;
    void geometryChange(const QRectF &newGeometry, const QRectF &oldGeometry) override;

private:
    void rebuild();
    void relayout();

    QString source;
    QFont textFont;
    QColor ink = Qt::white;
    qreal lineFactor = 1.6;
    QString mathNotation = QStringLiteral("latin");
    std::unique_ptr<QTextDocument> document;
    limn::MathLayout *layout = nullptr;
};
