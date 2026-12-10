#pragma once

#include "expr.h"

#include <variant>

namespace limn {

QString shortNum(double n);
QString withMinus(QString text);
QString isolated(const QString &text);
QString sigText(double x, double digits);
QString sciText(double x, double digits);

class LiveText {
public:
    static LiveText compile(const QJsonValue &json, Names &names);

    bool isEmpty() const { return parts.empty(); }
    bool isLive() const;
    QString eval(const Scope &scope) const;

private:
    QString format(const Expr &e, const Scope &scope) const;

    std::vector<std::variant<QString, Expr>> parts;
};

}
