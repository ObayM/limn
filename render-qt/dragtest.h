#pragma once

#include <QString>
#include <functional>

class QQuickWindow;

void runDragTest(QQuickWindow *window, const QString &prefix, std::function<void(int)> done);
