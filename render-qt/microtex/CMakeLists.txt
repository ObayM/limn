file(GLOB_RECURSE microtex_sources CONFIGURE_DEPENDS lib/*.cpp)

add_library(limn_microtex STATIC ${microtex_sources} platform/qt/graphic_qt.cpp)
set_target_properties(limn_microtex PROPERTIES CXX_STANDARD 17 POSITION_INDEPENDENT_CODE ON AUTOMOC OFF)
target_include_directories(limn_microtex SYSTEM PUBLIC lib platform/qt)
target_compile_definitions(limn_microtex PUBLIC GLYPH_RENDER_TYPE=1 MICROTEX_STATIC)
target_compile_options(limn_microtex PRIVATE -w -fexceptions)
target_link_libraries(limn_microtex PRIVATE Qt6::Gui)
