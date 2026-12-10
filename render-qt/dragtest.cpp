#include "dragtest.h"

#include "scene.h"

#include <QCoreApplication>
#include <QElapsedTimer>
#include <QMouseEvent>
#include <QQuickItem>
#include <QQuickWindow>
#include <QTextStream>
#include <QTimer>
#include <algorithm>
#include <atomic>
#include <memory>
#include <mutex>

namespace {

const int steps = 90;

struct Run {
    QQuickWindow *window = nullptr;
    LimnScene *scene = nullptr;
    QString prefix;
    std::function<void(int)> done;
    QElapsedTimer clock;
    std::mutex lock;
    std::vector<qint64> frames;
    qint64 lastSwap = 0;
    std::atomic<bool> idle = true;
    std::vector<qint64> renderCost;
    qint64 syncStart = 0;
    std::vector<qint64> handling;
    QList<QPointF> path;
    int step = 0;
    std::atomic<bool> active = false;
    QTimer watchdog;
    std::function<void()> then;
    QStringList report;
};

void send(QQuickWindow *w, QEvent::Type type, QPointF p)
{
    const Qt::MouseButton button = type == QEvent::MouseMove ? Qt::NoButton : Qt::LeftButton;
    const Qt::MouseButtons held = type == QEvent::MouseButtonRelease ? Qt::NoButton : Qt::LeftButton;
    QMouseEvent e(type, p, p, w->mapToGlobal(p), button, held, Qt::NoModifier);
    QCoreApplication::sendEvent(w, &e);
}

QString stats(std::vector<qint64> v)
{
    if (v.empty())
        return QStringLiteral("none");
    std::sort(v.begin(), v.end());
    auto ms = [](qint64 ns) { return QString::number(ns / 1e6, 'f', 2); };
    return QStringLiteral("p50 %1 ms, p95 %2 ms, max %3 ms (%4 samples)")
        .arg(ms(v[v.size() / 2]), ms(v[std::min(v.size() - 1, v.size() * 95 / 100)]), ms(v.back()))
        .arg(v.size());
}

void advance(const std::shared_ptr<Run> &run)
{
    if (!run->active)
        return;
    if (run->step >= run->path.size()) {
        run->active = false;
        run->watchdog.stop();
        send(run->window, QEvent::MouseButtonRelease, run->path.last());
        QTimer::singleShot(400, run->window, run->then);
        return;
    }
    const qint64 start = run->clock.nsecsElapsed();
    send(run->window, QEvent::MouseMove, run->path[run->step++]);
    run->handling.push_back(run->clock.nsecsElapsed() - start);
    run->watchdog.start();
}

void drag(const std::shared_ptr<Run> &run, const QList<QPointF> &path, std::function<void()> then)
{
    {
        std::lock_guard guard(run->lock);
        run->frames.clear();
        run->renderCost.clear();
        run->idle = true;
    }
    run->handling.clear();
    run->path = path;
    run->step = 1;
    run->then = std::move(then);
    run->active = true;
    send(run->window, QEvent::MouseButtonPress, path.first());
    advance(run);
}

QQuickItem *findItem(QQuickItem *root, const QString &name)
{
    if (root->objectName() == name)
        return root;
    for (QQuickItem *child : root->childItems())
        if (QQuickItem *found = findItem(child, name))
            return found;
    return nullptr;
}

QList<QPointF> line(QPointF from, QPointF to)
{
    QList<QPointF> out;
    for (int i = 0; i <= steps; i++)
        out.append(from + (to - from) * (double(i) / steps));
    return out;
}

void shoot(const std::shared_ptr<Run> &run, const QString &name)
{
    const QString path = QStringLiteral("%1-%2.png").arg(run->prefix, name);
    run->window->grabWindow().save(path);
    run->report << QStringLiteral("shot %1").arg(path);
}

QString values(const std::shared_ptr<Run> &run)
{
    QStringList parts;
    if (!run->scene->readout().isEmpty())
        parts << QStringLiteral("readout \"%1\"").arg(run->scene->readout());
    for (const QVariant &c : run->scene->controls()) {
        const QString bind = c.toMap().value("bind").toString();
        if (!bind.isEmpty())
            parts << QStringLiteral("%1 = %2").arg(bind, run->scene->value(bind).toString());
    }
    return parts.join(", ");
}

void record(const std::shared_ptr<Run> &run, const QString &what)
{
    std::lock_guard guard(run->lock);
    run->report << QStringLiteral("%1: frame interval %2").arg(what, stats(run->frames));
    run->report << QStringLiteral("%1: render thread sync+render %2").arg(what, stats(run->renderCost));
    run->report << QStringLiteral("%1: move handling on gui thread %2").arg(what, stats(run->handling));
    run->report << QStringLiteral("%1: after %2").arg(what, values(run));
}

void finish(const std::shared_ptr<Run> &run)
{
    QTextStream out(stdout);
    for (const QString &line : run->report)
        out << line << "\n";
    out.flush();
    run->done(0);
}

void sliderPhase(const std::shared_ptr<Run> &run)
{
    auto *track = findItem(run->window->contentItem(), "track");
    auto *knob = track ? findItem(track, "knob") : nullptr;
    if (!knob) {
        finish(run);
        return;
    }
    const QPointF from = knob->mapToScene({knob->width() / 2, knob->height() / 2});
    const QPointF to = track->mapToScene({track->width() * 0.12, track->height() / 2});
    run->report << QStringLiteral("slider: before %1").arg(values(run));
    drag(run, line(from, to), [run] {
        record(run, "slider");
        shoot(run, "slider");
        finish(run);
    });
}

void turnPhase(const std::shared_ptr<Run> &run)
{
    auto *plot = findItem(run->window->contentItem(), "plot");
    if (!plot || !run->scene->turnable()) {
        sliderPhase(run);
        return;
    }
    const QPointF from = plot->mapToScene({plot->width() * 0.1, plot->height() * 0.85});
    const QPointF to = from + QPointF(plot->width() * 0.3, -plot->height() * 0.25);
    run->report << QStringLiteral("turn: before %1").arg(values(run));
    drag(run, line(from, to), [run] {
        record(run, "turn");
        shoot(run, "turn");
        sliderPhase(run);
    });
}

void pointPhase(const std::shared_ptr<Run> &run)
{
    auto *plot = findItem(run->window->contentItem(), "plot");
    const QAbstractItemModel *model = run->scene;
    for (int row = 0; plot && row < model->rowCount(); row++) {
        const QModelIndex i = model->index(row, 0);
        if (!i.data(limn::DraggableRole).toBool() || !i.data(limn::VisibleRole).toBool())
            continue;
        const QPointF from = plot->mapToScene(i.data(limn::AtRole).toPointF());
        const QPointF to = from + QPointF(plot->width() * 0.22, -plot->height() * 0.12);
        run->report << QStringLiteral("point: before %1").arg(values(run));
        drag(run, line(from, to), [run] {
            record(run, "point");
            shoot(run, "point");
            turnPhase(run);
        });
        return;
    }
    turnPhase(run);
}

}

void runDragTest(QQuickWindow *window, const QString &prefix, std::function<void(int)> done)
{
    auto run = std::make_shared<Run>();
    run->window = window;
    run->scene = window->findChild<LimnScene *>();
    run->prefix = prefix.endsWith(".png") ? prefix.chopped(4) : prefix;
    run->done = std::move(done);
    run->clock.start();
    run->watchdog.setInterval(100);
    run->watchdog.setSingleShot(true);
    QObject::connect(&run->watchdog, &QTimer::timeout, window, [run] {
        run->idle = true;
        advance(run);
    });
    QObject::connect(window, &QQuickWindow::beforeSynchronizing, window, [run] {
        std::lock_guard guard(run->lock);
        run->syncStart = run->clock.nsecsElapsed();
    }, Qt::DirectConnection);
    QObject::connect(window, &QQuickWindow::afterRendering, window, [run] {
        std::lock_guard guard(run->lock);
        if (run->active)
            run->renderCost.push_back(run->clock.nsecsElapsed() - run->syncStart);
    }, Qt::DirectConnection);
    QObject::connect(window, &QQuickWindow::frameSwapped, window, [run] {
        {
            std::lock_guard guard(run->lock);
            const qint64 now = run->clock.nsecsElapsed();
            if (run->active && !run->idle)
                run->frames.push_back(now - run->lastSwap);
            run->lastSwap = now;
            run->idle = false;
        }
        QMetaObject::invokeMethod(run->window, [run] { advance(run); }, Qt::QueuedConnection);
    }, Qt::DirectConnection);
    QTimer::singleShot(800, window, [run] {
        if (!run->scene) {
            run->done(1);
            return;
        }
        shoot(run, "before");
        pointPhase(run);
    });
}
