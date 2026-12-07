// Shared constants of the plugin link: message types, field names, dataref
// names, and file names.
//
// These mirror packages/xplane/src/plugin-protocol.constants.ts and
// dataref-registry.ts. A test on the TypeScript side
// (packages/xplane/src/__tests__/protocol-header.test.ts) reads this file and
// fails when the two disagree, so edit both together (plan, section 26).
#pragma once

#include <cstddef>

namespace xtour::protocol {

inline constexpr int kProtocolVersion = 3;

// Transport: newline-delimited JSON over TCP to 127.0.0.1.
inline constexpr char kLoopbackAddress[] = "127.0.0.1";
inline constexpr char kLineSeparator = '\n';
inline constexpr std::size_t kMaxMessageBytes = 65536;

inline constexpr char kConnectionFileName[] = "connection.json";
inline constexpr char kManifestFileName[] = "plugin.json";

namespace message {
inline constexpr char kHello[] = "hello";
inline constexpr char kWelcome[] = "welcome";
inline constexpr char kRejected[] = "rejected";
inline constexpr char kTelemetry[] = "telemetry";
inline constexpr char kSimEvent[] = "sim-event";
inline constexpr char kAircraft[] = "aircraft";
inline constexpr char kCommand[] = "command";
inline constexpr char kCommandResult[] = "command-result";
inline constexpr char kCompanionRequest[] = "companion-request";
inline constexpr char kCompanion[] = "companion";
}  // namespace message

namespace field {
inline constexpr char kType[] = "type";
inline constexpr char kProtocol[] = "protocol";
inline constexpr char kToken[] = "token";
inline constexpr char kPort[] = "port";
inline constexpr char kReason[] = "reason";
inline constexpr char kPluginVersion[] = "pluginVersion";
inline constexpr char kXPlaneVersion[] = "xplaneVersion";
inline constexpr char kXplmVersion[] = "xplmVersion";
inline constexpr char kSimTimeSeconds[] = "simTimeSeconds";
inline constexpr char kEvent[] = "event";
inline constexpr char kIndex[] = "index";
inline constexpr char kId[] = "id";
inline constexpr char kCommand[] = "command";
inline constexpr char kOk[] = "ok";
inline constexpr char kError[] = "error";
inline constexpr char kResult[] = "result";
inline constexpr char kIdents[] = "idents";
inline constexpr char kFound[] = "found";
inline constexpr char kFms[] = "fms";
inline constexpr char kFlight[] = "flight";
inline constexpr char kCode[] = "code";
inline constexpr char kTitle[] = "title";
inline constexpr char kLines[] = "lines";
inline constexpr char kText[] = "text";
inline constexpr char kStyle[] = "style";
}  // namespace field

namespace sim_event {
inline constexpr char kPlaneCrashed[] = "plane-crashed";
inline constexpr char kPlaneLoaded[] = "plane-loaded";
inline constexpr char kAirportLoaded[] = "airport-loaded";
inline constexpr char kPlaneUnloaded[] = "plane-unloaded";
inline constexpr char kLiveryLoaded[] = "livery-loaded";
}  // namespace sim_event

namespace command {
inline constexpr char kFindAirports[] = "find-airports";
inline constexpr char kLoadFlightPlan[] = "load-flight-plan";
inline constexpr char kInitFlight[] = "init-flight";
}  // namespace command

// Commands carry at most this many idents (MaxFindAirportsIdents).
inline constexpr std::size_t kMaxFindAirportsIdents = 64;

// The companion window takes at most this many lines (MaxCompanionLines).
inline constexpr std::size_t kMaxCompanionLines = 80;

// Telemetry: field name in the message, dataref read for it, its type.
// String: a byte array holding a zero-terminated string.
enum class DataRefKind { Double, Float, Int, String };

struct TelemetryDataRef {
  const char* field;
  const char* dataref;
  DataRefKind kind;
};

// Verified against Resources/plugins/DataRefs.txt of X-Plane 12.4.4.
inline constexpr TelemetryDataRef kTelemetryDataRefs[] = {
    {"latitude", "sim/flightmodel/position/latitude", DataRefKind::Double},
    {"longitude", "sim/flightmodel/position/longitude", DataRefKind::Double},
    {"elevationMeters", "sim/flightmodel/position/elevation", DataRefKind::Double},
    {"groundSpeedMetersPerSecond", "sim/flightmodel/position/groundspeed", DataRefKind::Float},
    {"trueHeadingDegrees", "sim/flightmodel/position/true_psi", DataRefKind::Float},
    {"verticalSpeedFeetPerMinute", "sim/flightmodel/position/vh_ind_fpm", DataRefKind::Float},
    {"onGroundAny", "sim/flightmodel/failures/onground_any", DataRefKind::Int},
    {"onGroundAll", "sim/flightmodel/failures/onground_all", DataRefKind::Int},
    {"paused", "sim/time/paused", DataRefKind::Int},
    {"simSpeed", "sim/time/sim_speed", DataRefKind::Int},
    {"inReplay", "sim/time/is_in_replay", DataRefKind::Int},
    {"indicatedAirspeedKnots", "sim/flightmodel/position/indicated_airspeed", DataRefKind::Float},
    {"heightAglMeters", "sim/flightmodel/position/y_agl", DataRefKind::Float},
    {"zuluTimeSeconds", "sim/time/zulu_time_sec", DataRefKind::Float},
    {"localDateDays", "sim/time/local_date_days", DataRefKind::Int},
    {"simSpeedActual", "sim/time/sim_speed_actual", DataRefKind::Float},
    {"groundSpeedMultiplier", "sim/time/ground_speed_flt", DataRefKind::Float},
    {"totalWeightKg", "sim/flightmodel/weight/m_total", DataRefKind::Float},
};

// The user's aircraft, sent in the aircraft message when it (re)loads.
inline constexpr TelemetryDataRef kAircraftDataRefs[] = {
    {"icao", "sim/aircraft/view/acf_ICAO", DataRefKind::String},
    {"tailNumber", "sim/aircraft/view/acf_tailnum", DataRefKind::String},
    {"relativePath", "sim/aircraft/view/acf_relative_path", DataRefKind::String},
    {"maxWeightKg", "sim/aircraft/weight/acf_m_max", DataRefKind::Float},
};

}  // namespace xtour::protocol
