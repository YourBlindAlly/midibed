import AudioToolbox
import AVFoundation
import CryptoKit
import Foundation
import os

// Instrument plugins (Audio Units, version 3) for MidiBed's parts: at most one each. Brought over from MidiDitty's
// PluginRack, which works on Rusty's iPad. Each plugin runs in a process of its own, so one that fails goes silent
// and does not take MidiBed with it; the built-in sound then plays that part again.
//
// Two classes:
//   PluginFeed  carries the notes. The engine posts them with the time they should be heard; just before each slice of
//               sound is made, the audio thread hands over the ones that fall inside it, at their place in the slice.
//   PluginRack  finds, loads, joins and drives the plugins. Main thread only.
//
// A part's sound: its instrument, its strip (fades), MidiBed's filter, its effects in order, its way out (level), the bus. Fades come before
// the effects so that echoes ring on when a part goes quiet; the level comes after them.

/// The parts, in the order the JS side numbers them (src/plugins.ts PLUGIN_PARTS).
enum PluginPart {
  static let bass = 0, pad = 1, keys = 2, dancer = 3, weave1 = 4, weave2 = 5, drums = 6
  static let count = 7
  /// Effects have places of their own: this and up (src/plugins.ts EFFECT_PLACE).
  static let effects = 1000
}

final class PluginFeed {
  private struct Event {
    var time: Double = 0
    var part: Int = 0
    var status: UInt8 = 0
    var d1: UInt8 = 0
    var d2: UInt8 = 0
    var isOn: Bool { (status & 0xF0) == 0x90 && d2 > 0 }
    var isRelease: Bool {
      (status & 0xF0) == 0x80 || ((status & 0xF0) == 0x90 && d2 == 0) || ((status & 0xF0) == 0xB0 && (d1 == 120 || d1 == 123))
    }
  }

  // Everything here is reached from the control side and from the audio thread, so it lives in fixed memory behind a
  // lock the audio thread only tries (never a Swift array: see round 106 in CLAUDE.md).
  private let capacity = 4096
  private let list: UnsafeMutablePointer<Event>
  private var count = 0
  private let blocks: UnsafeMutablePointer<AUScheduleMIDIEventBlock?>
  private let lock: UnsafeMutablePointer<os_unfair_lock>
  private let bytes: UnsafeMutablePointer<UInt8>
  /// The MIDI channel (0...15) each part's plugin is sent. Only the engine's own queue uses this.
  var channel = [UInt8](repeating: 0, count: PluginPart.count)
  /// The output's sample rate, for placing a note inside a slice.
  var rate: Double = 48000
  /// The tempo, for effects that keep time (a synced delay). Fixed memory: the audio thread reads it.
  let tempo: UnsafeMutablePointer<Double>
  private unowned let synth: MidiBedTestSynth

  init(synth: MidiBedTestSynth) {
    self.synth = synth
    tempo = UnsafeMutablePointer<Double>.allocate(capacity: 1)
    tempo.initialize(to: 90)
    list = UnsafeMutablePointer<Event>.allocate(capacity: capacity)
    list.initialize(repeating: Event(), count: capacity)
    blocks = UnsafeMutablePointer<AUScheduleMIDIEventBlock?>.allocate(capacity: PluginPart.count)
    blocks.initialize(repeating: nil, count: PluginPart.count)
    lock = UnsafeMutablePointer<os_unfair_lock>.allocate(capacity: 1)
    lock.initialize(to: os_unfair_lock_s())
    bytes = UnsafeMutablePointer<UInt8>.allocate(capacity: 3)
    bytes.initialize(repeating: 0, count: 3)
  }

  deinit {
    blocks.deinitialize(count: PluginPart.count)
    blocks.deallocate()
    list.deallocate()
    tempo.deallocate()
    lock.deallocate()
    bytes.deallocate()
  }

  /// Where a part's notes go, or nil for nowhere. The old one is let go of outside the lock.
  func setBlock(_ part: Int, _ block: AUScheduleMIDIEventBlock?) {
    guard part >= 0, part < PluginPart.count else { return }
    os_unfair_lock_lock(lock)
    let old = blocks[part]
    blocks[part] = block
    os_unfair_lock_unlock(lock)
    _ = old
  }

  /// One message, to be heard at `time` (the engine's clock). Kept in time order; equal times keep the order they came in.
  func post(part: Int, status: UInt8, d1: UInt8, d2: UInt8, at time: Double) {
    guard part >= 0, part < PluginPart.count else { return }
    // One plugin plays one part, so everything goes on the one channel chosen for it (drum machines often want 10).
    let e = Event(time: time, part: part, status: status & 0xF0 | channel[part] & 0x0F, d1: d1 & 0x7F, d2: d2 & 0x7F)
    os_unfair_lock_lock(lock)
    if count >= capacity {
      // The sound has been away for a long time: nothing that waited is worth starting any more.
      keepReleases()
    }
    if count < capacity {
      var j = count
      while j > 0 && list[j - 1].time > e.time {
        list[j] = list[j - 1]
        j -= 1
      }
      list[j] = e
      count += 1
    }
    os_unfair_lock_unlock(lock)
  }

  /// Stop and Panic: notes that have not started yet never do, and the ends that were waiting happen now.
  func flush() {
    os_unfair_lock_lock(lock)
    keepReleases()
    os_unfair_lock_unlock(lock)
  }

  private func keepReleases() {
    var kept = 0
    for i in 0..<count where list[i].isRelease {
      var e = list[i]
      e.time = 0
      list[kept] = e
      kept += 1
    }
    count = kept
  }

  /// Audio thread, just before a slice of sound is made.
  func deliver(_ stamp: UnsafePointer<AudioTimeStamp>, _ frames: Int) {
    var got = false
    for _ in 0..<200 where !got { got = os_unfair_lock_trylock(lock) }
    guard got else { return }
    defer { os_unfair_lock_unlock(lock) }
    guard count > 0 else { return }
    let timed = stamp.pointee.mFlags.contains(.hostTimeValid)
    let start = timed ? synth.engineTime(ofHost: stamp.pointee.mHostTime) : 0
    let end = timed ? start + Double(frames) / max(8000, rate) : Double.infinity
    var used = 0
    while used < count && list[used].time < end {
      let e = list[used]
      used += 1
      // Long out of date (the sound was away, for a phone call say): a start is dropped, an end still counts.
      if timed, e.time > 0, start - e.time > 0.5, !e.isRelease { continue }
      guard let block = blocks[e.part] else { continue }
      var offset = 0
      if timed, e.time > start { offset = min(max(0, frames - 1), min(4095, Int((e.time - start) * rate))) }
      bytes[0] = e.status
      bytes[1] = e.d1
      bytes[2] = e.d2
      block(AUEventSampleTimeImmediate + AUEventSampleTime(offset), 0, 3, bytes)
    }
    if used > 0 {
      for i in used..<max(used, count) { list[i - used] = list[i] }
      count -= used
    }
  }
}

/// Called by the output just before and after each slice; only the "before" matters.
private let feedBeforeRender: AURenderCallback = { ref, flags, stamp, _, frames, _ in
  if flags.pointee.contains(.unitRenderAction_PreRender) {
    Unmanaged<PluginFeed>.fromOpaque(ref).takeUnretainedValue().deliver(stamp, Int(frames))
  }
  return noErr
}

final class PluginRack {
  /// What JS asks for: which plugin plays which part, and the sound it was left with (base64 of a property list).
  struct Wanted: Decodable {
    var part: Int
    var type: UInt32
    var kind: UInt32
    var maker: UInt32
    var name: String
    var soundId: String
    var sound: String?
    var channel: Int? = nil
    /// For an effect: the part it belongs to, and whether it is switched on. Effects are in the order they are listed.
    var host: Int? = nil
    var on: Bool? = nil
  }

  private final class Loaded {
    var w: Wanted
    var unit: AVAudioUnit?
    var joined = false
    var trouble = false
    /// What to say about the trouble.
    var message: String?
    /// The sound it was last given or gave, and its name.
    var data: Data?
    var soundId: String
    /// Where flicks have put its controls since they were last read, and which have no useful words of their own.
    var held: [UInt64: Double] = [:]
    var plain: [UInt64: Bool] = [:]
    /// Its cutoff (74) and resonance (71), if the filter movement is to turn them; where they stood before that
    /// moved them; and a time before which it leaves them alone, because the plugin is changing its sound.
    var filters: [Int: AUParameter] = [:]
    var base: [Int: AUValue] = [:]
    var quietUntil = 0.0
    init(_ w: Wanted) {
      self.w = w
      soundId = w.soundId
      data = w.sound.flatMap { Data(base64Encoded: $0) }
    }
    func isSame(as o: Wanted) -> Bool { w.type == o.type && w.kind == o.kind && w.maker == o.maker }
  }

  private var engine: AVAudioEngine?
  private let feed: PluginFeed
  /// What plays each part now, and what is being got ready for the next journey.
  private var current: [Int: Loaded] = [:]
  private var coming: [Int: Loaded] = [:]
  private var target: [Wanted] = []
  /// What was asked for when `current` took over: `target` may already be the next journey's.
  private var live: [Wanted] = []
  private var strips: [Int: AVAudioMixerNode] = [:]
  private var outs: [Int: AVAudioMixerNode] = [:]
  private var chains: [Int: [AVAudioUnit]] = [:]
  /// Each effect has a way through it and a way round it. Turning it on or off fades from one to the other, because
  /// taking an effect out of a sound that is playing makes a click, and so may the effect's own bypass. Turning it off
  /// closes the way INTO it, so that its echoes ring out; the way out of it is closed a good while later, for an effect
  /// that never falls silent.
  private struct Gate {
    let into = AVAudioMixerNode(), wet = AVAudioMixerNode(), dry = AVAudioMixerNode(), sum = AVAudioMixerNode()
    var nodes: [AVAudioMixerNode] { [into, wet, dry, sum] }
  }
  private var gates: [Int: [Gate]] = [:]
  private var gateGoal: [Int: [Bool]] = [:]
  private var gateTimers: [Int: DispatchSourceTimer] = [:]
  /// How long echoes may ring on after an effect is turned off, before they are faded out over `tailFade`.
  var tailTime = 20.0
  private let tailFade = 3.0
  /// MidiBed's own filter on each part, and the plugin whose filter is turned instead, if there is one.
  private var eqs: [Int: AVAudioUnitEQ] = [:]
  private var turned: [Int: Loaded] = [:]
  /// Every plugin goes through here, so mono and one-side output (his VoiceOver monitor) hold for them too.
  private var bus: AVAudioMixerNode?
  private var outputMode = 0
  private var level = [Float](repeating: 0.8, count: PluginPart.count)
  private var fade = [Float](repeating: 1, count: PluginPart.count)

  /// A part's plugin can play now, or no longer can (the built-in sound then plays the part).
  var onReady: ((Int, Bool) -> Void)?
  /// What a part's filter movement turns has changed, so it has to be put in its place again.
  var onFilters: ((Int) -> Void)?
  /// How things will stand once what is being got ready takes over: which parts a plugin will play, and which of those
  /// get a different plugin. The engine then changes over on the bar line itself, not when this thread gets to it.
  var onSoon: ((Set<Int>, Set<Int>) -> Void)?
  /// News for the screen: {part, state, name, message}.
  var onNews: (([String: Any?]) -> Void)?

  init(feed: PluginFeed) {
    self.feed = feed
    let nc = NotificationCenter.default
    nc.addObserver(
      forName: NSNotification.Name(kAudioComponentInstanceInvalidationNotification as String), object: nil, queue: .main
    ) { [weak self] note in
      guard let self, let gone = note.object as? AUAudioUnit,
        let (part, l) = self.current.first(where: { $0.value.unit?.auAudioUnit === gone })
      else { return }
      self.pull(l, part)
      l.trouble = true
      if let host = l.w.host { self.link(host) }
      self.tell(part, l.w.host == nil
        ? "\(l.w.name) stopped working. The built-in sound is playing instead. Use Restart the plugin to try again."
        : "\(l.w.name) stopped working. The part plays on without it. Use Restart the plugin to try again.")
    }
    nc.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: .main) { [weak self] _ in
      self?.readRate()
    }
  }

  // MARK: finding

  /// Every instrument plugin on the device, apart from Apple's own bare parts. Looking can be slow.
  static func find(_ done: @escaping ([[String: Any]]) -> Void) {
    DispatchQueue.global(qos: .userInitiated).async { done(others([kAudioUnitType_MusicDevice])) }
  }
  /// Apple's effects first, which are on every iPhone and iPad, then the ones from other makers.
  static func findEffects(_ done: @escaping ([[String: Any]]) -> Void) {
    DispatchQueue.global(qos: .userInitiated).async {
      let own = ownEffects.map { row(kAudioUnitType_Effect, $0.kind, kAudioUnitManufacturer_Apple, $0.name, "Apple") }
      done(own + others([kAudioUnitType_Effect, kAudioUnitType_MusicEffect]))
    }
  }
  private static let ownEffects: [(kind: UInt32, name: String)] = [
    (kAudioUnitSubType_Reverb2, "Reverb"), (kAudioUnitSubType_Delay, "Delay"), (kAudioUnitSubType_LowPassFilter, "Low pass filter"),
    (kAudioUnitSubType_HighPassFilter, "High pass filter"), (kAudioUnitSubType_LowShelfFilter, "Bass"),
    (kAudioUnitSubType_HighShelfFilter, "Treble"), (kAudioUnitSubType_ParametricEQ, "EQ, one band"),
    (kAudioUnitSubType_DynamicsProcessor, "Compressor"), (kAudioUnitSubType_Distortion, "Distortion"),
  ]
  private static func row(_ type: UInt32, _ kind: UInt32, _ maker: UInt32, _ name: String, _ makerName: String) -> [String: Any] {
    ["type": Double(type), "kind": Double(kind), "maker": Double(maker), "name": name, "makerName": makerName]
  }
  private static func others(_ types: [UInt32]) -> [[String: Any]] {
    types.flatMap { type in
      AVAudioUnitComponentManager.shared().components(matching: AudioComponentDescription(
        componentType: type, componentSubType: 0, componentManufacturer: 0, componentFlags: 0, componentFlagsMask: 0))
    }
    .filter { $0.audioComponentDescription.componentManufacturer != kAudioUnitManufacturer_Apple }
    .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    .map { c in
      let d = c.audioComponentDescription
      return row(d.componentType, d.componentSubType, d.componentManufacturer, c.name, c.manufacturerName)
    }
  }

  // MARK: keeping up with the journey

  /// Get these plugins ready without touching what is playing now.
  func prepare(_ list: [Wanted]) {
    target = list.filter { w in
      if let host = w.host { return w.part >= PluginPart.effects && host >= 0 && host < PluginPart.count }
      return w.part >= 0 && w.part < PluginPart.count
    }
    for part in Set(target.map(\.part)).union(coming.keys) {
      guard let w = target.first(where: { $0.part == part }), !keeps(part, w) else {
        coming[part] = nil
        continue
      }
      if let c = coming[part], c.isSame(as: w), !c.trouble, c.soundId == w.soundId { continue }
      coming[part] = load(w, part)
    }
    tellSoon()
  }

  private func tellSoon() {
    var ready = Set<Int>(), changed = Set<Int>()
    for w in target where w.host == nil {
      if let c = coming[w.part] {
        if c.unit != nil, !c.trouble {
          ready.insert(w.part)
          changed.insert(w.part)
        }
      } else if let l = current[w.part], l.joined {
        ready.insert(w.part)
      }
    }
    onSoon?(ready, changed)
  }

  /// Whether the plugin now on the part can carry on for `w`. Going back to a sound that was never saved means
  /// starting the plugin afresh.
  private func keeps(_ part: Int, _ w: Wanted) -> Bool {
    guard let l = current[part], l.isSame(as: w) else { return false }
    return w.soundId == l.soundId || !w.soundId.isEmpty
  }

  /// What was got ready takes over. `told`: the engine has already changed over (see `onSoon`), so a plugin giving way
  /// to one that is loaded is not reported as gone.
  func commit(told: Bool = false) {
    live = target
    var hosts = Set<Int>()
    // Effects first, so that a new instrument is joined with them in place.
    for part in Set(current.keys).union(target.map(\.part)).sorted(by: >) {
      let w = target.first { $0.part == part }
      for host in [w?.host, current[part]?.w.host] { if let host { hosts.insert(host) } }
      if let w, let l = current[part], keeps(part, w) {
        l.w = w
        if w.soundId != l.soundId, let text = w.sound, let d = Data(base64Encoded: text) {
          l.soundId = w.soundId
          l.data = d
          give(l)
          tell(part)
        }
        continue
      }
      if let old = current[part] { pull(old, part, quiet: told && coming[part]?.unit != nil) }
      current[part] = coming[part]
      coming[part] = nil
      if part < PluginPart.count, current[part] != nil { join(part) }
      tell(part)
    }
    for host in hosts { link(host) }
  }

  private func load(_ w: Wanted, _ part: Int) -> Loaded {
    let l = Loaded(w)
    let what = AudioComponentDescription(
      componentType: w.type, componentSubType: w.kind, componentManufacturer: w.maker, componentFlags: 0, componentFlagsMask: 0)
    // Apple's own effects are part of iOS and have no process of their own to run in.
    let own = w.maker == kAudioUnitManufacturer_Apple
    AVAudioUnit.instantiate(with: what, options: own ? [] : .loadOutOfProcess) { [weak self] unit, _ in
      DispatchQueue.main.async {
        // Something else may have been chosen while it was loading.
        guard let self, self.current[part] === l || self.coming[part] === l else { return }
        if let unit {
          l.unit = unit
          if w.host != nil {
            self.keepTime(unit.auAudioUnit)
            if own, l.data == nil { Self.soften(unit, w.kind) }
          }
          self.give(l)
          if self.current[part] === l {
            if let host = w.host { self.link(host) } else { self.join(part) }
            self.tell(part)
          } else {
            self.tellSoon()
          }
        } else {
          l.trouble = true
          l.message = own ? "\(w.name) could not be loaded." : "\(w.name) could not be loaded. Check that its app is still on this device."
          if self.current[part] === l { self.tell(part) }
        }
      }
    }
    return l
  }

  /// Tells an effect the tempo, and a beat that runs on steadily at it.
  private func keepTime(_ au: AUAudioUnit) {
    let tempo = feed.tempo
    au.musicalContextBlock = { bpm, top, bottom, beat, _, bar in
      let now = AVAudioTime.seconds(forHostTime: mach_absolute_time()) * tempo.pointee / 60
      bpm?.pointee = tempo.pointee
      top?.pointee = 4
      bottom?.pointee = 4
      beat?.pointee = now
      bar?.pointee = (now / 4).rounded(.down) * 4
      return true
    }
  }

  /// Some of Apple's effects start out drastic, such as a reverb with none of the plain sound left in it.
  private static func soften(_ unit: AVAudioUnit, _ kind: UInt32) {
    func set(_ which: AudioUnitParameterID, _ value: Float) { AudioUnitSetParameter(unit.audioUnit, which, kAudioUnitScope_Global, 0, value, 0) }
    switch kind {
    case kAudioUnitSubType_Reverb2: set(kReverb2Param_DryWetMix, 30)
    case kAudioUnitSubType_Delay: set(kDelayParam_WetDryMix, 25)
    case kAudioUnitSubType_Distortion: set(kDistortionParam_FinalMix, 20)
    case kAudioUnitSubType_HighPassFilter: set(kHipassParam_CutoffFrequency, 100)
    default: break
    }
  }

  /// All notes off: echoes and reverbs stop at once too.
  func hush() { for l in current.values where l.w.host != nil { l.unit?.auAudioUnit.reset() } }

  /// Tries again with a part's plugin that failed, or that is misbehaving.
  func restart(_ part: Int) {
    guard let l = current[part] else { return }
    pull(l, part)
    if let host = l.w.host { link(host) }
    var w = l.w
    w.soundId = l.soundId
    w.sound = l.data?.base64EncodedString()
    current[part] = load(w, part)
    tell(part)
  }

  // MARK: joining the sound

  /// The audio engine is running for the first time, or a new one had to be made (after a media services reset, when
  /// nothing that belonged to the old one can be used again).
  func use(_ new: AVAudioEngine) {
    let again = engine != nil
    engine = new
    bus = nil
    strips = [:]
    outs = [:]
    chains = [:]
    gates = [:]
    gateGoal = [:]
    for t in gateTimers.values { t.cancel() }
    gateTimers = [:]
    eqs = [:]
    if let output = new.outputNode.audioUnit {
      AudioUnitAddRenderNotify(output, feedBeforeRender, Unmanaged.passUnretained(feed).toOpaque())
    } else {
      NSLog("PluginRack: the output has no audio unit, so plugins get no notes")
    }
    readRate()
    if again {
      for part in Array(current.keys) { restart(part) }
    } else {
      for part in Array(current.keys) where part < PluginPart.count { join(part) }
    }
  }

  private func readRate() {
    guard let engine else { return }
    let r = engine.outputNode.outputFormat(forBus: 0).sampleRate
    if r > 0 { feed.rate = r }
  }

  private func formats(_ engine: AVAudioEngine) -> (stereo: AVAudioFormat, mono: AVAudioFormat)? {
    let found = engine.mainMixerNode.outputFormat(forBus: 0).sampleRate
    let rate = found > 0 ? found : 48000
    guard let s = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2),
      let m = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1)
    else { return nil }
    return (s, m)
  }

  private func join(_ part: Int) {
    guard let engine, let l = current[part], let unit = l.unit, !l.trouble, !l.joined, let f = formats(engine) else { return }
    // Ask first: joining a plugin to a format it cannot make closes the whole app.
    let au = unit.auAudioUnit
    let format = unit.outputFormat(forBus: 0).channelCount == 1 ? f.mono : f.stereo
    guard au.outputBusses.count > 0, au.renderResourcesAllocated || (try? au.outputBusses[0].setFormat(format)) != nil else {
      l.trouble = true
      onReady?(part, false)
      tell(part, "\(l.w.name) cannot be used here, because its sound does not fit MidiBed's.")
      return
    }
    guard let block = au.scheduleMIDIEventBlock else {
      l.trouble = true
      onReady?(part, false)
      tell(part, "\(l.w.name) does not take notes, so it cannot play this part.")
      return
    }
    link(part, joining: (unit, format))
    l.joined = true
    feed.setBlock(part, block)
    onReady?(part, true)
  }

  /// Joins a part's strip, its effects, and its way out, where that is not yet how they are joined. With
  /// `joining`, a new instrument goes in front.
  ///
  /// Always from the plugin towards the output, the output last. While the sound is running, a mixer joined with nothing
  /// playing into it is left asleep, and so is whatever is joined to it later: the plugin says it is ready and is never
  /// asked for any sound (build 36; found with tools/plugin-probe).
  private func link(_ part: Int, joining: (unit: AVAudioUnit, format: AVAudioFormat)? = nil) {
    guard let engine, joining != nil || current[part]?.joined == true, let f = formats(engine) else { return }
    var chain: [AVAudioUnit] = [], on: [Bool] = []
    for w in live where w.host == part {
      guard let e = current[w.part], !e.trouble, let unit = e.unit else { continue }
      guard Self.takes(f.stereo, unit.auAudioUnit) else {
        e.trouble = true
        tell(w.part, "\(e.w.name) cannot be used here, because it does not work in stereo.")
        continue
      }
      chain.append(unit)
      on.append(w.on != false)
    }
    let old = chains[part] ?? []
    guard joining != nil || !chain.elementsEqual(old, by: { $0 === $1 }) else {
      turn(part, on)
      return
    }
    let first = !current.contains { $0.key < PluginPart.count && $0.key != part && $0.value.joined }
    let strip = strips[part] ?? AVAudioMixerNode()
    let out = outs[part] ?? AVAudioMixerNode()
    let eq = eqs[part] ?? Self.newFilter()
    let bus = self.bus ?? AVAudioMixerNode()
    // Undo the old run, leaving out what has gone already, and make the new one.
    for node in [strip, eq, out] + (first ? [bus] : []) as [AVAudioNode] where node.engine === engine { engine.disconnectNodeOutput(node) }
    gateTimers.removeValue(forKey: part)?.cancel()
    for node in (gates[part] ?? []).flatMap(\.nodes) where node.engine === engine {
      engine.disconnectNodeOutput(node)
      engine.detach(node)
    }
    let ways = chain.map { _ in Gate() }
    for unit in old where unit.engine === engine {
      engine.disconnectNodeOutput(unit)
      if !chain.contains(where: { $0 === unit }) { engine.detach(unit) }
    }
    for node in [strip, eq, out, bus] + chain + ways.flatMap(\.nodes) as [AVAudioNode] where node.engine !== engine { engine.attach(node) }
    strips[part] = strip
    outs[part] = out
    eqs[part] = eq
    self.bus = bus
    chains[part] = chain
    gates[part] = ways
    gateGoal[part] = on
    for (way, on) in zip(ways, on) {
      way.into.outputVolume = on ? 1 : 0
      way.wet.outputVolume = on ? 1 : 0
      way.dry.outputVolume = on ? 0 : 1
    }
    if let joining {
      engine.attach(joining.unit)
      engine.connect(joining.unit, to: strip, format: joining.format)
    }
    engine.connect(strip, to: eq, format: f.stereo)
    var from: AVAudioNode = eq
    for (unit, way) in zip(chain, ways) {
      engine.connect(from, to: [AVAudioConnectionPoint(node: way.into, bus: 0), AVAudioConnectionPoint(node: way.dry, bus: 0)], fromBus: 0, format: f.stereo)
      engine.connect(way.into, to: unit, format: f.stereo)
      engine.connect(unit, to: way.wet, format: f.stereo)
      engine.connect(way.wet, to: way.sum, fromBus: 0, toBus: 0, format: f.stereo)
      engine.connect(way.dry, to: way.sum, fromBus: 0, toBus: 1, format: f.stereo)
      from = way.sum
    }
    engine.connect(from, to: out, format: f.stereo)
    engine.connect(out, to: bus, format: f.stereo)
    if first { connectBus() }
    setVolume(part)
    findFilters(part)
    onFilters?(part)
    if joining == nil { tell(part) }
  }

  /// Effects going on or off with nothing else changed: a short fade between the two ways, quick enough to play with.
  private func turn(_ part: Int, _ on: [Bool]) {
    guard let ways = gates[part], ways.count == on.count, gateGoal[part] != on else { return }
    gateGoal[part] = on
    gateTimers.removeValue(forKey: part)?.cancel()
    // From wherever a fade that was still going has got to.
    let start = ways.map(\.into.outputVolume), out = ways.map(\.wet.outputVolume), began = ProcessInfo.processInfo.systemUptime
    let timer = DispatchSource.makeTimerSource(queue: .main)
    timer.schedule(deadline: .now(), repeating: .milliseconds(3), leeway: .milliseconds(1))
    timer.setEventHandler { [weak self] in
      guard let self else { return }
      let gone = ProcessInfo.processInfo.systemUptime - began, done = min(1, Float(gone / 0.03))
      let tail = max(0, min(1, Float(1 - (gone - self.tailTime) / self.tailFade)))
      for (i, way) in ways.enumerated() {
        let into = start[i] + ((on[i] ? 1 : 0) - start[i]) * done
        way.into.outputVolume = into
        way.dry.outputVolume = 1 - into
        way.wet.outputVolume = on[i] ? out[i] + (1 - out[i]) * done : out[i] * tail
      }
      guard done >= 1, let timer = self.gateTimers[part] else { return }
      if on.allSatisfy({ $0 }) || tail <= 0 {
        timer.cancel()
        self.gateTimers[part] = nil
      } else if gone < self.tailTime {
        timer.schedule(deadline: .now() + self.tailTime - gone, repeating: .milliseconds(20), leeway: .milliseconds(5))
      }
    }
    gateTimers[part] = timer
    timer.resume()
    // The filter movement may have a different filter to turn now.
    let was = turned[part]
    if holder(part)?.one !== was {
      findFilters(part)
      onFilters?(part)
      tell(part)
    }
  }

  /// Asks first, because joining an effect to a sound it cannot take closes the whole app.
  private static func takes(_ format: AVAudioFormat, _ au: AUAudioUnit) -> Bool {
    guard au.inputBusses.count > 0, au.outputBusses.count > 0 else { return false }
    if au.renderResourcesAllocated { return true }
    return (try? au.inputBusses[0].setFormat(format)) != nil && (try? au.outputBusses[0].setFormat(format)) != nil
  }

  /// 0 stereo, 1 mono both sides, 2 mono left only, 3 mono right only: the same as the built-in sound's setting.
  func setOutputMode(_ mode: Int) {
    guard mode != outputMode else { return }
    outputMode = mode
    if let engine, let bus {
      engine.disconnectNodeOutput(bus)
      connectBus()
    }
  }

  private func connectBus() {
    guard let engine, let bus, let f = formats(engine) else { return }
    engine.connect(bus, to: engine.mainMixerNode, format: outputMode == 0 ? f.stereo : f.mono)
    bus.pan = outputMode == 2 ? -1 : outputMode == 3 ? 1 : 0
  }

  private func pull(_ l: Loaded, _ part: Int, quiet: Bool = false) {
    if l.joined {
      feed.setBlock(part, nil)
      if !quiet { onReady?(part, false) }
    }
    l.joined = false
    if let unit = l.unit { unit.engine?.detach(unit) }
    l.unit = nil
  }

  /// A part's level, 0 to 1. Set here rather than sent as a control change, which many plugins ignore.
  func setLevel(_ part: Int, _ value: Float) {
    guard part >= 0, part < PluginPart.count else { return }
    level[part] = max(0, min(1, value))
    setVolume(part)
  }
  func setFade(_ part: Int, _ value: Float) {
    guard part >= 0, part < PluginPart.count else { return }
    fade[part] = max(0, min(1, value))
    setVolume(part)
  }
  private func setVolume(_ part: Int) {
    strips[part]?.outputVolume = fade[part]
    outs[part]?.outputVolume = level[part]
  }

  // MARK: its own filter

  /// Decides what the filter movement turns on a part: the plugin's own cutoff and resonance, or a filter effect's, or
  /// else the plain low pass that MidiBed keeps in every part's sound (bypassed until it is moved).
  private func findFilters(_ part: Int) {
    guard let l = current[part] else { return }
    for one in [l] + live.filter({ $0.host == part }).compactMap({ current[$0.part] }) {
      for (cc, base) in one.base { one.filters[cc]?.value = base }
      one.base = [:]
      one.filters = [:]
    }
    eqs[part]?.bypass = true
    let found = holder(part)
    found?.one.filters = found?.its ?? [:]
    turned[part] = found?.one
  }

  /// The plugin or effect whose own filter is turned on a part; nil for MidiBed's.
  private func holder(_ part: Int) -> (one: Loaded, its: [Int: AUParameter])? {
    guard let l = current[part] else { return nil }
    func look(_ one: Loaded) -> [Int: AUParameter] {
      let all = parameters(one.w.part).filter { $0.unit != .boolean && $0.unit != .indexed && $0.valueStrings == nil }
      let names = all.map(\.displayName)
      var out: [Int: AUParameter] = [:]
      for cc in [74, 71] { if let i = FilterNames.pick(names, cutoff: cc == 74) { out[cc] = all[i] } }
      return out
    }
    let own = look(l)
    if own[74] != nil { return (l, own) }
    // Delays and reverbs have cutoffs too, so an effect counts as a filter only with both, and not if it is a high pass.
    for w in live where w.host == part && w.on != false && !FilterNames.isHighPass(w.name) {
      guard let e = current[w.part], chains[part]?.contains(where: { $0 === e.unit }) == true else { continue }
      let its = look(e)
      if its[74] != nil, its[71] != nil { return (e, its) }
    }
    return nil
  }

  private func filterText(_ part: Int) -> String {
    guard let l = current[part], l.joined || l.unit != nil, part < PluginPart.count else { return "" }
    guard let t = turned[part] else { return "Filter movement uses MidiBed's own filter on it." }
    let names = [74, 71].compactMap { t.filters[$0]?.displayName }.joined(separator: " and ")
    return t === l ? "Filter movement turns its \(names)." : "Filter movement turns the \(names) of the effect \(t.w.name)."
  }

  /// Puts a part's cutoff (74) or resonance (71) at `value`, 0...127, as the control change would.
  func moveFilter(_ part: Int, _ cc: Int, _ value: Double) {
    guard current[part]?.joined == true else { return }
    let at = max(0, min(1, value / 127))
    // Frequencies move evenly by ear, and stop short of where nothing would be left to hear.
    let hertz = (part == PluginPart.drums ? 150 : 60) * pow(18000 / (part == PluginPart.drums ? 150 : 60), at)
    guard let l = turned[part] else {
      guard let eq = eqs[part] else { return }
      if cc == 74 {
        eq.bands[0].frequency = Float(hertz)
        eq.bypass = false
      } else {
        eq.bands[0].bandwidth = Float(3 * pow(0.4 / 3, at))
      }
      return
    }
    guard let p = l.filters[cc], ProcessInfo.processInfo.systemUptime >= l.quietUntil else { return }
    if l.base[cc] == nil { l.base[cc] = p.value }
    let lo = Double(p.minValue), hi = Double(p.maxValue)
    p.value = AUValue(p.unit == .hertz && hi > 1000 ? max(lo, min(hi, hertz)) : lo + (hi - lo) * at)
  }

  /// The movement has stopped: back to where the player had it.
  func releaseFilter(_ part: Int, _ cc: Int) {
    guard let l = turned[part] else {
      if cc == 74 { eqs[part]?.bypass = true } else { eqs[part]?.bands[0].bandwidth = Self.plainBandwidth }
      return
    }
    guard let p = l.filters[cc], let base = l.base.removeValue(forKey: cc) else { return }
    p.value = base
  }

  /// With no resonance asked for.
  private static let plainBandwidth: Float = 2
  private static func newFilter() -> AVAudioUnitEQ {
    let eq = AVAudioUnitEQ(numberOfBands: 1)
    eq.bands[0].filterType = .resonantLowPass
    eq.bands[0].frequency = 18000
    eq.bands[0].bandwidth = plainBandwidth
    eq.bands[0].bypass = false
    eq.bypass = true
    return eq
  }

  /// The plugin is getting a different sound, so what its filter was before no longer counts.
  private func forgetFilter(_ l: Loaded) {
    l.base = [:]
    l.quietUntil = ProcessInfo.processInfo.systemUptime + 0.4
  }

  // MARK: its sound

  private func give(_ l: Loaded) {
    guard let unit = l.unit?.auAudioUnit, let d = l.data,
      let state = try? PropertyListSerialization.propertyList(from: d, format: nil) as? [String: Any]
    else { return }
    unit.fullStateForDocument = state
    l.held = [:]
    forgetFilter(l)
  }

  /// The sound as it is now, to save with the journey: {id, data}. The id is the same for the same sound.
  func takeSound(_ part: Int) -> [String: String]? {
    guard let l = current[part] else { return nil }
    // Saved with its filter where the player left it, not where the movement has it at this moment.
    let moved = l.base.compactMap { cc, base in l.filters[cc].map { ($0, $0.value, base) } }
    for (p, _, base) in moved { p.value = base }
    defer { for (p, now, _) in moved { p.value = now } }
    guard let state = l.unit?.auAudioUnit.fullStateForDocument,
      let d = try? PropertyListSerialization.data(fromPropertyList: state, format: .binary, options: 0)
    else { return nil }
    let id = SHA256.hash(data: d).prefix(10).map { String(format: "%02x", $0) }.joined()
    l.data = d
    l.soundId = id
    return ["id": id, "data": d.base64EncodedString()]
  }

  // MARK: for the screen

  private func stateText(_ part: Int) -> String {
    guard let l = current[part] else { return "none" }
    return l.trouble ? "trouble" : l.joined || (l.w.host != nil && l.unit != nil) ? "ready" : "loading"
  }

  private func tell(_ part: Int, _ text: String? = nil) {
    if let text { current[part]?.message = text }
    let message = current[part]?.trouble == true ? current[part]?.message : nil
    onNews?(["part": part, "state": stateText(part), "name": current[part]?.w.name ?? "", "message": message,
      "filters": filterText(part)])
  }

  private func unit(_ part: Int) -> AUAudioUnit? { current[part]?.unit?.auAudioUnit }

  private func presets(_ u: AUAudioUnit) -> [AUAudioUnitPreset] { (u.factoryPresets ?? []) + (u.supportsUserPresets ? u.userPresets : []) }

  private func presetIndex(_ u: AUAudioUnit, _ all: [AUAudioUnitPreset]) -> Int? {
    guard let now = u.currentPreset else { return nil }
    return all.firstIndex { $0.number == now.number && $0.name == now.name }
  }

  private func parameters(_ part: Int) -> [AUParameter] {
    unit(part)?.parameterTree?.allParameters.filter { $0.flags.contains(.flag_IsWritable) && $0.maxValue > $0.minValue } ?? []
  }

  /// Everything the plugin's page shows: its state, its presets, and one page of its controls read afresh.
  func info(_ part: Int, from: Int, count: Int) -> [String: Any] {
    var out: [String: Any] = ["part": part, "state": stateText(part), "name": current[part]?.w.name ?? "", "presetCount": 0, "preset": "", "controlCount": 0, "controls": [[String: Any]]()]
    guard let u = unit(part) else { return out }
    let all = presets(u)
    out["presetCount"] = all.count
    out["preset"] = presetText(u, all)
    let params = parameters(part)
    out["controlCount"] = params.count
    current[part]?.held = [:]
    let start = max(0, min(params.count, from))
    out["controls"] = params[start..<min(params.count, start + max(0, count))].map { p -> [String: Any] in
      ["id": String(p.address), "name": p.displayName, "value": Self.text(p, Double(p.value), plain: isPlain(p, part))]
    }
    return out
  }

  private func presetText(_ u: AUAudioUnit, _ all: [AUAudioUnitPreset]) -> String {
    guard !all.isEmpty else { return "" }
    guard let i = presetIndex(u, all) else { return u.currentPreset?.name ?? "not chosen" }
    return "\(all[i].name), \(i + 1) of \(all.count)"
  }

  func stepPreset(_ part: Int, _ by: Int) -> String {
    guard let u = unit(part) else { return "" }
    let all = presets(u)
    guard !all.isEmpty else { return "" }
    let next = presetIndex(u, all).map { $0 + by } ?? (by > 0 ? 0 : all.count - 1)
    if let l = current[part] {
      for (cc, p) in l.filters { if let base = l.base[cc] { p.value = base } }
      forgetFilter(l)
    }
    u.currentPreset = all[((next % all.count) + all.count) % all.count]
    current[part]?.held = [:]
    return presetText(u, all)
  }

  func stepControl(_ part: Int, _ id: String, _ by: Int) -> String {
    guard let l = current[part], let address = UInt64(id), let p = parameters(part).first(where: { $0.address == address }) else { return "" }
    let whole = p.unit == .indexed || p.unit == .boolean || p.valueStrings != nil
    let plain = isPlain(p, part)
    // From where the last flick left it: what the plugin reports can lag, or be rounded back.
    let moving = l.filters.first { $0.value.address == address && l.base[$0.key] != nil }?.key
    let from = l.held[address] ?? Double(moving.flatMap { l.base[$0] } ?? p.value)
    let to = ControlStep.next(
      from, by: by, in: Double(p.minValue)...Double(p.maxValue), whole: whole,
      pitched: p.unit == .hertz || p.flags.contains(.flag_DisplayLogarithmic)
    ) { Self.text(p, $0, plain: plain) }
    l.held[address] = to
    if let moving { l.base[moving] = AUValue(to) }
    p.value = Float(to)
    return Self.text(p, to, plain: plain)
  }

  /// Whether the plugin's own words for this control say nothing: the same from end to end.
  private func isPlain(_ p: AUParameter, _ part: Int) -> Bool {
    if let known = current[part]?.plain[p.address] { return known }
    let plain = Self.words(p, Double(p.minValue)) == Self.words(p, Double(p.maxValue))
    current[part]?.plain[p.address] = plain
    return plain
  }

  /// The value is always handed over. Asked for "the current one", AudioKit's plugins answer 0.000 every time.
  private static func words(_ p: AUParameter, _ value: Double) -> String {
    var v = AUValue(value)
    return ControlStep.tidy(p.string(fromValue: &v), unit: unitName(p))
  }

  private static func unitName(_ p: AUParameter) -> String {
    switch p.unit {
    case .hertz: return "hertz"
    case .decibels: return "decibels"
    case .seconds: return "seconds"
    case .milliseconds: return "milliseconds"
    case .percent, .equalPowerCrossfade: return "percent"
    case .octaves: return "octaves"
    case .cents: return "cents"
    default: return ""
    }
  }

  private static func text(_ p: AUParameter, _ value: Double, plain: Bool) -> String {
    if p.unit == .boolean, p.valueStrings == nil { return value >= 0.5 ? "On" : "Off" }
    let size = Double(p.maxValue - p.minValue)
    return plain ? "\(Int(((value - Double(p.minValue)) / size * 100).rounded())) percent" : words(p, value)
  }
}

/// Finds a plugin's main cutoff or resonance by name. Only its first is used, and nothing that merely shapes one.
enum FilterNames {
  static func isHighPass(_ name: String) -> Bool { name.range(of: "high|hpf|low ?cut", options: [.regularExpression, .caseInsensitive]) != nil }
  static func pick(_ names: [String], cutoff: Bool) -> Int? {
    let tries = cutoff
      ? ["cut ?-?off", "^(vcf|filter|lpf|low ?pass)( ?1)? ?(freq|frequency)$", "^(filter|vcf|lpf|low ?pass)$"]
      : ["\\breso(nance)?\\b", "\\b(filter|vcf|lpf) ?q\\b", "^emphasis$"]
    let not = "env|lfo|track|key|vel|mod|amount|amt|depth|attack|decay|sustain|release|high ?pass|hpf|\\bhp\\b|low ?cut|delay|reverb|echo|\\beq\\b|noise"
    func has(_ s: String, _ pattern: String) -> Bool { s.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil }
    for t in tries { if let i = names.firstIndex(where: { has($0, t) && !has($0, not) }) { return i } }
    return nil
  }
}

/// Moving a plugin's control with a flick (from MidiDitty's SketchCore, where it is tested).
enum ControlStep {
  /// Twenty steps from end to end, or one at a time for a short list of choices. Pitched is for frequencies: forty
  /// steps, each the same distance by ear, so the low end is not skipped over.
  static func next(_ value: Double, by: Int, in range: ClosedRange<Double>, whole: Bool, pitched: Bool = false) -> Double {
    if pitched && range.lowerBound > 0 {
      return min(range.upperBound, max(range.lowerBound, value * pow(range.upperBound / range.lowerBound, Double(by) / 40)))
    }
    let size = range.upperBound - range.lowerBound
    let step = whole && size <= 40 ? 1 : whole ? (size / 20).rounded() : size / 20
    let from = whole ? value.rounded() : value
    return min(range.upperBound, max(range.lowerBound, from + Double(by) * step))
  }

  /// The same, but a flick always reaches something that reads differently, where there is anything to reach. Many
  /// plugins pass off a switch as a plain slider, and small steps would leave it reading Off ten times over.
  static func next(
    _ value: Double, by: Int, in range: ClosedRange<Double>, whole: Bool, pitched: Bool = false, text: (Double) -> String
  ) -> Double {
    let one = next(value, by: by, in: range, whole: whole, pitched: pitched)
    let was = text(value)
    var at = one
    while text(at) == was {
      let on = next(at, by: by, in: range, whole: whole, pitched: pitched)
      if on == at { return one }
      at = on
    }
    guard at != one else { return one }
    // Well inside the new choice, not on the very edge of it.
    let new = text(at)
    while true {
      let on = next(at, by: by, in: range, whole: whole, pitched: pitched)
      if on == at || text(on) != new { return at }
      at = on
    }
  }

  /// A plugin's own words for a value, tidied: a bare number loses its needless decimals and gains its unit.
  static func tidy(_ words: String, unit: String) -> String {
    guard let n = Double(words) else { return words }
    let places = abs(n) >= 100 ? 0 : abs(n) >= 10 ? 1 : 2
    var t = String(format: "%.\(places)f", n)
    if t.contains(".") {
      while t.hasSuffix("0") { t.removeLast() }
      if t.hasSuffix(".") { t.removeLast() }
    }
    if t == "-0" { t = "0" }
    return unit.isEmpty ? t : "\(t) \(unit)"
  }
}
