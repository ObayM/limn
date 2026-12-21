import QtQuick
import QtQuick.Shapes
import Limn

Item {
    id: dot

    required property var model
    required property int index
    required property LimnScene scene
    readonly property bool held: scene.grabbed === index
    readonly property real cx: model.at.x
    readonly property real cy: model.at.y
    readonly property bool rails: scene.space === "space3"

    anchors.fill: parent
    z: model.layer
    visible: model.shown
    opacity: model.alpha
    transform: ScenePulse {
        model: dot.model
    }

    Shape {
        anchors.fill: parent
        preferredRendererType: Shape.CurveRenderer

        ShapePath {
            strokeColor: dot.rails ? SceneTheme.rail : SceneTheme.guide
            strokeWidth: dot.rails ? 1 : 4
            fillColor: "transparent"
            strokeStyle: ShapePath.DashLine
            dashPattern: dot.rails ? [4, 4] : [0.01, 2.5]
            capStyle: dot.rails ? ShapePath.FlatCap : ShapePath.RoundCap

            PathMultiline {
                paths: dot.model.guides
            }
        }
    }

    Rectangle {
        property real reach: dot.held ? 21 : 15

        visible: dot.model.draggable
        width: reach * 2 + border.width
        height: width
        radius: width / 2
        x: dot.cx - width / 2
        y: dot.cy - height / 2
        color: "transparent"
        border.width: 4
        border.color: SceneTheme.blue

        Behavior on reach {
            enabled: SceneTheme.motion

            NumberAnimation {
                duration: 200
                easing.type: Easing.BezierSpline
                easing.bezierCurve: SceneTheme.spring
            }
        }
    }

    Rectangle {
        property real reach: dot.model.draggable && dot.held ? dot.model.radius * 1.3 : dot.model.radius

        width: reach * 2
        height: width
        radius: width / 2
        x: dot.cx - width / 2
        y: dot.cy - height / 2
        color: dot.model.draggable ? SceneTheme.touch : dot.model.open ? SceneTheme.card : dot.model.ink
        border.width: dot.model.open && !dot.model.draggable ? 4 : 0
        border.color: dot.model.ink

        Behavior on reach {
            enabled: SceneTheme.motion

            NumberAnimation {
                duration: 200
                easing.type: Easing.BezierSpline
                easing.bezierCurve: SceneTheme.spring
            }
        }
    }

    Text {
        visible: text !== ""
        x: dot.model.labelAt.x - implicitWidth * dot.model.anchor / 2 + dot.model.labelShift.x
        y: dot.model.labelAt.y + dot.model.labelShift.y - baselineOffset
        text: dot.model.label
        color: SceneTheme.text
        style: Text.Outline
        styleColor: SceneTheme.card
        font.family: SceneTheme.font
        font.pixelSize: 16
        font.weight: Font.DemiBold
        font.features: SceneTheme.numbers
    }
}
