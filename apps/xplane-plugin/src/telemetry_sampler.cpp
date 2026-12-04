#include "telemetry_sampler.h"

#include <XPLMUtilities.h>

#include <string>

namespace xtour {
namespace {

// Longest string dataref read; acf_relative_path is the longest in practice.
constexpr int kMaxStringBytes = 512;

std::string ReadString(XPLMDataRef handle) {
  char buffer[kMaxStringBytes + 1] = {};
  const int length = XPLMGetDatab(handle, buffer, 0, kMaxStringBytes);
  // Fixed-size arrays such as acf_ICAO are zero-padded; stop at the first zero.
  return std::string(buffer, length > 0 ? static_cast<std::size_t>(length) : 0).c_str();
}

}  // namespace

DataRefReader::DataRefReader(const protocol::TelemetryDataRef* table, std::size_t count) {
  for (std::size_t i = 0; i < count; ++i) {
    const auto& definition = table[i];
    XPLMDataRef handle = XPLMFindDataRef(definition.dataref);
    if (handle == nullptr) {
      XPLMDebugString(
          (std::string("XTourGenerator: dataref not found: ") + definition.dataref + "\n").c_str());
    }
    datarefs_.push_back({&definition, handle});
  }
}

void DataRefReader::ReadInto(nlohmann::json& message) const {
  for (const auto& bound : datarefs_) {
    auto& field = message[bound.definition->field];
    if (bound.definition->kind == protocol::DataRefKind::String) {
      field = bound.handle != nullptr ? ReadString(bound.handle) : std::string();
      continue;
    }
    double value = 0.0;
    if (bound.handle != nullptr) {
      switch (bound.definition->kind) {
        case protocol::DataRefKind::Double:
          value = XPLMGetDatad(bound.handle);
          break;
        case protocol::DataRefKind::Float:
          value = XPLMGetDataf(bound.handle);
          break;
        case protocol::DataRefKind::Int:
          value = XPLMGetDatai(bound.handle);
          break;
        case protocol::DataRefKind::String:
          break;
      }
    }
    field = value;
  }
}

nlohmann::json TelemetrySampler::Sample(double simTimeSeconds) const {
  nlohmann::json message = {
      {protocol::field::kType, protocol::message::kTelemetry},
      {protocol::field::kSimTimeSeconds, simTimeSeconds},
  };
  reader_.ReadInto(message);
  return message;
}

nlohmann::json AircraftReader::Read() const {
  nlohmann::json message = {{protocol::field::kType, protocol::message::kAircraft}};
  reader_.ReadInto(message);
  return message;
}

}  // namespace xtour
