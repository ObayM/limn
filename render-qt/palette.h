#pragma once

#include <QColor>
#include <QString>

namespace limn {

void setLightPalette(bool light);
bool lightPalette();
QColor paletteColor(const QString &token);
QColor inkColor();
QColor cardColor();
QColor rimColor(const QColor &face);
QString texWithColors(QString tex);

}
