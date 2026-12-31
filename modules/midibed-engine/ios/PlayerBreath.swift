import Foundation

/// MidiDancer's breath: each run of joined notes swells and dies away, as a wind player's breath does (they breathe at
/// the rests). Sent as a control change, so wind sounds that follow breath or expression move with it.
/// No other part of MidiBed is used here, so tools/plugin-probe can check it.
enum PlayerBreath {
  /// The runs in a phrase's events ([step, length, ...]): notes that follow straight on from one another.
  static func runs(_ events: [[Int]]) -> [(start: Int, end: Int)] {
    var out: [(start: Int, end: Int)] = []
    for e in events where e.count >= 2 {
      let start = max(0, e[0]), end = start + max(1, e[1])
      if let last = out.last, start <= last.end { out[out.count - 1].end = max(last.end, end) } else { out.append((start, end)) }
    }
    return out
  }

  /// The controller's value at `x` (0...1 through a run lasting `seconds`). `amount` 0...1: at 1 a long breath starts
  /// at about a third, is full a little before the middle, and ends lower than it began. A quick note hardly moves.
  static func value(_ x: Double, seconds: Double, amount: Double) -> Int {
    let at = min(1, max(0, x)), peak = 0.45
    let up = at < peak
    let near = up ? at / peak : (1 - at) / (1 - peak)
    let edge = up ? 0.35 : 0.2
    let shape = edge + (1 - edge) * sin(near * Double.pi / 2)
    let depth = min(1, max(0, amount)) * min(1, max(0.15, seconds / 1.2))
    return max(1, min(127, Int((127 * (1 - depth * (1 - shape))).rounded())))
  }
}
