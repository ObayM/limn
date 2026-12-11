#include "mathlayout.h"

#include "formula.h"

#include <QFontMetricsF>
#include <QPainter>
#include <QTextBlock>
#include <QTextCursor>
#include <QTextLayout>
#include <QTextList>

namespace limn {

namespace {

const int mathObject = QTextFormat::UserObject + 1;
const int formulaIndex = QTextFormat::UserProperty + 1;
const qreal unwrapped = 1e6;
// Where QTextDocumentLayout puts the baseline of a FixedHeight line, so math replies line up with plain ones.
const qreal fixedBaseline = 0.8;

QString markerText(const QTextBlock &block)
{
    QTextList *list = block.textList();
    switch (list->format().style()) {
    case QTextListFormat::ListDisc:
        return QString(QChar(0x2022));
    case QTextListFormat::ListCircle:
        return QString(QChar(0x25E6));
    case QTextListFormat::ListSquare:
        return QString(QChar(0x25AA));
    default:
        return list->itemText(block);
    }
}

bool strandsPunctuation(const QTextBlock &block, const QTextLine &line)
{
    static const QString closing = QStringLiteral(".,;:!?)]}\u060C\u061B\u061F");
    const QString text = block.text();
    const int end = line.textStart() + line.textLength();
    return end > 0 && end < text.size() && text[end - 1] == QChar::ObjectReplacementCharacter && closing.contains(text[end]);
}

}

MathLayout::MathLayout(QTextDocument *document)
    : QAbstractTextDocumentLayout(document)
{
    // Qt only lays out U+FFFC as an inline object when the layout has a handler registered.
    registerHandler(mathObject, this);
}

MathLayout::~MathLayout() = default;

void MathLayout::insertFormula(QTextCursor &cursor, std::unique_ptr<Formula> formula)
{
    QTextCharFormat object;
    object.setObjectType(mathObject);
    object.setProperty(formulaIndex, int(formulas.size()));
    formulas.push_back(std::move(formula));
    cursor.insertText(QString(QChar::ObjectReplacementCharacter), object);
}

void MathLayout::setWrapWidth(qreal width)
{
    wrapWidth = width;
}

void MathLayout::setMinLineHeight(qreal height)
{
    minLineHeight = height;
}

qreal MathLayout::naturalWidth()
{
    const qreal widest = arrange(unwrapped);
    arrange(wrapWidth > 0 ? wrapWidth : widest);
    return widest;
}

void MathLayout::layoutAll()
{
    const qreal widest = arrange(wrapWidth > 0 ? wrapWidth : unwrapped);
    if (wrapWidth <= 0)
        arrange(widest);
    emit documentSizeChanged(size);
}

void MathLayout::draw(QPainter *painter, const PaintContext &context)
{
    painter->setPen(context.palette.color(QPalette::Text));
    for (QTextBlock block = document()->begin(); block.isValid(); block = block.next()) {
        block.layout()->draw(painter, {0, 0});
        if (block.textList())
            drawMarker(painter, block);
    }
}

QRectF MathLayout::blockBoundingRect(const QTextBlock &block) const
{
    return block.layout()->boundingRect();
}

QSizeF MathLayout::intrinsicSize(QTextDocument *, int, const QTextFormat &format)
{
    const Formula *formula = formulaFor(format);
    return formula ? QSizeF(formula->width(), formula->height()) : QSizeF();
}

void MathLayout::drawObject(QPainter *painter, const QRectF &rect, QTextDocument *, int, const QTextFormat &format)
{
    if (Formula *formula = formulaFor(format)) {
        formula->setColor(painter->pen().color());
        formula->draw(painter, rect.topLeft());
    }
}

void MathLayout::resizeInlineObject(QTextInlineObject item, int, const QTextFormat &format)
{
    if (const Formula *formula = formulaFor(format)) {
        item.setWidth(formula->width());
        item.setAscent(formula->ascent());
        item.setDescent(formula->depth());
    }
}

Formula *MathLayout::formulaFor(const QTextFormat &format) const
{
    if (format.objectType() != mathObject)
        return nullptr;
    const auto index = size_t(format.intProperty(formulaIndex));
    return index < formulas.size() ? formulas[index].get() : nullptr;
}

qreal MathLayout::arrange(qreal width)
{
    const QFontMetricsF metrics(document()->defaultFont());
    const qreal leading = std::max(0.0, minLineHeight - metrics.ascent() - metrics.descent());
    qreal y = 0;
    qreal gap = 0;
    qreal widest = 0;
    for (QTextBlock block = document()->begin(); block.isValid(); block = block.next()) {
        const QTextBlockFormat format = block.blockFormat();
        const qreal inset = indent(block);
        const qreal x = block.textDirection() == Qt::RightToLeft ? 0 : inset;
        y += std::max(gap, format.topMargin());
        gap = format.bottomMargin();
        QTextLayout *text = block.layout();
        QTextOption option;
        option.setTextDirection(block.textDirection());
        const Qt::Alignment natural = Qt::AlignAbsolute | (block.textDirection() == Qt::RightToLeft ? Qt::AlignRight : Qt::AlignLeft);
        option.setAlignment(format.hasProperty(QTextFormat::BlockAlignment) ? format.alignment() : natural);
        option.setWrapMode(QTextOption::WrapAtWordBoundaryOrAnywhere);
        text->setTextOption(option);
        text->beginLayout();
        for (QTextLine line = text->createLine(); line.isValid(); line = text->createLine()) {
            line.setLineWidth(width - inset);
            if (strandsPunctuation(block, line))
                line.setLineWidth(line.naturalTextWidth() - 1);
            if (format.lineHeightType() == QTextBlockFormat::FixedHeight) {
                const Reach reach = formulaReach(block, line);
                const qreal above = std::max(format.lineHeight() * fixedBaseline, reach.ascent);
                line.setPosition({x, y + above - line.ascent()});
                y += above + std::max(format.lineHeight() * (1 - fixedBaseline), reach.depth);
            } else {
                const qreal extra = std::max(leading, minLineHeight - line.height());
                line.setPosition({x, y + extra / 2});
                y += line.height() + extra;
            }
            widest = std::max(widest, line.naturalTextWidth() + inset);
        }
        text->endLayout();
    }
    size = {width < unwrapped ? width : widest, y + gap};
    return widest;
}

MathLayout::Reach MathLayout::formulaReach(const QTextBlock &block, const QTextLine &line) const
{
    const int from = block.position() + line.textStart();
    const int to = from + line.textLength();
    Reach reach;
    for (auto it = block.begin(); !it.atEnd(); ++it) {
        const QTextFragment fragment = it.fragment();
        if (fragment.position() < from || fragment.position() >= to)
            continue;
        if (const Formula *formula = formulaFor(fragment.charFormat())) {
            reach.ascent = std::max(reach.ascent, formula->ascent());
            reach.depth = std::max(reach.depth, formula->depth());
        }
    }
    return reach;
}

qreal MathLayout::indent(const QTextBlock &block) const
{
    const int steps = block.blockFormat().indent() + (block.textList() ? block.textList()->format().indent() : 0);
    return steps * document()->indentWidth();
}

void MathLayout::drawMarker(QPainter *painter, const QTextBlock &block) const
{
    const QTextLayout *text = block.layout();
    if (text->lineCount() == 0)
        return;
    const QTextLine first = text->lineAt(0);
    const QFont font = block.charFormat().font().resolve(document()->defaultFont());
    const QFontMetricsF metrics(font);
    const QString marker = markerText(block);
    const QRectF words = first.naturalTextRect();
    const qreal space = metrics.horizontalAdvance(u' ');
    const qreal x = block.textDirection() == Qt::RightToLeft ? words.right() + space : words.left() - space - metrics.horizontalAdvance(marker);
    painter->setFont(font);
    painter->drawText(QPointF(x, first.y() + first.ascent()), marker);
}

}
