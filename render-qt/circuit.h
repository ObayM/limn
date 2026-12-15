#pragma once

#include "objects.h"

namespace limn {

class Circuit {
public:
    struct Link {
        double at = 0;
        int sense = 1;
        double loop = 0;
        bool linked = false;
        bool looped = false;
    };

    struct Wired {
        QString id;
        CircuitPart part;
        Expr visibleIf;
        int from = -1, to = -1, to2 = -1;
        int group = 0;
        int bind = -1;
        int iSlot = -1, vSlot = -1, pSlot = -1, reqSlot = -1, shortSlot = -1;
        double full = 1;
        Link link;
    };

    struct Group {
        int key = 0;
        bool several = false;
        std::vector<int> members;
        bool shorted = false;
        std::vector<double> potential;
        std::vector<int> degree;
    };

    struct Solution {
        std::vector<double> potential;
        std::vector<double> current;
        std::vector<int> degree;
        bool shorted = false;
        std::vector<std::pair<int, Value>> readings;
    };

    void load(const std::vector<Object> &objects, const QJsonObject &space, Names &names);
    void measure(const std::vector<Scope> &reach);
    void solve(Scope &scope);
    bool empty() const { return wired.empty(); }
    int index(const QString &id) const { return ids.value(id, -1); }
    QString carriers(const Scope &scope) const;

    bool visible(const Wired &w, const Scope &s) const;
    bool closed(const Wired &w, const Scope &s) const;
    bool thrown(const Wired &w, const Scope &s) const;
    bool opened(const Wired &w, const Scope &s) const;
    double power(const Wired &w, const Group &g, const std::vector<double> &current) const;
    Solution solveGroup(const Group &g, const Scope &s) const;

    std::vector<Wired> wired;
    std::vector<Group> groups;
    std::vector<double> current;
    double iref = 1;
    int nodes = 0;

private:
    double rin(const Wired &w, const Scope &s) const;
    void chain(const Group &g);

    QHash<QString, int> ids;
    QString fixedCarriers;
    int carriersSlot = -1;
    int reqSlot = -1;
    int shortSlot = -1;
};

void part(const Object &o, const Context &c, Item &it);

}
