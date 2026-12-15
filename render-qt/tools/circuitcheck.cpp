#include "scene.h"

#include <QFile>
#include <QGuiApplication>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QTextStream>
#include <cmath>
#include <limits>

namespace {

double number(const QJsonValue &v)
{
    if (!v.isString())
        return v.toDouble();
    const QString s = v.toString();
    return s == "NaN" ? std::numeric_limits<double>::quiet_NaN() : s.startsWith('-') ? -qInf() : qInf();
}

bool same(const QJsonValue &want, const QVariant &got)
{
    if (want.isBool())
        return got.typeId() == QMetaType::Bool && got.toBool() == want.toBool();
    if (!got.isValid() || got.typeId() == QMetaType::Bool || got.typeId() == QMetaType::QString)
        return false;
    const double a = number(want), b = got.toDouble();
    if (std::isnan(a) || std::isnan(b))
        return std::isnan(a) && std::isnan(b);
    if (std::isinf(a) || std::isinf(b))
        return a == b;
    return std::abs(a - b) <= 1e-9 * std::max({1.0, std::abs(a), std::abs(b)});
}

}

int main(int argc, char **argv)
{
    QGuiApplication app(argc, argv);
    QTextStream out(stdout);
    QFile file(app.arguments().value(1));
    if (!file.open(QIODevice::ReadOnly)) {
        out << "usage: circuitcheck <cases.json>\n";
        return 2;
    }
    const QJsonArray cases = QJsonDocument::fromJson(file.readAll()).array();
    int readings = 0, failures = 0;
    for (const QJsonValue &c : cases) {
        const QJsonObject o = c.toObject();
        LimnScene scene;
        scene.setWidth(700);
        scene.setJson(QString::fromUtf8(QJsonDocument(o["scene"].toObject()).toJson(QJsonDocument::Compact)));
        if (!scene.error().isEmpty()) {
            out << o["origin"].toString() << ": " << scene.error() << "\n";
            failures++;
            continue;
        }
        const QVariantMap init = scene.values();
        for (const QJsonValue &t : o["tries"].toArray()) {
            QVariantMap set = init;
            const QJsonObject changes = t["set"].toObject();
            for (auto it = changes.begin(); it != changes.end(); ++it)
                set.insert(it.key(), it.value().toVariant());
            scene.restore(set);
            const QJsonObject expect = t["expect"].toObject();
            for (auto it = expect.begin(); it != expect.end(); ++it) {
                readings++;
                const QVariant got = scene.value(it.key());
                if (same(it.value(), got))
                    continue;
                if (failures++ < 40)
                    out << o["origin"].toString() << " " << QJsonDocument(changes).toJson(QJsonDocument::Compact) << " " << it.key()
                        << ": want " << QJsonDocument(QJsonArray{it.value()}).toJson(QJsonDocument::Compact) << " got " << got.toString() << "\n";
            }
        }
    }
    out << cases.size() << " scenes, " << readings << " readings, " << failures << " mismatches\n";
    return failures ? 1 : 0;
}
