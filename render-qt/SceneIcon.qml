import QtQuick
import QtQuick.Shapes

Item {
    id: icon

    property string path
    property color color
    property bool solid: false

    width: 16
    height: 16

    Shape {
        width: 24
        height: 24
        anchors.centerIn: parent
        scale: icon.width / 24
        preferredRendererType: Shape.CurveRenderer

        ShapePath {
            strokeColor: icon.color
            strokeWidth: 2
            fillColor: icon.solid ? icon.color : "transparent"
            capStyle: ShapePath.RoundCap
            joinStyle: ShapePath.RoundJoin

            PathSvg {
                path: icon.path
            }
        }
    }
}
