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
var offAt = 0.0, onAt = 0.0, postedAt = 0.0

final class Tone: AUAudioUnit {
  var bus: AUAudioUnitBus!; var arr: AUAudioUnitBusArray!
  override init(componentDescription d: AudioComponentDescription, options: AudioComponentInstantiationOptions = []) throws {
    try super.init(componentDescription: d, options: options)
    bus = try AUAudioUnitBus(format: AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 2)!)
    arr = AUAudioUnitBusArray(audioUnit: self, busType: .output, busses: [bus]); maximumFramesToRender = 4096
  }
  override var outputBusses: AUAudioUnitBusArray { arr }
  static func knob(_ id: String, _ name: String, _ at: AUParameterAddress, _ lo: Float, _ hi: Float, _ unit: AudioUnitParameterUnit, _ v: Float) -> AUParameter {
    let p = AUParameterTree.createParameter(withIdentifier: id, name: name, address: at, min: lo, max: hi, unit: unit, unitName: nil, flags: [.flag_IsReadable, .flag_IsWritable], valueStrings: nil, dependentParameters: nil)
    p.value = v; return p
  }
  lazy var tree = componentDescription.componentSubType == 0x62617265 ? AUParameterTree.createTree(withChildren: [Tone.knob("vol", "Volume", 9, 0, 1, .generic, 1)]) : AUParameterTree.createTree(withChildren: [Tone.knob("env", "Cutoff Env Amount", 1, 0, 1, .generic, 0.1), Tone.knob("cut", "Filter Cutoff", 2, 20, 20000, .hertz, 1000), Tone.knob("res", "Resonance", 3, 0, 1, .generic, 0.25)])
  override var parameterTree: AUParameterTree? { get { tree } set {} }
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
          if m.data.0 & 0xF0 == 0x80 { on = false; offAt = ProcessInfo.processInfo.systemUptime }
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
/// An effect that lets a tenth through, so it can be heard whether the sound goes by way of it.
var tempoSeen = 0.0, effectRenders = 0
final class Tenth: AUAudioUnit {
  var i: AUAudioUnitBusArray!; var o: AUAudioUnitBusArray!
  override init(componentDescription d: AudioComponentDescription, options: AudioComponentInstantiationOptions = []) throws {
    try super.init(componentDescription: d, options: options)
    let f = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 2)!
    i = AUAudioUnitBusArray(audioUnit: self, busType: .input, busses: [try AUAudioUnitBus(format: f)])
    o = AUAudioUnitBusArray(audioUnit: self, busType: .output, busses: [try AUAudioUnitBus(format: f)]); maximumFramesToRender = 4096
  }
  override var inputBusses: AUAudioUnitBusArray { i }
  override var outputBusses: AUAudioUnitBusArray { o }
  var room = [UnsafeMutablePointer<Float>]()
  override func allocateRenderResources() throws {
    try super.allocateRenderResources()
    if room.isEmpty { room = (0..<2).map { _ in .allocate(capacity: 4096) } }
  }
  override var internalRenderBlock: AUInternalRenderBlock {
    { [unowned self] flags, stamp, frames, _, out, _, pull in
      effectRenders += 1
      var bpm = 0.0
      if let c = self.musicalContextBlock, c(&bpm, nil, nil, nil, nil, nil) { tempoSeen = bpm }
      let l = UnsafeMutableAudioBufferListPointer(out)
      for (k, _) in l.enumerated() where l[k].mData == nil { l[k].mData = UnsafeMutableRawPointer(self.room[k]) }
      let r = pull?(flags, stamp, frames, 0, out) ?? noErr
      for b in l { if let p = b.mData?.assumingMemoryBound(to: Float.self) { for n in 0..<Int(frames) { p[n] *= 0.1 } } }
      return r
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
/// The biggest jump from one sample to the next: a click is a big one.
var jump: Float = 0, lastSample: Float = 0
engine.mainMixerNode.installTap(onBus: 0, bufferSize: 1024, format: nil) { b, _ in
  if let c = b.floatChannelData { for i in 0..<Int(b.frameLength) { left = max(left, abs(c[0][i])); right = max(right, abs(c[1][i])); peak = max(left, right); jump = max(jump, abs(c[0][i] - lastSample)); lastSample = c[0][i] } }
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
  (peak, left, right) = (0, 0, 0); onAt = 0; offAt = 0; postedAt = ProcessInfo.processInfo.systemUptime
  feed.post(part: part, status: 0x90, d1: 60, d2: 100, at: postedAt + 0.1); feed.post(part: part, status: 0x80, d1: 60, d2: 0, at: postedAt + 0.4)
  // The listening is done on another thread, which a busy machine can hold up, so when it stopped is also measured.
  wait(0.9); let loud = peak, l = left, r = right; (peak, left, right) = (0, 0, 0); wait(0.4)
  let offLate = offAt > 0 ? (offAt - postedAt - 0.4) * 1000 : (expected ? 9999 : 0)
  let ok = (loud > 0.05) == expected && peak < 0.01 && offLate < 60 && (side != 2 || r < 0.01) && (side != 3 || l < 0.01)
  if !ok { failed += 1 }
  print(ok ? "OK  " : "FAIL", what, "| part", part, "left", l, "right", r, "after its end", peak, "late ms", onAt > 0 ? ((onAt - postedAt - 0.1) * 1000).rounded() : -1, "stopped late ms", offLate.rounded())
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
// Effects: the plugin alone is about 0.4 here, by way of Tenth about 0.04.
let tenth: UInt32 = 0x746e7468
AUAudioUnit.registerSubclass(Tenth.self, as: AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: tenth, componentManufacturer: maker, componentFlags: 0, componentFlagsMask: 0), name: "Probe: Tenth", version: 1)
func fx(_ place: Int, _ host: Int, _ k: UInt32 = 0x746e7468, _ m: UInt32 = 0x50726f62, on: Bool = true) -> PluginRack.Wanted {
  .init(part: place, type: kAudioUnitType_Effect, kind: k, maker: m, name: "Effect", soundId: "", sound: nil, host: host, on: on)
}
func loud(_ what: String, _ part: Int, _ range: ClosedRange<Float>) {
  (peak, left, right) = (0, 0, 0); let t = ProcessInfo.processInfo.systemUptime
  feed.post(part: part, status: 0x90, d1: 60, d2: 100, at: t + 0.1); feed.post(part: part, status: 0x80, d1: 60, d2: 0, at: t + 0.4)
  wait(0.7); check(what, range.contains(peak), "peak \(peak)"); wait(0.3)
}
let full: ClosedRange<Float> = 0.2...0.9, less: ClosedRange<Float> = 0.02...0.09, least: ClosedRange<Float> = 0.002...0.009
feed.tempo.pointee = 77
set([want(1, kind), want(2, otherKind)]); loud("no effect", 1, full)
set([want(1, kind), fx(1016, 1), want(2, otherKind)]); loud("an effect is added", 1, less); loud("not on the other part", 2, full)
check("it is told the tempo", tempoSeen == 77, "\(tempoSeen)")
set([want(1, kind), fx(1016, 1), fx(1017, 1), want(2, otherKind)]); loud("two in a row", 1, least)
set([want(1, kind), fx(1016, 1, on: false), fx(1017, 1), want(2, otherKind)]); loud("one switched off", 1, less)
set([want(1, otherKind), fx(1016, 1), fx(1017, 1, on: false)]); loud("a different instrument keeps them", 1, less); 
rack.restart(1016); wait(1); loud("after restarting the effect", 1, less)
rack.restart(1); wait(1); loud("after restarting the instrument", 1, less)
set([want(1, otherKind)]); loud("all taken off", 1, full)
// Turning an effect on and off under a note that is held. The tone itself moves about 0.02 from sample to sample.
do {
  let a = [want(1, kind), fx(1016, 1), want(2, otherKind)], b = [want(1, kind), fx(1016, 1, on: false), want(2, otherKind)]
  set(a); feed.post(part: 1, status: 0x90, d1: 60, d2: 100, at: 0); wait(0.5); jump = 0; wait(0.5); let plain = jump
  func flip(_ l: [PluginRack.Wanted]) -> (Float, Float) {
    jump = 0; rack.prepare(l); rack.commit(); wait(0.25); let j = jump
    (peak, left, right) = (0, 0, 0); wait(0.2); return (j, peak)
  }
  var worst: Float = 0, good = true
  for _ in 0..<12 {
    let off = flip(b), on = flip(a)
    worst = max(worst, off.0, on.0); if !full.contains(off.1) || !less.contains(on.1) { good = false; print("off", off, "on", on) }
  }
  check("turned off and on under a held note", good, "")
  check("without a click", worst < 0.045, "biggest jump \(worst), the tone alone \(plain)")
  jump = 0; for i in 0..<20 { rack.prepare(i % 2 == 0 ? b : a); rack.commit(); wait(0.02) }; wait(0.2)
  check("nor when flicked very fast", jump < 0.045, "biggest jump \(jump)")
  (peak, left, right) = (0, 0, 0); wait(0.2); check("and it ends up on", less.contains(peak), "peak \(peak)")
  feed.post(part: 1, status: 0x80, d1: 60, d2: 0, at: 0); wait(0.3)
}
let apple = kAudioUnitManufacturer_Apple
for (name, k) in [("reverb", kAudioUnitSubType_Reverb2), ("delay", kAudioUnitSubType_Delay), ("low pass", kAudioUnitSubType_LowPassFilter), ("high pass", kAudioUnitSubType_HighPassFilter), ("low shelf", kAudioUnitSubType_LowShelfFilter), ("high shelf", kAudioUnitSubType_HighShelfFilter), ("one band EQ", kAudioUnitSubType_ParametricEQ), ("compressor", kAudioUnitSubType_DynamicsProcessor), ("distortion", kAudioUnitSubType_Distortion)] {
  set([want(1, otherKind), fx(1016, 1, k, apple)])
  #if os(macOS)
  if k == kAudioUnitSubType_Reverb2 { loud("(Mac only: a first note to wake the reverb)", 1, 0...2) }
  #endif
  loud("Apple's \(name)", 1, 0.05...1.5)
  let i = rack.info(1016, from: 0, count: 20)
  check("its controls can be read", (i["controlCount"] as? Int ?? 0) > 0, "\(i["controlCount"] ?? 0) controls, \(i["presetCount"] ?? 0) presets")
}
set([want(1, otherKind), fx(1016, 1, kAudioUnitSubType_Delay, apple)])
feed.post(part: 1, status: 0x90, d1: 60, d2: 100, at: 0); wait(0.3); feed.post(part: 1, status: 0x80, d1: 60, d2: 0, at: 0); wait(0.2)
rack.setFade(1, 0); wait(0.3); (peak, left, right) = (0, 0, 0); wait(1); check("an echo rings on when the part has faded out", peak > 0.01, "peak \(peak)")
rack.hush(); wait(0.3); (peak, left, right) = (0, 0, 0); wait(1); check("all notes off stops it", peak < 0.01, "peak \(peak)"); rack.setFade(1, 1)
do {
  let echo = [want(1, otherKind), fx(1016, 1, kAudioUnitSubType_Delay, apple)], none = [want(1, otherKind), fx(1016, 1, kAudioUnitSubType_Delay, apple, on: false)]
  func note() { feed.post(part: 1, status: 0x90, d1: 60, d2: 100, at: 0); wait(0.3); feed.post(part: 1, status: 0x80, d1: 60, d2: 0, at: 0); wait(0.1) }
  func quiet(_ s: Double) -> Float { (peak, left, right) = (0, 0, 0); wait(s); return peak }
  rack.tailTime = 30; note(); rack.prepare(none); rack.commit(); wait(0.3); let tail = quiet(1)
  check("tails: an echo rings on after its effect is turned off", tail > 0.01, "peak \(tail)")
  rack.hush(); wait(0.3); note(); wait(0.2); let after = quiet(1); check("tails: nothing new goes into it while it is off", after < 0.002, "peak \(after)")
  rack.prepare(echo); rack.commit(); wait(0.2); note(); wait(0.2); let back = quiet(1); check("tails: on again it echoes", back > 0.01, "peak \(back)")
  rack.tailTime = 0.5; note(); rack.prepare(none); rack.commit(); wait(4); note(); rack.prepare(echo); rack.commit(); wait(0.2); note(); wait(0.2)
  let again = quiet(1); check("tails: and after the way out had closed", again > 0.01, "peak \(again)")
  rack.hush(); rack.tailTime = 20; wait(0.2)
}
set([]); set([fx(1016, 1)]); set([want(1, kind), fx(1016, 1)]); loud("the effect was there first", 1, less)
set([want(1, kind)]); feed.channel[2] = 0
func at(_ id: String) -> Double { Double((rack.info(1, from: 0, count: 9)["controls"] as? [[String: Any]] ?? []).first { $0["name"] as? String == id }.flatMap { ($0["value"] as? String)?.split(separator: " ").first.flatMap { Double($0) } } ?? -1) }
var said = ""; rack.onNews = { if $0["part"] as? Int == 1 { said = $0["filters"] as? String ?? "" } }
set([]); set([want(1, kind)]); check("its own cutoff and resonance are found", said.contains("its Filter Cutoff and Resonance"), said)
let before = at("Filter Cutoff"); wait(0.5); rack.moveFilter(1, 74, 63.5); let mid = at("Filter Cutoff")
check("halfway is halfway by ear", before > 0 && abs(mid / 1039 - 1) < 0.05, "\(before) then \(mid)")
_ = rack.takeSound(1); check("saving does not disturb it", at("Filter Cutoff") == mid, "\(at("Filter Cutoff"))")
rack.releaseFilter(1, 74); check("and it goes back", at("Filter Cutoff") == before, "\(at("Filter Cutoff"))")
for (names, c, r) in [(["Filter Env Amount", "VCF Freq", "VCF Q"], 1, 2), (["Delay Cutoff", "LFO Rate"], -1, -1), (["HPF Cutoff", "Cut-off", "Reso"], 1, 2), (["Volume", "Filter", "Resonance"], 1, 2)] {
  check("names \(names)", (FilterNames.pick(names, cutoff: true) ?? -1) == c && (FilterNames.pick(names, cutoff: false) ?? -1) == r, "")
}
let bare: UInt32 = 0x62617265, lp = kAudioUnitSubType_LowPassFilter
AUAudioUnit.registerSubclass(Tone.self, as: AudioComponentDescription(componentType: kAudioUnitType_MusicDevice, componentSubType: bare, componentManufacturer: maker, componentFlags: 0, componentFlagsMask: 0), name: "Probe: Bare", version: 1)
set([want(1, bare)]); check("one without a filter gets MidiBed's", said.contains("MidiBed's own"), said); loud("untouched it is open", 1, full)
rack.moveFilter(1, 74, 0); rack.moveFilter(1, 71, 30); loud("closed", 1, 0.0...0.12)
rack.moveFilter(1, 74, 127); loud("opened", 1, full); rack.moveFilter(1, 74, 0); rack.releaseFilter(1, 74); loud("let go", 1, full)
set([want(1, bare), fx(1016, 1, lp, apple)]); check("a filter effect is used instead", said.contains("of the effect"), said)
rack.moveFilter(1, 74, 0); loud("and it closes", 1, 0.0...0.12)
set([want(1, bare), fx(1016, 1, lp, apple, on: false)]); check("switched off, MidiBed's again", said.contains("MidiBed's own"), said); loud("and open", 1, full)
for k in [kAudioUnitSubType_HighPassFilter, kAudioUnitSubType_Delay] {
  let name = k == kAudioUnitSubType_Delay ? "Delay" : "High pass filter"
  var e = fx(1017, 1, k, apple); e.name = name; set([want(1, bare), e]); check("\(name) is not taken for one", said.contains("MidiBed's own"), said)
}
let runs = PlayerBreath.runs([[0, 2, 60, 80], [2, 4, 62, 80], [8, 1, 64, 80]])
check("breaths split at rests", runs.count == 2 && runs[0] == (0, 6) && runs[1] == (8, 9), "\(runs)")
let long = stride(from: 0.0, through: 1.0, by: 0.05).map { PlayerBreath.value($0, seconds: 3, amount: 1) }
check("a long breath swells and dies away", long[0] < 50 && long.max()! == 127 && long[9] == 127 && long.last! < long[0], "\(long)")
let quick = stride(from: 0.0, through: 1.0, by: 0.1).map { PlayerBreath.value($0, seconds: 0.15, amount: 1) }
check("a quick note hardly moves", quick.min()! > 105, "\(quick)")
print(failed == 0 ? "ALL GOOD" : "FAILED \(failed)")
exit(failed == 0 ? 0 : 1)
