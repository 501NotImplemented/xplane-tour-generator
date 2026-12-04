// The plugin's entry in X-Plane's Plugins menu (plan, section 11):
//
//   X-Plane Tour Generator
//     Status: <connected | waiting | off>     (informational)
//     Link enabled                            (the kill switch)
//
// RAII: the menu exists exactly as long as this object.
#pragma once

#include <XPLMMenus.h>

#include <functional>
#include <string>

namespace xtour {

class PluginMenu {
 public:
  explicit PluginMenu(std::function<void()> onToggleLink);
  ~PluginMenu();

  PluginMenu(const PluginMenu&) = delete;
  PluginMenu& operator=(const PluginMenu&) = delete;

  void SetStatus(const std::string& text);
  void SetLinkEnabled(bool enabled);

 private:
  static void Handle(void* menuRef, void* itemRef);

  std::function<void()> onToggleLink_;
  int parentItem_ = -1;
  XPLMMenuID menu_ = nullptr;
  int statusItem_ = -1;
  int linkItem_ = -1;
  std::string status_;
};

}  // namespace xtour
