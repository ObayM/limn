pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Shapes
import Qt.labs.qmlmodels
import Limn

Item {
    id: plot

    required property LimnScene scene

    objectName: "plot"
    implicitHeight: scene.heightFor(width)
    clip: true
    onWidthChanged: scene.width = width
    Component.onCompleted: scene.width = width

    Shape {
        anchors.fill: parent
        preferredRendererType: Shape.CurveRenderer

        ShapePath {
            strokeColor: SceneTheme.grid
            strokeWidth: 1
            fillColor: "transparent"
            capStyle: ShapePath.FlatCap

            PathMultiline {
                paths: plot.scene.grid
            }
        }

        ShapePath {
            strokeColor: SceneTheme.axis
            strokeWidth: 1
            fillColor: "transparent"
            capStyle: ShapePath.FlatCap

            PathMultiline {
                paths: plot.scene.axes
            }
        }

        ShapePath {
            strokeColor: "transparent"
            fillColor: SceneTheme.axis

            PathMultiline {
                paths: plot.scene.heads
            }
        }
    }

    Repeater {
        model: plot.scene.ticks

        Text {
            required property var modelData

            x: modelData.x - implicitWidth * modelData.anchor / 2
            y: modelData.y - baselineOffset
            text: modelData.text
            color: modelData.title ? SceneTheme.secondText : SceneTheme.faintText
            font.family: SceneTheme.font
            font.pixelSize: 12
            font.features: SceneTheme.numbers
        }
    }

    Repeater {
        model: plot.scene

        delegate: DelegateChooser {
            role: "kind"

            DelegateChoice {
                roleValue: "shape"

                SceneShape {}
            }

            DelegateChoice {
                roleValue: "dot"

                SceneDot {
                    scene: plot.scene
                }
            }

            DelegateChoice {
                roleValue: "text"

                SceneLabel {
                    notation: plot.scene.notation
                }
            }

            DelegateChoice {
                roleValue: "mark"

                SceneMark {
                    notation: plot.scene.notation
                }
            }

            DelegateChoice {
                roleValue: "tube"

                SceneTube {}
            }

            DelegateChoice {
                Item {}
            }
        }
    }

    MouseArea {
        property bool over: false

        anchors.fill: parent
        hoverEnabled: true
        preventStealing: true
        cursorShape: pressed ? Qt.ClosedHandCursor : over || plot.scene.turnable ? Qt.OpenHandCursor : Qt.ArrowCursor
        onPressed: mouse => mouse.accepted = plot.scene.grab(mouse.x, mouse.y)
        onPositionChanged: mouse => {
            if (pressed)
                plot.scene.drag(mouse.x, mouse.y)
            else
                over = plot.scene.hit(mouse.x, mouse.y) >= 0
        }
        onReleased: plot.scene.release()
        onCanceled: plot.scene.release()
        onExited: over = false
    }
}
