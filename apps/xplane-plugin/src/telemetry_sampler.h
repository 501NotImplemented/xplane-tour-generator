// Reads a table of datarefs from protocol.h (telemetry, aircraft) into JSON
// fields. Main thread only: it calls XPLM.
#pragma once

#include <XPLMDataAccess.h>

#include <cstddef>
#include <nlohmann/json.hpp>
#include <vector>

#include "protocol.h"

namespace xtour {

class DataRefReader {
 public:
  // Looks every dataref up once; a missing one is logged and reads as 0 or "".
  template <std::size_t N>
  explicit DataRefReader(const protocol::TelemetryDataRef (&table)[N])
      : DataRefReader(table, N) {}

  // Adds one field per dataref to `message`.
  void ReadInto(nlohmann::json& message) const;

 private:
  DataRefReader(const protocol::TelemetryDataRef* table, std::size_t count);

  struct Bound {
    const protocol::TelemetryDataRef* definition;
    XPLMDataRef handle;
  };
  std::vector<Bound> datarefs_;
};

class TelemetrySampler {
 public:
  TelemetrySampler() : reader_(protocol::kTelemetryDataRefs) {}
  nlohmann::json Sample(double simTimeSeconds) const;

 private:
  DataRefReader reader_;
};

class AircraftReader {
 public:
  AircraftReader() : reader_(protocol::kAircraftDataRefs) {}
  // The aircraft message of the user's aircraft as it is now.
  nlohmann::json Read() const;

 private:
  DataRefReader reader_;
};

}  // namespace xtour
