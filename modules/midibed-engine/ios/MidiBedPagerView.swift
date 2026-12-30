import ExpoModulesCore
import UIKit

/// A plain container (it is not an accessibility element itself, so everything
/// inside stays individually reachable) that catches two VoiceOver actions for the
/// whole screen, however the user triggers them (gesture or braille keyboard):
///
/// 1. Page scroll: the three-finger swipe left/right that moves between pages on
///    the Home screen. UIKit offers the action to the focused element and then up
///    through its superviews until one returns true; the scroll view inside handles
///    up/down and cannot scroll sideways, so left/right arrive here.
/// 2. Magic tap: the two-finger double tap. Reported to JS, which starts or stops
///    playback. This lives here, in a real native view, because a magic-tap handler
///    on an ordinary React Native wrapper View never reached the device: React
///    Native removes ("flattens") plain wrapper views, leaving nothing to receive it.
///
/// Direction convention for the swipe (as for paged scrolling elsewhere on iOS):
/// swiping LEFT reveals the next page, RIGHT the previous one. The swipes work on
/// Rusty's phone (2026-10-08); if the direction ever feels reversed, swap the cases.
class MidiBedPagerView: ExpoView {
  let onPage = EventDispatcher()
  let onMagicTap = EventDispatcher()
  let onKey = EventDispatcher()

  /// The one pager on screen, so JS can ask it to take back keyboard focus (see reclaimFirstResponder).
  static weak var current: MidiBedPagerView?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    MidiBedPagerView.current = self
  }

  // Hardware keyboard keys (and a braille display that types like one) reach the app through the
  // responder chain, so this view takes first-responder status. It is not an accessibility element, so
  // VoiceOver navigation is unchanged. Any text field that takes focus steals it; JS calls
  // reclaimKeyFocus when one is finished with. Keys are only delivered while MidiBed is in front.
  override var canBecomeFirstResponder: Bool { true }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil { becomeFirstResponder() }
  }

  // The control VoiceOver was on just before a change: the object, where it was, what it was called, and the names of
  // everything else on screen, so afterwards we can tell whether it has gone and whether anything else changed.
  private static weak var rememberedElement: NSObject?
  private static var rememberedFrame: CGRect?
  private static var rememberedLabel: String?
  private static var rememberedScreen = 0
  private static var waitingForCover = false

  /// Note where VoiceOver is, before a change that may remove the control it is on. (An alert or a sheet on top is
  /// skipped: what matters is the control underneath.)
  static func rememberFocus() {
    guard UIAccessibility.isVoiceOverRunning, let pager = current, !pager.isCovered,
      let el = UIAccessibility.focusedElement(using: .notificationVoiceOver) as? NSObject, pager.holds(el)
    else { return }
    rememberedElement = el
    rememberedFrame = el.accessibilityFrame
    rememberedLabel = el.accessibilityLabel
    rememberedScreen = pager.screenSignature(except: el)
  }

  /// After a change: keep VoiceOver on the control it was on, or, if that control has gone, put it on the nearest one
  /// left, so it never ends up on nothing. While an alert, a file picker or a share sheet is on top this waits until it
  /// has closed. `quiet`: do nothing if the control is still there (for changes the player did not make).
  static func refreshAccessibility(quiet: Bool = false) {
    guard UIAccessibility.isVoiceOverRunning, let pager = current, pager.window != nil else { return }
    if pager.isCovered {
      waitUntilUncovered(triesLeft: 1500)
      return
    }
    let focused = UIAccessibility.focusedElement(using: .notificationVoiceOver) as? NSObject
    if let el = focused, pager.holds(el), !wasReused(el) {
      // Still there. Say nothing more if nothing else on the screen changed, so the new value is not cut short.
      if quiet || (el === rememberedElement && pager.screenSignature(except: el) == rememberedScreen) { return }
      UIAccessibility.post(notification: .layoutChanged, argument: el)
      return
    }
    guard let frame = rememberedFrame else { return }
    if let el = rememberedElement, pager.holds(el), !wasReused(el) {
      UIAccessibility.post(notification: .layoutChanged, argument: el)
      return
    }
    let near = pager.reachableViews().min { distance($0.accessibilityFrame, frame) < distance($1.accessibilityFrame, frame) }
    if let v = near { UIAccessibility.post(notification: .layoutChanged, argument: v) }
  }

  private static func waitUntilUncovered(triesLeft: Int) {
    if waitingForCover { return }
    waitingForCover = true
    pollCover(triesLeft)
  }

  private static func pollCover(_ left: Int) {
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) {
      MainActor.assumeIsolated {
        guard let pager = current, pager.window != nil, left > 0 else {
          waitingForCover = false
          return
        }
        if pager.isCovered {
          pollCover(left - 1)
          return
        }
        // Closed: let iOS finish handing the focus back first.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
          MainActor.assumeIsolated {
            waitingForCover = false
            refreshAccessibility(quiet: true)
          }
        }
      }
    }
  }

  /// React Native reuses the views of removed controls for new ones: the same object with another name in another
  /// place is not the control VoiceOver was on.
  private static func wasReused(_ el: NSObject) -> Bool {
    guard el === rememberedElement, let old = rememberedFrame else { return false }
    return el.accessibilityLabel != rememberedLabel && abs(el.accessibilityFrame.midY - old.midY) > 60
  }

  private static func distance(_ a: CGRect, _ b: CGRect) -> CGFloat {
    abs(a.minY - b.minY) + abs(a.minX - b.minX) * 0.01
  }

  /// Is an alert, a file picker or a share sheet on top of the app's own screen?
  private var isCovered: Bool {
    guard let win = window else { return false }
    if !win.isKeyWindow, let scene = win.windowScene, scene.windows.contains(where: { $0.isKeyWindow }) { return true }
    return win.rootViewController?.presentedViewController != nil
  }

  /// Is this element part of this screen now?
  private func holds(_ el: NSObject) -> Bool {
    if let v = el as? UIView { return v.window != nil && v.isDescendant(of: self) }
    if let e = el as? UIAccessibilityElement, let v = e.accessibilityContainer as? UIView {
      return v.window != nil && v.isDescendant(of: self)
    }
    return false
  }

  /// Every control VoiceOver can land on inside this screen.
  private func reachableViews() -> [UIView] {
    var found: [UIView] = []
    func walk(_ v: UIView) {
      if v.isHidden || v.alpha < 0.01 || v.accessibilityElementsHidden { return }
      if v.isAccessibilityElement {
        found.append(v)
        return
      }
      for s in v.subviews { walk(s) }
    }
    for s in subviews { walk(s) }
    return found
  }

  /// The names of the controls on screen, in order, as one number.
  private func screenSignature(except el: NSObject) -> Int {
    var h = Hasher()
    for v in reachableViews() where v !== el { h.combine(v.accessibilityLabel) }
    return h.finalize()
  }

  func reclaimFirstResponder() {
    if !isFirstResponder { becomeFirstResponder() }
  }

  override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    for press in presses {
      guard let key = press.key else { continue }
      // Leave anything with Command, Control or Option to the system and VoiceOver.
      if key.modifierFlags.contains(.command) || key.modifierFlags.contains(.control) || key.modifierFlags.contains(.alternate) {
        continue
      }
      let plain = key.charactersIgnoringModifiers
      let text = plain.lowercased()
      // A capital: Shift held (or caps lock), or the typed character is not the plain one.
      let shift = key.modifierFlags.contains(.shift) || (key.characters != plain && key.characters.lowercased() == text)
      if !text.isEmpty { onKey(["key": text, "keyCode": Int(key.keyCode.rawValue), "shift": shift]) }
    }
    super.pressesBegan(presses, with: event)
  }

  override func accessibilityScroll(_ direction: UIAccessibilityScrollDirection) -> Bool {
    switch direction {
    case .left:
      onPage(["direction": "next"])
      return true
    case .right:
      onPage(["direction": "previous"])
      return true
    default:
      return false
    }
  }

  override func accessibilityPerformMagicTap() -> Bool {
    onMagicTap([:])
    return true
  }
}
