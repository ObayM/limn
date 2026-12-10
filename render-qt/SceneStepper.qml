import QtQuick
import Limn

Row {
    id: stepper

    required property LimnScene scene
    required property var control
    readonly property real value: {
        scene.revision
        return Number(scene.value(control.bind))
    }

    spacing: 8

    Text {
        anchors.verticalCenter: parent.verticalCenter
        rightPadding: 4
        text: stepper.control.label
        color: SceneTheme.secondText
        font.family: SceneTheme.font
        font.pixelSize: 14
    }

    SceneButton {
        text: "−"
        onClicked: stepper.scene.set(stepper.control.bind, stepper.value - stepper.control.step)
    }

    Text {
        anchors.verticalCenter: parent.verticalCenter
        width: Math.max(implicitWidth, 36)
        horizontalAlignment: Text.AlignHCenter
        text: stepper.scene.format(stepper.value)
        color: SceneTheme.text
        font.family: SceneTheme.font
        font.pixelSize: 14
        font.weight: Font.Medium
        font.features: SceneTheme.numbers
    }

    SceneButton {
        text: "+"
        onClicked: stepper.scene.set(stepper.control.bind, stepper.value + stepper.control.step)
    }
}
