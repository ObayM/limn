import QtQuick
import Limn

SceneShape {
    id: mark

    property string notation
    property bool plated

    plainLabel: false

    SceneLabel {
        model: mark.model
        notation: mark.notation
        plated: mark.plated
        z: 0
        opacity: 1
    }
}
