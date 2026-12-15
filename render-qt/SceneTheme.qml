pragma Singleton

import QtQuick

QtObject {
    property bool motion: true

    readonly property color card: "#111111"
    readonly property color text: "#f5f5f5"
    readonly property color secondText: "#a1a1a1"
    readonly property color faintText: "#6b6b6b"
    readonly property color line: Qt.rgba(1, 1, 1, 0.08)
    readonly property color cardLine: "#232323"
    readonly property color inputLine: Qt.rgba(1, 1, 1, 0.11)
    readonly property color inputLineHover: Qt.rgba(1, 1, 1, 0.22)
    readonly property color hover: Qt.rgba(1, 1, 1, 0.04)
    readonly property color grid: Qt.rgba(1, 1, 1, 0.07)
    readonly property color axis: Qt.rgba(1, 1, 1, 0.22)
    readonly property color guide: Qt.rgba(1, 1, 1, 0.35)
    readonly property color rail: Qt.rgba(1, 1, 1, 0.45)
    readonly property color blue: "#346bf1"
    readonly property color blueLight: "#5a91ff"
    readonly property color warning: "#ff9f4a"
    readonly property color slate: "#2e2e2e"
    readonly property color slateRim: "#5a5a5a"
    readonly property color wire: "#3d3d3d"
    readonly property color lamp: "#ffdc73"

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
