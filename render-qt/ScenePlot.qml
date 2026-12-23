pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Shapes
import Qt.labs.qmlmodels
import Limn

Item {
    id: plot

    required property LimnScene scene
    property bool tappable

    signal tapped(point at)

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

    Item {
        id: wireLayer

        anchors.fill: parent
    }

    Item {
        id: flowLayer

        anchors.fill: parent
    }

    Item {
        id: glowLayer

        anchors.fill: parent
    }

    Repeater {
        model: plot.scene

        delegate: DelegateChooser {
            role: "kind"

            DelegateChoice {
                roleValue: "shape"

                SceneShape {
                    notation: plot.scene.notation
                }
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
                    plated: plot.scene.pictured
                }
            }

            DelegateChoice {
                roleValue: "mark"

                SceneMark {
                    notation: plot.scene.notation
                    plated: plot.scene.pictured
                }
            }

            DelegateChoice {
                roleValue: "tube"

                SceneTube {}
            }

            DelegateChoice {
                roleValue: "image"

                SceneImage {
                    scene: plot.scene
                }
            }

            DelegateChoice {
                roleValue: "part"

                ScenePart {
                    notation: plot.scene.notation
                    wires: wireLayer
                    flow: flowLayer
                    glow: glowLayer
                }
            }

            DelegateChoice {
                Item {}
            }
        }
    }

    Repeater {
        model: plot.scene.surrounded

        Shape {
            id: ring

            required property int index
            readonly property rect box: plot.scene.rings[index] ?? Qt.rect(0, 0, 0, 0)

            anchors.fill: parent
            z: 1e6
            visible: box.width > 0
            preferredRendererType: Shape.CurveRenderer

            NumberAnimation on opacity {
                from: 0
                to: 1
                duration: SceneTheme.motion ? 300 : 0
                easing.type: Easing.OutQuad
            }

            ShapePath {
                strokeColor: SceneTheme.warning
                strokeWidth: 4
                fillColor: "transparent"
                capStyle: ShapePath.RoundCap
                strokeStyle: ShapePath.DashLine
                dashPattern: [0.01, 2.75]

                PathRectangle {
                    x: ring.box.x
                    y: ring.box.y
                    width: ring.box.width
                    height: ring.box.height
                    radius: 10
                }
            }
        }
    }

    MouseArea {
        property bool over: false
        property bool tapping: false

        anchors.fill: parent
        hoverEnabled: true
        preventStealing: true
        cursorShape: plot.tappable && !over ? Qt.CrossCursor : pressed ? Qt.ClosedHandCursor : over || plot.scene.turnable ? Qt.OpenHandCursor : Qt.ArrowCursor
        onPressed: mouse => {
            const grabbed = plot.scene.grab(mouse.x, mouse.y)
            tapping = !grabbed && plot.tappable
            mouse.accepted = grabbed || tapping
        }
        onPositionChanged: mouse => {
            if (pressed)
                plot.scene.drag(mouse.x, mouse.y)
            else
                over = plot.scene.hit(mouse.x, mouse.y) >= 0
        }
        onReleased: mouse => {
            plot.scene.release()
            if (tapping && contains(Qt.point(mouse.x, mouse.y)))
                plot.tapped(plot.scene.toScene(mouse.x, mouse.y))
            tapping = false
        }
        onCanceled: {
            plot.scene.release()
            tapping = false
        }
        onExited: over = false
    }
}
