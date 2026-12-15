#include "circuit.h"

#include "artex.h"

#include <QFontMetricsF>
#include <QJsonObject>
#include <QLineF>
#include <QRegularExpression>
#include <algorithm>
#include <cmath>
#include <limits>
#include <map>
#include <numbers>
#include <numeric>
#include <optional>

namespace limn {

namespace {

const double nan = std::numeric_limits<double>::quiet_NaN();
const double inf = std::numeric_limits<double>::infinity();
const double topSpeed = 72;
const double maxSpeed = 300;
const double beadGap = 30;
const QColor labelInk("#f5f5f5");

struct Element {
    enum Kind { Wire, Open, Resistor, Battery };
    int part;
    Kind kind;
    int a, b;
    double ohm = 0, emf = 0, rin = 0;
};

struct Solved {
    std::vector<double> V;
    std::vector<double> I;
    bool shorted = false;
};

using Matrix = std::vector<std::vector<double>>;

bool finitePositive(double x) { return x > 0 && std::isfinite(x); }

double clean(double v) { return std::isfinite(v) ? QString::number(v, 'g', 12).toDouble() : v; }

bool isAuto(const QString &id) { return id.startsWith(QStringLiteral("__")); }

double number(const Expr &e, const Scope &s) { return e.valid() ? e.number(s) : 0; }

std::optional<std::vector<double>> solveLinear(Matrix m)
{
    const size_t n = m.size();
    double scale = 0;
    for (const auto &row : m)
        for (size_t k = 0; k < n; k++)
            scale = std::max(scale, std::abs(row[k]));
    for (size_t c = 0; c < n; c++) {
        size_t p = c;
        for (size_t r = c + 1; r < n; r++)
            if (std::abs(m[r][c]) > std::abs(m[p][c]))
                p = r;
        if (std::abs(m[p][c]) <= scale * 1e-13)
            return std::nullopt;
        std::swap(m[c], m[p]);
        for (size_t r = 0; r < n; r++) {
            if (r == c)
                continue;
            const double f = m[r][c] / m[c][c];
            if (f != 0)
                for (size_t k = c; k <= n; k++)
                    m[r][k] -= f * m[c][k];
        }
    }
    std::vector<double> x(n);
    for (size_t i = 0; i < n; i++)
        x[i] = m[i][n] / m[i][i];
    return x;
}

Solved solveCircuit(const std::vector<Element> &elements, int count)
{
    struct Branch {
        const Element *e;
        Element::Kind type;
        double g = 0, emf = 0, rin = 0;
    };
    std::vector<Branch> branches;
    for (const Element &e : elements) {
        Branch br{&e, e.kind};
        if (e.kind == Element::Resistor) {
            if (e.ohm == 0)
                br.type = Element::Wire;
            else if (finitePositive(e.ohm))
                br.g = 1 / e.ohm;
            else
                br.type = Element::Open;
        } else if (e.kind == Element::Battery) {
            br.emf = std::isfinite(e.emf) ? e.emf : 0;
            br.rin = finitePositive(e.rin) ? e.rin : 0;
            if (br.emf == 0 && br.rin == 0)
                br.type = Element::Wire;
        }
        branches.push_back(br);
    }
    auto slot = [&](const Branch &br) { return size_t(br.e - elements.data()); };

    std::vector<int> nodes;
    std::vector<char> listed(count, 0);
    for (const Element &e : elements)
        for (int n : {e.a, e.b})
            if (!listed[n]) {
                listed[n] = 1;
                nodes.push_back(n);
            }

    std::vector<int> parent(count);
    std::iota(parent.begin(), parent.end(), 0);
    auto find = [&](int n) {
        int root = n;
        while (parent[root] != root)
            root = parent[root];
        parent[n] = root;
        return root;
    };
    for (const Branch &br : branches)
        if (br.type == Element::Wire) {
            const int a = find(br.e->a), b = find(br.e->b);
            parent[a] = b;
        }

    std::vector<const Branch *> batteries;
    for (const Branch &br : branches)
        if (br.type == Element::Battery)
            batteries.push_back(&br);
    auto shorted = [&] {
        Solved s;
        s.V.assign(count, nan);
        s.I.assign(elements.size(), nan);
        s.shorted = true;
        return s;
    };
    for (const Branch *bat : batteries)
        if (bat->rin == 0 && find(bat->e->a) == find(bat->e->b))
            return shorted();

    std::vector<std::vector<int>> adj(count);
    for (const Branch &br : branches) {
        if (br.type != Element::Resistor && br.type != Element::Battery)
            continue;
        const int a = find(br.e->a), b = find(br.e->b);
        adj[a].push_back(b);
        adj[b].push_back(a);
    }

    std::vector<int> reference(count, -1), reached;
    for (const Branch *bat : batteries) {
        const int root = find(bat->e->b);
        if (reference[root] >= 0)
            continue;
        reference[root] = root;
        reached.push_back(root);
        std::vector<int> stack{root};
        while (!stack.empty()) {
            const int at = stack.back();
            stack.pop_back();
            for (int next : adj[at]) {
                if (reference[next] >= 0)
                    continue;
                reference[next] = root;
                reached.push_back(next);
                stack.push_back(next);
            }
        }
    }

    std::vector<int> col(count, -1);
    int nv = 0;
    for (int s : reached)
        if (reference[s] != s)
            col[s] = nv++;
    const int size = nv + int(batteries.size());
    Matrix m(size, std::vector<double>(size + 1, 0));
    for (const Branch &br : branches) {
        if (br.type != Element::Resistor)
            continue;
        const int a = col[find(br.e->a)], b = col[find(br.e->b)];
        if (a >= 0)
            m[a][a] += br.g;
        if (b >= 0)
            m[b][b] += br.g;
        if (a >= 0 && b >= 0) {
            m[a][b] -= br.g;
            m[b][a] -= br.g;
        }
    }
    for (size_t k = 0; k < batteries.size(); k++) {
        const Branch &bat = *batteries[k];
        const int row = nv + int(k);
        const int a = col[find(bat.e->a)], b = col[find(bat.e->b)];
        if (a >= 0) {
            m[a][row] += 1;
            m[row][a] += 1;
        }
        if (b >= 0) {
            m[b][row] -= 1;
            m[row][b] -= 1;
        }
        m[row][row] -= bat.rin;
        m[row][size] = bat.emf;
    }

    const auto x = solveLinear(m);
    if (!x)
        return shorted();

    Solved out;
    out.V.assign(count, nan);
    for (int n : nodes) {
        const int s = find(n);
        if (reference[s] >= 0)
            out.V[n] = col[s] < 0 ? 0 : (*x)[col[s]];
    }
    out.I.assign(elements.size(), 0);
    std::vector<double> leaving(count, 0);
    auto flow = [&](const Branch &br, double current) {
        out.I[slot(br)] = current;
        leaving[br.e->a] += current;
        leaving[br.e->b] -= current;
    };
    for (const Branch &br : branches)
        if (br.type == Element::Resistor && reference[find(br.e->a)] >= 0)
            flow(br, (out.V[br.e->a] - out.V[br.e->b]) * br.g);
    for (size_t k = 0; k < batteries.size(); k++)
        flow(*batteries[k], (*x)[nv + k]);

    std::vector<std::vector<int>> groups(count);
    std::vector<int> roots;
    for (int n : nodes) {
        const int s = find(n);
        if (reference[s] < 0)
            continue;
        if (groups[s].empty())
            roots.push_back(s);
        groups[s].push_back(n);
    }
    for (int s : roots) {
        const std::vector<int> &group = groups[s];
        if (group.size() < 2)
            continue;
        const int size = int(group.size()) - 1;
        std::vector<int> idx(count, -1);
        for (int i = 0; i < size; i++)
            idx[group[i + 1]] = i;
        Matrix lap(size, std::vector<double>(size + 1, 0));
        std::vector<const Branch *> wires;
        for (const Branch &br : branches)
            if (br.type == Element::Wire && find(br.e->a) == s)
                wires.push_back(&br);
        for (const Branch *w : wires) {
            const int a = idx[w->e->a], b = idx[w->e->b];
            if (a >= 0)
                lap[a][a] += 1;
            if (b >= 0)
                lap[b][b] += 1;
            if (a >= 0 && b >= 0) {
                lap[a][b] -= 1;
                lap[b][a] -= 1;
            }
        }
        for (int i = 0; i < size; i++)
            lap[i][size] = -leaving[group[i + 1]];
        const std::vector<double> phi = solveLinear(lap).value_or(std::vector<double>(size, 0));
        auto at = [&](int n) { return idx[n] < 0 ? 0.0 : phi[idx[n]]; };
        for (const Branch *w : wires)
            out.I[slot(*w)] = at(w->e->a) - at(w->e->b);
    }
    return out;
}

double evenGap(double loop)
{
    if (!(loop > 0) || !std::isfinite(loop))
        return beadGap;
    return loop / std::max(1.0, std::round(loop / beadGap));
}

QString meterNumber(double x, QString &unit)
{
    if (!std::isfinite(x))
        return QStringLiteral("?");
    const double size = std::abs(x);
    const double scale = size == 0 || size >= 0.1 ? 1 : size >= 1e-4 ? 1e3 : 1e6;
    unit.prepend(scale == 1 ? QString() : scale == 1e3 ? QStringLiteral("m") : QStringLiteral("µ"));
    const double shown = x * scale;
    return QString::number(shown, 'f', std::abs(shown) >= 10 ? 1 : 2);
}

double textWidth(const QString &text)
{
    static const QFontMetricsF metrics = [] {
        QFont font(QStringLiteral("Inter"));
        font.setPixelSize(16);
        font.setWeight(QFont::Medium);
        return QFontMetricsF(font);
    }();
    return metrics.horizontalAdvance(text);
}

}

void Circuit::load(const std::vector<Object> &objects, const QJsonObject &space, Names &names)
{
    *this = {};
    std::map<std::pair<double, double>, int> points;
    auto node = [&](QPointF p) {
        auto round = [](double v) { return std::floor(v * 1e6 + 0.5) / 1e6 + 0.0; };
        return points.try_emplace({round(p.x()), round(p.y())}, int(points.size())).first->second;
    };
    std::map<int, int> keys;
    bool several = false;
    for (const Object &o : objects) {
        if (o.type != "part")
            continue;
        Wired w;
        w.id = o.id;
        w.part = o.part;
        w.visibleIf = o.visibleIf;
        w.from = node(o.part.from);
        w.to = node(o.part.to);
        if (o.part.forked)
            w.to2 = node(o.part.to2);
        if (!o.part.bind.isEmpty())
            w.bind = names.slot(o.part.bind);
        const int key = std::max(0, o.part.circuit);
        several |= o.part.circuit >= 0;
        if (!keys.count(key))
            keys[key] = 0;
        w.group = key;
        ids.insert(o.id, int(wired.size()));
        wired.push_back(w);
    }
    nodes = int(points.size());
    for (auto &[key, at] : keys) {
        at = int(groups.size());
        groups.emplace_back().key = key;
    }
    int batteries = 0;
    for (int i = 0; i < int(wired.size()); i++) {
        Wired &w = wired[i];
        w.group = keys[w.group];
        Group &g = groups[w.group];
        g.members.push_back(i);
        g.several = several;
        batteries += w.part.kind == "battery";
        if (isAuto(w.id))
            continue;
        if (w.part.kind == "node") {
            w.vSlot = names.slot("V_" + w.id);
        } else if (w.part.kind == "switch2") {
            w.iSlot = names.slot("I_" + w.id);
        } else {
            w.iSlot = names.slot("I_" + w.id);
            w.vSlot = names.slot("V_" + w.id);
            w.pSlot = names.slot("P_" + w.id);
        }
    }
    for (const Group &g : groups) {
        std::vector<int> found;
        for (int i : g.members)
            if (wired[i].part.kind == "battery")
                found.push_back(i);
        if (found.size() == 1 && !isAuto(wired[found[0]].id)) {
            wired[found[0]].reqSlot = names.slot("Req_" + wired[found[0]].id);
            wired[found[0]].shortSlot = names.slot("short_" + wired[found[0]].id);
        }
    }
    if (!several && !wired.empty()) {
        if (batteries == 1)
            reqSlot = names.slot("Req");
        shortSlot = names.slot("short");
    }
    const QJsonValue carried = space["carriers"];
    if (carried.isObject())
        carriersSlot = names.slot(carried["bind"].toString());
    else
        fixedCarriers = carried.toString();
    current.assign(wired.size(), 0);
    for (const Group &g : groups)
        chain(g);
}

QString Circuit::carriers(const Scope &scope) const
{
    static const QStringList known = {"conventional", "electrons", "both"};
    const QString picked = carriersSlot >= 0 ? scope[carriersSlot].text : fixedCarriers;
    return known.contains(picked) ? picked : known.first();
}

bool Circuit::visible(const Wired &w, const Scope &s) const
{
    return !w.visibleIf.valid() || w.visibleIf.truthy(s);
}

bool Circuit::closed(const Wired &w, const Scope &s) const
{
    if (w.bind >= 0)
        return s[w.bind].kind == Value::Boolean && s[w.bind].number != 0;
    return !w.part.closed.valid() || w.part.closed.truthy(s);
}

bool Circuit::thrown(const Wired &w, const Scope &s) const
{
    if (w.bind >= 0)
        return s[w.bind].kind == Value::Boolean && s[w.bind].number != 0;
    return w.part.thrown.valid() && w.part.thrown.truthy(s);
}

bool Circuit::opened(const Wired &w, const Scope &s) const
{
    return w.part.open.valid() && w.part.open.truthy(s);
}

double Circuit::rin(const Wired &w, const Scope &s) const
{
    const double r = number(w.part.rin, s);
    return r > 0 && std::isfinite(r) ? r : 0;
}

Circuit::Solution Circuit::solveGroup(const Group &g, const Scope &s) const
{
    std::vector<Element> elements;
    std::vector<int> live;
    for (int i : g.members) {
        const Wired &w = wired[i];
        if (!visible(w, s))
            continue;
        live.push_back(i);
        const QString &kind = w.part.kind;
        if (kind == "wire" || kind == "ammeter")
            elements.push_back({i, Element::Wire, w.from, w.to});
        else if (kind == "voltmeter")
            elements.push_back({i, Element::Open, w.from, w.to});
        else if (kind == "switch")
            elements.push_back({i, closed(w, s) ? Element::Wire : Element::Open, w.from, w.to});
        else if (kind == "switch2" && !opened(w, s) && (thrown(w, s) ? w.to2 : w.to) >= 0)
            elements.push_back({i, Element::Wire, w.from, thrown(w, s) ? w.to2 : w.to});
        else if (kind == "resistor" || kind == "lamp" || kind == "rheostat")
            elements.push_back({i, Element::Resistor, w.from, w.to, number(w.part.ohm, s)});
        else if (kind == "battery")
            elements.push_back({i, Element::Battery, w.to, w.from, 0, number(w.part.emf, s), rin(w, s)});
    }
    const Solved solved = solveCircuit(elements, nodes);

    Solution out;
    out.potential = solved.V;
    out.shorted = solved.shorted;
    out.current.assign(wired.size(), 0);
    for (size_t k = 0; k < elements.size(); k++)
        out.current[elements[k].part] = solved.I[k];
    for (int i : g.members)
        if (wired[i].part.kind == "battery")
            out.current[i] = -out.current[i];

    auto potential = [&](int n) { return n >= 0 ? solved.V[n] : nan; };
    auto put = [&](int slot, Value v) {
        if (slot >= 0)
            out.readings.emplace_back(slot, v);
    };
    if (!g.several)
        put(shortSlot, Value::of(solved.shorted));
    int named = -1, batteries = 0;
    for (int i : g.members) {
        const Wired &w = wired[i];
        if (w.part.kind == "battery") {
            named = i;
            batteries++;
        }
        if (isAuto(w.id))
            continue;
        if (w.part.kind == "node") {
            put(w.vSlot, Value::of(clean(potential(w.from))));
            continue;
        }
        if (w.part.kind == "switch2") {
            put(w.iSlot, Value::of(clean(solved.shorted ? nan : std::abs(out.current[i]))));
            continue;
        }
        const double drop = std::abs(potential(w.from) - potential(w.to));
        const double v = solved.shorted ? nan : std::isfinite(drop) ? drop : 0;
        const double current = solved.shorted ? nan : std::abs(out.current[i]);
        put(w.iSlot, Value::of(clean(current)));
        put(w.vSlot, Value::of(clean(v)));
        put(w.pSlot, Value::of(clean(v * current)));
    }
    if (batteries == 1) {
        const Wired &bat = wired[named];
        const bool live = visible(bat, s);
        const double emf = live ? number(bat.part.emf, s) : 0;
        std::optional<Solved> probe;
        if (live && emf == 0 && !solved.shorted) {
            std::vector<Element> probed = elements;
            for (Element &e : probed)
                if (e.part == named && e.kind == Element::Battery)
                    e.emf = 1;
            probe = solveCircuit(probed, nodes);
        }
        double current = 0;
        if (live && probe) {
            for (size_t k = 0; k < elements.size(); k++)
                if (elements[k].part == named)
                    current = std::abs(probe->I[k]);
        } else if (live) {
            current = std::abs(out.current[named]);
        }
        const double req = live && !solved.shorted && current > 1e-12 ? clean((probe ? 1 : emf) / current - rin(bat, s)) : inf;
        if (!g.several)
            put(reqSlot, Value::of(req));
        put(bat.reqSlot, Value::of(req));
        put(bat.shortSlot, Value::of(solved.shorted));
    }

    out.degree.assign(nodes, 0);
    for (int i : live) {
        const Wired &w = wired[i];
        if (w.part.kind == "node")
            continue;
        for (int n : {w.from, w.to, w.to2})
            if (n >= 0)
                out.degree[n]++;
    }
    return out;
}

double Circuit::power(const Wired &w, const Group &g, const std::vector<double> &current) const
{
    if (g.shorted)
        return nan;
    const double drop = std::abs(g.potential[w.from] - g.potential[w.to]);
    return std::isfinite(drop) ? drop * std::abs(current[&w - wired.data()]) : 0;
}

void Circuit::solve(Scope &scope)
{
    for (Group &g : groups) {
        Solution s = solveGroup(g, scope);
        for (const auto &[slot, v] : s.readings)
            scope[slot] = v;
        for (int i : g.members)
            current[i] = s.current[i];
        g.shorted = s.shorted;
        g.potential = std::move(s.potential);
        g.degree = std::move(s.degree);
    }
}

void Circuit::measure(const std::vector<Scope> &reach)
{
    auto closeAll = [&](Scope s) {
        for (const Wired &w : wired)
            if (w.bind >= 0 && (w.part.kind == "switch" || w.part.kind == "switch2"))
                s[w.bind] = Value::of(true);
        return s;
    };
    std::vector<Scope> tries;
    for (const Scope &s : reach) {
        tries.push_back(s);
        tries.push_back(closeAll(s));
    }
    double brightest = 0;
    iref = 0;
    for (const Scope &s : tries) {
        double lit = 0, biggest = 0;
        for (const Group &g : groups) {
            Solution solved = solveGroup(g, s);
            Group look = g;
            look.shorted = solved.shorted;
            look.potential = solved.potential;
            for (int i : g.members) {
                const double p = wired[i].part.kind == "lamp" ? power(wired[i], look, solved.current) : 0;
                if (std::isfinite(p))
                    lit = std::max(lit, p);
                if (std::isfinite(solved.current[i]))
                    biggest = std::max(biggest, std::abs(solved.current[i]));
            }
        }
        brightest = std::max(brightest, lit);
        if (iref == 0 && biggest > 1e-12)
            iref = biggest;
    }
    if (iref == 0)
        iref = 1;
    for (Wired &w : wired)
        if (w.part.kind == "lamp")
            w.full = w.part.full > 0 ? w.part.full : brightest > 0 ? brightest : 1;
}

void Circuit::chain(const Group &g)
{
    std::vector<int> segs;
    for (int i : g.members)
        if (wired[i].part.kind != "node" && wired[i].part.kind != "switch2")
            segs.push_back(i);
    std::vector<std::vector<int>> meets(nodes);
    std::vector<int> order;
    for (int i : segs)
        for (int n : {wired[i].from, wired[i].to}) {
            if (meets[n].empty())
                order.push_back(n);
            meets[n].push_back(i);
        }
    auto length = [&](int i) { return QLineF(wired[i].part.from, wired[i].part.to).length(); };
    auto walk = [&](int first, int entry, std::vector<int> &seen) {
        int part = first, node = entry;
        double at = 0;
        while (part >= 0 && !wired[part].link.linked) {
            seen.push_back(part);
            Wired &w = wired[part];
            const bool forward = w.from == node;
            w.link.at = forward ? at : at + length(part);
            w.link.sense = forward ? 1 : -1;
            w.link.linked = true;
            at += length(part);
            node = forward ? w.to : w.from;
            const std::vector<int> &here = meets[node];
            const int prev = part;
            part = here.size() != 2 ? -1 : here[0] != prev ? here[0] : here[1] != prev ? here[1] : -1;
        }
        return at;
    };
    std::vector<int> seen;
    for (int n : order)
        if (meets[n].size() != 2)
            for (int i : meets[n])
                walk(i, n, seen);
    for (int i : segs) {
        seen.clear();
        const double at = walk(i, wired[i].from, seen);
        for (int id : seen) {
            wired[id].link.loop = at;
            wired[id].link.looped = true;
        }
    }
}

void part(const Object &o, const Context &c, Item &it)
{
    const int index = c.circuit ? c.circuit->index(o.id) : -1;
    if (index < 0) {
        it.visible = false;
        return;
    }
    const Circuit &k = *c.circuit;
    const Circuit::Wired &w = k.wired[index];
    const Circuit::Group &g = k.groups[w.group];
    const Frame &f = c.frame;
    const Scope &s = c.scope;
    const QString &kind = w.part.kind;
    auto px = [&](QPointF p) { return QPointF(f.toX(p.x()), f.toY(p.y())); };
    auto finite = [](QPointF p) { return std::isfinite(p.x()) && std::isfinite(p.y()); };

    const bool thrown = kind == "switch2" && k.thrown(w, s);
    const bool rested = kind == "switch2" && k.opened(w, s);
    const QPointF a = px(w.part.from), b = px(thrown && w.part.forked ? w.part.to2 : w.part.to);
    if (!finite(a) || !finite(b)) {
        it.visible = false;
        return;
    }
    it.color = labelInk;
    it.size = 16;
    QString text = o.label.isEmpty() ? (kind == "node" ? o.id : QString()) : o.label.eval(s);
    if (text.size() > 2 && text.startsWith('$') && text.endsWith('$')) {
        text = text.mid(1, text.size() - 2);
        it.tex = true;
    }
    it.text = text;
    QVariantMap m{{"kind", kind}};

    if (kind == "node") {
        m["at"] = a;
        it.labelAt = a + QPointF(-12, -12);
        it.anchor = 2;
        it.box = QRectF(a - QPointF(7, 7), QSizeF(14, 14));
        it.part = m;
        return;
    }

    const double length = QLineF(a, b).length();
    const QPointF u = length > 0 ? (b - a) / length : QPointF(1, 0);
    const QPointF mid = (a + b) / 2, centre(f.W / 2, f.H / 2);
    const double flip = QPointF::dotProduct(mid - centre, QPointF(-u.y(), u.x())) < 0 ? -1 : 1;
    const QPointF n = QPointF(-u.y(), u.x()) * flip;
    const bool inner = kind == "battery" && w.part.inner.valid() && w.part.inner.truthy(s);
    static const QHash<QString, double> reaches = {
        {"lamp", 62}, {"battery", 62}, {"resistor", 36}, {"rheostat", 38}, {"switch", 42},
        {"ammeter", 42}, {"voltmeter", 42}, {"wire", 0}, {"switch2", 0},
    };
    static const QHash<QString, double> halfWidths = {
        {"lamp", 20}, {"battery", 26}, {"resistor", 14}, {"rheostat", 24}, {"switch", 12},
        {"ammeter", 40}, {"voltmeter", 40}, {"wire", 6}, {"switch2", 12},
    };
    const double reach = inner ? 108 : reaches.value(kind);
    const double size = reach > 0 ? std::clamp((length / 2 - 4) / reach, 0.0, 0.85) : 1;
    const double halfWidth = (inner ? 40 : halfWidths.value(kind)) * size;
    const double angle = std::atan2(u.y(), u.x()) * 180 / std::numbers::pi;
    m.insert({{"mid", mid}, {"angle", angle}, {"size", size}, {"flip", flip}});

    if (kind == "switch") {
        const double gap = 30 * size;
        it.strokes = {QPolygonF{a, mid - u * gap}, QPolygonF{mid + u * gap, b}};
    } else if (kind != "switch2") {
        it.strokes = {QPolygonF{a, b}};
    }

    QVariantList junctions;
    for (int node : {w.from, w.to, w.to2})
        if (node >= 0 && g.degree.size() > size_t(node) && g.degree[node] >= 3)
            junctions.append(px(node == w.from ? w.part.from : node == w.to ? w.part.to : w.part.to2));
    m["junctions"] = junctions;

    const double current = k.current[index];
    const double scale = std::abs(f.toX(1) - f.toX(0));
    const double speed = std::isfinite(current) ? std::clamp(topSpeed * current / k.iref, -maxSpeed, maxSpeed) : 0;
    const bool open = (kind == "switch" && !k.closed(w, s)) || rested;
    m.insert({
        {"a", a}, {"b", b}, {"length", length},
        {"speed", std::abs(speed) < 1e-9 ? 0.0 : speed},
        {"offset", w.link.linked ? w.link.sense * w.link.at * scale : 0.0},
        {"gap", w.link.looped ? evenGap(w.link.loop * scale) : beadGap},
        {"beads", !open}, {"carriers", k.carriers(s)},
    });

    QRectF body(mid - QPointF(reach * size, halfWidth), mid + QPointF(reach * size, halfWidth));
    if (kind == "lamp") {
        const double power = k.power(w, g, k.current) / (w.full > 0 ? w.full : 1);
        m["glow"] = std::isfinite(power) ? std::clamp(power, 0.0, 1.0) : 0.0;
    } else if (kind == "battery") {
        m["inner"] = inner;
    } else if (kind == "switch") {
        it.draggable = w.bind >= 0;
        it.at = mid + n * 6 * size;
        m.insert({{"closed", k.closed(w, s)}, {"touch", w.bind >= 0}});
    } else if (kind == "switch2" && w.part.forked) {
        const QPointF throwA = px(w.part.to), throwB = px(w.part.to2);
        auto bearing = [&](QPointF p) { return std::atan2(p.y() - a.y(), p.x() - a.x()) * 180 / std::numbers::pi; };
        const double first = bearing(throwA);
        const double turn = std::fmod(bearing(throwB) - first + 540, 360) - 180;
        const double lever = rested ? 0.85 * std::min(QLineF(a, throwA).length(), QLineF(a, throwB).length()) : length;
        const double heading = rested ? first + turn / 2 : first + (thrown ? turn : 0);
        const double radians = heading * std::numbers::pi / 180;
        it.draggable = w.bind >= 0;
        it.at = a + QPointF(std::cos(radians), std::sin(radians)) * lever / 2;
        m.insert({{"throwA", throwA}, {"throwB", throwB}, {"heading", heading}, {"lever", lever}, {"touch", w.bind >= 0}});
        body = QRectF(a, throwA).normalized() | QRectF(a, throwB).normalized();
        body.adjust(-12, -12, 12, 12);
    } else if (kind == "ammeter" || kind == "voltmeter") {
        const bool amps = kind == "ammeter";
        double value = nan;
        if (!g.shorted) {
            const double drop = g.potential[w.from] - g.potential[w.to];
            value = amps ? std::abs(k.current[index]) : std::isfinite(drop) ? std::abs(drop) : 0;
        }
        QString unit = amps ? QStringLiteral("A") : QStringLiteral("V");
        const QString shown = w.part.blind ? QStringLiteral("?") : meterNumber(value, unit);
        m.insert({{"reading", c.arabic ? arabicSceneText(shown) : shown}, {"unit", c.arabic ? arabicSceneText(unit) : unit}});
    }
    if (kind != "switch2") {
        const double across = kind == "switch" ? 40 * size : halfWidth;
        QPolygonF corners;
        for (QPointF corner : {QPointF(-1, -1), QPointF(1, -1), QPointF(1, 1), QPointF(-1, 1)})
            corners.append(mid + u * corner.x() * reach * size + n * corner.y() * across);
        body = corners.boundingRect();
    }
    it.box = body;
    it.part = m;

    if (text.isEmpty())
        return;
    QList<QLineF> others;
    for (int i : g.members) {
        const Circuit::Wired &q = k.wired[i];
        if (i != index && q.part.kind != "node" && k.visible(q, s))
            others.append(QLineF(px(q.part.from), px(q.part.to)));
    }
    const double gap = halfWidth + 12;
    static const QRegularExpression command(QStringLiteral("\\\\[A-Za-z]+")), markup(QStringLiteral("[{}^_]"));
    const double width = it.tex ? QString(text).replace(command, QStringLiteral("x")).remove(markup).size() * 9 : textWidth(text);
    auto place = [&](QPointF d) {
        const QPointF at = mid + d * gap;
        const bool sideways = std::abs(d.x()) > 0.5;
        const double x0 = sideways ? (d.x() > 0 ? at.x() : at.x() - width) : at.x() - width / 2;
        return QRectF(x0, at.y() - 9, width, 18);
    };
    auto inside = [&](QPointF d) {
        const QRectF r = place(d);
        return r.left() > 2 && r.right() < f.W - 2 && r.top() > 2 && r.bottom() < f.H - 2;
    };
    auto clear = [&](QPointF d) {
        const QRectF r = place(d).adjusted(-4, -4, 4, 4);
        for (const QLineF &l : others)
            for (int i = 0; i <= 16; i++)
                if (r.contains(l.pointAt(i / 16.0)))
                    return false;
        return true;
    };
    const QPointF first = kind == "switch" ? -n : n, second = -first;
    const QPointF d = inside(first) && clear(first) ? first : inside(second) && clear(second) ? second : inside(first) ? first : inside(second) ? second : first;
    const QPointF at = mid + d * gap;
    it.anchor = std::abs(d.x()) > 0.5 ? (d.x() > 0 ? 0 : 2) : 1;
    it.labelAt = at + QPointF(0, 0.35 * it.size);
}

}
