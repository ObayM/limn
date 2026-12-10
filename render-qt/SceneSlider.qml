import QtQuick
import Limn

Item {
    id: slider

    required property LimnScene scene
    required property var control
    required property real labelWidth
    readonly property real value: {
        scene.revision
        return Number(scene.value(control.bind))
    }
    readonly property real span: control.max - control.min
    readonly property real fraction: span > 0 ? Math.max(0, Math.min(1, (value - control.min) / span)) : 0
    readonly property bool active: input.pressed || input.containsMouse || activeFocus

    function setFraction(f) {
        const raw = control.min + Math.max(0, Math.min(1, f)) * span
        scene.set(control.bind, control.min + Math.round((raw - control.min) / control.step) * control.step)
    }

    objectName: "slider"
    implicitWidth: 320
    implicitHeight: 36
    activeFocusOnTab: true
    Keys.onLeftPressed: scene.set(control.bind, value - control.step)
    Keys.onRightPressed: scene.set(control.bind, value + control.step)

    Text {
        id: name

        anchors.left: parent.left
        anchors.verticalCenter: parent.verticalCenter
        width: Math.min(slider.labelWidth, slider.width * 0.35)
        text: slider.control.label
        elide: Text.ElideRight
        color: SceneTheme.secondText
        font.family: SceneTheme.font
        font.pixelSize: 14
    }

    Text {
        id: readout

        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        width: Math.max(implicitWidth, 44)
        horizontalAlignment: Text.AlignRight
        text: slider.scene.format(slider.value)
        color: SceneTheme.text
        font.family: SceneTheme.font
        font.pixelSize: 14
        font.weight: Font.Medium
        font.features: SceneTheme.numbers
    }

    Item {
        id: track

        objectName: "track"
        anchors.left: name.right
        anchors.leftMargin: 16
        anchors.right: readout.left
        anchors.rightMargin: 16
        anchors.verticalCenter: parent.verticalCenter
        height: 32

        Rectangle {
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width
            height: 4
            radius: 2
            color: SceneTheme.inputLine
        }

        Rectangle {
            anchors.verticalCenter: parent.verticalCenter
            width: slider.fraction * parent.width
            height: 4
            radius: 2
            color: SceneTheme.blueLight
        }

        Rectangle {
            width: 28
            height: 28
            radius: 14
            x: slider.fraction * track.width - 14
            anchors.verticalCenter: parent.verticalCenter
            color: SceneTheme.halo
            opacity: slider.active ? 1 : 0
            scale: input.pressed ? 1.15 : 1

            Behavior on opacity {
                NumberAnimation {
                    duration: SceneTheme.hoverDuration
                }
            }

            Behavior on scale {
                enabled: SceneTheme.motion

                NumberAnimation {
                    duration: 260
                    easing.type: Easing.BezierSpline
                    easing.bezierCurve: SceneTheme.spring
                }
            }
        }

        Rectangle {
            objectName: "knob"
            width: 16
            height: 16
            radius: 8
            x: slider.fraction * track.width - 8
            anchors.verticalCenter: parent.verticalCenter
            color: "white"
        }

        Rectangle {
            visible: slider.activeFocus && !input.pressed
            width: 22
            height: 22
            radius: 11
            x: slider.fraction * track.width - 11
            anchors.verticalCenter: parent.verticalCenter
            color: "transparent"
            border.width: 2
            border.color: SceneTheme.blueLight
        }

        MouseArea {
            id: input

            anchors.fill: parent
            anchors.leftMargin: -8
            anchors.rightMargin: -8
            hoverEnabled: true
            preventStealing: true
            cursorShape: Qt.PointingHandCursor
            onPressed: mouse => {
                slider.forceActiveFocus()
                slider.setFraction((mouse.x - 8) / track.width)
            }
            onPositionChanged: mouse => {
                if (pressed)
                    slider.setFraction((mouse.x - 8) / track.width)
            }
        }
    }
}
