import QtQuick
import QtQuick.Shapes
import Limn

Shape {
    id: shape

    required property var model
    property string notation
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
        dashPattern: [0.01, 11 / shape.model.lineWidth]

        PathMultiline {
            paths: shape.model.strokes
        }
    }

    SceneName {
        visible: shape.plainLabel
        x: shape.model.at.x
        y: shape.model.at.y
        model: shape.model
        notation: shape.notation
    }
}
