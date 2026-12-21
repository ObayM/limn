import QtQuick
import Limn

Rectangle {
    id: card

    property alias json: scene.json
    property alias notation: scene.notation
    property alias imageFolder: scene.imageFolder
    property alias network: scene.network
    property string title
    property string unsupportedText: qsTr("This scene cannot be drawn yet.")
    property alias tappable: plot.tappable
    readonly property alias scene: scene
    readonly property alias plot: plot
    readonly property bool hasHeader: title !== "" || scene.readout !== ""

    signal tapped(point at)

    implicitWidth: 780
    implicitHeight: column.implicitHeight
    LayoutMirroring.enabled: false
    LayoutMirroring.childrenInherit: true
    color: SceneTheme.card
    radius: SceneTheme.radiusCard
    border.color: SceneTheme.cardLine

    LimnScene {
        id: scene

        motion: SceneTheme.motion
        light: SceneTheme.light
    }

    Column {
        id: column

        width: parent.width

        Item {
            width: parent.width
            height: card.hasHeader ? 44 : 0
            visible: card.hasHeader

            Text {
                anchors.left: parent.left
                anchors.leftMargin: 16
                anchors.right: readout.left
                anchors.rightMargin: 12
                anchors.verticalCenter: parent.verticalCenter
                text: card.title
                horizontalAlignment: Text.AlignLeft
                elide: Text.ElideRight
                color: SceneTheme.secondText
                font.family: SceneTheme.font
                font.pixelSize: 14
            }

            Text {
                id: readout

                anchors.right: parent.right
                anchors.rightMargin: 16
                anchors.verticalCenter: parent.verticalCenter
                text: scene.readout
                color: SceneTheme.text
                font.family: SceneTheme.font
                font.pixelSize: 14
                font.weight: Font.Medium
                font.features: SceneTheme.numbers
            }
        }

        ScenePlot {
            id: plot

            width: parent.width
            scene: scene
            onTapped: at => card.tapped(at)
            visible: scene.error === ""
        }

        Rectangle {
            width: parent.width
            height: 1
            color: SceneTheme.line
            visible: scene.error === "" && (scene.steps > 0 || scene.controls.length > 0)
        }

        SceneSteps {
            width: parent.width
            scene: scene
            notation: card.notation
            visible: scene.error === "" && scene.steps > 0
        }

        Text {
            width: parent.width
            visible: scene.error !== ""
            padding: 16
            text: card.unsupportedText
            wrapMode: Text.Wrap
            color: SceneTheme.secondText
            font.family: SceneTheme.font
            font.pixelSize: 14
        }

        SceneControls {
            width: parent.width
            scene: scene
            visible: scene.error === "" && scene.controls.length > 0
        }
    }
}
