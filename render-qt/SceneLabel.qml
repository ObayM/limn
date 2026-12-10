import QtQuick
import Limn

Item {
    id: label

    required property var model
    property string notation
    readonly property bool math: model.tex && formula.status === Loader.Ready && formula.item.valid

    anchors.fill: parent
    z: model.layer
    visible: model.shown
    opacity: model.alpha

    Text {
        visible: !label.math
        x: label.model.at.x - implicitWidth * label.model.anchor / 2
        y: label.model.at.y - baselineOffset
        text: label.model.label
        color: label.model.ink
        font.family: SceneTheme.font
        font.pixelSize: label.model.size
        font.weight: Font.Medium
        font.features: SceneTheme.numbers
    }

    Loader {
        id: formula

        active: label.model.tex
        visible: label.math
        x: label.model.at.x - width * label.model.anchor / 2
        y: label.model.at.y - (item?.baselineOffset ?? 0)

        sourceComponent: LimnMath {
            width: implicitWidth
            height: implicitHeight
            tex: label.model.label
            color: label.model.ink
            size: label.model.size
            notation: label.notation
        }
    }
}
