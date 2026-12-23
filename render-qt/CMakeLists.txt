cmake_minimum_required(VERSION 3.21)
project(limn_qt LANGUAGES CXX)

if(PROJECT_IS_TOP_LEVEL)
    if(NOT CMAKE_BUILD_TYPE)
        set(CMAKE_BUILD_TYPE Release)
    endif()
    set(CMAKE_CXX_STANDARD 20)
    set(CMAKE_CXX_STANDARD_REQUIRED ON)
    find_package(Qt6 6.11 REQUIRED COMPONENTS Quick)
    qt_standard_project_setup(REQUIRES 6.11)
endif()

add_subdirectory(microtex)

qt_add_library(limn STATIC)

set_source_files_properties(SceneTheme.qml PROPERTIES QT_QML_SINGLETON_TYPE TRUE)

qt_add_qml_module(limn
    URI Limn
    OUTPUT_DIRECTORY ${CMAKE_CURRENT_BINARY_DIR}/Limn
    QML_FILES
        SceneTheme.qml
        SceneView.qml
        ScenePlot.qml
        SceneShape.qml
        SceneMark.qml
        SceneName.qml
        SceneDot.qml
        SceneLabel.qml
        SceneTube.qml
        ScenePart.qml
        ScenePulse.qml
        SceneImage.qml
        SceneSteps.qml
        SceneIcon.qml
        SceneControls.qml
        SceneSlider.qml
        SceneToggle.qml
        SceneStepper.qml
        SceneButton.qml
    SOURCES
        expr.h expr.cpp
        text.h text.cpp
        palette.h palette.cpp
        frame.h frame.cpp
        objects.h objects.cpp
        tube.h tube.cpp
        circuit.h circuit.cpp
        scene.h scene.cpp
        artex.h artex.cpp
        formula.h formula.cpp
        mathitem.h mathitem.cpp
        mathlayout.h mathlayout.cpp
        mathtext.h mathtext.cpp
    RESOURCES
        fonts/FiraMath-Regular.clm2
        fonts/NotoSansArabic-Regular.ttf
)

target_include_directories(limn PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
target_compile_options(limn PRIVATE "$<$<NOT:$<CXX_COMPILER_ID:MSVC>>:-Wall;-Wextra;-Wpedantic>")
target_link_libraries(limn PRIVATE Qt6::Quick limn_microtex)

qt_add_executable(limnview viewer.cpp dragtest.h dragtest.cpp)

qt_add_qml_module(limnview
    URI LimnViewer
    QML_FILES Viewer.qml
)

qt_add_resources(limnview "inter"
    PREFIX "/fonts"
    BASE fonts
    FILES
        fonts/Inter-Regular.ttf
        fonts/Inter-Medium.ttf
        fonts/Inter-SemiBold.ttf
        fonts/IBMPlexSansArabic-Regular.ttf
)

target_compile_options(limnview PRIVATE "$<$<NOT:$<CXX_COMPILER_ID:MSVC>>:-Wall;-Wextra;-Wpedantic>")
target_link_libraries(limnview PRIVATE Qt6::Quick limnplugin)

qt_add_executable(circuitcheck EXCLUDE_FROM_ALL tools/circuitcheck.cpp)
target_link_libraries(circuitcheck PRIVATE Qt6::Quick limn)

qt_add_executable(formulacheck EXCLUDE_FROM_ALL tools/formulacheck.cpp)
target_link_libraries(formulacheck PRIVATE Qt6::Quick limn limnplugin)
