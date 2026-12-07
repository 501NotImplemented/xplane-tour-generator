# X-Plane Tour Generator companion plugin (plan, section 11).
#
# A thin bridge with no business logic: it samples datarefs in a flight loop,
# forwards simulator messages, and talks to the local server over TCP. Built
# as XTourGenerator.xpl into win_x64/ or lin_x64/ (the X-Plane 3.0+ plugin
# layout). The SDK and the JSON library are downloaded at configure time and
# pinned by SHA-256.
cmake_minimum_required(VERSION 3.24)
project(XTourGeneratorPlugin VERSION 0.3.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)

include(FetchContent)

# X-Plane SDK 4.3 (API level XPLM430, X-Plane 12.4+): headers and Windows import libraries.
FetchContent_Declare(
  xplane_sdk
  URL https://developer.x-plane.com/wp-content/plugins/code-sample-generation/sdk_zip_files/XPSDK430.zip
  URL_HASH SHA256=B9875AB27B593927B4F9B3E0DDFFFE7401EE5DCE6D86B50AEA0DA65F70FF7816
  DOWNLOAD_EXTRACT_TIMESTAMP TRUE
)
FetchContent_Declare(
  nlohmann_json
  URL https://github.com/nlohmann/json/releases/download/v3.12.0/json.tar.xz
  URL_HASH SHA256=42F6E95CAD6EC532FD372391373363B62A14AF6D771056DBFC86160E6DFFF7AA
  DOWNLOAD_EXTRACT_TIMESTAMP TRUE
)
FetchContent_MakeAvailable(xplane_sdk nlohmann_json)

add_library(XTourGenerator MODULE
  src/plugin.cpp
  src/server_link.cpp
  src/telemetry_sampler.cpp
  src/plugin_menu.cpp
  src/companion_window.cpp
)
target_include_directories(XTourGenerator PRIVATE
  ${xplane_sdk_SOURCE_DIR}/CHeaders/XPLM
)
target_link_libraries(XTourGenerator PRIVATE nlohmann_json::nlohmann_json)
target_compile_definitions(XTourGenerator PRIVATE
  XPLM200=1 XPLM210=1 XPLM300=1 XPLM301=1 XPLM303=1
  XPLM400=1 XPLM410=1 XPLM411=1 XPLM420=1 XPLM430=1
  XTOUR_PLUGIN_VERSION="${PROJECT_VERSION}"
)
set_target_properties(XTourGenerator PROPERTIES
  PREFIX ""
  SUFFIX ".xpl"
  OUTPUT_NAME "XTourGenerator"
)

if(WIN32)
  target_compile_definitions(XTourGenerator PRIVATE IBM=1 WIN32_LEAN_AND_MEAN NOMINMAX)
  target_link_libraries(XTourGenerator PRIVATE
    ${xplane_sdk_SOURCE_DIR}/Libraries/Win/XPLM_64.lib
    ws2_32
  )
  # Static C++ runtime: the plugin must not depend on a Visual C++ redistributable.
  set_target_properties(XTourGenerator PROPERTIES
    MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>"
  )
  target_compile_options(XTourGenerator PRIVATE /W4 /permissive- /utf-8)
  set(XTOUR_PLATFORM_FOLDER win_x64)
elseif(UNIX AND NOT APPLE)
  # XPLM symbols are resolved by X-Plane when it loads the plugin.
  target_compile_definitions(XTourGenerator PRIVATE LIN=1)
  target_compile_options(XTourGenerator PRIVATE -Wall -Wextra -fvisibility=hidden)
  target_link_options(XTourGenerator PRIVATE -static-libstdc++ -static-libgcc)
  find_package(Threads REQUIRED)
  target_link_libraries(XTourGenerator PRIVATE Threads::Threads)
  set(XTOUR_PLATFORM_FOLDER lin_x64)
else()
  message(FATAL_ERROR "Only Windows and Linux builds are planned before the MVP.")
endif()

# Multi-config generators (Visual Studio) would add a Release/ or Debug/ folder.
foreach(config IN ITEMS "" _DEBUG _RELEASE _RELWITHDEBINFO _MINSIZEREL)
  set_target_properties(XTourGenerator PROPERTIES
    LIBRARY_OUTPUT_DIRECTORY${config} ${CMAKE_BINARY_DIR}/XTourGenerator/${XTOUR_PLATFORM_FOLDER}
    RUNTIME_OUTPUT_DIRECTORY${config} ${CMAKE_BINARY_DIR}/XTourGenerator/${XTOUR_PLATFORM_FOLDER}
  )
endforeach()

# plugin.json beside the platform folders: the version and protocol, so the
# application can tell which plugin is installed while X-Plane is not running.
# The protocol number is read from protocol.h, its single C++ source.
file(READ ${CMAKE_CURRENT_SOURCE_DIR}/src/protocol.h XTOUR_PROTOCOL_HEADER)
string(REGEX MATCH "kProtocolVersion = ([0-9]+);" _ "${XTOUR_PROTOCOL_HEADER}")
set(XTOUR_PROTOCOL_VERSION ${CMAKE_MATCH_1})
file(WRITE ${CMAKE_BINARY_DIR}/XTourGenerator/plugin.json
  "{\n  \"name\": \"XTourGenerator\",\n  \"version\": \"${PROJECT_VERSION}\",\n  \"protocol\": ${XTOUR_PROTOCOL_VERSION}\n}\n")
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS src/protocol.h)
