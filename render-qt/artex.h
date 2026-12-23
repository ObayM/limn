#pragma once

#include <QString>

namespace limn {

QString bookNames(const QString &maths);
QString arabicTex(const QString &tex, const QString &names = {});
QString sceneTex(const QString &text);
QString arabicSceneText(const QString &text);

}
