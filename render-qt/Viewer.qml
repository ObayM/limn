import QtQuick
import Limn

Window {
    id: window

    property string json
    property string prose
    property string sceneTitle
    property string notation
    property int columnWidth: 780

    width: columnWidth + 48
    height: (prose ? proseCard.height : card.implicitHeight) + 48
    visible: true
    color: "#000000"
    title: "limnview"

    SceneView {
        id: card

        x: 24
        y: 24
        width: window.columnWidth
        visible: !window.prose
        json: window.json
        title: window.sceneTitle
        notation: window.notation
    }

    Rectangle {
        id: proseCard

        x: 24
        y: 24
        width: window.columnWidth
        height: proseText.implicitHeight + 48
        visible: !!window.prose
        radius: 12
        color: SceneTheme.card

        LimnMathText {
            id: proseText

            x: 24
            y: 24
            width: parent.width - 48
            text: window.prose
            notation: window.notation
            color: SceneTheme.text
            font.pixelSize: 16
        }
    }
}
