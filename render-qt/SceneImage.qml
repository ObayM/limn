import QtQuick
import QtQuick.Window
import Limn

Item {
    id: picture

    required property var model
    required property LimnScene scene

    anchors.fill: parent
    z: model.layer
    visible: model.shown
    opacity: model.alpha
    transform: ScenePulse {
        model: picture.model
    }

    Image {
        x: picture.model.box.x
        y: picture.model.box.y
        width: picture.model.box.width
        height: picture.model.box.height
        source: {
            picture.scene.imageFolder
            picture.scene.network
            return picture.scene.imageUrl(picture.model.source)
        }
        sourceSize.width: width * Screen.devicePixelRatio
        sourceSize.height: height * Screen.devicePixelRatio
        fillMode: Image.PreserveAspectFit
        asynchronous: true
        smooth: true
        Accessible.role: Accessible.Graphic
        Accessible.name: picture.model.label
    }
}
