import QtQuick
import Limn

Item {
    id: toggle

    required property LimnScene scene
    required property var control
    readonly property bool on: {
        scene.revision
        return scene.value(control.bind) === true
    }

    implicitWidth: name.implicitWidth + 12 + track.width
    implicitHeight: 32
    activeFocusOnTab: true
    Keys.onSpacePressed: scene.set(control.bind, !on)

    Text {
        id: name

        anchors.verticalCenter: parent.verticalCenter
        text: toggle.control.label
        color: SceneTheme.secondText
        font.family: SceneTheme.font
        font.pixelSize: 14
    }

    Rectangle {
        id: track

        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        width: 42
        height: 24
        radius: 12
        color: toggle.on ? SceneTheme.blue : SceneTheme.inputLine
        border.width: toggle.activeFocus ? 2 : 0
        border.color: SceneTheme.blueLight

        Behavior on color {
            ColorAnimation {
                duration: SceneTheme.hoverDuration
            }
        }

        Rectangle {
            width: 18
            height: 18
            radius: 9
            y: 3
            x: toggle.on ? parent.width - width - 3 : 3
            color: "white"

            Behavior on x {
                enabled: SceneTheme.motion

                NumberAnimation {
                    duration: 260
                    easing.type: Easing.BezierSpline
                    easing.bezierCurve: SceneTheme.spring
                }
            }
        }
    }

    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onClicked: toggle.scene.set(toggle.control.bind, !toggle.on)
    }
}
