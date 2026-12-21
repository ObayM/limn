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
            height: 6
            radius: 3
            color: SceneTheme.inputLine
        }

        Rectangle {
            anchors.verticalCenter: parent.verticalCenter
            width: slider.fraction * parent.width
            height: 6
            radius: 3
            color: SceneTheme.blue
        }

        Rectangle {
            objectName: "knob"
            width: 20
            height: 20
            radius: 10
            x: slider.fraction * track.width - 10
            anchors.verticalCenter: parent.verticalCenter
            color: "white"
            border.width: SceneTheme.light ? 1 : 0
            border.color: SceneTheme.inputLineHover
            scale: input.pressed ? 1.3 : input.containsMouse ? 1.1 : 1

            Behavior on scale {
                enabled: SceneTheme.motion

                NumberAnimation {
                    duration: 200
                    easing.type: Easing.BezierSpline
                    easing.bezierCurve: SceneTheme.spring
                }
            }
        }

        Rectangle {
            visible: slider.activeFocus && !input.pressed
            width: 28
            height: 28
            radius: 14
            x: slider.fraction * track.width - 14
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
