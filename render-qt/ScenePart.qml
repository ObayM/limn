pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Shapes
import Limn

Item {
    id: part

    required property var model
    property string notation
    property Item wires
    property Item flow
    property Item glow
    readonly property var spec: model.part ?? ({})
    readonly property string kind: spec.kind ?? ""
    readonly property point mid: spec.mid ?? Qt.point(0, 0)
    readonly property point a: spec.a ?? Qt.point(0, 0)
    readonly property real angle: spec.angle ?? 0
    readonly property real size: spec.size ?? 1
    readonly property real flip: spec.flip ?? 1
    readonly property real speed: spec.speed ?? 0
    readonly property real gap: spec.gap ?? 30
    readonly property string carriers: spec.carriers ?? "conventional"
    readonly property bool placed: kind !== "node" && kind !== "switch2"
    readonly property var streams: {
        const both = carriers === "both"
        const out = []
        if (carriers !== "electrons")
            out.push({ sense: 1, shift: both ? 4 * flip : 0, ink: SceneTheme.lamp })
        if (carriers !== "conventional")
            out.push({ sense: -1, shift: both ? -4 * flip : 0, ink: SceneTheme.sky })
        return out
    }
    readonly property color mint: SceneTheme.mint
    readonly property color coral: SceneTheme.coral
    readonly property color chalk: SceneTheme.chalk
    readonly property color contact: "#8a8a8a"

    function rim(c) {
        return Qt.rgba(c.r * 0.7, c.g * 0.7, c.b * 0.7, 1)
    }

    function mix(from, to, t) {
        const p = Qt.color(from), q = Qt.color(to)
        return Qt.rgba(p.r + (q.r - p.r) * t, p.g + (q.g - p.g) * t, p.b + (q.b - p.b) * t, 1)
    }

    function fade(c, alpha) {
        const p = Qt.color(c)
        return Qt.rgba(p.r, p.g, p.b, Math.max(0, Math.min(1, alpha)))
    }

    function heat(u) {
        const stops = [[0, "#8a8a8a"], [0.04, "#8f3a22"], [0.15, "#d9532a"], [0.3, "#f58a3c"], [0.5, "#ffc15a"], [0.75, "#ffe9a6"], [1, "#fffaf0"]]
        for (let i = 1; i < stops.length; i++)
            if (u <= stops[i][0])
                return mix(stops[i - 1][1], stops[i][1], (u - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]))
        return Qt.color(stops[stops.length - 1][1])
    }

    anchors.fill: parent
    z: model.layer
    visible: model.shown
    opacity: model.alpha
    transform: ScenePulse {
        model: part.model
    }

    Item {
        parent: part.wires
        anchors.fill: parent
        visible: part.visible
        opacity: part.opacity

        Shape {
            anchors.fill: parent
            preferredRendererType: Shape.CurveRenderer

            ShapePath {
                strokeColor: SceneTheme.wire
                strokeWidth: 12
                fillColor: "transparent"
                joinStyle: ShapePath.RoundJoin
                capStyle: ShapePath.RoundCap

                PathMultiline {
                    paths: part.model.strokes
                }
            }
        }

        Repeater {
            model: part.spec.junctions ?? []

            Rectangle {
                required property point modelData

                x: modelData.x - 9
                y: modelData.y - 9
                width: 18
                height: 18
                radius: 9
                color: SceneTheme.wire
            }
        }
    }

    Item {
        id: beads

        property real phase: 0

        parent: part.flow
        x: part.a.x
        y: part.a.y
        rotation: part.angle
        transformOrigin: Item.TopLeft
        visible: part.visible && part.spec.beads === true
        opacity: part.opacity * (part.speed === 0 ? 0.3 : 1)

        Behavior on opacity {
            enabled: SceneTheme.motion

            NumberAnimation {
                duration: 250
            }
        }

        FrameAnimation {
            running: SceneTheme.motion && beads.visible && part.speed !== 0
            onTriggered: beads.phase = (beads.phase + part.speed * Math.min(frameTime, 0.05)) % (part.gap * 1000)
        }

        Repeater {
            model: part.streams

            Repeater {
                id: stream

                required property var modelData
                readonly property real first: (((modelData.sense * beads.phase - (part.spec.offset ?? 0)) % part.gap) + part.gap) % part.gap
                readonly property real radius: part.carriers === "both" ? 3 : 4

                model: Math.ceil((part.spec.length ?? 0) / part.gap) + 1

                Rectangle {
                    required property int index
                    readonly property real along: stream.first + index * part.gap

                    visible: along <= (part.spec.length ?? 0)
                    x: along - stream.radius
                    y: stream.modelData.shift - stream.radius
                    width: stream.radius * 2
                    height: width
                    radius: stream.radius
                    color: stream.modelData.ink
                }
            }
        }
    }

    Loader {
        x: part.placed ? part.mid.x : 0
        y: part.placed ? part.mid.y : 0
        rotation: part.placed ? part.angle : 0
        scale: part.placed ? part.size : 1
        transformOrigin: Item.TopLeft
        sourceComponent: ({
            "lamp": lamp,
            "battery": battery,
            "resistor": resistor,
            "rheostat": resistor,
            "switch": lever,
            "switch2": twoWay,
            "ammeter": meter,
            "voltmeter": meter,
            "node": node,
        })[part.kind] ?? null
    }

    SceneLabel {
        model: part.model
        at: part.model.labelAt
        notation: part.notation
        z: 0
        opacity: 1
        transform: []
    }

    Component {
        id: lamp

        Item {
            id: bulb

            property real lit: part.spec.glow ?? 0
            readonly property real u: Math.min(1, lit)
            readonly property color hot: part.heat(u)
            readonly property real warm: Math.min(1, u * 1.3)
            readonly property string glass: "M-24 -20H24A20 20 0 0 1 24 20H-24A20 20 0 0 1 -24 -20Z"
            readonly property string filament: "M-40 0H-28q3.5 -11 7 0t7 0t7 0t7 0t7 0t7 0t7 0t7 0H40"

            Behavior on lit {
                enabled: SceneTheme.motion

                NumberAnimation {
                    duration: 450
                    easing.type: Easing.OutCubic
                }
            }

            Item {
                id: light

                readonly property color near: part.mix("#e0561e", "#ffe08a", bulb.warm)
                readonly property color away: part.mix("#c9481f", "#ffcb52", bulb.warm)

                parent: part.glow
                x: part.mid.x
                y: part.mid.y
                visible: part.visible && bulb.lit > 0
                opacity: part.opacity * Math.min(1, bulb.lit * 1.7)
                scale: Math.min(part.size * 44 * (1.1 + 0.9 * bulb.lit), Math.min(part.mid.x, part.mid.y, part.width - part.mid.x, part.height - part.mid.y) / 0.9) / 100
                transformOrigin: Item.TopLeft

                Shape {
                    preferredRendererType: Shape.CurveRenderer

                    ShapePath {
                        strokeColor: "transparent"
                        fillGradient: RadialGradient {
                            centerX: 0
                            centerY: 0
                            centerRadius: 100
                            focalX: 0
                            focalY: 0

                            GradientStop { position: 0; color: part.fade(light.near, 0.45) }
                            GradientStop { position: 0.25; color: part.fade(light.near, 0.3) }
                            GradientStop { position: 0.4; color: part.fade(light.away, 0.16) }
                            GradientStop { position: 0.6; color: part.fade(light.away, 0.06) }
                            GradientStop { position: 0.8; color: part.fade(light.away, 0.015) }
                            GradientStop { position: 1; color: part.fade(light.away, 0) }
                        }

                        PathAngleArc {
                            radiusX: 100
                            radiusY: 100
                            sweepAngle: 360
                        }
                    }
                }
            }

            Shape {
                preferredRendererType: Shape.CurveRenderer

                ShapePath {
                    strokeColor: "transparent"
                    fillColor: SceneTheme.glass

                    PathSvg {
                        path: bulb.glass
                    }
                }
            }

            Shape {
                preferredRendererType: Shape.CurveRenderer
                opacity: Math.min(1, bulb.lit * 3)

                ShapePath {
                    strokeColor: "transparent"
                    fillGradient: RadialGradient {
                        centerX: 0
                        centerY: 0
                        centerRadius: 44
                        focalX: 0
                        focalY: 0

                        GradientStop { position: 0; color: bulb.hot }
                        GradientStop {
                            position: 0.3 + 0.3 * bulb.u
                            color: part.fade(part.mix("#e86a2a", "#ffe896", bulb.warm), bulb.u * 2.4 - 0.25)
                        }
                        GradientStop {
                            position: 1
                            color: part.fade(part.mix("#d9532a", "#ffd45c", bulb.warm), (bulb.u - 0.25) * 1.7)
                        }
                    }

                    PathSvg {
                        path: bulb.glass
                    }
                }
            }

            Shape {
                preferredRendererType: Shape.CurveRenderer

                ShapePath {
                    strokeColor: part.mix(SceneTheme.slateRim, "#ffd45c", Math.max(0, Math.min(1, (bulb.u - 0.15) * 1.5)))
                    strokeWidth: 4
                    fillColor: "transparent"
                    joinStyle: ShapePath.RoundJoin

                    PathSvg {
                        path: bulb.glass
                    }
                }
            }

            Shape {
                preferredRendererType: Shape.CurveRenderer
                opacity: 0.4 * Math.min(1, bulb.lit * 2.5)

                ShapePath {
                    strokeColor: bulb.hot
                    strokeWidth: 12
                    fillColor: "transparent"
                    joinStyle: ShapePath.RoundJoin
                    capStyle: ShapePath.RoundCap

                    PathSvg {
                        path: bulb.filament
                    }
                }
            }

            Shape {
                preferredRendererType: Shape.CurveRenderer

                ShapePath {
                    strokeColor: bulb.hot
                    strokeWidth: 4
                    fillColor: "transparent"
                    joinStyle: ShapePath.RoundJoin
                    capStyle: ShapePath.RoundCap

                    PathSvg {
                        path: bulb.filament
                    }
                }

                ShapePath {
                    strokeColor: SceneTheme.slateRim
                    strokeWidth: 4
                    fillColor: SceneTheme.slate
                    joinStyle: ShapePath.RoundJoin

                    PathRectangle {
                        x: -60
                        y: -14
                        width: 20
                        height: 28
                        radius: 5
                    }

                    PathRectangle {
                        x: 40
                        y: -14
                        width: 20
                        height: 28
                        radius: 5
                    }
                }
            }
        }
    }

    Component {
        id: battery

        Item {
            id: cell

            readonly property bool inner: part.spec.inner === true
            readonly property real at: inner ? -40 : 0

            Shape {
                visible: cell.inner
                preferredRendererType: Shape.CurveRenderer

                ShapePath {
                    strokeColor: SceneTheme.slateRim
                    strokeWidth: 4
                    fillColor: "transparent"
                    capStyle: ShapePath.RoundCap
                    strokeStyle: ShapePath.DashLine
                    dashPattern: [0.01, 2.75]

                    PathRectangle {
                        x: -104
                        y: -38
                        width: 208
                        height: 76
                        radius: 14
                    }
                }

                ShapePath {
                    strokeColor: part.rim(part.mint)
                    strokeWidth: 4
                    fillColor: part.mint
                    joinStyle: ShapePath.RoundJoin

                    PathRectangle {
                        x: 36
                        y: -12
                        width: 48
                        height: 24
                        radius: 6
                    }
                }
            }

            Text {
                visible: cell.inner
                x: 60 - width / 2
                y: 26 * part.flip - height / 2
                rotation: -part.angle
                text: "r"
                color: part.mint
                font.family: SceneTheme.font
                font.pixelSize: 15
                font.italic: true
                font.weight: Font.DemiBold
            }

            Shape {
                x: cell.at
                preferredRendererType: Shape.CurveRenderer

                ShapePath {
                    strokeColor: "transparent"
                    fillColor: SceneTheme.slateRim

                    PathRectangle {
                        x: 44
                        y: -11
                        width: 16
                        height: 22
                        radius: 5
                    }
                }

                ShapePath {
                    strokeColor: SceneTheme.slateRim
                    strokeWidth: 4
                    fillColor: SceneTheme.slate
                    joinStyle: ShapePath.RoundJoin

                    PathRectangle {
                        x: -48
                        y: -26
                        width: 96
                        height: 52
                        radius: 12
                    }
                }

                ShapePath {
                    strokeColor: part.rim(part.coral)
                    strokeWidth: 4
                    fillColor: part.coral
                    joinStyle: ShapePath.RoundJoin

                    PathSvg {
                        path: "M12 -26H36A12 12 0 0 1 48 -14V14A12 12 0 0 1 36 26H12Z"
                    }
                }
            }

            Shape {
                x: cell.at + 30
                rotation: -part.angle
                transformOrigin: Item.TopLeft
                preferredRendererType: Shape.CurveRenderer

                ShapePath {
                    strokeColor: SceneTheme.faceInk
                    strokeWidth: 4
                    fillColor: "transparent"
                    capStyle: ShapePath.RoundCap

                    PathSvg {
                        path: "M-8 0H8M0 -8V8"
                    }
                }
            }

            Shape {
                x: cell.at - 18
                rotation: -part.angle
                transformOrigin: Item.TopLeft
                preferredRendererType: Shape.CurveRenderer

                ShapePath {
                    strokeColor: SceneTheme.slateInk
                    strokeWidth: 4
                    fillColor: "transparent"
                    capStyle: ShapePath.RoundCap

                    PathSvg {
                        path: "M-8 0H8"
                    }
                }
            }
        }
    }

    Component {
        id: resistor

        Shape {
            preferredRendererType: Shape.CurveRenderer

            ShapePath {
                strokeColor: part.rim(part.mint)
                strokeWidth: 4
                fillColor: part.mint
                joinStyle: ShapePath.RoundJoin

                PathRectangle {
                    x: -32
                    y: -14
                    width: 64
                    height: 28
                    radius: 6
                }
            }

            ShapePath {
                strokeColor: part.kind === "rheostat" ? SceneTheme.secondText : "transparent"
                strokeWidth: 4
                fillColor: "transparent"
                joinStyle: ShapePath.RoundJoin
                capStyle: ShapePath.RoundCap

                PathSvg {
                    path: "M-24 22L22 -20M8 -20H22V-6"
                }
            }
        }
    }

    Component {
        id: lever

        Item {
            id: knife

            readonly property bool closed: part.spec.closed === true
            readonly property color ink: part.spec.touch === true ? SceneTheme.touch : part.contact
            property real sparked: 1

            onClosedChanged: if (closed && SceneTheme.motion) sparks.restart()

            Rectangle {
                x: 20
                y: -10
                width: 20
                height: 20
                radius: 10
                color: part.contact
            }

            Item {
                x: -30
                rotation: knife.closed ? 0 : 34 * part.flip

                Behavior on rotation {
                    enabled: SceneTheme.motion

                    NumberAnimation {
                        duration: 260
                        easing.type: Easing.BezierSpline
                        easing.bezierCurve: SceneTheme.spring
                    }
                }

                Rectangle {
                    x: -7
                    y: -7
                    width: 74
                    height: 14
                    radius: 7
                    color: knife.ink
                }
            }

            Rectangle {
                x: -40
                y: -10
                width: 20
                height: 20
                radius: 10
                color: knife.ink
            }

            Repeater {
                model: [-50, 0, 50]

                Item {
                    required property real modelData

                    x: 30
                    rotation: modelData
                    visible: knife.sparked < 1

                    Rectangle {
                        x: -2
                        y: part.flip * (13 + 17 * knife.sparked) - 7
                        width: 4
                        height: 14
                        radius: 2
                        color: SceneTheme.lamp
                        opacity: 1 - knife.sparked
                    }
                }
            }

            SequentialAnimation {
                id: sparks

                PropertyAction {
                    target: knife
                    property: "sparked"
                    value: 0
                }

                PauseAnimation {
                    duration: 80
                }

                NumberAnimation {
                    target: knife
                    property: "sparked"
                    to: 1
                    duration: 340
                    easing.type: Easing.OutQuad
                }
            }
        }
    }

    Component {
        id: twoWay

        Item {
            id: throw2

            readonly property point pivot: part.a
            readonly property color ink: part.spec.touch === true ? SceneTheme.touch : part.contact

            Repeater {
                model: part.spec.throwA === undefined ? [] : [part.spec.throwA, part.spec.throwB]

                Rectangle {
                    required property point modelData

                    x: modelData.x - 9
                    y: modelData.y - 9
                    width: 18
                    height: 18
                    radius: 9
                    color: part.contact
                }
            }

            Item {
                x: throw2.pivot.x
                y: throw2.pivot.y
                rotation: part.spec.heading ?? 0

                Behavior on rotation {
                    enabled: SceneTheme.motion

                    RotationAnimation {
                        duration: 260
                        direction: RotationAnimation.Shortest
                        easing.type: Easing.BezierSpline
                        easing.bezierCurve: SceneTheme.spring
                    }
                }

                Rectangle {
                    x: -6
                    y: -6
                    width: (part.spec.lever ?? 0) + 12
                    height: 12
                    radius: 6
                    color: throw2.ink

                    Behavior on width {
                        enabled: SceneTheme.motion

                        NumberAnimation {
                            duration: 260
                        }
                    }
                }
            }

            Rectangle {
                x: throw2.pivot.x - 9
                y: throw2.pivot.y - 9
                width: 18
                height: 18
                radius: 9
                color: throw2.ink
            }
        }
    }

    Component {
        id: meter

        Item {
            Rectangle {
                x: -40
                y: -40
                width: 80
                height: 80
                radius: 40
                color: SceneTheme.slate
                border.width: 4
                border.color: SceneTheme.slateRim
            }

            Item {
                rotation: -part.angle

                Text {
                    x: -width / 2
                    y: -6 - height / 2
                    text: part.spec.reading ?? ""
                    color: SceneTheme.text
                    font.family: SceneTheme.font
                    font.pixelSize: 19
                    font.weight: Font.DemiBold
                    font.features: SceneTheme.numbers
                }

                Text {
                    x: -width / 2
                    y: 16 - height / 2
                    text: part.spec.unit ?? ""
                    color: SceneTheme.secondText
                    font.family: SceneTheme.font
                    font.pixelSize: 12
                }
            }
        }
    }

    Component {
        id: node

        Rectangle {
            readonly property point at: part.spec.at ?? Qt.point(0, 0)

            x: at.x - 6
            y: at.y - 6
            width: 12
            height: 12
            radius: 6
            color: part.chalk
        }
    }
}
