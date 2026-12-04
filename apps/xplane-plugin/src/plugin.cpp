// Entry points of the X-Plane Tour Generator companion plugin.
//
// The plugin is a thin bridge (plan, section 11). Its life cycle:
//
// 1. XPluginStart: identify the plugin, ask for native paths.
// 2. XPluginEnable: add the menu and schedule the flight loop. Nothing else
//    is touched before the simulator has finished loading.
// 3. First flight loop: look up the datarefs, read connection.json (written
//    next to the plugin by the application: port and token), and start the
//    network thread, which connects whenever the application runs.
// 4. Every flight loop (5 Hz): forward network log lines to Log.txt, handle
//    the server's replies, and send one telemetry sample once accepted.
// 5. XPluginReceiveMessage: forward aircraft and airport changes and crashes.
//
// Every XPLM call happens on the main thread; see server_link.h. Exceptions
// never cross into X-Plane: each callback catches everything.
#include <XPLMDataAccess.h>
#include <XPLMPlugin.h>
#include <XPLMProcessing.h>
#include <XPLMUtilities.h>

#include <cstdint>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <memory>
#include <nlohmann/json.hpp>
#include <optional>
#include <string>

#include "plugin_menu.h"
#include "protocol.h"
#include "server_link.h"
#include "telemetry_sampler.h"

namespace xtour {
namespace {

constexpr char kPluginName[] = "X-Plane Tour Generator";
constexpr char kPluginSignature[] = "xtour.generator.bridge";
constexpr char kPluginDescription[] =
    "Connects X-Plane to the X-Plane Tour Generator application: telemetry and simulator events.";
constexpr char kLogPrefix[] = "XTourGenerator: ";
constexpr char kNativePathsFeature[] = "XPLM_USE_NATIVE_PATHS";

// Telemetry rate of the track (plan, section 11: about 5 Hz).
constexpr float kFlightLoopIntervalSeconds = 0.2f;
// XPLMGetPluginInfo writes paths into a caller buffer of at least this size.
constexpr std::size_t kPathBufferSize = 512;

void Log(const std::string& text) { XPLMDebugString((kLogPrefix + text + "\n").c_str()); }

struct ConnectionSettings {
  int port = 0;
  std::string token;
};

// connection.json lives in the plugin's top folder, one level above win_x64/.
std::optional<ConnectionSettings> ReadConnectionSettings() {
  char path[kPathBufferSize] = {};
  XPLMGetPluginInfo(XPLMGetMyID(), nullptr, path, nullptr, nullptr);
  const auto file =
      std::filesystem::u8path(path).parent_path().parent_path() / protocol::kConnectionFileName;

  std::ifstream stream(file);
  if (!stream) {
    Log("No " + std::string(protocol::kConnectionFileName) +
        " next to the plugin; start the application once to create it.");
    return std::nullopt;
  }
  try {
    const auto json = nlohmann::json::parse(stream);
    return ConnectionSettings{json.at(protocol::field::kPort).get<int>(),
                              json.at(protocol::field::kToken).get<std::string>()};
  } catch (const std::exception& error) {
    Log(std::string("Cannot read the connection file: ") + error.what());
    return std::nullopt;
  }
}

std::string HelloLine(const std::string& token) {
  int xplaneVersion = 0;
  int xplmVersion = 0;
  XPLMHostApplicationID host = 0;
  XPLMGetVersions(&xplaneVersion, &xplmVersion, &host);
  return nlohmann::json{
      {protocol::field::kType, protocol::message::kHello},
      {protocol::field::kProtocol, protocol::kProtocolVersion},
      {protocol::field::kToken, token},
      {protocol::field::kPluginVersion, XTOUR_PLUGIN_VERSION},
      {protocol::field::kXPlaneVersion, xplaneVersion},
      {protocol::field::kXplmVersion, xplmVersion},
  }
      .dump();
}

const char* SimEventName(int message) {
  switch (message) {
    case XPLM_MSG_PLANE_CRASHED: return protocol::sim_event::kPlaneCrashed;
    case XPLM_MSG_PLANE_LOADED: return protocol::sim_event::kPlaneLoaded;
    case XPLM_MSG_AIRPORT_LOADED: return protocol::sim_event::kAirportLoaded;
    case XPLM_MSG_PLANE_UNLOADED: return protocol::sim_event::kPlaneUnloaded;
    case XPLM_MSG_LIVERY_LOADED: return protocol::sim_event::kLiveryLoaded;
    default: return nullptr;
  }
}

bool CarriesAircraftIndex(int message) {
  return message == XPLM_MSG_PLANE_LOADED || message == XPLM_MSG_PLANE_UNLOADED ||
         message == XPLM_MSG_LIVERY_LOADED;
}

// All state of the running plugin; created in XPluginEnable, destroyed in
// XPluginDisable, so a disabled plugin holds no resources.
class Bridge {
 public:
  Bridge() : menu_([this] { ToggleLink(); }) {
    XPLMCreateFlightLoop_t loop{};
    loop.structSize = sizeof(loop);
    loop.phase = xplm_FlightLoop_Phase_AfterFlightModel;
    loop.callbackFunc = &Bridge::OnFlightLoop;
    loop.refcon = this;
    flightLoop_ = XPLMCreateFlightLoop(&loop);
    XPLMScheduleFlightLoop(flightLoop_, kFlightLoopIntervalSeconds, 1);
    menu_.SetLinkEnabled(linkEnabled_);
  }

  ~Bridge() {
    link_.reset();
    if (flightLoop_ != nullptr) XPLMDestroyFlightLoop(flightLoop_);
  }

  Bridge(const Bridge&) = delete;
  Bridge& operator=(const Bridge&) = delete;

  void OnSimMessage(int message, void* parameter) {
    const char* event = SimEventName(message);
    if (event == nullptr || !accepted_ || !link_) return;
    nlohmann::json json = {{protocol::field::kType, protocol::message::kSimEvent},
                           {protocol::field::kEvent, event}};
    if (CarriesAircraftIndex(message)) {
      json[protocol::field::kIndex] = static_cast<int>(reinterpret_cast<std::intptr_t>(parameter));
    }
    link_->Post(json.dump());
  }

 private:
  static float OnFlightLoop(float, float, int, void* refcon) {
    try {
      static_cast<Bridge*>(refcon)->Tick();
    } catch (const std::exception& error) {
      Log(std::string("Flight loop error: ") + error.what());
    }
    return kFlightLoopIntervalSeconds;
  }

  void Tick() {
    if (!sampler_) {
      // First flight loop: the simulator has finished loading.
      sampler_ = std::make_unique<TelemetrySampler>();
      StartLink();
    }
    if (!link_) {
      menu_.SetStatus(linkEnabled_ ? refusal_.empty() ? "no connection file" : refusal_ : "off");
      return;
    }

    for (const auto& line : link_->TakeLog()) Log(line);
    if (link_->State() == LinkState::Disconnected) accepted_ = false;
    for (const auto& line : link_->TakeInbox()) HandleServerMessage(line);
    if (!link_) return;  // refused by the server

    if (accepted_) link_->Post(sampler_->Sample(XPLMGetElapsedTime()).dump());
    menu_.SetStatus(accepted_ ? "connected" : "waiting for the application");
  }

  void HandleServerMessage(const std::string& line) {
    const auto json = nlohmann::json::parse(line, nullptr, false);
    if (json.is_discarded() || !json.contains(protocol::field::kType)) {
      Log("Ignored a malformed message from the application.");
      return;
    }
    const auto type = json[protocol::field::kType].get<std::string>();
    if (type == protocol::message::kWelcome) {
      accepted_ = true;
      Log("The application accepted the connection.");
    } else if (type == protocol::message::kRejected) {
      refusal_ = "refused: " + json.value(protocol::field::kReason, std::string("unknown"));
      Log("The application " + refusal_ + ". Fix it, then re-enable the link in the menu.");
      accepted_ = false;
      link_.reset();
    }
  }

  void StartLink() {
    accepted_ = false;
    refusal_.clear();
    if (!linkEnabled_) return;
    if (const auto settings = ReadConnectionSettings()) {
      link_ = std::make_unique<ServerLink>(settings->port, HelloLine(settings->token));
    }
  }

  void ToggleLink() {
    linkEnabled_ = !linkEnabled_;
    menu_.SetLinkEnabled(linkEnabled_);
    link_.reset();
    accepted_ = false;
    Log(linkEnabled_ ? "Link enabled." : "Link disabled (kill switch).");
    if (linkEnabled_ && sampler_) StartLink();
  }

  PluginMenu menu_;
  XPLMFlightLoopID flightLoop_ = nullptr;
  std::unique_ptr<TelemetrySampler> sampler_;
  std::unique_ptr<ServerLink> link_;
  bool linkEnabled_ = true;
  bool accepted_ = false;
  std::string refusal_;
};

std::unique_ptr<Bridge> bridge;

void CopyOut(char* target, const char* text) {
  // X-Plane provides 256-byte buffers for name, signature, and description.
  constexpr std::size_t kSdkStringBuffer = 256;
  std::snprintf(target, kSdkStringBuffer, "%s", text);
}

}  // namespace
}  // namespace xtour

PLUGIN_API int XPluginStart(char* name, char* signature, char* description) {
  xtour::CopyOut(name, xtour::kPluginName);
  xtour::CopyOut(signature, xtour::kPluginSignature);
  xtour::CopyOut(description, xtour::kPluginDescription);
  XPLMEnableFeature(xtour::kNativePathsFeature, 1);
  return 1;
}

PLUGIN_API void XPluginStop() {}

PLUGIN_API int XPluginEnable() {
  try {
    xtour::bridge = std::make_unique<xtour::Bridge>();
    return 1;
  } catch (const std::exception& error) {
    xtour::Log(std::string("Could not enable: ") + error.what());
    return 0;
  }
}

PLUGIN_API void XPluginDisable() { xtour::bridge.reset(); }

PLUGIN_API void XPluginReceiveMessage(XPLMPluginID, int message, void* parameter) {
  try {
    if (xtour::bridge) xtour::bridge->OnSimMessage(message, parameter);
  } catch (const std::exception& error) {
    xtour::Log(std::string("Message error: ") + error.what());
  }
}
