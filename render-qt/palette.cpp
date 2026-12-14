#include "palette.h"

#include <QHash>
#include <QRegularExpression>

namespace limn {

namespace {

const QHash<QString, QColor> &tokens()
{
    static const QHash<QString, QColor> table = {
        {"primary", QColor("#5a91ff")},
        {"accent", QColor("#b18cff")},
        {"success", QColor("#5fd39a")},
        {"danger", QColor("#ff8f8f")},
        {"warning", QColor("#f2b45a")},
        {"neutral", QColor("#a1a1a1")},
        {"current", QColor("#4fd1e0")},
        {"voltage", QColor("#ff9f5a")},
        {"resistance", QColor("#4fd1a0")},
        {"charge", QColor("#e08fff")},
        {"field", QColor("#ff8fc8")},
        {"var(--color-neutral-800)", QColor("#f5f5f5")},
        {"var(--color-neutral-500)", QColor("#a1a1a1")},
        {"var(--color-neutral-400)", QColor("#6b6b6b")},
    };
    return table;
}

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

QColor haloColor(const QString &token)
{
    QColor c = token.isEmpty() || token == "primary" ? QColor("#346bf1") : paletteColor(token);
    c.setAlphaF(0.25f);
    return c;
}

QColor toneColor(const QColor &ink)
{
    const QColor card("#111111");
    const double mix = 0.46;
    return QColor::fromRgbF(card.redF() + (ink.redF() - card.redF()) * mix, card.greenF() + (ink.greenF() - card.greenF()) * mix,
                            card.blueF() + (ink.blueF() - card.blueF()) * mix);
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
