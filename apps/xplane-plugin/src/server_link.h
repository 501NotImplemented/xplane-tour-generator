// The network side of the plugin: a TCP client to the local server that runs
// on its own thread.
//
// The X-Plane SDK has no networking API and XPLM is not thread-safe (12.4.x
// checks this), so the work is split strictly (plan, section 11):
//
// - the **worker thread** owns the socket: it connects, sends queued lines,
//   reads lines into the inbox, and reconnects after a failure. It never
//   calls an XPLM function, not even XPLMDebugString; its log lines go
//   through a queue too.
// - the **main thread** (flight loop) builds every message, posts it, and
//   drains the inbox and the log queue.
//
// The queues are protected by one mutex; at 5 messages per second contention
// is negligible, and the plan's lock-free queue can replace it if profiling
// ever shows otherwise.
#pragma once

#include <atomic>
#include <condition_variable>
#include <deque>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace xtour {

enum class LinkState { Disconnected, Connected };

class ServerLink {
 public:
  // `helloLine` is sent first on every new connection.
  ServerLink(int port, std::string helloLine);
  ~ServerLink();

  ServerLink(const ServerLink&) = delete;
  ServerLink& operator=(const ServerLink&) = delete;

  // Queues one message; dropped while disconnected (telemetry is live data).
  void Post(std::string line);

  std::vector<std::string> TakeInbox();
  std::vector<std::string> TakeLog();
  LinkState State() const { return state_.load(); }

 private:
  void Run();
  bool Exchange(std::uintptr_t socket);
  void Log(std::string text);
  void WaitBeforeReconnect();

  const int port_;
  const std::string helloLine_;

  std::atomic<bool> running_{true};
  std::atomic<LinkState> state_{LinkState::Disconnected};

  std::mutex mutex_;
  std::condition_variable wake_;
  std::deque<std::string> outbox_;
  std::vector<std::string> inbox_;
  std::vector<std::string> log_;

  std::thread worker_;
};

}  // namespace xtour
