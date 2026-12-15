#include "text.h"

#include <QJsonArray>
#include <QJsonObject>
#include <QRegularExpression>
#include <algorithm>
#include <charconv>
#include <cmath>

namespace limn {

namespace {

QString jsNumber(double v)
{
    if (std::isnan(v))
        return QStringLiteral("NaN");
    if (std::isinf(v))
        return v > 0 ? QStringLiteral("Infinity") : QStringLiteral("-Infinity");
    if (v == 0)
        return QStringLiteral("0");
    char buf[64];
    const double a = std::abs(v);
    const auto fmt = a >= 1e-6 && a < 1e21 ? std::chars_format::fixed : std::chars_format::scientific;
    const auto end = std::to_chars(buf, buf + sizeof buf, v, fmt).ptr;
    return QString::fromLatin1(buf, end - buf);
}

double jsRound(double v) { return std::floor(v + 0.5); }

int sigDigits(double digits)
{
    return std::isfinite(digits) ? std::clamp(int(std::lround(digits)), 1, 12) : 3;
}

QString superscript(int n)
{
    static const QString digits = QStringLiteral("⁰¹²³⁴⁵⁶⁷⁸⁹");
    QString out = n < 0 ? QStringLiteral("⁻") : QString();
    for (QChar c : QString::number(std::abs(n)))
        out += digits[c.digitValue()];
    return out;
}

double precise(double x, int digits)
{
    return QString::number(x, 'e', digits - 1).toDouble();
}

QString shellTerm(double count, double index, bool tex, bool apart)
{
    static const QStringList aufbau = {"1s", "2s", "2p", "3s", "3p", "4s", "3d", "4p", "5s", "4d", "5p"};
    const int n = int(jsRound(count));
    const int i = int(index);
    if (!(n > 0) || i < 0 || i >= aufbau.size())
        return {};
    const QString body = tex ? aufbau[i] + '^' + (n > 9 ? '{' + QString::number(n) + '}' : QString::number(n)) : aufbau[i] + superscript(n);
    return apart ? (tex ? QStringLiteral(",\\ ") : QStringLiteral(" ")) + body : body;
}

const char16_t leftToRightIsolate = 0x2066;
const char16_t popIsolate = 0x2069;

bool rightToLeft(QChar c)
{
    const QChar::Direction direction = c.direction();
    return direction == QChar::DirR || direction == QChar::DirAL || direction == QChar::DirAN;
}

bool leftToRight(QChar c)
{
    return c.direction() == QChar::DirL || c.direction() == QChar::DirEN;
}

QString isolateRuns(const QString &line)
{
    static const QString loose = QStringLiteral(" .,:;!?\u060C\u061B\u061F");
    static const QString relations = QStringLiteral("=\u2248\u2260<>\u2264\u2265");
    QString out;
    qsizetype start = 0;
    while (start < line.size()) {
        if (rightToLeft(line[start])) {
            out += line[start++];
            continue;
        }
        qsizetype end = start;
        while (end < line.size() && !rightToLeft(line[end]))
            ++end;
        qsizetype from = start, to = end;
        while (from < to && (line[from].isSpace() || loose.contains(line[from]) || relations.contains(line[from])))
            ++from;
        while (to > from && loose.contains(line[to - 1]))
            --to;
        const QString run = line.mid(from, to - from);
        const bool latin = std::any_of(run.begin(), run.end(), leftToRight);
        out += line.mid(start, from - start);
        out += latin ? QChar{leftToRightIsolate} + run + QChar{popIsolate} : run;
        out += line.mid(to, end - to);
        start = end;
    }
    return out;
}

}

QString shortNum(double n)
{
    if (std::abs(n) < 1e-9)
        return QStringLiteral("0");
    if (std::abs(n) >= 1)
        return jsNumber(jsRound(n * 100) / 100);
    return jsNumber(precise(n, 2));
}

QString withMinus(QString text)
{
    static const QRegularExpression hyphen(QStringLiteral(R"((^|[\s(\[,=])-(?=[\d.]))"));
    return text.replace(hyphen, QStringLiteral("\\1\u2212"));
}

QString isolated(const QString &text)
{
    QStringList lines = text.split(u'\n');
    for (QString &line : lines) {
        if (line.isRightToLeft())
            line = isolateRuns(line);
    }
    return lines.join(u'\n');
}

QString sciText(double x, double digits)
{
    if (!std::isfinite(x))
        return QStringLiteral("?");
    if (x == 0)
        return QStringLiteral("0");
    const QString exp = QString::number(x, 'e', sigDigits(digits) - 1);
    const qsizetype e = exp.indexOf('e');
    const int power = exp.mid(e + 1).toInt();
    const QString shown = jsNumber(exp.left(e).toDouble());
    return power == 0 ? shown : shown + QStringLiteral(" × 10") + superscript(power);
}

QString sigText(double x, double digits)
{
    if (!std::isfinite(x))
        return QStringLiteral("?");
    if (x != 0 && (std::abs(x) >= 1e9 || std::abs(x) < 1e-4))
        return sciText(x, digits);
    return jsNumber(precise(x, sigDigits(digits)));
}

LiveText LiveText::compile(const QJsonValue &json, Names &names)
{
    LiveText t;
    if (json.isString()) {
        t.parts.emplace_back(json.toString());
        return t;
    }
    for (const QJsonValue &p : json.toObject()["parts"].toArray()) {
        if (p.isString())
            t.parts.emplace_back(p.toString());
        else
            t.parts.emplace_back(Expr::compile(p, names));
    }
    return t;
}

bool LiveText::isLive() const
{
    for (const auto &p : parts)
        if (std::holds_alternative<Expr>(p))
            return true;
    return false;
}

QString LiveText::eval(const Scope &scope) const
{
    QString out;
    for (const auto &p : parts) {
        if (const auto *s = std::get_if<QString>(&p))
            out += *s;
        else
            out += format(std::get<Expr>(p), scope);
    }
    return out;
}

QString LiveText::format(const Expr &e, const Scope &scope) const
{
    if (e.call() == "shellterm")
        return shellTerm(e.arg(0, scope).toNumber(), e.arg(1, scope).toNumber(), e.arg(2, scope).toNumber() != 0, e.arg(3, scope).toNumber() != 0);
    const Value v = e.eval(scope);
    if (v.kind == Value::Text)
        return v.text;
    if (v.kind == Value::Boolean)
        return v.number != 0 ? QStringLiteral("true") : QStringLiteral("false");
    if (!std::isfinite(v.number))
        return QStringLiteral("?");
    const QString fn = e.call();
    if (fn == "fixed" && std::isfinite(e.literalArg(1)))
        return QString::number(v.number, 'f', std::clamp(int(jsRound(e.literalArg(1))), 0, 6));
    if (fn == "sci" || fn == "sig") {
        const double digits = e.hasArg(1) ? e.arg(1, scope).toNumber() : std::nan("");
        return fn == "sci" ? sciText(v.number, digits) : sigText(v.number, digits);
    }
    return shortNum(v.number);
}

}
