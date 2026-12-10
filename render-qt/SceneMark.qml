import QtQuick
import Limn

SceneShape {
    id: mark

    property string notation

    plainLabel: false

    SceneLabel {
        model: mark.model
        notation: mark.notation
        z: 0
        opacity: 1
    }
}
