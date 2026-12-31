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

  /// Where VoiceOver was just before a change: the control, its place on the screen, and every control in order, so
  /// that afterwards it can be put back there, or on the next one up that is left.
  private struct Spot {
    weak var view: UIView?
    let key: String
  }
  private static weak var rememberedElement: NSObject?
  private static weak var rememberedScroll: UIScrollView?
  private static var rememberedKey = ""
  private static var rememberedY: CGFloat = 0
  private static var rememberedPlace = 0
  private static var rememberedSpots: [Spot] = []
  private static var rememberedIndex = 0
  private static var rememberedScreen = 0
  private static var turn = 0
  private static var waitingForCover = false

  /// Note where VoiceOver is, before a change that may remove the control it is on, or move it. (An alert or a sheet on
  /// top is skipped: what matters is the control underneath.)
  static func rememberFocus() {
    guard UIAccessibility.isVoiceOverRunning, let pager = current, !pager.isCovered,
      let el = UIAccessibility.focusedElement(using: .notificationVoiceOver) as? NSObject, pager.holds(el)
    else { return }
    turn += 1
    note(el, pager)
  }

  private static func note(_ el: NSObject, _ pager: MidiBedPagerView) {
    let all = pager.reachableViews(), v = view(of: el)
    rememberedElement = el
    rememberedKey = key(el)
    rememberedY = el.accessibilityFrame.midY
    rememberedScroll = scroll(around: v)
    rememberedSpots = all.map { Spot(view: $0, key: key($0)) }
    rememberedIndex = all.firstIndex { $0 === v } ?? 0
    rememberedPlace = place(v, all)
    rememberedScreen = pager.screenSignature(except: el)
  }

  /// After a change: VoiceOver belongs on the control it was on, or, if that has gone, on the next one up that is left
  /// (after removing something: the row above, or the heading of its section). It never belongs at the top of the
  /// screen just because the page became shorter. `quiet`: say nothing if it is where it belongs (for changes the player
  /// did not make). While an alert, a file picker or a share sheet is on top this waits until it has closed.
  static func refreshAccessibility(quiet: Bool = false) {
    settle(quiet: quiet, again: true)
  }

  private static func settle(quiet: Bool, again: Bool) {
    guard UIAccessibility.isVoiceOverRunning, let pager = current, pager.window != nil else { return }
    if pager.isCovered {
      waitUntilUncovered(triesLeft: 1500)
      return
    }
    guard !rememberedSpots.isEmpty else { return }
    let focused = UIAccessibility.focusedElement(using: .notificationVoiceOver) as? NSObject
    let all = pager.reachableViews()
    let kept = rememberedElement.flatMap { pager.holds($0) && isSame($0) ? $0 : nil }
    if let el = focused, pager.holds(el), kept === el || !(el === rememberedElement || jumped(el, all)) {
      // Where it was, or where the player has gone since. Say nothing more if nothing else on the screen changed, so
      // that the new value is not cut short.
      let changed = pager.screenSignature(except: el) != rememberedScreen
      if !quiet, changed || el !== kept {
        if el === kept { reveal(el) }
        UIAccessibility.post(notification: .layoutChanged, argument: el)
      }
      note(el, pager)
    } else if let home = kept ?? nextUp(pager, all) {
      reveal(home)
      UIAccessibility.post(notification: .layoutChanged, argument: home)
      note(home, pager)
    }
    // VoiceOver can take a moment to notice that the page has changed, and wander off then.
    guard again else { return }
    let now = turn
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
      MainActor.assumeIsolated { if now == turn { settle(quiet: true, again: false) } }
    }
  }

  /// The nearest control above the one that has gone which is still there and still the same one.
  private static func nextUp(_ pager: MidiBedPagerView, _ all: [UIView]) -> NSObject? {
    for spot in rememberedSpots.prefix(rememberedIndex).reversed() {
      if let v = spot.view, key(v) == spot.key, scroll(around: v) === rememberedScroll, all.contains(where: { $0 === v }) { return v }
    }
    return all.first { scroll(around: $0) === rememberedScroll }
  }

  /// Has VoiceOver been thrown to the top, or out of the page, rather than moved there by the player? One swipe only
  /// reaches a neighbour.
  private static func jumped(_ el: NSObject, _ all: [UIView]) -> Bool {
    let v = view(of: el)
    return scroll(around: v) !== rememberedScroll || (place(v, all) <= 1 && rememberedPlace > 3)
  }

  /// How far down its own page a control is, counted in controls.
  private static func place(_ v: UIView?, _ all: [UIView]) -> Int {
    let page = scroll(around: v)
    return all.filter { scroll(around: $0) === page }.firstIndex { $0 === v } ?? 0
  }

  /// When the page has become much shorter it can be left scrolled past its own end, with the control out of sight, and
  /// VoiceOver does not stay on something that is out of sight.
  private static func reveal(_ el: NSObject) {
    guard let v = view(of: el), let page = scroll(around: v) else { return }
    let inset = page.adjustedContentInset, tall = page.bounds.height
    let top = -inset.top, end = max(top, page.contentSize.height + inset.bottom - tall)
    let at = v.convert(v.bounds, to: page)
    var y = min(page.contentOffset.y, end)
    if at.minY < y + 8 || at.maxY > y + tall - 8 { y = max(top, min(end, at.midY - tall / 3)) }
    if abs(y - page.contentOffset.y) > 1 { page.setContentOffset(CGPoint(x: page.contentOffset.x, y: y), animated: false) }
  }

  private static func view(of el: NSObject) -> UIView? {
    (el as? UIView) ?? ((el as? UIAccessibilityElement)?.accessibilityContainer as? UIView)
  }
  private static func scroll(around v: UIView?) -> UIScrollView? {
    var at = v?.superview
    while let one = at {
      if let s = one as? UIScrollView { return s }
      at = one.superview
    }
    return nil
  }
  /// What tells a control from another. A section's heading has an identifier, because its name says whether it is open.
  private static func key(_ el: NSObject) -> String {
    if let id = (el as? UIAccessibilityIdentification)?.accessibilityIdentifier, !id.isEmpty { return id }
    return el.accessibilityLabel ?? ""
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
  private static func isSame(_ el: NSObject) -> Bool {
    key(el) == rememberedKey || abs(el.accessibilityFrame.midY - rememberedY) <= 60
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
