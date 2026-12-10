#include "expr.h"

#include <QJsonArray>
#include <QJsonObject>
#include <algorithm>
#include <cmath>
#include <limits>
#include <numbers>

namespace limn {

namespace {

const double nan = std::numeric_limits<double>::quiet_NaN();

bool isWhole(double v) { return std::isfinite(v) && v == std::floor(v); }

double factorial(double n)
{
    if (!isWhole(n) || n < 0 || n > 170)
        return nan;
    double out = 1;
    for (int i = 2; i <= n; i++)
        out *= i;
    return out;
}

double choose(double n, double k)
{
    if (!isWhole(n) || !isWhole(k) || n < 0 || k < 0 || k > n)
        return nan;
    const double m = std::min(k, n - k);
    double out = 1;
    for (int i = 0; i < m; i++)
        out = out * (n - i) / (i + 1);
    return std::round(out);
}

double permute(double n, double k)
{
    if (!isWhole(n) || !isWhole(k) || n < 0 || k < 0 || k > n)
        return nan;
    double out = 1;
    for (int i = 0; i < k; i++)
        out *= n - i;
    return out;
}

double roundSig(double x, double digits)
{
    if (!std::isfinite(x) || x == 0)
        return x;
    const int d = std::isfinite(digits) ? std::clamp(int(std::lround(digits)), 1, 12) : 3;
    const double scale = std::pow(10.0, d - 1 - std::floor(std::log10(std::abs(x))));
    return std::round(x * scale) / scale;
}

double jsRound(double v) { return std::floor(v + 0.5); }

template <double (*F)(double)>
double unary(const double *a, int n) { return n > 0 ? F(a[0]) : nan; }

template <double (*F)(double, double)>
double binary(const double *a, int n) { return n > 1 ? F(a[0], a[1]) : nan; }

double fold(const double *a, int n, double start, const double &(*pick)(const double &, const double &))
{
    double out = start;
    for (int i = 0; i < n; i++) {
        if (std::isnan(a[i]))
            return nan;
        out = pick(out, a[i]);
    }
    return out;
}

const QHash<QString, double (*)(const double *, int)> &builtins()
{
    static const QHash<QString, double (*)(const double *, int)> table = {
        {"sin", unary<std::sin>},
        {"cos", unary<std::cos>},
        {"tan", unary<std::tan>},
        {"asin", unary<std::asin>},
        {"acos", unary<std::acos>},
        {"atan", unary<std::atan>},
        {"atan2", binary<std::atan2>},
        {"sinh", unary<std::sinh>},
        {"cosh", unary<std::cosh>},
        {"tanh", unary<std::tanh>},
        {"sqrt", unary<std::sqrt>},
        {"cbrt", unary<std::cbrt>},
        {"abs", unary<std::fabs>},
        {"log", unary<std::log>},
        {"log2", unary<std::log2>},
        {"log10", unary<std::log10>},
        {"exp", unary<std::exp>},
        {"floor", unary<std::floor>},
        {"ceil", unary<std::ceil>},
        {"round", unary<jsRound>},
        {"sign", [](const double *a, int n) { return n < 1 || std::isnan(a[0]) ? nan : double((a[0] > 0) - (a[0] < 0)); }},
        {"pow", binary<std::pow>},
        {"hypot", [](const double *a, int n) { double s = 0; for (int i = 0; i < n; i++) s += a[i] * a[i]; return std::sqrt(s); }},
        {"min", [](const double *a, int n) { return fold(a, n, std::numeric_limits<double>::infinity(), std::min<double>); }},
        {"max", [](const double *a, int n) { return fold(a, n, -std::numeric_limits<double>::infinity(), std::max<double>); }},
        {"clamp", [](const double *a, int n) { return n < 3 ? nan : std::min(a[2], std::max(a[1], a[0])); }},
        {"lerp", [](const double *a, int n) { return n < 3 ? nan : a[0] + (a[1] - a[0]) * a[2]; }},
        {"sec", [](const double *a, int n) { return n < 1 ? nan : 1 / std::cos(a[0]); }},
        {"csc", [](const double *a, int n) { return n < 1 ? nan : 1 / std::sin(a[0]); }},
        {"cot", [](const double *a, int n) { return n < 1 ? nan : 1 / std::tan(a[0]); }},
        {"deg", [](const double *a, int n) { return n < 1 ? nan : a[0] * 180 / std::numbers::pi; }},
        {"rad", [](const double *a, int n) { return n < 1 ? nan : a[0] * std::numbers::pi / 180; }},
        {"mod", [](const double *a, int n) { return n < 2 ? nan : std::fmod(std::fmod(a[0], a[1]) + a[1], a[1]); }},
        {"fact", unary<factorial>},
        {"nCr", binary<choose>},
        {"nPr", binary<permute>},
        {"fixed", [](const double *a, int n) {
             if (n < 2) return nan;
             const double p = std::pow(10.0, std::clamp(jsRound(a[1]), 0.0, 6.0));
             return jsRound(a[0] * p) / p;
         }},
        {"sig", [](const double *a, int n) { return n < 1 ? nan : roundSig(a[0], n > 1 ? a[1] : nan); }},
        {"sci", [](const double *a, int n) { return n < 1 ? nan : roundSig(a[0], n > 1 ? a[1] : nan); }},
    };
    return table;
}

}

double Value::toNumber() const
{
    return kind == Text ? nan : number;
}

bool Value::truthy() const
{
    if (kind == Text)
        return !text.isEmpty();
    return number != 0 && !std::isnan(number);
}

int Names::slot(const QString &name)
{
    auto it = index.constFind(name);
    if (it != index.constEnd())
        return *it;
    const int next = int(index.size());
    index.insert(name, next);
    return next;
}

Expr::Expr(double constant)
{
    Node node;
    node.number = constant;
    nodes.push_back(node);
    root = 0;
}

Expr Expr::compile(const QJsonValue &json, Names &names)
{
    Expr e;
    if (json.isUndefined() || json.isNull())
        return e;
    e.root = e.add(json, names);
    return e;
}

int Expr::add(const QJsonValue &json, Names &names)
{
    static const QHash<QString, Op> ops = {
        {"+", Add}, {"-", Sub}, {"*", Mul}, {"/", Div}, {"%", Mod}, {"^", Pow},
        {"==", Eq}, {"!=", Ne}, {"<", Lt}, {"<=", Le}, {">", Gt}, {">=", Ge},
        {"and", And}, {"or", Or},
    };
    Node node;
    if (json.isDouble()) {
        node.number = json.toDouble();
    } else if (json.isBool()) {
        node.kind = Bool;
        node.number = json.toBool();
    } else if (json.isString()) {
        node.kind = Str;
        node.name = json.toString();
    } else {
        const QJsonObject o = json.toObject();
        const QString k = o["k"].toString();
        if (k == "num") {
            node.number = o["v"].toDouble();
        } else if (k == "bool") {
            node.kind = Bool;
            node.number = o["v"].toBool();
        } else if (k == "str") {
            node.kind = Str;
            node.name = o["v"].toString();
        } else if (k == "id") {
            const QString name = o["name"].toString();
            if (names.find(name) < 0 && (name == "PI" || name == "E")) {
                node.number = name == "PI" ? std::numbers::pi : std::numbers::e;
            } else {
                node.kind = Slot;
                node.slot = names.slot(name);
            }
        } else if (k == "un") {
            const QString op = o["op"].toString();
            node.kind = op == "not" ? Not : op == "-" ? Neg : Pos;
            const int child = add(o["e"], names);
            node.first = int(children.size());
            node.count = 1;
            children.push_back(child);
        } else if (k == "bin") {
            node.kind = Bin;
            node.op = ops.value(o["op"].toString(), Add);
            const int l = add(o["l"], names);
            const int r = add(o["r"], names);
            node.first = int(children.size());
            node.count = 2;
            children.push_back(l);
            children.push_back(r);
        } else if (k == "call") {
            node.kind = Call;
            node.name = o["fn"].toString();
            node.fn = builtins().value(node.name, nullptr);
            std::vector<int> args;
            for (const QJsonValue &a : o["args"].toArray())
                args.push_back(add(a, names));
            node.first = int(children.size());
            node.count = int(args.size());
            children.insert(children.end(), args.begin(), args.end());
        } else {
            node.number = nan;
        }
    }
    nodes.push_back(node);
    return int(nodes.size()) - 1;
}

Value Expr::eval(const Scope &scope) const
{
    if (root < 0)
        return Value::of(nan);
    return evalNode(root, scope);
}

Value Expr::evalNode(int i, const Scope &scope) const
{
    const Node &n = nodes[i];
    switch (n.kind) {
    case Num:
        return Value::of(n.number);
    case Bool:
        return Value::of(n.number != 0);
    case Str:
        return {Value::Text, 0, n.name};
    case Slot:
        return n.slot < int(scope.size()) ? scope[n.slot] : Value::of(nan);
    case Neg:
        return Value::of(-evalNode(children[n.first], scope).toNumber());
    case Pos:
        return Value::of(evalNode(children[n.first], scope).toNumber());
    case Not:
        return Value::of(!evalNode(children[n.first], scope).truthy());
    case Bin: {
        const int l = children[n.first], r = children[n.first + 1];
        if (n.op == And)
            return Value::of(evalNode(l, scope).truthy() && evalNode(r, scope).truthy());
        if (n.op == Or)
            return Value::of(evalNode(l, scope).truthy() || evalNode(r, scope).truthy());
        const Value lv = evalNode(l, scope), rv = evalNode(r, scope);
        if (n.op == Eq || n.op == Ne) {
            const bool same = lv.kind == rv.kind && (lv.kind == Value::Text ? lv.text == rv.text : lv.number == rv.number);
            return Value::of(n.op == Eq ? same : !same);
        }
        const double a = lv.toNumber(), b = rv.toNumber();
        switch (n.op) {
        case Add: return Value::of(a + b);
        case Sub: return Value::of(a - b);
        case Mul: return Value::of(a * b);
        case Div: return Value::of(a / b);
        case Mod: return Value::of(std::fmod(a, b));
        case Pow: return Value::of(std::pow(a, b));
        case Lt: return Value::of(a < b);
        case Le: return Value::of(a <= b);
        case Gt: return Value::of(a > b);
        case Ge: return Value::of(a >= b);
        default: return Value::of(nan);
        }
    }
    case Call: {
        if (!n.fn)
            return Value::of(nan);
        double args[8];
        const int count = std::min(n.count, 8);
        for (int a = 0; a < count; a++)
            args[a] = evalNode(children[n.first + a], scope).toNumber();
        return Value::of(n.fn(args, count));
    }
    }
    return Value::of(nan);
}

QString Expr::call() const
{
    return root >= 0 && nodes[root].kind == Call ? nodes[root].name : QString();
}

bool Expr::hasArg(int i) const
{
    return root >= 0 && nodes[root].kind == Call && i < nodes[root].count;
}

double Expr::literalArg(int i) const
{
    if (!hasArg(i))
        return nan;
    const Node &a = nodes[children[nodes[root].first + i]];
    return a.kind == Num ? a.number : nan;
}

Value Expr::arg(int i, const Scope &scope) const
{
    if (!hasArg(i))
        return Value::of(nan);
    return evalNode(children[nodes[root].first + i], scope);
}

}
