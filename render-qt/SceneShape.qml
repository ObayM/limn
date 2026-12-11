import QtQuick
import QtQuick.Shapes
import Limn

Shape {
    id: shape

    required property var model
    property bool plainLabel: true

    anchors.fill: parent
    z: model.layer
    visible: model.shown
    opacity: model.alpha
    transform: ScenePulse {
        model: shape.model
    }
    preferredRendererType: Shape.CurveRenderer

    ShapePath {
        strokeColor: "transparent"
        fillColor: Qt.rgba(shape.model.fillInk.r, shape.model.fillInk.g, shape.model.fillInk.b, shape.model.fillAlpha)

        PathPolyline {
            path: shape.model.fill
        }
    }

    ShapePath {
        strokeColor: shape.model.ink
        strokeWidth: shape.model.lineWidth
        fillColor: "transparent"
        joinStyle: ShapePath.RoundJoin
        capStyle: ShapePath.RoundCap
        strokeStyle: shape.model.dash ? ShapePath.DashLine : ShapePath.SolidLine
        dashPattern: shape.model.dash === 2 ? [0.01, 7 / shape.model.lineWidth] : [7 / shape.model.lineWidth, 6 / shape.model.lineWidth]

        PathMultiline {
            paths: shape.model.strokes
        }
    }

    Text {
        visible: shape.plainLabel && text !== ""
        x: shape.model.at.x
        y: shape.model.at.y - baselineOffset
        text: shape.model.label
        color: shape.model.ink
        font.family: SceneTheme.font
        font.pixelSize: 14
        font.weight: Font.Medium
        font.features: SceneTheme.numbers
    }
}
