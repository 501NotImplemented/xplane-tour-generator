// See server_link.h for the threading rules this file follows.
#include "server_link.h"

#include <chrono>
#include <cstdint>
#include <utility>

#include "protocol.h"

#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
using NativeSocket = SOCKET;
constexpr NativeSocket kInvalidSocket = INVALID_SOCKET;
#else
#include <arpa/inet.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <unistd.h>
using NativeSocket = int;
constexpr NativeSocket kInvalidSocket = -1;
#endif

namespace xtour {
namespace {

using namespace std::chrono_literals;

// The plugin may start long before the application; a slow retry costs nothing.
constexpr auto kReconnectDelay = 2s;
// How long one wait for incoming data lasts before the outbox is checked again.
constexpr long kPollIntervalMicroseconds = 50'000;
constexpr std::size_t kReceiveChunkBytes = 4096;
// Telemetry is live data: when the server falls behind, old samples go first.
constexpr std::size_t kMaxQueuedMessages = 256;

#ifdef _WIN32
constexpr int kSendFlags = 0;
void CloseSocket(NativeSocket socket) { closesocket(socket); }
#else
constexpr int kSendFlags = MSG_NOSIGNAL;
void CloseSocket(NativeSocket socket) { close(socket); }
#endif

NativeSocket ConnectToServer(int port) {
  NativeSocket socket = ::socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
  if (socket == kInvalidSocket) return kInvalidSocket;

  sockaddr_in address{};
  address.sin_family = AF_INET;
  address.sin_port = htons(static_cast<std::uint16_t>(port));
  inet_pton(AF_INET, protocol::kLoopbackAddress, &address.sin_addr);

  if (connect(socket, reinterpret_cast<sockaddr*>(&address), sizeof(address)) != 0) {
    CloseSocket(socket);
    return kInvalidSocket;
  }
  int noDelay = 1;
  setsockopt(socket, IPPROTO_TCP, TCP_NODELAY, reinterpret_cast<const char*>(&noDelay),
             sizeof(noDelay));
  return socket;
}

bool SendAll(NativeSocket socket, const std::string& data) {
  std::size_t sent = 0;
  while (sent < data.size()) {
    const auto result = send(socket, data.data() + sent, static_cast<int>(data.size() - sent),
                             kSendFlags);
    if (result <= 0) return false;
    sent += static_cast<std::size_t>(result);
  }
  return true;
}

enum class ReadResult { NoData, Data, Closed };

ReadResult ReadAvailable(NativeSocket socket, std::string& buffer) {
  fd_set readable;
  FD_ZERO(&readable);
  FD_SET(socket, &readable);
  timeval timeout{0, kPollIntervalMicroseconds};
  const int ready = select(static_cast<int>(socket) + 1, &readable, nullptr, nullptr, &timeout);
  if (ready < 0) return ReadResult::Closed;
  if (ready == 0) return ReadResult::NoData;

  char chunk[kReceiveChunkBytes];
  const auto received = recv(socket, chunk, static_cast<int>(sizeof(chunk)), 0);
  if (received <= 0) return ReadResult::Closed;
  buffer.append(chunk, static_cast<std::size_t>(received));
  return ReadResult::Data;
}

}  // namespace

ServerLink::ServerLink(int port, std::string helloLine)
    : port_(port), helloLine_(std::move(helloLine)), worker_([this] { Run(); }) {}

ServerLink::~ServerLink() {
  running_ = false;
  wake_.notify_all();
  if (worker_.joinable()) worker_.join();
}

void ServerLink::Post(std::string line) {
  if (state_ != LinkState::Connected) return;
  std::lock_guard<std::mutex> lock(mutex_);
  if (outbox_.size() >= kMaxQueuedMessages) outbox_.pop_front();
  outbox_.push_back(std::move(line));
}

std::vector<std::string> ServerLink::TakeInbox() {
  std::lock_guard<std::mutex> lock(mutex_);
  return std::exchange(inbox_, {});
}

std::vector<std::string> ServerLink::TakeLog() {
  std::lock_guard<std::mutex> lock(mutex_);
  return std::exchange(log_, {});
}

void ServerLink::Run() {
#ifdef _WIN32
  WSADATA winsock{};
  if (WSAStartup(MAKEWORD(2, 2), &winsock) != 0) {
    Log("Winsock could not start; the link is off.");
    return;
  }
#endif
  bool announcedWaiting = false;
  while (running_) {
    const NativeSocket socket = ConnectToServer(port_);
    if (socket == kInvalidSocket) {
      if (!announcedWaiting) {
        Log("Waiting for the application on port " + std::to_string(port_) + ".");
        announcedWaiting = true;
      }
      WaitBeforeReconnect();
      continue;
    }
    announcedWaiting = false;
    state_ = LinkState::Connected;
    Log("Connected to the application.");

    Exchange(static_cast<std::uintptr_t>(socket));

    state_ = LinkState::Disconnected;
    CloseSocket(socket);
    {
      std::lock_guard<std::mutex> lock(mutex_);
      outbox_.clear();
    }
    Log("Disconnected from the application.");
    if (running_) WaitBeforeReconnect();
  }
#ifdef _WIN32
  WSACleanup();
#endif
}

// Runs one connection until it fails or the plugin stops.
bool ServerLink::Exchange(std::uintptr_t rawSocket) {
  const auto socket = static_cast<NativeSocket>(rawSocket);
  if (!SendAll(socket, helloLine_ + protocol::kLineSeparator)) return false;

  std::string received;
  while (running_) {
    std::deque<std::string> pending;
    {
      std::lock_guard<std::mutex> lock(mutex_);
      pending.swap(outbox_);
    }
    for (const auto& line : pending) {
      if (!SendAll(socket, line + protocol::kLineSeparator)) return false;
    }

    const ReadResult result = ReadAvailable(socket, received);
    if (result == ReadResult::Closed) return false;
    if (result == ReadResult::NoData) continue;

    std::size_t separator;
    while ((separator = received.find(protocol::kLineSeparator)) != std::string::npos) {
      std::string line = received.substr(0, separator);
      received.erase(0, separator + 1);
      std::lock_guard<std::mutex> lock(mutex_);
      inbox_.push_back(std::move(line));
    }
    if (received.size() > protocol::kMaxMessageBytes) {
      Log("The application sent an oversized message; reconnecting.");
      return false;
    }
  }
  return true;
}

void ServerLink::Log(std::string text) {
  std::lock_guard<std::mutex> lock(mutex_);
  log_.push_back(std::move(text));
}

void ServerLink::WaitBeforeReconnect() {
  std::unique_lock<std::mutex> lock(mutex_);
  wake_.wait_for(lock, kReconnectDelay, [this] { return !running_; });
}

}  // namespace xtour
