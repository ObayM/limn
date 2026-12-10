import QtQuick
import Limn

Rectangle {
    id: button

    property alias text: label.text
    signal clicked

    implicitWidth: Math.max(32, label.implicitWidth + 28)
    implicitHeight: 32
    radius: SceneTheme.radiusButton
    color: input.containsMouse ? SceneTheme.hover : "transparent"
    border.color: input.containsMouse ? SceneTheme.inputLineHover : SceneTheme.inputLine
    scale: input.pressed && SceneTheme.motion ? SceneTheme.pressScale : 1
    activeFocusOnTab: true
    Keys.onSpacePressed: clicked()
    Keys.onReturnPressed: clicked()

    Behavior on scale {
        NumberAnimation {
            duration: SceneTheme.pressDuration
            easing.type: Easing.BezierSpline
            easing.bezierCurve: SceneTheme.spring
        }
    }

    Behavior on border.color {
        ColorAnimation {
            duration: SceneTheme.hoverDuration
        }
    }

    Text {
        id: label

        anchors.centerIn: parent
        color: SceneTheme.text
        font.family: SceneTheme.font
        font.pixelSize: 14
        font.weight: Font.Medium
    }

    Rectangle {
        anchors.fill: parent
        anchors.margins: -3
        visible: button.activeFocus
        radius: button.radius + 3
        color: "transparent"
        border.width: 2
        border.color: SceneTheme.blueLight
    }

    MouseArea {
        id: input

        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: button.clicked()
    }
}
