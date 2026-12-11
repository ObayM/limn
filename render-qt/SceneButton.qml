import QtQuick
import Limn

Rectangle {
    id: button

    property alias text: label.text
    property string icon
    property bool solidIcon: false
    property bool primary: false
    signal clicked

    implicitWidth: Math.max(32, content.implicitWidth + (label.text === "" ? 16 : 28))
    implicitHeight: 32
    radius: SceneTheme.radiusButton
    color: !enabled ? "transparent" : primary ? (input.containsMouse ? SceneTheme.blueLight : SceneTheme.blue) : input.containsMouse ? SceneTheme.hover : "transparent"
    border.color: primary && enabled ? color : input.containsMouse ? SceneTheme.inputLineHover : SceneTheme.inputLine
    scale: input.pressed && SceneTheme.motion ? SceneTheme.pressScale : 1
    activeFocusOnTab: true
    Accessible.role: Accessible.Button
    Accessible.name: label.text
    Accessible.onPressAction: clicked()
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

    Row {
        id: content

        anchors.centerIn: parent
        spacing: 6

        SceneIcon {
            visible: button.icon !== ""
            anchors.verticalCenter: parent.verticalCenter
            path: button.icon
            color: label.color
            solid: button.solidIcon
        }

        Text {
            id: label

            visible: text !== ""
            anchors.verticalCenter: parent.verticalCenter
            color: !button.enabled ? SceneTheme.faintText : button.primary ? "white" : SceneTheme.text
            font.family: SceneTheme.font
            font.pixelSize: 14
            font.weight: Font.Medium
        }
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
