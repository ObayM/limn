#include "mathtext.h"

#include "formula.h"
#include "mathlayout.h"

#include <QFontInfo>
#include <QRegularExpression>
#include <QTextCursor>
#include <QTextDocument>

LimnMathText::LimnMathText(QQuickItem *parent)
    : QQuickPaintedItem(parent)
{
    setAntialiasing(true);
}

LimnMathText::~LimnMathText() = default;

void LimnMathText::setText(const QString &text)
{
    if (text == source)
        return;
    source = text;
    rebuild();
    emit textChanged();
}

void LimnMathText::setFont(const QFont &font)
{
    if (font == textFont)
        return;
    textFont = font;
    rebuild();
    emit fontChanged();
}

void LimnMathText::setColor(const QColor &color)
{
    if (color == ink)
        return;
    ink = color;
    update();
    emit colorChanged();
}

void LimnMathText::setLineHeight(qreal factor)
{
    if (qFuzzyCompare(factor, lineFactor))
        return;
    lineFactor = factor;
    rebuild();
    emit lineHeightChanged();
}

void LimnMathText::setNotation(const QString &notation)
{
    if (notation == mathNotation)
        return;
    mathNotation = notation;
    rebuild();
    emit notationChanged();
}

void LimnMathText::componentComplete()
{
    QQuickPaintedItem::componentComplete();
    rebuild();
}

void LimnMathText::rebuild()
{
    if (!isComponentComplete())
        return;
    document = std::make_unique<QTextDocument>();
    document->setDocumentMargin(0);
    document->setDefaultFont(textFont);
    layout = new limn::MathLayout(document.get());
    const qreal pixelSize = textFont.pixelSize() > 0 ? textFont.pixelSize() : QFontInfo(textFont).pixelSize();
    layout->setMinLineHeight(pixelSize * lineFactor);
    layout->setWrapWidth(widthValid() ? width() : 0);
    document->setDocumentLayout(layout);

    static const QRegularExpression math(QStringLiteral(R"(\$([^$\n]+)\$)"));
    QTextCursor cursor(document.get());
    qsizetype from = 0;
    for (const QRegularExpressionMatch &match : math.globalMatch(source)) {
        cursor.insertText(source.mid(from, match.capturedStart() - from));
        from = match.capturedEnd();
        auto formula = std::make_unique<limn::Formula>(match.captured(1), pixelSize * limn::mathBesideInter, ink, mathNotation == u"ar");
        if (!formula->valid()) {
            cursor.insertText(match.captured());
            continue;
        }
        layout->insertFormula(cursor, std::move(formula));
    }
    cursor.insertText(source.mid(from));
    setImplicitWidth(layout->naturalWidth());
    relayout();
}

void LimnMathText::relayout()
{
    if (!layout)
        return;
    layout->setWrapWidth(widthValid() ? width() : 0);
    layout->layoutAll();
    setImplicitHeight(layout->documentSize().height());
    update();
}

void LimnMathText::geometryChange(const QRectF &newGeometry, const QRectF &oldGeometry)
{
    QQuickPaintedItem::geometryChange(newGeometry, oldGeometry);
    if (newGeometry.width() != oldGeometry.width())
        relayout();
}

void LimnMathText::paint(QPainter *painter)
{
    if (!layout)
        return;
    QAbstractTextDocumentLayout::PaintContext context;
    context.palette.setColor(QPalette::Text, ink);
    layout->draw(painter, context);
}
