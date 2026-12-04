#include "telemetry_sampler.h"

#include <XPLMUtilities.h>

#include <string>

namespace xtour {

TelemetrySampler::TelemetrySampler() {
  for (const auto& definition : protocol::kTelemetryDataRefs) {
    XPLMDataRef handle = XPLMFindDataRef(definition.dataref);
    if (handle == nullptr) {
      XPLMDebugString(
          (std::string("XTourGenerator: dataref not found: ") + definition.dataref + "\n").c_str());
    }
    datarefs_.push_back({&definition, handle});
  }
}

nlohmann::json TelemetrySampler::Sample(double simTimeSeconds) const {
  nlohmann::json message = {
      {protocol::field::kType, protocol::message::kTelemetry},
      {protocol::field::kSimTimeSeconds, simTimeSeconds},
  };
  for (const auto& bound : datarefs_) {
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
      }
    }
    message[bound.definition->field] = value;
  }
  return message;
}

}  // namespace xtour
