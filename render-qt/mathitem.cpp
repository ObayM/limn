#include "mathitem.h"

#include "formula.h"

LimnMath::LimnMath(QQuickItem *parent)
    : QQuickPaintedItem(parent)
{
}

LimnMath::~LimnMath() = default;

bool LimnMath::valid() const
{
    return formula && formula->valid();
}

void LimnMath::setTex(const QString &tex)
{
    if (tex == source)
        return;
    source = tex;
    relayout();
    emit texChanged();
}

void LimnMath::setColor(const QColor &color)
{
    if (color == ink)
        return;
    ink = color;
    if (formula) {
        formula->setColor(ink);
        update();
    }
    emit colorChanged();
}

void LimnMath::setSize(qreal size)
{
    if (qFuzzyCompare(size, pixelSize))
        return;
    pixelSize = size;
    relayout();
    emit sizeChanged();
}

void LimnMath::setNotation(const QString &notation)
{
    if (notation == mathNotation)
        return;
    mathNotation = notation;
    relayout();
    emit notationChanged();
}

void LimnMath::relayout()
{
    formula = std::make_unique<limn::Formula>(source, pixelSize, ink, mathNotation == u"ar");
    setImplicitSize(formula->width(), formula->height());
    setBaselineOffset(formula->ascent());
    update();
    emit layoutChanged();
}

void LimnMath::paint(QPainter *painter)
{
    if (formula)
        formula->draw(painter, {0, 0});
}
