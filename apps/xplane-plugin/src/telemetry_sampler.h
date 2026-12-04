// Reads the telemetry datarefs listed in protocol.h and turns one sample into
// a JSON message. Main thread only: it calls XPLM.
#pragma once

#include <XPLMDataAccess.h>

#include <nlohmann/json.hpp>
#include <vector>

#include "protocol.h"

namespace xtour {

class TelemetrySampler {
 public:
  // Looks every dataref up once; a missing one is logged and reads as 0.
  TelemetrySampler();

  nlohmann::json Sample(double simTimeSeconds) const;

 private:
  struct Bound {
    const protocol::TelemetryDataRef* definition;
    XPLMDataRef handle;
  };
  std::vector<Bound> datarefs_;
};

}  // namespace xtour
