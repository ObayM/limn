#include "dragtest.h"
#include "scene.h"

#include <QFile>
#include <QFontDatabase>
#include <QGuiApplication>
#include <QQmlApplicationEngine>
#include <QQuickWindow>
#include <QTextStream>
#include <QTimer>
#include <QtQml/QQmlExtensionPlugin>

Q_IMPORT_QML_PLUGIN(LimnPlugin)

namespace {

struct Options {
    QString scene;
    QString shot;
    QString title;
    QString notation = QStringLiteral("latin");
    int width = 780;
    bool dragTest = false;
};

Options parse(const QStringList &args)
{
    Options o;
    for (qsizetype i = 1; i < args.size(); i++) {
        const QString &a = args[i];
        if (a == "--shot" && i + 1 < args.size())
            o.shot = args[++i];
        else if (a == "--title" && i + 1 < args.size())
            o.title = args[++i];
        else if (a == "--notation" && i + 1 < args.size())
            o.notation = args[++i];
        else if (a == "--width" && i + 1 < args.size())
            o.width = args[++i].toInt();
        else if (a == "--drag-test")
            o.dragTest = true;
        else
            o.scene = a;
    }
    return o;
}

}

int main(int argc, char **argv)
{
    QGuiApplication app(argc, argv);
    const Options options = parse(app.arguments());
    QTextStream out(stdout);
    QFile file(options.scene);
    if (options.scene.isEmpty() || !file.open(QIODevice::ReadOnly)) {
        out << "usage: limnview <scene.json | prose.txt> [--shot out.png] [--title text] [--notation latin|ar] [--width px] [--drag-test]\n";
        return 2;
    }
    for (const char *weight : {"Regular", "Medium", "SemiBold"})
        QFontDatabase::addApplicationFont(QStringLiteral(":/fonts/Inter-%1.ttf").arg(weight));
    QFontDatabase::addApplicationFont(QStringLiteral(":/fonts/IBMPlexSansArabic-Regular.ttf"));
    QGuiApplication::setFont(QFont(QStringList{QStringLiteral("Inter"), QStringLiteral("IBM Plex Sans Arabic")}));

    QQmlApplicationEngine engine;
    const QString content = QString::fromUtf8(file.readAll());
    const bool prose = !options.scene.endsWith(QStringLiteral(".json"));
    engine.setInitialProperties({{prose ? "prose" : "json", content.trimmed()}, {"sceneTitle", options.title}, {"notation", options.notation}, {"columnWidth", options.width}});
    engine.loadFromModule("LimnViewer", "Viewer");
    if (engine.rootObjects().isEmpty())
        return 1;
    auto *window = qobject_cast<QQuickWindow *>(engine.rootObjects().first());
    if (auto *scene = window->findChild<LimnScene *>()) {
        if (!scene->error().isEmpty())
            out << "error: " << scene->error() << "\n";
        if (!scene->skipped().isEmpty())
            out << "skipped: " << scene->skipped().join(", ") << "\n";
        out.flush();
    }
    if (options.shot.isEmpty())
        return app.exec();

    if (options.dragTest) {
        runDragTest(window, options.shot, [&app](int code) { app.exit(code); });
    } else {
        QTimer::singleShot(600, window, [window, &options, &app] {
            app.exit(window->grabWindow().save(options.shot) ? 0 : 1);
        });
    }
    return app.exec();
}
