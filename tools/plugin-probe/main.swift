import AVFoundation
import AudioToolbox
import Foundation

// Runs the real PluginRack.swift with a little instrument of our own, to see where a note stops.
final class MidiBedTestSynth {
  var tb = mach_timebase_info_data_t()
  init() { mach_timebase_info(&tb) }
  func engineTime(ofHost t: UInt64) -> Double { Double(t) * Double(tb.numer) / Double(tb.denom) / 1e9 }
}
var notifyCalls = 0, notifyHostValid = 0, observerCalls = 0
var renders = 0, eventsSeen = 0, onsSeen = 0, renderHostValid = 0, sourceCalls = 0
var order = [String]()
func mark(_ s: String) { if order.count < 40 { order.append(s) } }
var lastStatus: UInt8 = 0
var controls = [(UInt8, UInt8)]()
var onAt = 0.0, postedAt = 0.0

final class Tone: AUAudioUnit {
  var bus: AUAudioUnitBus!; var arr: AUAudioUnitBusArray!
  override init(componentDescription d: AudioComponentDescription, options: AudioComponentInstantiationOptions = []) throws {
    try super.init(componentDescription: d, options: options)
    bus = try AUAudioUnitBus(format: AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 2)!)
    arr = AUAudioUnitBusArray(audioUnit: self, busType: .output, busses: [bus]); maximumFramesToRender = 4096
  }
  override var outputBusses: AUAudioUnitBusArray { arr }
  override var internalRenderBlock: AUInternalRenderBlock {
    var on = false, ph: Float = 0
    return { _, stamp, frames, _, out, events, _ in
      renders += 1; mark("plugin")
      if stamp.pointee.mFlags.contains(.hostTimeValid) { renderHostValid += 1 }
      var e = events
      while let p = e {
        if p.pointee.head.eventType == .MIDI {
          eventsSeen += 1
          let m = p.pointee.MIDI
          lastStatus = m.data.0
          if m.data.0 & 0xF0 == 0xB0 { controls.append((m.data.1, m.data.2)) }
          if m.data.0 & 0xF0 == 0x90 { on = true; onsSeen += 1; onAt = ProcessInfo.processInfo.systemUptime }
          if m.data.0 & 0xF0 == 0x80 { on = false }
        } else { print("other event type", p.pointee.head.eventType.rawValue) }
        e = UnsafePointer(p.pointee.head.next)
      }
      let l = UnsafeMutableAudioBufferListPointer(out)
      for i in 0..<Int(frames) {
        ph += 0.06; if ph > 6.283 { ph -= 6.283 }
        for b in l { b.mData?.assumingMemoryBound(to: Float.self)[i] = on ? 0.5 * sinf(ph) : 0 }
      }
      return noErr
    }
  }
}
setvbuf(stdout, nil, _IONBF, 0)
let kind: UInt32 = 0x746f6e65, maker: UInt32 = 0x50726f62
AUAudioUnit.registerSubclass(Tone.self, as: AudioComponentDescription(componentType: kAudioUnitType_MusicDevice, componentSubType: kind, componentManufacturer: maker, componentFlags: 0, componentFlagsMask: 0), name: "Probe: Tone", version: 1)
#if os(iOS)
do { try AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers]); try AVAudioSession.sharedInstance().setActive(true) } catch { print("session", error) }
#endif
let synth = MidiBedTestSynth(), feed = PluginFeed(synth: synth), rack = PluginRack(feed: feed)
var ready = false
rack.onReady = { print("onReady", $0, $1); ready = $1 }
rack.onNews = { print("news", $0) }
let engine = AVAudioEngine()
let f = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
let src = AVAudioSourceNode(format: f) { _, _, n, abl in
  sourceCalls += 1; mark("synth")
  for b in UnsafeMutableAudioBufferListPointer(abl) { memset(b.mData, 0, Int(b.mDataByteSize)) }
  return noErr
}
engine.attach(src); engine.connect(src, to: engine.mainMixerNode, format: f)
do { try engine.start(); print("engine started, output", engine.outputNode.outputFormat(forBus: 0)) } catch { print("ENGINE START FAILED", error) }
print("output audioUnit present:", engine.outputNode.audioUnit != nil)
if let u = engine.outputNode.audioUnit {
  let s = AudioUnitAddRenderNotify(u, { _, flags, stamp, _, _, _ in
    if flags.pointee.contains(.unitRenderAction_PreRender) { notifyCalls += 1; mark("notify"); if stamp.pointee.mFlags.contains(.hostTimeValid) { notifyHostValid += 1 } }
    return noErr }, nil)
  print("AddRenderNotify status", s)
}
rack.use(engine)
var peak: Float = 0, left: Float = 0, right: Float = 0
engine.mainMixerNode.installTap(onBus: 0, bufferSize: 1024, format: nil) { b, _ in
  if let c = b.floatChannelData { for i in 0..<Int(b.frameLength) { left = max(left, abs(c[0][i])); right = max(right, abs(c[1][i])); peak = max(left, right) } }
}
func wait(_ s: Double) { RunLoop.main.run(until: Date(timeIntervalSinceNow: s)) }
func report(_ t: String) { print("==", t, "running", engine.isRunning, "synth", sourceCalls, "notify", notifyCalls, "hostOK", notifyHostValid, "pluginRenders", renders, "events", eventsSeen, "ons", onsSeen, "peak", peak, "lateMs", onAt > 0 ? (onAt - postedAt) * 1000 : -1) }
let otherKind: UInt32 = 0x746f6e32
AUAudioUnit.registerSubclass(Tone.self, as: AudioComponentDescription(componentType: kAudioUnitType_MusicDevice, componentSubType: otherKind, componentManufacturer: maker, componentFlags: 0, componentFlagsMask: 0), name: "Probe: Other", version: 1)
var failed = 0
func want(_ part: Int, _ k: UInt32) -> PluginRack.Wanted { .init(part: part, type: kAudioUnitType_MusicDevice, kind: k, maker: maker, name: "Tone", soundId: "", sound: nil) }
func set(_ list: [PluginRack.Wanted]) { rack.prepare(list); rack.commit(); wait(1) }
/// Plays one note on a part and says whether it was heard, and whether it stopped again.
func hear(_ what: String, _ part: Int, _ expected: Bool = true, side: Int = 0) {
  (peak, left, right) = (0, 0, 0); onAt = 0; postedAt = ProcessInfo.processInfo.systemUptime
  feed.post(part: part, status: 0x90, d1: 60, d2: 100, at: postedAt + 0.1); feed.post(part: part, status: 0x80, d1: 60, d2: 0, at: postedAt + 0.4)
  wait(0.7); let loud = peak, l = left, r = right; (peak, left, right) = (0, 0, 0); wait(0.4)
  let ok = (loud > 0.05) == expected && peak < 0.01 && (side != 2 || r < 0.01) && (side != 3 || l < 0.01)
  if !ok { failed += 1 }
  print(ok ? "OK  " : "FAIL", what, "| part", part, "left", l, "right", r, "after its end", peak, "late ms", onAt > 0 ? ((onAt - postedAt - 0.1) * 1000).rounded() : -1)
}
wait(0.5)
for p in 0..<7 { rack.setLevel(p, 0.8) }
set([want(1, kind)]); order = []; hear("first plugin", 1); print("order", order.prefix(9))
set([want(1, kind), want(6, kind)]); hear("second part joins", 6); hear("the first still plays", 1)
set([want(1, otherKind), want(6, kind)]); hear("a different plugin on the part", 1); hear("the other part still plays", 6)
rack.restart(1); wait(1); hear("after Restart", 1)
for m in [2, 3, 1, 0] { rack.setOutputMode(m); wait(0.2); hear("output mode \(m)", 1, side: m) }
set([]); hear("all taken off", 1, false)
set([want(0, kind)]); hear("a plugin after none", 0)
rack.setOutputMode(2); set([]); set([want(1, kind)]); hear("one side, joined afresh", 1, side: 2)
engine.stop(); wait(0.3); try? engine.start(); wait(0.3); hear("after the sound stopped and started", 1)
set([want(1, kind), want(2, otherKind)]); hear("another joins after that", 2); hear("and the first", 1)
feed.channel[2] = 9; hear("on channel 10", 2)
func check(_ what: String, _ ok: Bool, _ detail: String) { if !ok { failed += 1 }; print(ok ? "OK  " : "FAIL", what, "|", detail) }
check("the plugin got channel 10", lastStatus == 0x89, String(lastStatus, radix: 16))
feed.post(part: 2, status: 0xB0, d1: 102, d2: 2, at: 0); wait(0.3)
check("a control change arrives", controls.contains { $0.0 == 102 && $0.1 == 2 } && lastStatus == 0xB9, "\(controls)")
let runs = PlayerBreath.runs([[0, 2, 60, 80], [2, 4, 62, 80], [8, 1, 64, 80]])
check("breaths split at rests", runs.count == 2 && runs[0] == (0, 6) && runs[1] == (8, 9), "\(runs)")
let long = stride(from: 0.0, through: 1.0, by: 0.05).map { PlayerBreath.value($0, seconds: 3, amount: 1) }
check("a long breath swells and dies away", long[0] < 50 && long.max()! == 127 && long[9] == 127 && long.last! < long[0], "\(long)")
let quick = stride(from: 0.0, through: 1.0, by: 0.1).map { PlayerBreath.value($0, seconds: 0.15, amount: 1) }
check("a quick note hardly moves", quick.min()! > 105, "\(quick)")
print(failed == 0 ? "ALL GOOD" : "FAILED \(failed)")
exit(failed == 0 ? 0 : 1)
