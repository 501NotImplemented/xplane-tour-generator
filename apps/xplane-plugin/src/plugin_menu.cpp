#include "plugin_menu.h"

#include <cstdint>
#include <utility>

namespace xtour {
namespace {

constexpr char kMenuTitle[] = "X-Plane Tour Generator";
constexpr char kLinkItemTitle[] = "Link enabled";
constexpr char kCompanionItemTitle[] = "Companion window";
constexpr std::intptr_t kStatusItemRef = 1;
constexpr std::intptr_t kLinkItemRef = 2;
constexpr std::intptr_t kCompanionItemRef = 3;
constexpr int kItemDisabled = 0;

void* ItemRef(std::intptr_t value) { return reinterpret_cast<void*>(value); }

}  // namespace

PluginMenu::PluginMenu(std::function<void()> onToggleLink,
                       std::function<void()> onToggleCompanion)
    : onToggleLink_(std::move(onToggleLink)), onToggleCompanion_(std::move(onToggleCompanion)) {
  XPLMMenuID plugins = XPLMFindPluginsMenu();
  parentItem_ = XPLMAppendMenuItem(plugins, kMenuTitle, nullptr, 0);
  menu_ = XPLMCreateMenu(kMenuTitle, plugins, parentItem_, &PluginMenu::Handle, this);
  statusItem_ = XPLMAppendMenuItem(menu_, "Status: starting", ItemRef(kStatusItemRef), 0);
  XPLMEnableMenuItem(menu_, statusItem_, kItemDisabled);
  linkItem_ = XPLMAppendMenuItem(menu_, kLinkItemTitle, ItemRef(kLinkItemRef), 0);
  companionItem_ =
      XPLMAppendMenuItem(menu_, kCompanionItemTitle, ItemRef(kCompanionItemRef), 0);
}

PluginMenu::~PluginMenu() {
  if (menu_ != nullptr) XPLMDestroyMenu(menu_);
  if (parentItem_ >= 0) XPLMRemoveMenuItem(XPLMFindPluginsMenu(), parentItem_);
}

void PluginMenu::SetStatus(const std::string& text) {
  if (text == status_) return;
  status_ = text;
  XPLMSetMenuItemName(menu_, statusItem_, ("Status: " + text).c_str(), 0);
}

void PluginMenu::SetLinkEnabled(bool enabled) {
  XPLMCheckMenuItem(menu_, linkItem_, enabled ? xplm_Menu_Checked : xplm_Menu_Unchecked);
}

void PluginMenu::Handle(void* menuRef, void* itemRef) {
  auto* self = static_cast<PluginMenu*>(menuRef);
  const auto item = reinterpret_cast<std::intptr_t>(itemRef);
  if (item == kLinkItemRef) self->onToggleLink_();
  if (item == kCompanionItemRef) self->onToggleCompanion_();
}

}  // namespace xtour
