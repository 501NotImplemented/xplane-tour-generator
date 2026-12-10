// The companion window inside X-Plane (plan, section 22.1, item 2, slice 2):
// a floating window, also shown in VR, with the active tour's current and
// next leg, the destination, its weather and the checklist. The text comes
// from the application, already worded in its language; this class only
// draws it, wraps long lines and scrolls.
//
// RAII: the window exists exactly as long as this object. Every call is on
// X-Plane's main thread.
#pragma once

#include <XPLMDisplay.h>

#include <string>
#include <vector>

namespace xtour {

enum class CompanionLineStyle { Heading, Text, Muted, Warn, Ok };

struct CompanionLine {
  std::string text;
  CompanionLineStyle style = CompanionLineStyle::Text;
};

class CompanionWindow {
 public:
  CompanionWindow();
  ~CompanionWindow();

  CompanionWindow(const CompanionWindow&) = delete;
  CompanionWindow& operator=(const CompanionWindow&) = delete;

  // Shows the window (in the headset while VR is on), or hides it.
  void Toggle();
  bool Visible() const;

  void SetContent(const std::string& title, std::vector<CompanionLine> lines);
  // What the window says while the application does not answer.
  void SetWaiting(const std::string& text);

  // Parses a style name of the protocol ("heading", "muted"...).
  static CompanionLineStyle StyleOf(const std::string& name);

 private:
  static void Draw(XPLMWindowID window, void* refcon);
  static int MouseClick(XPLMWindowID window, int x, int y, XPLMMouseStatus status, void* refcon);
  static void Key(XPLMWindowID window, char key, XPLMKeyFlags flags, char virtualKey, void* refcon,
                  int losingFocus);
  static XPLMCursorStatus Cursor(XPLMWindowID window, int x, int y, void* refcon);
  static int Wheel(XPLMWindowID window, int x, int y, int wheel, int clicks, void* refcon);

  void DrawContent();

  XPLMWindowID window_ = nullptr;
  std::string title_;
  std::vector<CompanionLine> lines_;
  // Lines scrolled past at the top.
  int scroll_ = 0;
};

}  // namespace xtour
