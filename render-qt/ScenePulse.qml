import QtQuick

Scale {
    required property var model

    origin.x: model.box.x + model.box.width / 2
    origin.y: model.box.y + model.box.height / 2
    xScale: model.pulse
    yScale: model.pulse
}
