import QtQuick
import Limn

Item {
    id: label

    required property var model
    property string notation
    readonly property bool math: model.tex && formula.status === Loader.Ready && formula.item.valid
    readonly property int pixels: Math.round(model.size)

    anchors.fill: parent
    z: model.layer
    visible: model.shown
    opacity: model.alpha
    transform: ScenePulse {
        model: label.model
    }

    FontMetrics {
        id: metrics

        font: plain.font
    }

    Text {
        id: plain

        visible: !label.math && !label.model.mixed
        x: label.model.at.x - implicitWidth * label.model.anchor / 2
        y: label.model.at.y - baselineOffset
        text: label.model.label
        color: label.model.ink
        font.family: SceneTheme.font
        font.pixelSize: label.pixels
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

    Loader {
        active: label.model.mixed
        x: label.model.at.x - width * label.model.anchor / 2
        y: label.model.at.y + (metrics.descent - metrics.ascent - height) / 2

        sourceComponent: LimnMathText {
            text: label.model.label
            color: label.model.ink
            notation: label.notation
            lineHeight: 1
            font.pixelSize: label.pixels
            font.weight: Font.Medium
        }
    }
}
