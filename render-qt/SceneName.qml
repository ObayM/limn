import QtQuick
import Limn

Item {
    id: name

    required property var model
    property string notation
    property color ink: model.ink
    property int weight: Font.Medium
    property bool outlined
    property real shift

    Text {
        visible: text !== "" && !name.model.tex
        x: -implicitWidth * name.shift
        y: -baselineOffset
        text: name.model.label
        color: name.ink
        style: name.outlined ? Text.Outline : Text.Normal
        styleColor: SceneTheme.card
        font.family: SceneTheme.font
        font.pixelSize: 16
        font.weight: name.weight
        font.features: SceneTheme.numbers
    }

    Loader {
        active: name.model.tex
        x: -width * name.shift
        y: -(item?.baselineOffset ?? 0)

        sourceComponent: LimnMath {
            width: implicitWidth
            height: implicitHeight
            tex: name.model.label
            color: name.ink
            size: 17
            notation: name.notation
        }
    }
}
