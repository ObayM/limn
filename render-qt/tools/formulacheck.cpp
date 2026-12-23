#include "formula.h"

#include <QFile>
#include <QFontDatabase>
#include <QGuiApplication>
#include <QTextStream>

int main(int argc, char **argv)
{
    QGuiApplication app(argc, argv);
    QTextStream out(stdout);
    QFile file(app.arguments().value(1));
    if (!file.open(QIODevice::ReadOnly)) {
        out << "usage: formulacheck <one formula per line> [latin]\n";
        return 2;
    }
    const bool arabic = app.arguments().value(2) != "latin";
    int total = 0;
    int failed = 0;
    for (const QString &tex : QString::fromUtf8(file.readAll()).split(u'\n', Qt::SkipEmptyParts)) {
        ++total;
        if (limn::Formula::parsesStrictly(tex, arabic))
            continue;
        ++failed;
        out << tex << "\n";
    }
    out << failed << " of " << total << " formulas failed\n";
    return failed ? 1 : 0;
}
