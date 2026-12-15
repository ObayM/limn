import QtQuick
import Limn

Item {
    id: label

    required property var model
    property string notation
    property bool plated
    readonly property bool math: model.tex && formula.status === Loader.Ready && formula.item.valid
    readonly property int pixels: Math.round(model.size)
    readonly property bool onFace: Qt.colorEqual(model.ink, SceneTheme.card)

    anchors.fill: parent
    z: model.layer
    visible: model.shown
    opacity: model.alpha
    transform: ScenePulse {
        model: label.model
    }

    function inside(x, width) {
        return plated ? Math.max(4, Math.min(x, label.width - width - 4)) : x
    }

    FontMetrics {
        id: metrics

        font: plain.font
    }

    Rectangle {
        readonly property Item shown: label.model.mixed ? mixed : label.math ? formula : plain

        visible: label.plated && label.model.label !== ""
        x: shown.x - 6
        y: shown.y - 3
        width: shown.width + 12
        height: shown.height + 6
        radius: 4
        color: SceneTheme.card
        opacity: 0.9
    }

    Repeater {
        model: plain.visible && !label.onFace ? 8 : 0

        Text {
            required property int index

            x: plain.x + 2 * Math.cos(index * Math.PI / 4)
            y: plain.y + 2 * Math.sin(index * Math.PI / 4)
            text: plain.text
            horizontalAlignment: plain.horizontalAlignment
            color: SceneTheme.card
            font: plain.font
        }
    }

    Text {
        id: plain

        visible: !label.math && !label.model.mixed
        x: label.inside(label.model.at.x - implicitWidth * label.model.anchor / 2, implicitWidth)
        y: label.model.at.y - baselineOffset
        text: label.model.label
        horizontalAlignment: [Text.AlignLeft, Text.AlignHCenter, Text.AlignRight][label.model.anchor]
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
        x: label.inside(label.model.at.x - width * label.model.anchor / 2, width)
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
        id: mixed

        active: label.model.mixed
        x: label.inside(label.model.at.x - width * label.model.anchor / 2, width)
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
