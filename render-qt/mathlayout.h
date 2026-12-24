#pragma once

#include <QAbstractTextDocumentLayout>
#include <QLineF>
#include <QTextObjectInterface>
#include <QTextTable>
#include <memory>
#include <vector>

namespace limn {

class Formula;

class MathLayout : public QAbstractTextDocumentLayout, public QTextObjectInterface {
    Q_OBJECT
    Q_INTERFACES(QTextObjectInterface)

public:
    explicit MathLayout(QTextDocument *document);
    ~MathLayout() override;

    void insertFormula(QTextCursor &cursor, std::unique_ptr<Formula> formula);
    void setWrapWidth(qreal width);
    void setMinLineHeight(qreal height);
    void setMaximumLines(int count);
    qreal naturalWidth();
    void layoutAll();

    void draw(QPainter *painter, const PaintContext &context) override;
    int hitTest(const QPointF &, Qt::HitTestAccuracy) const override { return -1; }
    int pageCount() const override { return 1; }
    QSizeF documentSize() const override { return size; }
    QRectF frameBoundingRect(QTextFrame *) const override { return {{0, 0}, size}; }
    QRectF blockBoundingRect(const QTextBlock &block) const override;

    QSizeF intrinsicSize(QTextDocument *, int, const QTextFormat &format) override;
    void drawObject(QPainter *painter, const QRectF &rect, QTextDocument *, int, const QTextFormat &format) override;

protected:
    void documentChanged(int, int, int) override { layoutAll(); }
    void resizeInlineObject(QTextInlineObject item, int, const QTextFormat &format) override;

private:
    struct Reach {
        qreal ascent = 0;
        qreal depth = 0;
    };

    struct Rule {
        QLineF line;
        qreal strength;
    };

    Formula *formulaFor(const QTextFormat &format) const;
    qreal arrange(qreal width);
    qreal arrangeBlock(const QTextBlock &block, qreal left, qreal width, qreal &y);
    qreal arrangeTable(QTextTable *table, qreal width, qreal &y);
    qreal arrangeCell(const QTextTableCell &cell, qreal left, qreal width, qreal &y);
    void fitFormulas(const QTextBlock &block, qreal width);
    Reach formulaReach(const QTextBlock &block, const QTextLine &line) const;
    qreal indent(const QTextBlock &block) const;
    void drawMarker(QPainter *painter, const QTextBlock &block) const;

    std::vector<std::unique_ptr<Formula>> formulas;
    std::vector<Rule> rules;
    qreal wrapWidth = 0;
    qreal minLineHeight = 0;
    int maximumLines = 0;
    int linesLeft = 0;
    QPointF cutAt;
    QSizeF size;
};

}
