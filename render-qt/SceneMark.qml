import QtQuick
import Limn

SceneShape {
    id: mark

    plainLabel: false

    SceneLabel {
        model: mark.model
        z: 0
        opacity: 1
    }
}
