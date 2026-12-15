#pragma once

#include <QColor>
#include <QString>

namespace limn {

QColor paletteColor(const QString &token);
QColor rimColor(const QColor &face);
QString texWithColors(QString tex);

}
