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
//    the server's messages (welcome, rejected, commands), and send one
//    telemetry sample once accepted.
// 5. XPluginReceiveMessage: forward aircraft and airport changes and crashes;
//    when the user's aircraft changes, send the aircraft message again.
//
// Commands run on the main thread inside the flight loop, so they may call
// XPLM; each is answered with a command-result of its id. The loop runs
// before the flight model (protocol 3): the only flight loop phase where
// XPLMInitFlight may start a new flight.
//
// While the companion window is open, the flight loop asks the application
// for its text every few seconds (companion-request); the answer replaces
// what the window shows.
//
// Every XPLM call happens on the main thread; see server_link.h. Exceptions
// never cross into X-Plane: each callback catches everything.
#include <XPLMDataAccess.h>
#include <XPLMNavigation.h>
#include <XPLMPlanes.h>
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
#include <utility>
#include <vector>

#include "companion_window.h"
#include "plugin_menu.h"
#include "protocol.h"
#include "server_link.h"
#include "telemetry_sampler.h"

namespace xtour {
namespace {

constexpr char kPluginName[] = "X-Plane Tour Generator";
constexpr char kPluginSignature[] = "xtour.generator.bridge";
constexpr char kPluginDescription[] =
    "Connects X-Plane to the X-Plane Tour Generator application: telemetry, simulator events "
    "and commands.";
constexpr char kLogPrefix[] = "XTourGenerator: ";
constexpr char kNativePathsFeature[] = "XPLM_USE_NATIVE_PATHS";

// Telemetry rate of the track (plan, section 11: about 5 Hz).
constexpr float kFlightLoopIntervalSeconds = 0.2f;
// After a new flight starts, its flight plan waits this long before it goes
// into the FMS/GPS, so the new aircraft's avionics have started.
constexpr double kFlightPlanDelaySeconds = 2.0;
// The companion window asks for new text this often while it is open.
constexpr double kCompanionRefreshSeconds = 5.0;
constexpr char kCompanionWaiting[] =
    "Waiting for X-Plane Tour Generator. Start the application; it connects by itself.";
// XPLMGetPluginInfo writes paths into a caller buffer of at least this size.
constexpr std::size_t kPathBufferSize = 512;

void Log(const std::string& text) { XPLMDebugString((kLogPrefix + text + "\n").c_str()); }

// Text from the simulator need not be valid UTF-8; never let that throw.
std::string Dump(const nlohmann::json& json) {
  return json.dump(-1, ' ', false, nlohmann::json::error_handler_t::replace);
}

// Navaid ids are at most 32 bytes (XPLMGetNavAidInfo).
constexpr std::size_t kNavAidIdBytes = 32;

// The idents X-Plane's navigation data knows as airports. XPLMFindNavAid
// matches a fragment, so the id it returns is compared exactly.
nlohmann::json FindAirports(const nlohmann::json& idents) {
  nlohmann::json found = nlohmann::json::array();
  for (const auto& item : idents) {
    if (!item.is_string()) continue;
    const auto ident = item.get<std::string>();
    const XPLMNavRef ref =
        XPLMFindNavAid(nullptr, ident.c_str(), nullptr, nullptr, nullptr, xplm_Nav_Airport);
    if (ref == XPLM_NAV_NOT_FOUND) continue;
    char id[kNavAidIdBytes + 1] = {};
    XPLMGetNavAidInfo(ref, nullptr, nullptr, nullptr, nullptr, nullptr, nullptr, id, nullptr,
                      nullptr);
    if (ident == id) found.push_back(ident);
  }
  return nlohmann::json{{protocol::field::kFound, found}};
}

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
  Bridge() : menu_([this] { ToggleLink(); }, [this] { ToggleCompanion(); }) {
    XPLMCreateFlightLoop_t loop{};
    loop.structSize = sizeof(loop);
    loop.phase = xplm_FlightLoop_Phase_BeforeFlightModel;
    loop.callbackFunc = &Bridge::OnFlightLoop;
    loop.refcon = this;
    flightLoop_ = XPLMCreateFlightLoop(&loop);
    XPLMScheduleFlightLoop(flightLoop_, kFlightLoopIntervalSeconds, 1);
    menu_.SetLinkEnabled(linkEnabled_);
  }

  ~Bridge() {
    companion_.reset();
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
    link_->Post(Dump(json));
    const bool userAircraft = CarriesAircraftIndex(message) && message != XPLM_MSG_PLANE_UNLOADED &&
                              reinterpret_cast<std::intptr_t>(parameter) == 0;
    if (userAircraft) SendAircraft();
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
      aircraft_ = std::make_unique<AircraftReader>();
      StartLink();
    }
    if (!link_) {
      menu_.SetStatus(linkEnabled_ ? refusal_.empty() ? "no connection file" : refusal_ : "off");
      if (companion_ && companion_->Visible()) companion_->SetWaiting(kCompanionWaiting);
      return;
    }

    LoadPendingFlightPlan();
    for (const auto& line : link_->TakeLog()) Log(line);
    if (link_->State() == LinkState::Disconnected) accepted_ = false;
    for (const auto& line : link_->TakeInbox()) HandleServerMessage(line);
    if (!link_) return;  // refused by the server

    if (accepted_) link_->Post(Dump(sampler_->Sample(XPLMGetElapsedTime())));
    RequestCompanion();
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
      SendAircraft();
    } else if (type == protocol::message::kCommand) {
      RunCommand(json);
    } else if (type == protocol::message::kCompanion) {
      ShowCompanion(json);
    } else if (type == protocol::message::kRejected) {
      refusal_ = "refused: " + json.value(protocol::field::kReason, std::string("unknown"));
      Log("The application " + refusal_ + ". Fix it, then re-enable the link in the menu.");
      accepted_ = false;
      link_.reset();
    }
  }

  // Pilot-side unit (device 0): the FMS or, in most GA aircraft, the GPS.
  static void LoadFlightPlan(const std::string& fms) {
    XPLMLoadFMSFlightPlan(0, fms.c_str(), static_cast<unsigned int>(fms.size()));
    Log("Loaded a flight plan into the FMS.");
  }

  void LoadPendingFlightPlan() {
    if (pendingFms_.empty() || XPLMGetElapsedTime() < pendingFmsAt_) return;
    LoadFlightPlan(pendingFms_);
    pendingFms_.clear();
  }

  // Starts a new flight; answers XPLMInitResult. X-Plane loads the aircraft
  // and the airport before this returns.
  nlohmann::json InitFlight(const std::string& flight, const std::string& fms) {
    Log("Starting a new flight: " + flight);
    const XPLMInitResult code = XPLMInitFlight(flight.c_str());
    if (code == xplm_Init_Success && !fms.empty()) {
      pendingFms_ = fms;
      pendingFmsAt_ = XPLMGetElapsedTime() + kFlightPlanDelaySeconds;
    }
    if (code != xplm_Init_Success) Log("X-Plane refused the flight, result " + std::to_string(code));
    return nlohmann::json{{protocol::field::kCode, code}};
  }

  void SendAircraft() {
    if (accepted_ && link_ && aircraft_) link_->Post(Dump(aircraft_->Read()));
  }

  void RunCommand(const nlohmann::json& json) {
    nlohmann::json result = {{protocol::field::kType, protocol::message::kCommandResult},
                             {protocol::field::kId, json.value(protocol::field::kId, -1)},
                             {protocol::field::kOk, true}};
    const auto command = json.value(protocol::field::kCommand, std::string());
    if (command == protocol::command::kFindAirports) {
      const auto idents = json.value(protocol::field::kIdents, nlohmann::json::array());
      if (!idents.is_array() || idents.size() > protocol::kMaxFindAirportsIdents) {
        result[protocol::field::kOk] = false;
        result[protocol::field::kError] = "bad idents";
      } else {
        result[protocol::field::kResult] = FindAirports(idents);
      }
    } else if (command == protocol::command::kLoadFlightPlan) {
      const auto fms = json.value(protocol::field::kFms, std::string());
      if (fms.empty()) {
        result[protocol::field::kOk] = false;
        result[protocol::field::kError] = "empty flight plan";
      } else {
        LoadFlightPlan(fms);
      }
    } else if (command == protocol::command::kInitFlight) {
      const auto flight = json.value(protocol::field::kFlight, std::string());
      if (flight.empty()) {
        result[protocol::field::kOk] = false;
        result[protocol::field::kError] = "empty flight";
      } else {
        result[protocol::field::kResult] =
            InitFlight(flight, json.value(protocol::field::kFms, std::string()));
      }
    } else {
      result[protocol::field::kOk] = false;
      result[protocol::field::kError] = "unknown command: " + command;
    }
    if (link_) link_->Post(Dump(result));
  }

  void StartLink() {
    accepted_ = false;
    refusal_.clear();
    if (!linkEnabled_) return;
    if (const auto settings = ReadConnectionSettings()) {
      link_ = std::make_unique<ServerLink>(settings->port, HelloLine(settings->token));
    }
  }

  void ToggleCompanion() {
    if (!companion_) companion_ = std::make_unique<CompanionWindow>();
    companion_->Toggle();
    companionAskedAt_ = 0;  // ask at once
    if (companion_->Visible() && !accepted_) companion_->SetWaiting(kCompanionWaiting);
  }

  void RequestCompanion() {
    if (!companion_ || !companion_->Visible()) return;
    if (!accepted_) {
      companion_->SetWaiting(kCompanionWaiting);
      return;
    }
    const double now = XPLMGetElapsedTime();
    if (companionAskedAt_ != 0 && now - companionAskedAt_ < kCompanionRefreshSeconds) return;
    companionAskedAt_ = now;
    link_->Post(Dump(nlohmann::json{{protocol::field::kType, protocol::message::kCompanionRequest}}));
  }

  void ShowCompanion(const nlohmann::json& json) {
    if (!companion_) return;
    std::vector<CompanionLine> lines;
    const auto items = json.value(protocol::field::kLines, nlohmann::json::array());
    for (const auto& item : items) {
      if (lines.size() >= protocol::kMaxCompanionLines) break;
      if (!item.is_object()) continue;
      lines.push_back(CompanionLine{
          item.value(protocol::field::kText, std::string()),
          CompanionWindow::StyleOf(item.value(protocol::field::kStyle, std::string()))});
    }
    companion_->SetContent(json.value(protocol::field::kTitle, std::string()), std::move(lines));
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
  std::unique_ptr<AircraftReader> aircraft_;
  std::unique_ptr<ServerLink> link_;
  // Made the first time the user opens it from the menu.
  std::unique_ptr<CompanionWindow> companion_;
  double companionAskedAt_ = 0;
  bool linkEnabled_ = true;
  bool accepted_ = false;
  std::string refusal_;
  std::string pendingFms_;
  double pendingFmsAt_ = 0;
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
