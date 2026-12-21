pragma Singleton

import QtQuick

QtObject {
    property bool motion: true
    property bool light: false

    readonly property color card: light ? "#ffffff" : "#111111"
    readonly property color text: light ? "#1a1a1a" : "#f5f5f5"
    readonly property color secondText: light ? "#5e5e5e" : "#a1a1a1"
    readonly property color faintText: light ? "#8f8f8f" : "#6b6b6b"
    readonly property color line: light ? Qt.rgba(0, 0, 0, 0.08) : Qt.rgba(1, 1, 1, 0.08)
    readonly property color cardLine: light ? "#e6e6e6" : "#232323"
    readonly property color inputLine: light ? Qt.rgba(0, 0, 0, 0.13) : Qt.rgba(1, 1, 1, 0.11)
    readonly property color inputLineHover: light ? Qt.rgba(0, 0, 0, 0.26) : Qt.rgba(1, 1, 1, 0.22)
    readonly property color hover: light ? Qt.rgba(0, 0, 0, 0.04) : Qt.rgba(1, 1, 1, 0.04)
    readonly property color grid: light ? Qt.rgba(0, 0, 0, 0.07) : Qt.rgba(1, 1, 1, 0.07)
    readonly property color axis: light ? Qt.rgba(0, 0, 0, 0.28) : Qt.rgba(1, 1, 1, 0.22)
    readonly property color guide: light ? Qt.rgba(0, 0, 0, 0.35) : Qt.rgba(1, 1, 1, 0.35)
    readonly property color rail: light ? Qt.rgba(0, 0, 0, 0.4) : Qt.rgba(1, 1, 1, 0.45)
    readonly property color blue: "#346bf1"
    readonly property color blueLight: light ? "#3d73f2" : "#5a91ff"
    readonly property color warning: light ? "#f5891f" : "#ff9f4a"
    readonly property color slate: "#2e2e2e"
    readonly property color slateRim: "#5a5a5a"
    readonly property color wire: "#3d3d3d"
    readonly property color lamp: "#ffdc73"
    readonly property color sky: light ? "#1fa2e0" : "#5cc8f2"
    readonly property color mint: light ? "#12b37c" : "#4fd6a0"
    readonly property color coral: light ? "#ef4f4f" : "#ff7070"
    readonly property color chalk: light ? "#2b2b2b" : "#ececec"
    readonly property color slateInk: "#ececec"
    readonly property color faceInk: "#111111"
    readonly property color touch: light ? "#1a1a1a" : "white"
    readonly property color glass: light ? "#e2e2e2" : "#1d1d1d"

    readonly property string font: "Inter"
    readonly property var numbers: ({ "tnum": 1 })

    readonly property int radiusCard: 8
    readonly property int radiusButton: 6
    readonly property int radiusRow: 6
    readonly property int pressDuration: 140
    readonly property int hoverDuration: 150
    readonly property real pressScale: 0.97
    readonly property var spring: [0.2, 1.3, 0.4, 1, 1, 1]
}
