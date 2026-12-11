import QtQuick
import QtQuick.Shapes
import Limn

Item {
    id: tube

    required property var model
    readonly property var parts: model.parts

    anchors.fill: parent
    z: model.layer
    visible: model.shown
    opacity: model.alpha
    transform: ScenePulse {
        model: tube.model
    }

    Repeater {
        model: tube.parts.length

        Shape {
            id: part

            required property int index
            readonly property var spec: tube.parts[index]
            readonly property bool moving: spec.moves !== 0 && SceneTheme.motion && spec.opacity > 0
            readonly property real cycle: !moving ? 0 : spec.moves === 1 ? (progress + spec.phase) % 1 : progress
            property real shown: spec.opacity
            property real progress: 0

            function pulse() {
                if (!moving)
                    return 1
                if (spec.moves === 2)
                    return cycle < 0.85 ? 1 : (1 - cycle) / 0.15
                return cycle < 0.15 ? cycle / 0.15 : cycle < 0.8 ? 1 : (1 - cycle) / 0.2
            }

            anchors.fill: parent
            preferredRendererType: Shape.CurveRenderer
            opacity: shown * pulse()
            transform: Translate {
                y: (part.spec.moves === 1 ? -1 : 1) * part.cycle * part.spec.travel
            }
            onMovingChanged: if (moving && spec.moves === 2) fall.restart()
            Component.onCompleted: if (moving && spec.moves === 2) fall.restart()

            Behavior on shown {
                enabled: part.spec.moves === 0

                NumberAnimation {
                    duration: 400
                    easing.type: Easing.InOutQuad
                }
            }

            NumberAnimation on progress {
                running: part.moving && part.spec.moves === 1 && tube.visible
                from: 0
                to: 1
                duration: 1500
                loops: Animation.Infinite
            }

            NumberAnimation {
                id: fall

                target: part
                property: "progress"
                from: 0
                to: 1
                duration: 600
                easing.type: Easing.InQuad
            }

            ShapePath {
                strokeColor: "transparent"
                fillColor: part.spec.fillColor
                fillRule: ShapePath.WindingFill

                PathMultiline {
                    paths: part.spec.fill
                }
            }

            ShapePath {
                strokeColor: part.spec.strokeColor
                strokeWidth: part.spec.width
                fillColor: "transparent"
                joinStyle: ShapePath.RoundJoin
                capStyle: ShapePath.RoundCap

                PathMultiline {
                    paths: part.spec.strokes
                }
            }
        }
    }
}
