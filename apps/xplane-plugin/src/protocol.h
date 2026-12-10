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
    {"verticalG", "sim/flightmodel/forces/g_nrml", DataRefKind::Float},
    {"sunPitchDegrees", "sim/graphics/scenery/sun_pitch_degrees", DataRefKind::Float},
    {"windDirectionDegrees", "sim/weather/aircraft/wind_now_direction_degt", DataRefKind::Float},
    {"windSpeedMetersPerSecond", "sim/weather/aircraft/wind_now_speed_msc", DataRefKind::Float},
    {"temperatureCelsius", "sim/weather/aircraft/temperature_ambient_deg_c", DataRefKind::Float},
    {"visibilityStatuteMiles", "sim/weather/aircraft/visibility_reported_sm", DataRefKind::Float},
    {"precipitationRatio", "sim/weather/aircraft/precipitation_on_aircraft_ratio", DataRefKind::Float},
    {"gearHandleDown", "sim/cockpit2/controls/gear_handle_down", DataRefKind::Int},
    {"failEngine0", "sim/operation/failures/rel_engfai0", DataRefKind::Int},
    {"failEngine1", "sim/operation/failures/rel_engfai1", DataRefKind::Int},
    {"failEngine2", "sim/operation/failures/rel_engfai2", DataRefKind::Int},
    {"failEngine3", "sim/operation/failures/rel_engfai3", DataRefKind::Int},
    {"failEngine4", "sim/operation/failures/rel_engfai4", DataRefKind::Int},
    {"failEngine5", "sim/operation/failures/rel_engfai5", DataRefKind::Int},
    {"failEngine6", "sim/operation/failures/rel_engfai6", DataRefKind::Int},
    {"failEngine7", "sim/operation/failures/rel_engfai7", DataRefKind::Int},
    {"fireEngine0", "sim/operation/failures/rel_engfir0", DataRefKind::Int},
    {"fireEngine1", "sim/operation/failures/rel_engfir1", DataRefKind::Int},
    {"fireEngine2", "sim/operation/failures/rel_engfir2", DataRefKind::Int},
    {"fireEngine3", "sim/operation/failures/rel_engfir3", DataRefKind::Int},
    {"fireEngine4", "sim/operation/failures/rel_engfir4", DataRefKind::Int},
    {"fireEngine5", "sim/operation/failures/rel_engfir5", DataRefKind::Int},
    {"fireEngine6", "sim/operation/failures/rel_engfir6", DataRefKind::Int},
    {"fireEngine7", "sim/operation/failures/rel_engfir7", DataRefKind::Int},
    {"failHydraulicPump", "sim/operation/failures/rel_hydpmp", DataRefKind::Int},
    {"failHydraulicPump2", "sim/operation/failures/rel_hydpmp2", DataRefKind::Int},
    {"failHydraulicLeak", "sim/operation/failures/rel_hydleak", DataRefKind::Int},
    {"failElectricalBus", "sim/operation/failures/rel_esys", DataRefKind::Int},
    {"failElectricalBus2", "sim/operation/failures/rel_esys2", DataRefKind::Int},
    {"failVacuum", "sim/operation/failures/rel_vacuum", DataRefKind::Int},
    {"failVacuum2", "sim/operation/failures/rel_vacuum2", DataRefKind::Int},
    {"failPitot", "sim/operation/failures/rel_pitot", DataRefKind::Int},
    {"failStatic", "sim/operation/failures/rel_static", DataRefKind::Int},
    {"failAttitude", "sim/operation/failures/rel_ss_ahz", DataRefKind::Int},
    {"failAirspeed", "sim/operation/failures/rel_ss_asi", DataRefKind::Int},
    {"failAltimeter", "sim/operation/failures/rel_ss_alt", DataRefKind::Int},
    {"failElectricGyro", "sim/operation/failures/rel_elec_gyr", DataRefKind::Int},
    {"failGearActuator", "sim/operation/failures/rel_gear_act", DataRefKind::Int},
    {"failGearCollapse1", "sim/operation/failures/rel_collapse1", DataRefKind::Int},
    {"failGearCollapse2", "sim/operation/failures/rel_collapse2", DataRefKind::Int},
    {"failGearCollapse3", "sim/operation/failures/rel_collapse3", DataRefKind::Int},
};

// The user's aircraft, sent in the aircraft message when it (re)loads.
inline constexpr TelemetryDataRef kAircraftDataRefs[] = {
    {"icao", "sim/aircraft/view/acf_ICAO", DataRefKind::String},
    {"tailNumber", "sim/aircraft/view/acf_tailnum", DataRefKind::String},
    {"relativePath", "sim/aircraft/view/acf_relative_path", DataRefKind::String},
    {"maxWeightKg", "sim/aircraft/weight/acf_m_max", DataRefKind::Float},
    {"engines", "sim/aircraft/engine/acf_num_engines", DataRefKind::Int},
    {"retractableGear", "sim/aircraft/gear/acf_gear_retract", DataRefKind::Int},
};

}  // namespace xtour::protocol
