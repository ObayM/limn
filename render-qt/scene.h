#pragma once

#include "circuit.h"
#include "objects.h"

#include <QAbstractListModel>
#include <QElapsedTimer>
#include <QJsonArray>
#include <QTimer>
#include <QUrl>
#include <QtQml/qqmlregistration.h>

class LimnScene : public QAbstractListModel {
    Q_OBJECT
    QML_ELEMENT
    Q_PROPERTY(QString json READ json WRITE setJson NOTIFY loaded)
    Q_PROPERTY(qreal width READ width WRITE setWidth NOTIFY frameChanged)
    Q_PROPERTY(qreal height READ height NOTIFY frameChanged)
    Q_PROPERTY(QString space READ space NOTIFY loaded)
    Q_PROPERTY(QString error READ error NOTIFY loaded)
    Q_PROPERTY(QString alt READ alt NOTIFY loaded)
    Q_PROPERTY(QStringList skipped READ skipped NOTIFY loaded)
    Q_PROPERTY(QVariantList controls READ controls NOTIFY loaded)
    Q_PROPERTY(QVariant grid READ grid NOTIFY frameChanged)
    Q_PROPERTY(QVariant axes READ axes NOTIFY frameChanged)
    Q_PROPERTY(QVariant heads READ heads NOTIFY frameChanged)
    Q_PROPERTY(QVariantList ticks READ ticks NOTIFY frameChanged)
    Q_PROPERTY(QString readout READ readout NOTIFY valuesChanged)
    Q_PROPERTY(int revision READ revision NOTIFY valuesChanged)
    Q_PROPERTY(int grabbed READ grabbed NOTIFY grabbedChanged)
    Q_PROPERTY(bool turnable READ turnable NOTIFY loaded)
    Q_PROPERTY(bool pictured READ pictured NOTIFY loaded)
    Q_PROPERTY(QString notation READ notation WRITE setNotation NOTIFY notationChanged)
    Q_PROPERTY(int steps READ steps NOTIFY loaded)
    Q_PROPERTY(int step READ step NOTIFY stepChanged)
    Q_PROPERTY(QString narration READ narration NOTIFY stepChanged)
    Q_PROPERTY(QString hint READ hint NOTIFY stepChanged)
    Q_PROPERTY(bool waiting READ waiting NOTIFY valuesChanged)
    Q_PROPERTY(QStringList surrounded READ surrounded NOTIFY stepChanged)
    Q_PROPERTY(QVariantList rings READ rings NOTIFY valuesChanged)
    Q_PROPERTY(bool motion READ motion WRITE setMotion NOTIFY motionChanged)
    Q_PROPERTY(bool light READ light WRITE setLight NOTIFY lightChanged)
    Q_PROPERTY(QUrl imageFolder READ imageFolder WRITE setImageFolder NOTIFY imagesChanged)
    Q_PROPERTY(bool network READ network WRITE setNetwork NOTIFY imagesChanged)

public:
    explicit LimnScene(QObject *parent = nullptr);

    int rowCount(const QModelIndex &parent = {}) const override;
    QVariant data(const QModelIndex &index, int role) const override;
    QHash<int, QByteArray> roleNames() const override;

    QString json() const { return source; }
    void setJson(const QString &json);
    qreal width() const { return w; }
    void setWidth(qreal width);
    qreal height() const { return h; }
    QString space() const { return spaceType; }
    QString error() const { return problem; }
    QString alt() const { return altText; }
    QStringList skipped() const { return skippedTypes; }
    QVariantList controls() const { return controlList; }
    QVariant grid() const;
    QVariant axes() const;
    QVariant heads() const;
    QVariantList ticks() const;
    QString readout() const { return readoutText; }
    int revision() const { return rev; }
    int grabbed() const { return grabbedIndex; }
    bool turnable() const { return !turnAz.isEmpty() || !turnEl.isEmpty(); }
    bool pictured() const;
    QString notation() const { return mathNotation; }
    void setNotation(const QString &notation);
    int steps() const { return int(timeline.size()); }
    int step() const { return stepIndex; }
    QString narration() const;
    QString hint() const;
    bool waiting() const;
    QStringList surrounded() const { return surroundIds; }
    QVariantList rings() const { return ringList; }
    bool motion() const { return moving; }
    bool light() const { return lit; }
    void setMotion(bool motion);
    void setLight(bool light);
    QUrl imageFolder() const { return imageBase; }
    void setImageFolder(const QUrl &folder);
    bool network() const { return networkImages; }
    void setNetwork(bool allowed);

    Q_INVOKABLE qreal heightFor(qreal width) const;
    Q_INVOKABLE QVariant value(const QString &name) const;
    Q_INVOKABLE QString format(double number) const;
    Q_INVOKABLE void set(const QString &name, const QVariant &value);
    Q_INVOKABLE QVariantMap values() const;
    Q_INVOKABLE void restore(const QVariantMap &saved);
    Q_INVOKABLE int hit(qreal x, qreal y) const;
    Q_INVOKABLE bool grab(qreal x, qreal y);
    Q_INVOKABLE void drag(qreal x, qreal y);
    Q_INVOKABLE void release();
    Q_INVOKABLE void press(int control);
    Q_INVOKABLE void go(int step);
    Q_INVOKABLE QUrl imageUrl(const QString &src) const;
    Q_INVOKABLE QPointF toScene(qreal x, qreal y) const;
    Q_INVOKABLE QPointF toPixel(qreal x, qreal y) const;

signals:
    void loaded();
    void frameChanged();
    void valuesChanged();
    void grabbedChanged();
    void notationChanged();
    void stepChanged();
    void motionChanged();
    void lightChanged();
    void imagesChanged();

private:
    struct StateVar {
        QString name;
        int slot = -1;
        bool boolean = false;
        bool kept = false;
        double min = -qInf();
        double max = qInf();
        double step = 0;
        limn::Value init;
    };
    struct Tween {
        double from = 0;
        double to = 0;
        qint64 start = 0;
        double duration = 0;
        QString ease;
    };
    struct Step {
        QString narrate;
        QString hint;
        QString ease;
        double duration = 600;
        QJsonObject set;
        QJsonObject animate;
        limn::Expr wait;
        QStringList indicate;
        QStringList focus;
        QStringList surround;
    };
    struct Spotlight {
        bool lit = false;
        qint64 litAt = 0;
        double dimFrom = 1;
        double dimTo = 1;
        qint64 dimAt = 0;
    };

    void load();
    void parseControls(const QJsonArray &controls);
    void rebuildFrame();
    void fitContent();
    void refresh(bool all);
    void turn(QPointF to);
    void drag3(QPointF to);
    bool assign(const QString &name, const limn::Value &value);
    void recomputeDefs();
    void measureCircuit();
    void tick();
    void parseTimeline(const QJsonArray &steps);
    QHash<QString, limn::Value> foldTo(int step) const;
    void setMany(const QHash<QString, limn::Value> &values);
    void animate(const QHash<QString, double> &targets, double duration, const QString &ease);
    void playTo(int from, int next);
    void attend(const Step &step);
    double shade(const Spotlight &s, qint64 now) const;
    double pulse(const Spotlight &s, qint64 now) const;
    bool spotlightMoving(qint64 now) const;
    void spotlight(std::vector<limn::Item> &next) const;
    void surround();
    QHash<QString, QPointF> pointPositions() const;
    const StateVar *stateVar(const QString &name) const;
    QString sceneText(const QString &text) const;

    QString source;
    QString mathNotation = QStringLiteral("latin");
    qreal w = 0;
    qreal h = 0;
    QString spaceType;
    QString problem;
    QString altText;
    QStringList skippedTypes;
    QVariantList controlList;
    QJsonArray controlJson;
    double xMin = -5, xMax = 5, yMin = -5, yMax = 5, zMin = -5, zMax = 5;
    bool showGrid = false;
    bool chart = false;
    bool showAxes = true;
    bool equalAspect = false;
    QRectF authored;
    QString xTitle, yTitle;
    std::vector<limn::CategoryTick> xTicks;

    limn::Expr cameraAz, cameraEl;
    QString turnAz, turnEl;
    limn::Names names;
    limn::Scope scope;
    std::vector<StateVar> state;
    std::vector<std::pair<int, limn::Expr>> defs;
    std::vector<limn::Object> objects;
    limn::Circuit circuit;
    std::vector<limn::Item> items;
    int readoutObject = -1;
    int xSlot = -1;
    int tSlot = -1;
    limn::Frame frame;
    limn::Axes frameAxes;
    QString readoutText;
    int rev = 0;
    int grabbedIndex = -1;
    QPointF grabOffset;
    bool turning = false;
    QPointF pointer;
    limn::Vec3 grabAt{};
    double grabStart[2] = {0, 0};
    QHash<QString, Tween> tweens;
    QTimer tweenTimer;
    QElapsedTimer clock;
    std::vector<Step> timeline;
    std::vector<Spotlight> spotlights;
    int stepIndex = 0;
    QStringList surroundIds;
    QVariantList ringList;
    bool moving = true;
    bool lit = false;
    QUrl imageBase;
    bool networkImages = false;
};
