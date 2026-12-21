#include "palette.h"

#include <QHash>
#include <QRegularExpression>

namespace limn {

namespace {

bool light = false;

const QHash<QString, QColor> &darkTokens()
{
    static const QHash<QString, QColor> table = {
        {"primary", QColor("#5cc8f2")},
        {"accent", QColor("#b48cff")},
        {"success", QColor("#4fd6a0")},
        {"danger", QColor("#ff7070")},
        {"warning", QColor("#ff9f4a")},
        {"neutral", QColor("#ececec")},
        {"current", QColor("#ffdc73")},
        {"voltage", QColor("#ff9f4a")},
        {"resistance", QColor("#4fd6a0")},
        {"charge", QColor("#ff7070")},
        {"field", QColor("#b48cff")},
        {"var(--color-neutral-800)", QColor("#f5f5f5")},
        {"var(--color-neutral-500)", QColor("#a1a1a1")},
        {"var(--color-neutral-400)", QColor("#6b6b6b")},
    };
    return table;
}

const QHash<QString, QColor> &lightTokens()
{
    static const QHash<QString, QColor> table = {
        {"primary", QColor("#1fa2e0")},
        {"accent", QColor("#8b5cf6")},
        {"success", QColor("#12b37c")},
        {"danger", QColor("#ef4f4f")},
        {"warning", QColor("#f5891f")},
        {"neutral", QColor("#2b2b2b")},
        {"current", QColor("#ffd24a")},
        {"voltage", QColor("#f5891f")},
        {"resistance", QColor("#12b37c")},
        {"charge", QColor("#ef4f4f")},
        {"field", QColor("#8b5cf6")},
        {"var(--color-neutral-800)", QColor("#1a1a1a")},
        {"var(--color-neutral-500)", QColor("#6b6b6b")},
        {"var(--color-neutral-400)", QColor("#a1a1a1")},
    };
    return table;
}

const QHash<QString, QColor> &tokens()
{
    return light ? lightTokens() : darkTokens();
}

}

void setLightPalette(bool on)
{
    light = on;
}

bool lightPalette()
{
    return light;
}

QColor inkColor()
{
    return light ? QColor("#1a1a1a") : QColor("#f5f5f5");
}

QColor cardColor()
{
    return light ? QColor("#ffffff") : QColor("#111111");
}

QColor paletteColor(const QString &token)
{
    if (token.isEmpty())
        return tokens().value("primary");
    const auto it = tokens().constFind(token);
    if (it != tokens().constEnd())
        return *it;
    const QColor parsed = QColor::fromString(token);
    return parsed.isValid() ? parsed : tokens().value("primary");
}

QColor rimColor(const QColor &face)
{
    return QColor::fromRgbF(face.redF() * 0.7f, face.greenF() * 0.7f, face.blueF() * 0.7f);
}

QString texWithColors(QString tex)
{
    static const QRegularExpression colorCommand(QStringLiteral("\\\\(textcolor|color)\\{([^}]*)\\}"));
    QString out;
    qsizetype last = 0;
    for (auto it = colorCommand.globalMatch(tex); it.hasNext();) {
        const auto m = it.next();
        out += tex.mid(last, m.capturedStart() - last);
        // MicroTeX's \textcolor switches to text mode and sets letters upright; \fgcolor keeps math mode.
        const QString command = m.captured(1) == "textcolor" ? QStringLiteral("fgcolor") : QStringLiteral("color");
        out += '\\' + command + '{' + paletteColor(m.captured(2)).name() + '}';
        last = m.capturedEnd();
    }
    return out + tex.mid(last);
}

}
