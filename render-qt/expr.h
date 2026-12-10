#pragma once

#include <QHash>
#include <QJsonValue>
#include <QString>
#include <vector>

namespace limn {

struct Value {
    enum Kind : quint8 { Number, Boolean, Text };
    Kind kind = Number;
    double number = 0;
    QString text;

    static Value of(double n) { return {Number, n, {}}; }
    static Value of(bool b) { return {Boolean, b ? 1.0 : 0.0, {}}; }
    double toNumber() const;
    bool truthy() const;
};

using Scope = std::vector<Value>;

class Names {
public:
    int slot(const QString &name);
    int find(const QString &name) const { return index.value(name, -1); }
    int count() const { return int(index.size()); }

private:
    QHash<QString, int> index;
};

class Expr {
public:
    Expr() = default;
    explicit Expr(double constant);
    static Expr compile(const QJsonValue &json, Names &names);

    bool valid() const { return !nodes.empty(); }
    Value eval(const Scope &scope) const;
    double number(const Scope &scope) const { return eval(scope).toNumber(); }
    bool truthy(const Scope &scope) const { return eval(scope).truthy(); }

    QString call() const;
    double literalArg(int i) const;
    bool hasArg(int i) const;
    Value arg(int i, const Scope &scope) const;

private:
    enum Kind : quint8 { Num, Bool, Str, Slot, Neg, Pos, Not, Bin, Call };
    enum Op : quint8 { Add, Sub, Mul, Div, Mod, Pow, Eq, Ne, Lt, Le, Gt, Ge, And, Or };
    using Builtin = double (*)(const double *, int);

    struct Node {
        Kind kind = Num;
        Op op = Add;
        double number = 0;
        int slot = -1;
        int first = 0;
        int count = 0;
        Builtin fn = nullptr;
        QString name;
    };

    int add(const QJsonValue &json, Names &names);
    Value evalNode(int i, const Scope &scope) const;

    std::vector<Node> nodes;
    std::vector<int> children;
    int root = -1;
};

}
