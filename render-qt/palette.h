#pragma once

#include <QColor>
#include <QString>

namespace limn {

QColor paletteColor(const QString &token);
QColor haloColor(const QString &token);
QColor toneColor(const QColor &ink);
QString texWithColors(QString tex);

}
