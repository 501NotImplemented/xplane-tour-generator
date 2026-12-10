#include "companion_window.h"

#include <XPLMDataAccess.h>
#include <XPLMGraphics.h>

#include <algorithm>
#include <utility>

namespace xtour {
namespace {

constexpr char kDefaultTitle[] = "X-Plane Tour Generator";
constexpr char kVrEnabledDataRef[] = "sim/graphics/VR/enabled";

// Size and place of the window when it first opens, in boxels.
constexpr int kWidth = 460;
constexpr int kHeight = 520;
constexpr int kScreenMargin = 60;
constexpr int kMinWidth = 260;
constexpr int kMinHeight = 160;
constexpr int kMaxSize = 2000;

constexpr int kPadding = 10;
constexpr int kLineGap = 4;
constexpr int kHeadingGap = 8;

float kWhite[3] = {0.92f, 0.94f, 0.96f};
float kGrey[3] = {0.62f, 0.68f, 0.74f};
float kAmber[3] = {1.0f, 0.75f, 0.3f};
float kGreen[3] = {0.45f, 0.85f, 0.5f};
float kBlue[3] = {0.55f, 0.78f, 1.0f};

float* ColorOf(CompanionLineStyle style) {
  switch (style) {
    case CompanionLineStyle::Heading: return kBlue;
    case CompanionLineStyle::Muted: return kGrey;
    case CompanionLineStyle::Warn: return kAmber;
    case CompanionLineStyle::Ok: return kGreen;
    case CompanionLineStyle::Text: break;
  }
  return kWhite;
}

// Splits a line at spaces so each piece fits the width; a single word
// wider than the window stays whole.
std::vector<std::string> Wrap(const std::string& text, float width) {
  std::vector<std::string> pieces;
  std::string current;
  std::size_t start = 0;
  while (start <= text.size()) {
    const std::size_t space = text.find(' ', start);
    const std::size_t end = space == std::string::npos ? text.size() : space;
    const std::string word = text.substr(start, end - start);
    const std::string candidate = current.empty() ? word : current + " " + word;
    const float measured = XPLMMeasureString(xplmFont_Proportional, candidate.c_str(),
                                             static_cast<int>(candidate.size()));
    if (measured > width && !current.empty()) {
      pieces.push_back(current);
      current = word;
    } else {
      current = candidate;
    }
    if (space == std::string::npos) break;
    start = space + 1;
  }
  pieces.push_back(current);
  return pieces;
}

}  // namespace

CompanionWindow::CompanionWindow() : title_(kDefaultTitle) {
  int left = 0;
  int top = 0;
  int right = 0;
  int bottom = 0;
  XPLMGetScreenBoundsGlobal(&left, &top, &right, &bottom);

  XPLMCreateWindow_t params{};
  params.structSize = sizeof(params);
  params.left = right - kScreenMargin - kWidth;
  params.right = right - kScreenMargin;
  params.top = top - kScreenMargin;
  params.bottom = top - kScreenMargin - kHeight;
  params.visible = 0;
  params.drawWindowFunc = &CompanionWindow::Draw;
  params.handleMouseClickFunc = &CompanionWindow::MouseClick;
  params.handleRightClickFunc = &CompanionWindow::MouseClick;
  params.handleKeyFunc = &CompanionWindow::Key;
  params.handleCursorFunc = &CompanionWindow::Cursor;
  params.handleMouseWheelFunc = &CompanionWindow::Wheel;
  params.refcon = this;
  params.decorateAsFloatingWindow = xplm_WindowDecorationRoundRectangle;
  params.layer = xplm_WindowLayerFloatingWindows;
  window_ = XPLMCreateWindowEx(&params);
  XPLMSetWindowPositioningMode(window_, xplm_WindowPositionFree, -1);
  XPLMSetWindowResizingLimits(window_, kMinWidth, kMinHeight, kMaxSize, kMaxSize);
  XPLMSetWindowTitle(window_, title_.c_str());
}

CompanionWindow::~CompanionWindow() {
  if (window_ != nullptr) XPLMDestroyWindow(window_);
}

void CompanionWindow::Toggle() {
  if (Visible()) {
    XPLMSetWindowIsVisible(window_, 0);
    return;
  }
  const XPLMDataRef vr = XPLMFindDataRef(kVrEnabledDataRef);
  const bool inVr = vr != nullptr && XPLMGetDatai(vr) != 0;
  XPLMSetWindowPositioningMode(window_, inVr ? xplm_WindowVR : xplm_WindowPositionFree, -1);
  if (inVr) XPLMSetWindowGeometryVR(window_, kWidth, kHeight);
  XPLMSetWindowIsVisible(window_, 1);
  XPLMBringWindowToFront(window_);
}

bool CompanionWindow::Visible() const {
  return window_ != nullptr && XPLMGetWindowIsVisible(window_) != 0;
}

void CompanionWindow::SetContent(const std::string& title, std::vector<CompanionLine> lines) {
  const std::string next = title.empty() ? kDefaultTitle : title;
  if (next != title_) {
    title_ = next;
    XPLMSetWindowTitle(window_, title_.c_str());
    scroll_ = 0;
  }
  lines_ = std::move(lines);
}

void CompanionWindow::SetWaiting(const std::string& text) {
  SetContent(kDefaultTitle, {CompanionLine{text, CompanionLineStyle::Muted}});
}

CompanionLineStyle CompanionWindow::StyleOf(const std::string& name) {
  if (name == "heading") return CompanionLineStyle::Heading;
  if (name == "muted") return CompanionLineStyle::Muted;
  if (name == "warn") return CompanionLineStyle::Warn;
  if (name == "ok") return CompanionLineStyle::Ok;
  return CompanionLineStyle::Text;
}

void CompanionWindow::Draw(XPLMWindowID, void* refcon) {
  static_cast<CompanionWindow*>(refcon)->DrawContent();
}

void CompanionWindow::DrawContent() {
  XPLMSetGraphicsState(0, 0, 0, 0, 1, 1, 0);
  int left = 0;
  int top = 0;
  int right = 0;
  int bottom = 0;
  XPLMGetWindowGeometry(window_, &left, &top, &right, &bottom);
  int charHeight = 0;
  XPLMGetFontDimensions(xplmFont_Proportional, nullptr, &charHeight, nullptr);
  const float width = static_cast<float>(right - left - 2 * kPadding);

  int y = top - kPadding - charHeight;
  int skipped = 0;
  for (const auto& line : lines_) {
    const bool heading = line.style == CompanionLineStyle::Heading;
    for (const auto& piece : Wrap(line.text, width)) {
      if (skipped < scroll_) {
        ++skipped;
        continue;
      }
      if (heading && y < top - kPadding - charHeight) y -= kHeadingGap;
      if (y < bottom + kPadding) return;
      XPLMDrawString(ColorOf(line.style), left + kPadding, y, piece.c_str(), nullptr,
                     xplmFont_Proportional);
      y -= charHeight + kLineGap;
    }
  }
}

int CompanionWindow::MouseClick(XPLMWindowID, int, int, XPLMMouseStatus, void*) { return 1; }

void CompanionWindow::Key(XPLMWindowID, char, XPLMKeyFlags, char, void*, int) {}

XPLMCursorStatus CompanionWindow::Cursor(XPLMWindowID, int, int, void*) {
  return xplm_CursorDefault;
}

int CompanionWindow::Wheel(XPLMWindowID, int, int, int wheel, int clicks, void* refcon) {
  auto* self = static_cast<CompanionWindow*>(refcon);
  // The vertical wheel only; up scrolls back towards the top.
  if (wheel == 0) self->scroll_ = std::max(0, self->scroll_ - clicks);
  return 1;
}

}  // namespace xtour
