pragma ComponentBehavior: Bound

import QtQuick
import Limn

Column {
    id: steps

    required property LimnScene scene
    property string notation
    property bool hintShown: false
    readonly property bool atLast: scene.step >= scene.steps - 1
    readonly property real inner: width - leftPadding - rightPadding

    leftPadding: 16
    rightPadding: 16
    topPadding: 14
    bottomPadding: 14
    spacing: 12

    Connections {
        target: steps.scene

        function onStepChanged() {
            steps.hintShown = false
            if (SceneTheme.motion)
                enter.restart()
        }
    }

    ParallelAnimation {
        id: enter

        NumberAnimation {
            target: caption
            property: "opacity"
            from: 0
            to: 1
            duration: 400
            easing.type: Easing.OutQuad
        }

        NumberAnimation {
            target: rise
            property: "y"
            from: 16
            to: 0
            duration: 400
            easing.type: Easing.OutQuad
        }
    }

    LimnMathText {
        id: caption

        width: steps.inner
        visible: text !== ""
        text: steps.scene.narration
        notation: steps.notation
        color: SceneTheme.text
        font.pixelSize: 15
        lineHeight: 1.55
        transform: Translate {
            id: rise
        }
    }

    Item {
        id: hintLink

        readonly property color ink: activeFocus || reveal.containsMouse ? SceneTheme.blueLight : SceneTheme.blue

        implicitWidth: hintRow.implicitWidth
        implicitHeight: hintRow.implicitHeight
        visible: steps.scene.hint !== "" && !steps.hintShown
        activeFocusOnTab: true
        Accessible.role: Accessible.Button
        Accessible.name: hintText.text
        Keys.onSpacePressed: steps.hintShown = true
        Keys.onReturnPressed: steps.hintShown = true

        Row {
            id: hintRow

            spacing: 4

            SceneIcon {
                anchors.verticalCenter: parent.verticalCenter
                width: 14
                height: 14
                path: "M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4"
                color: hintLink.ink
            }

            Text {
                id: hintText

                anchors.verticalCenter: parent.verticalCenter
                text: qsTr("Hint")
                color: hintLink.ink
                font.family: SceneTheme.font
                font.pixelSize: 13
                font.weight: Font.Medium
            }
        }

        MouseArea {
            id: reveal

            anchors.fill: parent
            anchors.margins: -6
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: steps.hintShown = true
        }
    }

    LimnMathText {
        width: steps.inner
        visible: steps.hintShown
        text: steps.scene.hint
        notation: steps.notation
        color: SceneTheme.secondText
        font.pixelSize: 13
        lineHeight: 1.55
    }

    Item {
        width: steps.inner
        height: 32

        Row {
            spacing: 8

            SceneButton {
                icon: "m15 18-6-6 6-6"
                enabled: steps.scene.step > 0
                Accessible.name: qsTr("Previous step")
                onClicked: steps.scene.go(steps.scene.step - 1)
            }

            SceneButton {
                primary: true
                icon: steps.atLast ? "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" : "M6 3 20 12 6 21Z"
                solidIcon: !steps.atLast
                text: steps.atLast ? qsTr("Replay") : qsTr("Play")
                enabled: !steps.scene.waiting
                onClicked: steps.scene.go(steps.atLast ? 0 : steps.scene.step + 1)
            }

            Row {
                anchors.verticalCenter: parent.verticalCenter
                leftPadding: 4
                spacing: 6

                Repeater {
                    model: steps.scene.steps

                    Rectangle {
                        required property int index

                        width: 8
                        height: 8
                        radius: 4
                        color: index <= steps.scene.step ? SceneTheme.blue : SceneTheme.axis
                    }
                }
            }
        }

        Text {
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            text: (steps.scene.step + 1) + "/" + steps.scene.steps
            color: SceneTheme.faintText
            font.family: SceneTheme.font
            font.pixelSize: 12
            font.features: SceneTheme.numbers
        }
    }
}
