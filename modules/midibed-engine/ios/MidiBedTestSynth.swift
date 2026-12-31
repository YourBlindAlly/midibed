import Foundation
import AVFoundation
import UIKit
import os

/// Tiny built-in synth so the app can be heard with no routing to AUM etc.
/// Pads: two detuned saws -> one-pole lowpass (cutoff follows CC 74) -> slow
/// attack/release envelope. Drums: sine kick, noise snare/hats, a short perc blip.
///
/// The AVAudioEngine runs for the app's whole life, even when `enabled` is
/// false (it then renders silence). That is deliberate: a running audio engine is
/// what lets the "audio" background mode keep the MIDI scheduler alive while
/// another app is in front.
///
/// Threading: `post` is called from the engine's timer queue; the render block
/// runs on the audio thread. A small fixed ring of events is shared under an
/// os_unfair_lock; the audio thread only try-locks (skips draining this buffer if
/// the writer holds it), so it never blocks.
/// A whole number from a decimal one that can never stop the app: Swift traps on Int(NaN) and Int(infinity), and a
/// trap on the audio thread closes MidiBed. Anything that is not a sensible number becomes 0.
@inline(__always)
func safeInt(_ f: Float) -> Int { f.isFinite ? Int(max(-1e9, min(1e9, f))) : 0 }
@inline(__always)
func safeInt(_ f: Double) -> Int { f.isFinite ? Int(max(-1e12, min(1e12, f))) : 0 }

final class MidiBedTestSynth {
  private struct Event {
    var status: UInt8 = 0
    var d1: UInt8 = 0
    var d2: UInt8 = 0
    /// Engine-clock time (seconds) the event is to be heard at; 0 = as soon as possible.
    var time: Double = 0
    /// The flush count when it was posted (events from before a flush are dropped).
    var epoch: Int = 0
    /// A volume for this one note (the electric piano and the FM voice use it; 1 = unchanged). MidiWeave's line level.
    var gain: Float = 1
  }

  private struct PadVoice {
    var active = false
    var gate = false
    var note: Int = 0
    var phaseA: Float = 0
    var phaseB: Float = 0
    var env: Float = 0
    var velocity: Float = 0
    var ic1: Float = 0   // state-variable filter integrators
    var ic2: Float = 0
    var age: Int = 0
    var channel: UInt8 = 0
  }

  /// One electric-piano note (the Keys part): two-operator FM, a body (modulator at the same frequency, its index
  /// falling away) and a bright "tine" (modulator at 14 times, a quick ping), with a decay that is faster for
  /// higher notes, and a quick release. Designed and level-checked offline (scratchpad rhodes_check.py): the
  /// fundamental lands on pitch, the level is close to a pad note's, and almost no energy reaches above 16 kHz.
  private struct KeysVoice {
    var active = false
    var gate = false
    var note: Int = 0
    var phase: Float = 0
    var phaseB: Float = 0 // the body modulator's own phase
    var phaseT: Float = 0 // the tine modulator's own phase
    var t: Float = 0      // seconds since the note began
    var rel: Float = 1    // release gain
    var velocity: Float = 0
    var channel: UInt8 = 0
    var gain: Float = 1   // this note's own volume (MidiWeave line level)
  }

  /// One note of the FM layer (sizzle): a sine carrier an octave or so above the note, phase-modulated by two modulators
  /// near 3.5 times the pitch that beat against each other at the shimmer rate, plus a faint one at 7.13 times. The
  /// modulation index blooms in over the bloom time, so the note starts clean and the air arrives after it. It sits on a part
  /// (0 the chord pad, 1 the keys) and goes through that part's level, filter and effects. Designed and level-checked
  /// offline (scratchpad fm_layer.py): the carrier lands on pitch, sizzle 0 to 100 raises the energy above 4 kHz from none
  /// to about a tenth, and the shimmer rate shows as a pulse at that rate in the 3-9 kHz band.
  private struct FMVoice {
    var active = false
    var gate = false
    var part = 0          // 0 chord pad, 1 keys
    var note: Int = 0
    var phaseC: Float = 0
    var phaseA: Float = 0
    var phaseB: Float = 0
    var phaseS: Float = 0
    var t: Float = 0
    var env: Float = 0
    var velocity: Float = 0
    var channel: UInt8 = 0
    var rel: Float = 1    // release gain (the standalone FM voice)
    var gain: Float = 1   // this note's own volume (MidiWeave line level)
  }

  /// One drum hit. `kind`: 0 kick, 1 snare, 2 rim click, 3 clap, 4 closed hat, 5 open hat, 6 sharp shaker (cabasa-like), 7 tom,
  /// 8 wood block, 9 tambourine, 10 low tom, 11 mid tom, 12 high tom, 13 jingle tambourine, 14 tube shaker, 15 seed shaker, 16 egg shaker, 17 sample pack (a recorded sound from an imported pack), 18 round analog snare, 19 bright rattle snare, 20 crisp digital snare, 21 tight analog hat, 22 bright crisp hat, 23 dusty lo-fi hat, 24 606 style hat (the same numbers as DRUM_TYPES in src/drumvoice.ts). tune/decay/tone/snap/level come from the
  /// drum's settings; the recipes were designed and level-checked offline (scratchpad drum_check.py).
  private struct DrumVoice {
    var active = false
    var kind: Int = 0
    var t: Float = 0    // seconds since trigger
    var velocity: Float = 0
    var phase: Float = 0
    var hpPrev: Float = 0
    var xPrev: Float = 0
    var hp2Prev: Float = 0
    var xPrev2: Float = 0
    var lp: Float = 0
    var lp2: Float = 0
    var tuneRatio: Float = 1
    var decay: Float = 1
    var tone: Float = 0.5
    var snap: Float = 0.5
    var body: Float = 0.5   // snares 18-20: how much tonal body, and how long it rings
    var rattle: Float = 0.5 // snares 18-20: how long the noise rattle lasts
    var level: Float = 1
    var choking = false     // a newer hat has cut this one off
    var chokeGain: Float = 1
    var s1: Float = 0   // spare filter state (the tube shaker's body)
    var s2: Float = 0
    var rng: UInt32 = 1 // this hit's own noise (see DrumPatch.variation)
    var sp: UnsafePointer<Float>? = nil // a sample-pack hit (kind 17): the recorded sound being played, its length and position
    var sn = 0
    var spos: Float = 0
  }

  /// A drum's settings, looked up by MIDI note on channel 10. Without one, the General MIDI note decides.
  private struct DrumPatch {
    var valid = false
    var kind = 0
    var tune: Float = 0
    var decay: Float = 1
    var tone: Float = 0.5
    var snap: Float = 0.5
    var body: Float = 0.5
    var rattle: Float = 0.5
    var level: Float = 1
    /// 0 = every hit uses the same noise (identical, tight and even), 1 = every hit a different noise.
    var variation: Float = 1
    /** For the sample pack sound: the number of its group in the pack tables (-1 none). */
    var group = -1
  }

  private(set) var engine = AVAudioEngine()
  /// A new audio engine had to be made (main queue): whatever else was joined to the old one has to move over.
  var onNewEngine: ((AVAudioEngine) -> Void)?
  private var sourceNode: AVAudioSourceNode?
  private var sampleRate: Float = 44100

  private let lock: UnsafeMutablePointer<os_unfair_lock_s>
  private let capacity = 512
  private var ring: UnsafeMutablePointer<Event>
  private var readIndex = 0
  private var writeIndex = 0
  // Sample-accurate scheduling. Events arrive in the ring with the time they are to be heard at; the audio
  // thread keeps them in time order in `sched` and applies each on the exact frame (see render).
  private var epoch = 0
  private var epochSeen = 0
  private let schedCapacity = 1024
  private var sched: UnsafeMutablePointer<Event>
  private var schedHead = 0
  private var schedCount = 0
  private var lastBufStart: Double = .infinity
  private var timebase = mach_timebase_info_data_t(numer: 1, denom: 1)
  /// Engine clock (ProcessInfo.systemUptime) minus the audio host clock, refreshed by the engine.
  var clockOffset: Double = 0
  /// How far ahead of 'now' the engine should time an event so it reaches the audio thread in time: a few
  /// buffers. Set from the buffer size on every render; the engine adds it to every event's time.
  var scheduleLead: Double = 0.08

  // Audio-thread-only state.
  private var pads: UnsafeMutablePointer<PadVoice>
  private var drums: UnsafeMutablePointer<DrumVoice>
  private var drumPatches: UnsafeMutablePointer<DrumPatch>

  // Sample packs (src/packs.ts): groups of recorded sounds. The control side fills these tables under packLock; the audio
  // thread only reads them (with a try-lock) when a pack drum is hit. The audio of every file ever loaded stays in
  // packCache for the life of the app, so a voice that is still playing never loses its sound.
  private struct PackSample {
    var ptr: UnsafePointer<Float>? = nil
    var count: Int32 = 0
    /// 1 soft, 2 medium, 3 loud.
    var level: Float = 2
    /// Seconds from the start to where the sound is loudest (a swell is placed so this lands on a bar line).
    var peak: Float = 0
  }
  private final class PackAudio {
    let data: UnsafeMutablePointer<Float>
    let count: Int
    let peak: Float
    init(data: UnsafeMutablePointer<Float>, count: Int, peak: Float) {
      self.data = data
      self.count = count
      self.peak = peak
    }
    deinit { data.deallocate() }
  }
  private let packTable = UnsafeMutablePointer<PackSample>.allocate(capacity: 16 * 256)
  private let packCount = UnsafeMutablePointer<Int32>.allocate(capacity: 16)
  private let packLast = UnsafeMutablePointer<Int32>.allocate(capacity: 16)
  private let packLock = UnsafeMutablePointer<os_unfair_lock_s>.allocate(capacity: 1)
  private var packCache: [String: PackAudio] = [:]
  private let packQueue = DispatchQueue(label: "midibed.packs", qos: .userInitiated)
  private var keysVoices: UnsafeMutablePointer<KeysVoice>
  private let keysCount = 12
  private var fmVoices: UnsafeMutablePointer<FMVoice>
  private let fmCount = 24
  /// The FM layer's settings, five per part (pad first, then keys): level 0...1 (0 = the layer is off), sizzle 0...1,
  /// shimmer rate in Hz, octave offset, bloom time in seconds. The order of fmLayerValues in src/fmlayer.ts.
  private let fmParams = UnsafeMutablePointer<Float>.allocate(capacity: 10)
  private var fmLP: (Float, Float) = (0, 0)
  /// The standalone FM voice (a bell or pluck that plays by itself on its own MIDI channel): level 0...1, brightness
  /// 0...1, decay seconds, pluck seconds (how fast the brightness fades), shimmer Hz, character (0 harmonic pluck,
  /// 1 inharmonic bell), octave offset, then the MIDI channel (-1 = none). The order of fmVoiceValues in src/fmvoice.ts.
  private let fmVoiceParams = UnsafeMutablePointer<Float>.allocate(capacity: 8)
  private var fmChannel = -1
  private var fmLP2: Float = 0
  private var fmIc1: Float = 0
  private var fmIc2: Float = 0
  private var keysTremPhase: Float = 0
  private var keysLP: Float = 0
  /// The electric piano's controls (written from the control side, read on the audio thread): type 0 Rhodes,
  /// 1 Wurlitzer, 2 Mellow, 3 Vibes and bells; tone 0...1; tremolo depth 0...1; tremolo rate Hz; decay scale;
  /// attack seconds; velocity response 0...1; release seconds. The same order as keysVoiceValues in src/keysvoice.ts.
  private let keysParams = UnsafeMutablePointer<Float>.allocate(capacity: 8)
  /// The chord pad's sound shape: wave 0...1 (sawtooth, triangle, sine), detune in cents, drift 0...1, flange mix
  /// 0...1, flange rate Hz, flange width 0...1, flange feedback 0...0.75, then the swell-in and die-away times of a chord in
  /// seconds (the time constants of the pad's envelope: 0.9 and 1.6 are the original sound). The order of padVoiceValues in
  /// src/padvoice.ts.
  private let padParams = UnsafeMutablePointer<Float>.allocate(capacity: 10)
  private var padDriftPhase: Float = 0
  private let flangeBuf = UnsafeMutablePointer<Float>.allocate(capacity: 4096)
  private var flangeIdx = 0
  private var flangePhase: Float = 0
  /// Gain that keeps the pad's loudness the same as the wave goes from sawtooth through triangle to sine (steps of
  /// 0.1; worked out offline, scratchpad pad_check.py).
  private static let padWaveGains: [Float] = [1, 1.215, 1.4, 1.418, 1.251, 1.033, 0.991, 0.951, 0.913, 0.878, 0.845]
  private let padCount = 16
  private let drumCount = 16

  // Transition noise (see "Transition noise" below). Its commands travel in their own
  // small ring, protected by the same lock as the MIDI events.
  private let noiseCapacity = 32
  private var noiseRing: UnsafeMutablePointer<NoiseCommand>
  private var noiseRead = 0
  private var noiseWrite = 0
  private let noiseVoiceCount = 4
  private var noiseVoices: UnsafeMutablePointer<NoiseVoice>
  /// CC 74 and CC 71 as last received by each pitched part (0 bass, 1 pad, 2 MidiDancer) and by any of them (3).
  private let partCut = UnsafeMutablePointer<Float>.allocate(capacity: 4)
  private let partRes = UnsafeMutablePointer<Float>.allocate(capacity: 4)
  /// Which of those each part's filter listens to (written by the engine, see setFilterSources): its own when it has a
  /// filter movement of its own, otherwise another part's.
  private let cutSource = UnsafeMutablePointer<Int>.allocate(capacity: 3)
  private let resSource = UnsafeMutablePointer<Int>.allocate(capacity: 3)
  /// The last value of every controller on every channel (-1 = never sent), so the sound can be put right after the
  /// audio has been away (a phone call). Under `lock`.
  private let lastCC = UnsafeMutablePointer<Int16>.allocate(capacity: 16 * 128)
  // The audio thread: when it last ran, and whether it has to catch up after being away.
  private var lastRender: Double = 0
  private var catchUp = false
  /// Set (under `lock`) once it has caught up; the engine then starts the held notes again.
  private var wasAway = false
  private var drumCutoffCC: Float = 127 // CC 74 on channel 10: wide open by default
  private var drumResonanceCC: Float = 0 // CC 71 on channel 10
  private var drumIc1: Float = 0 // drum-bus filter state
  private var drumIc2: Float = 0
  // Per-channel volume (CC 7 / CC 11), smoothed so fades have no zipper noise.
  private var expTarget: UnsafeMutablePointer<Float>
  private var expCurrent: UnsafeMutablePointer<Float>
  private var noiseState: UInt32 = 0x1234_5678
  private var padAgeCounter = 0

  /// Written from the control side, read on the audio thread. A stale read for
  /// one buffer is harmless, so no lock.
  var enabled: Bool = true

  // The bass voice (BassVoice.swift): when on, notes on `bassChannel` play it instead of a pad voice.
  // With `bassExclusive` the built-in sound plays ONLY that channel (no pads, drums or other channels).
  private let bass = BassVoice()
  /// The built-in effects (UglyFX.swift) and which part each MIDI channel belongs to
  /// (0 bass, 1 pad, 2 MidiDancer; drums are always part 3).
  let fx = UglyFX()
  /// The loop player (LoopPlayer.swift): four lanes of audio loops, started by the engine on bar lines.
  let loops = LoopPlayer()
  /// How the built-in sound leaves: 0 stereo, 1 mono both sides, 2 mono left only, 3 mono right only.
  var outputMode = 0
  /// Which part each MIDI channel belongs to (0 bass, 1 pad, 2 dancer). A fixed block of memory that is only ever written in
  /// place: it used to be a Swift array that was replaced whole from the control side while the audio thread was reading
  /// it, which let the audio thread read a freed array and trap (the crash seen in the pad loop, builds 6 to 8).
  private let partOfChannel = UnsafeMutablePointer<Int>.allocate(capacity: 16)

  // Filter presets (see setFilterTargets): per part 0 bass, 1 pad, 2 MidiDancer, 3 drums.
  private let fMode = UnsafeMutablePointer<Int>.allocate(capacity: 4)        // wanted: 0 none, 1 LP, 2 HP, 3 BP
  private let fTarget = UnsafeMutablePointer<Float>.allocate(capacity: 4)    // wanted Hz
  private let fRes = UnsafeMutablePointer<Float>.allocate(capacity: 4)       // wanted resonance 0...1
  private let fCur = UnsafeMutablePointer<Float>.allocate(capacity: 4)       // where the glide is (Hz)
  private let fResCur = UnsafeMutablePointer<Float>.allocate(capacity: 4)
  private let fActive = UnsafeMutablePointer<Bool>.allocate(capacity: 4)
  private let fReturning = UnsafeMutablePointer<Bool>.allocate(capacity: 4)
  private var fGlide: Float = 0.7
  // The filter coefficients and mode in use for each part this buffer.
  private let fcA1 = UnsafeMutablePointer<Float>.allocate(capacity: 4)
  private let fcA2 = UnsafeMutablePointer<Float>.allocate(capacity: 4)
  private let fcA3 = UnsafeMutablePointer<Float>.allocate(capacity: 4)
  private let fcK = UnsafeMutablePointer<Float>.allocate(capacity: 4)
  private let fcMode = UnsafeMutablePointer<Int>.allocate(capacity: 4)
  private var bassIc1: Float = 0
  private var bassIc2: Float = 0
  var bassOn = false
  var bassExclusive = false
  var bassChannel = -1
  /// The MIDI channel the electric piano plays on (-1 none): notes there use the keys voices.
  var keysChannel = -1

  /// Control side: load the sounds of the sample-pack groups the drums use (in the background; a file already loaded is not
  /// loaded again) and replace the group tables. Each group is a list of file paths with a loudness class (1 soft to 3 loud).
  func loadPacks(_ groups: [[(path: String, level: Float)]]) {
    let rate = Double(sampleRate)
    packQueue.async { [weak self] in
      guard let self = self else { return }
      var tables: [[PackSample]] = []
      for g in groups.prefix(16) {
        var arr: [PackSample] = []
        for f in g.prefix(256) {
          var audio = self.packCache[f.path]
          if audio == nil {
            audio = self.loadPackAudio(f.path, rate: rate)
            if let a = audio { self.packCache[f.path] = a }
          }
          if let a = audio, a.count > 16 {
            arr.append(PackSample(ptr: UnsafePointer(a.data), count: Int32(a.count), level: f.level, peak: a.peak))
          }
        }
        tables.append(arr)
      }
      os_unfair_lock_lock(self.packLock)
      for gi in 0..<16 {
        let arr = gi < tables.count ? tables[gi] : []
        self.packCount[gi] = Int32(arr.count)
        for (k, s) in arr.enumerated() { self.packTable[gi * 256 + k] = s }
        self.packLast[gi] = -1
      }
      os_unfair_lock_unlock(self.packLock)
    }
  }

  private var transLast = [Int](repeating: -1, count: 16)

  /// Control side: choose a swell from a pack group for a transition (random, never the same twice running), with where
  /// its loudest part is and how long it is. nil if the group has nothing loaded.
  func pickTransitionSample(group g: Int) -> (ptr: UnsafePointer<Float>, count: Int, peak: Double, seconds: Double)? {
    guard g >= 0, g < 16 else { return nil }
    os_unfair_lock_lock(packLock)
    defer { os_unfair_lock_unlock(packLock) }
    let n = Int(packCount[g])
    if n == 0 { return nil }
    var k = Int.random(in: 0..<n)
    if n > 1 && k == transLast[g] { k = (k + 1 + Int.random(in: 0..<(n - 1))) % n }
    transLast[g] = k
    let s = packTable[g * 256 + k]
    guard let p = s.ptr else { return nil }
    return (p, Int(s.count), Double(s.peak), Double(s.count) / Double(sampleRate))
  }

  /// Read one audio file as mono floats at the synth's sample rate (at most 30 seconds).
  private func loadPackAudio(_ path: String, rate: Double) -> PackAudio? {
    guard let file = try? AVAudioFile(forReading: URL(fileURLWithPath: path)) else { return nil }
    let fmt = file.processingFormat
    let frames = AVAudioFrameCount(min(Int64(file.length), Int64(fmt.sampleRate * 30)))
    guard frames > 0, let buf = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: frames) else { return nil }
    do { try file.read(into: buf, frameCount: frames) } catch { return nil }
    guard let ch = buf.floatChannelData else { return nil }
    let n = Int(buf.frameLength)
    let nch = Int(fmt.channelCount)
    if n < 16 || nch < 1 { return nil }
    var mono = [Float](repeating: 0, count: n)
    for c in 0..<nch {
      let p = ch[c]
      for i in 0..<n { mono[i] += p[i] }
    }
    if nch > 1 {
      let g = 1 / Float(nch)
      for i in 0..<n { mono[i] *= g }
    }
    let ratio = fmt.sampleRate / max(8000, rate) // source frames per output frame
    let outN = ratio == 1 ? n : max(16, Int(Double(n) / ratio))
    let out = UnsafeMutablePointer<Float>.allocate(capacity: outN + 2)
    if ratio == 1 {
      for i in 0..<n { out[i] = mono[i] }
    } else {
      for i in 0..<outN {
        let pos = Double(i) * ratio
        let i0 = Int(pos)
        let fr = Float(pos - Double(i0))
        let a = mono[min(i0, n - 1)]
        let bb = mono[min(i0 + 1, n - 1)]
        out[i] = a + (bb - a) * fr
      }
    }
    out[outN] = 0
    out[outN + 1] = 0
    // Where the sound is loudest: 50 ms blocks of energy, smoothed over three blocks.
    let block = max(1, Int(rate * 0.05))
    let nb = max(1, outN / block)
    var en = [Float](repeating: 0, count: nb)
    for bi in 0..<nb {
      var e: Float = 0
      let a0 = bi * block
      let a1 = min(outN, a0 + block)
      var i = a0
      while i < a1 {
        e += out[i] * out[i]
        i += 1
      }
      en[bi] = e
    }
    var bestE: Float = -1
    var bestI = 0
    for bi in 0..<nb {
      let e = en[bi] + (bi > 0 ? en[bi - 1] : 0) + (bi + 1 < nb ? en[bi + 1] : 0)
      if e > bestE {
        bestE = e
        bestI = bi
      }
    }
    let peak = Float((Double(bestI) + 0.5) * Double(block) / rate)
    return PackAudio(data: out, count: outN, peak: peak)
  }

  /// Control side: the drums' sound settings, by MIDI note. Replaces the whole table.
  func configureDrums(_ list: [(note: Int, kind: Int, tune: Float, decay: Float, tone: Float, snap: Float, body: Float, rattle: Float, level: Float, variation: Float, group: Int)]) {
    for i in 0..<128 { drumPatches[i] = DrumPatch() }
    for d in list where d.note >= 0 && d.note < 128 {
      drumPatches[d.note] = DrumPatch(valid: true, kind: max(0, min(24, d.kind)), tune: d.tune, decay: d.decay, tone: d.tone, snap: d.snap, body: max(0, min(1, d.body)), rattle: max(0, min(1, d.rattle)), level: d.level, variation: max(0, min(1, d.variation)), group: d.group)
    }
  }

  /// Control side: the chord pad's sound shape (see padParams).
  func configurePad(_ values: [Float]) {
    for i in 0..<min(9, values.count) { padParams[i] = values[i] }
  }

  /// One oscillator of a pad voice: sawtooth at 0, triangle at 0.5, sine at 1, blended in between.
  @inline(__always)
  private func padOsc(_ p: Float, _ w: Float) -> Float {
    let saw = p * 2 - 1
    if w <= 0 { return saw }
    let tri = 1 - 4 * abs(p - 0.5)
    if w <= 0.5 {
      let u = w * 2
      return saw * (1 - u) + tri * u
    }
    let u = (w - 0.5) * 2
    return tri * (1 - u) + (-cosf(2 * Float.pi * p)) * u
  }

  /// Control side: the standalone FM voice's settings and channel (see fmVoiceParams).
  func configureFMVoice(_ values: [Float]) {
    for i in 0..<min(7, values.count) { fmVoiceParams[i] = values[i] }
    if values.count > 7 { fmChannel = Int(values[7].rounded()) }
  }

  /// Control side: the FM layer's settings (see fmParams).
  func configureFM(_ values: [Float]) {
    for i in 0..<min(10, values.count) { fmParams[i] = values[i] }
  }

  /// Control side: the electric piano's type and controls (see keysParams).
  func configureKeys(_ values: [Float]) {
    for i in 0..<min(8, values.count) { keysParams[i] = values[i] }
  }

  /// Control side: filter presets per part (bass, pad, MidiDancer, drums). mode 0 puts a part back on its
  /// normal filter (CC 74 and 71), gliding there. `glide` is the time to arrive, in seconds.
  func setFilterTargets(glide: Float, parts: [(mode: Int, hz: Float, res: Float)]) {
    fGlide = max(0, min(30, glide))
    for i in 0..<4 {
      if i < parts.count {
        fMode[i] = max(0, min(3, parts[i].mode))
        fTarget[i] = max(20, min(20000, parts[i].hz))
        fRes[i] = max(0, min(1, parts[i].res))
      } else {
        fMode[i] = 0
      }
    }
  }

  /// Control side: which part's filter movement each pitched part follows. `own` says which parts (bass, pad,
  /// MidiDancer) have a movement of their own; one without follows the pad's, the bass's or MidiDancer's, in that
  /// order, and with none at all the last value received by any part.
  func setFilterSources(cutoff: [Bool], resonance: [Bool]) {
    func source(_ part: Int, _ own: [Bool]) -> Int { own[part] ? part : ([1, 0, 2].first { own[$0] } ?? 3) }
    for p in 0..<3 {
      cutSource[p] = source(p, cutoff)
      resSource[p] = source(p, resonance)
    }
  }

  /// Control side: which MIDI channel each pitched part plays on, so each can have its own effects.
  func setPartChannels(bass b: Int, pad p: Int, dancer d: Int) {
    var map = [Int](repeating: 1, count: 16)
    for (ch, part) in [(p, 1), (d, 2), (b, 0)] where ch >= 0 && ch < 16 { map[ch] = part }
    for c in 0..<16 { partOfChannel[c] = map[c] }
  }

  /// Control side: switch the bass voice on or off and give it its settings (BassParam order).
  func configureBass(on: Bool, exclusive: Bool, values: [Float]) {
    let wasOn = bassOn
    for i in 0..<min(values.count, BassParam.count) { bass.params[i] = values[i] }
    bassExclusive = exclusive
    bassOn = on
    // Only the bass is released, never the other parts (0xF0 is private to this synth, see handle).
    if wasOn && !on { releaseBassVoice() }
    if !wasOn && on && bassChannel >= 0 { post(status: 0xF0, d1: 2, d2: UInt8(min(15, bassChannel))) }
  }

  /// Control side: let go of whatever the bass voice is holding (it is switched off, or its channel changed).
  func releaseBassVoice() { post(status: 0xF0, d1: 1, d2: 0) }

  /// Control side: true once after the audio was away and has come back (the notes that were held need starting again).
  func takeWasAway() -> Bool {
    os_unfair_lock_lock(lock)
    defer { os_unfair_lock_unlock(lock) }
    let was = wasAway
    wasAway = false
    return was
  }

  init() {
    lock = UnsafeMutablePointer<os_unfair_lock_s>.allocate(capacity: 1)
    lock.initialize(to: os_unfair_lock_s())
    ring = UnsafeMutablePointer<Event>.allocate(capacity: capacity)
    ring.initialize(repeating: Event(), count: capacity)
    sched = UnsafeMutablePointer<Event>.allocate(capacity: schedCapacity)
    sched.initialize(repeating: Event(), count: schedCapacity)
    pads = UnsafeMutablePointer<PadVoice>.allocate(capacity: padCount)
    pads.initialize(repeating: PadVoice(), count: padCount)
    drums = UnsafeMutablePointer<DrumVoice>.allocate(capacity: drumCount)
    drums.initialize(repeating: DrumVoice(), count: drumCount)
    drumPatches = UnsafeMutablePointer<DrumPatch>.allocate(capacity: 128)
    drumPatches.initialize(repeating: DrumPatch(), count: 128)
    keysVoices = UnsafeMutablePointer<KeysVoice>.allocate(capacity: keysCount)
    keysVoices.initialize(repeating: KeysVoice(), count: keysCount)
    fmVoices = UnsafeMutablePointer<FMVoice>.allocate(capacity: fmCount)
    fmVoices.initialize(repeating: FMVoice(), count: fmCount)
    fmParams.initialize(from: [0, 0.5, 0.8, 1, 1.5, 0, 0.5, 0.8, 1, 1.5], count: 10)
    fmVoiceParams.initialize(from: [0.7, 0.5, 0.5, 0.2, 0.8, 0, 0, -1], count: 8)
    keysParams.initialize(from: [0, 0.4, 0.2, 4.8, 1.0, 0.002, 0.6, 0.12], count: 8)
    padParams.initialize(from: [0, 8.7, 0, 0, 1.5, 0.4, 0.3, 0.35, 1.6, 0], count: 10)
    flangeBuf.initialize(repeating: 0, count: 4096)
    expTarget = UnsafeMutablePointer<Float>.allocate(capacity: 16)
    expTarget.initialize(repeating: 1, count: 16)
    expCurrent = UnsafeMutablePointer<Float>.allocate(capacity: 16)
    expCurrent.initialize(repeating: 1, count: 16)
    partOfChannel.initialize(repeating: 1, count: 16)
    partCut.initialize(repeating: 70, count: 4)
    partRes.initialize(repeating: 70, count: 4)
    cutSource.initialize(repeating: 3, count: 3)
    resSource.initialize(repeating: 3, count: 3)
    lastCC.initialize(repeating: -1, count: 16 * 128)
    noiseRing = UnsafeMutablePointer<NoiseCommand>.allocate(capacity: noiseCapacity)
    noiseRing.initialize(repeating: NoiseCommand(), count: noiseCapacity)
    noiseVoices = UnsafeMutablePointer<NoiseVoice>.allocate(capacity: noiseVoiceCount)
    noiseVoices.initialize(repeating: NoiseVoice(), count: noiseVoiceCount)
    packTable.initialize(repeating: PackSample(), count: 16 * 256)
    packCount.initialize(repeating: 0, count: 16)
    packLast.initialize(repeating: -1, count: 16)
    packLock.initialize(to: os_unfair_lock_s())
    fMode.initialize(repeating: 0, count: 4)
    fTarget.initialize(repeating: 1000, count: 4)
    fRes.initialize(repeating: 0, count: 4)
    fCur.initialize(repeating: 1000, count: 4)
    fResCur.initialize(repeating: 0, count: 4)
    fActive.initialize(repeating: false, count: 4)
    fReturning.initialize(repeating: false, count: 4)
    fcA1.initialize(repeating: 0, count: 4)
    fcA2.initialize(repeating: 0, count: 4)
    fcA3.initialize(repeating: 0, count: 4)
    fcK.initialize(repeating: 1, count: 4)
    fcMode.initialize(repeating: 0, count: 4)
    mach_timebase_info(&timebase)
    syncClock()
  }

  deinit {
    engine.stop()
    ring.deallocate()
    sched.deallocate()
    lock.deallocate()
    pads.deallocate()
    drums.deallocate()
    drumPatches.deallocate()
    packTable.deallocate()
    packCount.deallocate()
    packLast.deallocate()
    packLock.deallocate()
    keysVoices.deallocate()
    fmVoices.deallocate()
    fmParams.deallocate()
    fmVoiceParams.deallocate()
    keysParams.deallocate()
    padParams.deallocate()
    flangeBuf.deallocate()
    expTarget.deallocate()
    expCurrent.deallocate()
    partCut.deallocate()
    partRes.deallocate()
    cutSource.deallocate()
    resSource.deallocate()
    lastCC.deallocate()
    noiseRing.deallocate()
    noiseVoices.deallocate()
    fMode.deallocate()
    fTarget.deallocate()
    fRes.deallocate()
    fCur.deallocate()
    fResCur.deallocate()
    fActive.deallocate()
    fReturning.deallocate()
    fcA1.deallocate()
    fcA2.deallocate()
    fcA3.deallocate()
    fcK.deallocate()
    fcMode.deallocate()
  }

  func startEngine() {
    guard sourceNode == nil else { return }

    let session = AVAudioSession.sharedInstance()
    // mixWithOthers: don't cut off AUM / other audio apps playing at the same time.
    try? session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
    // Ask for a steady buffer, so iOS is less likely to move to much bigger ones when the screen locks.
    try? session.setPreferredIOBufferDuration(1024.0 / 48000.0)
    try? session.setActive(true)

    let format = engine.outputNode.inputFormat(forBus: 0)
    // The rate is chosen once: after a rebuild the mixer converts if the hardware has another one, and the sound
    // packs already loaded at this rate stay in tune.
    if !rateChosen {
      rateChosen = true
      sampleRate = Float(format.sampleRate > 0 ? format.sampleRate : 44100)
      bass.setSampleRate(sampleRate)
      fx.setSampleRate(sampleRate)
      loops.setSampleRate(sampleRate)
    }
    let renderFormat = AVAudioFormat(standardFormatWithSampleRate: Double(sampleRate), channels: 2)

    let node = AVAudioSourceNode(format: renderFormat ?? format) { [unowned self] _, timestamp, frameCount, audioBufferList -> OSStatus in
      self.render(frameCount: Int(frameCount), timestamp: timestamp, bufferList: audioBufferList)
      return noErr
    }
    sourceNode = node
    engine.attach(node)
    engine.connect(node, to: engine.mainMixerNode, format: renderFormat ?? format)
    engine.mainMixerNode.outputVolume = 0.8
    restart()
    observeAudioChanges()
  }

  private var observing = false
  private var rateChosen = false

  /// iOS stops the engine whenever the output route changes (Bluetooth
  /// connecting or disconnecting, headphones, etc.). Without a restart the synth
  /// stays silent for good while VoiceOver, which uses a separate path, keeps
  /// talking. Also covers returning to the foreground and media-services resets.
  private func observeAudioChanges() {
    guard !observing else { return }
    observing = true
    let nc = NotificationCenter.default
    nc.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: .main) { [weak self] _ in
      self?.scheduleRestart()
    }
    nc.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] _ in
      self?.scheduleRestart()
    }
    nc.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main) { [weak self] _ in
      self?.rebuild()
    }
    nc.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.restart()
    }
  }

  private func scheduleRestart() {
    // Let the new route settle before restarting.
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
      self?.restart()
    }
  }

  private func restart(attempt: Int = 0) {
    try? AVAudioSession.sharedInstance().setActive(true)
    if engine.isRunning { return }
    do {
      try engine.start()
    } catch {
      NSLog("MidiBedTestSynth: engine start failed (attempt \(attempt)): \(error)")
      if attempt < 6 {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
          self?.restart(attempt: attempt + 1)
        }
      }
    }
  }

  private func rebuild() {
    // After a media services reset the old audio engine cannot be used again: make a new one.
    engine.stop()
    sourceNode = nil
    engine = AVAudioEngine()
    startEngine()
    onNewEngine?(engine)
  }

  /// Restarts the engine after an audio-session interruption (phone call etc.).
  func restartIfNeeded() {
    restart()
  }

  /// Called from the control side with raw MIDI bytes.
  /// Queue a MIDI event for the synth. `at` is the engine-clock time it should be heard at (0 = as soon as
  /// possible); the audio thread applies it on that exact sample.
  func post(status: UInt8, d1: UInt8, d2: UInt8, at: Double = 0, gain: Float = 1) {
    os_unfair_lock_lock(lock)
    if status & 0xF0 == 0xB0 { lastCC[Int(status & 0x0F) * 128 + Int(d1 & 0x7F)] = Int16(d2) }
    let next = (writeIndex + 1) % capacity
    if next != readIndex {
      ring[writeIndex] = Event(status: status, d1: d1, d2: d2, time: at, epoch: epoch, gain: gain)
      writeIndex = next
    }
    os_unfair_lock_unlock(lock)
  }

  /// Drop every event that has been posted but not yet applied (used by Stop and Panic, so a note scheduled a
  /// moment ahead cannot start after the notes have been cut).
  func flush() {
    os_unfair_lock_lock(lock)
    epoch += 1
    readIndex = writeIndex
    os_unfair_lock_unlock(lock)
  }

  /// The audio host clock in seconds.
  private func machSeconds(_ t: UInt64) -> Double {
    Double(t) * Double(timebase.numer) / Double(timebase.denom) / 1_000_000_000
  }

  /// The engine clock's time for a moment on the audio host clock.
  func engineTime(ofHost t: UInt64) -> Double { machSeconds(t) + clockOffset }

  /// Measure the engine clock against the audio host clock (call it now and then from the control side).
  func syncClock() {
    let u = ProcessInfo.processInfo.systemUptime
    let m = machSeconds(mach_absolute_time())
    clockOffset = u - m
  }

  func postNoise(shape: Int, color: Int, pre: Double, post: Double, offset: Double, level: Double, samplePtr: UnsafePointer<Float>? = nil, sampleCount: Int = 0) {
    os_unfair_lock_lock(lock)
    let next = (noiseWrite + 1) % noiseCapacity
    if next != noiseRead {
      noiseRing[noiseWrite] = NoiseCommand(
        shape: shape, color: color, pre: Float(pre), post: Float(post), offset: Float(offset), level: Float(level), sp: samplePtr, sn: sampleCount)
      noiseWrite = next
    }
    os_unfair_lock_unlock(lock)
  }

  // MARK: - Audio thread

  private func drainEvents() {
    guard os_unfair_lock_trylock(lock) else { return }
    if catchUp {
      // The audio has been away (a phone call, a route change): everything that piled up is out of date. Let go of all
      // notes, take the controls as they are now, and tell the engine to start the held notes again.
      catchUp = false
      readIndex = writeIndex
      noiseRead = noiseWrite
      allNotesOff()
      bass.allNotesOff()
      for c in 0..<16 {
        for n in [7, 11, 71, 74] {
          let v = lastCC[c * 128 + n]
          if v >= 0 { handle(Event(status: 0xB0 | UInt8(c), d1: UInt8(n), d2: UInt8(v))) }
        }
      }
      wasAway = true
    }
    if epochSeen != epoch {
      // A flush happened: forget what was waiting.
      epochSeen = epoch
      schedHead = 0
      schedCount = 0
    }
    while readIndex != writeIndex {
      var e = ring[readIndex]
      readIndex = (readIndex + 1) % capacity
      if e.epoch != epoch { continue }
      // A time far from now means the clocks disagree: play it straight away rather than lose or delay it.
      if e.time > 0, e.time - lastBufStart > 3.0 { e.time = 0 }
      insertScheduled(e)
    }
    while noiseRead != noiseWrite {
      let c = noiseRing[noiseRead]
      noiseRead = (noiseRead + 1) % noiseCapacity
      startNoise(c)
    }
    os_unfair_lock_unlock(lock)
  }

  /// Keep `sched` in time order (events with the same time keep the order they arrived in).
  private func insertScheduled(_ e: Event) {
    if schedCount >= schedCapacity {
      if schedHead > 0 {
        let n = schedCount - schedHead
        for k in 0..<n { sched[k] = sched[schedHead + k] }
        schedCount = n
        schedHead = 0
      }
      if schedCount >= schedCapacity { return }
    }
    var j = schedCount
    while j > schedHead && sched[j - 1].time > e.time {
      sched[j] = sched[j - 1]
      j -= 1
    }
    sched[j] = e
    schedCount += 1
  }

  private func handle(_ e: Event) {
    let type = e.status & 0xF0
    let channel = e.status & 0x0F
    let isBass = bassOn && Int(channel) == bassChannel
    // Exclusive: only the bass voice's channel plays; everything else is ignored (controls still apply).
    let muted = bassOn && bassExclusive && !isBass
    switch type {
    case 0x90 where e.d2 > 0:
      if muted { return }
      if isBass {
        bass.noteOn(note: Int(e.d1), velocity: Float(e.d2) / 127)
      } else {
        noteOn(channel: channel, note: Int(e.d1), velocity: Float(e.d2) / 127, gain: e.gain)
      }
    case 0x80, 0x90:
      if isBass { bass.noteOff(note: Int(e.d1)) }
      // Always: the note may have started on an ordinary voice, before the bass voice was switched on.
      noteOff(channel: channel, note: Int(e.d1))
    case 0xB0:
      if e.d1 == 74 {
        if channel == 9 {
          drumCutoffCC = Float(e.d2)
        } else {
          let part = max(0, min(2, partOfChannel[Int(channel)]))
          partCut[part] = Float(e.d2)
          // A part on a filter preset is not moving the others.
          if fMode[part] == 0 { partCut[3] = Float(e.d2) }
        }
        if isBass { bass.cutoffCC = Float(e.d2) }
      }
      if e.d1 == 71 {
        if channel == 9 {
          drumResonanceCC = Float(e.d2)
        } else {
          let part = max(0, min(2, partOfChannel[Int(channel)]))
          partRes[part] = Float(e.d2)
          if fMode[part] == 0 { partRes[3] = Float(e.d2) }
        }
        if isBass { bass.resonanceCC = Float(e.d2) }
      }
      if e.d1 == 7 || e.d1 == 11 { expTarget[Int(channel)] = Float(e.d2) / 127 }
      if e.d1 == 123 || e.d1 == 120 {
        allNotesOff()
        bass.allNotesOff()
      }
    case 0xF0:
      // Private messages from this class: 1 = let go of the bass voice, 2 = let go of the ordinary voices on channel d2.
      if e.d1 == 1 { bass.allNotesOff() }
      if e.d1 == 2 {
        for i in 0..<padCount where pads[i].channel == e.d2 { pads[i].gate = false }
        for i in 0..<keysCount where keysVoices[i].channel == e.d2 { keysVoices[i].gate = false }
        for i in 0..<fmCount where fmVoices[i].channel == e.d2 { fmVoices[i].gate = false }
      }
    default:
      break
    }
  }

  private func noteOn(channel: UInt8, note: Int, velocity: Float, gain: Float = 1) {
    if channel == 9 {
      var v = DrumVoice(active: true, kind: 8, t: 0, velocity: velocity)
      let patch = drumPatches[max(0, min(127, note))]
      // This hit's noise: always the same sequence when variation is 0, a fresh one each time when it is 1,
      // and in between a share of the hits are fresh.
      let fixedSeed: UInt32 = 0x9E37_79B9 ^ (UInt32(truncatingIfNeeded: note) &* 2_654_435_761)
      let draw = (nextNoise() + 1) / 2
      v.rng = (draw < (patch.valid ? patch.variation : 1)) ? ((noiseState &* 1_664_525 &+ 1_013_904_223) | 1) : (fixedSeed | 1)
      if patch.valid {
        v.kind = patch.kind
        v.tuneRatio = powf(2, patch.tune / 12)
        v.decay = patch.decay
        v.tone = patch.tone
        v.snap = patch.snap
        v.body = patch.body
        v.rattle = patch.rattle
        v.level = patch.level
        if v.kind == 17 {
          // A recorded sound from a sample pack: pick one of the group's sounds. Louder hits favour louder sounds, and the
          // one played last time is left out, so the same sound never plays twice running.
          let g = patch.group
          guard g >= 0, g < 16, os_unfair_lock_trylock(packLock) else { return }
          defer { os_unfair_lock_unlock(packLock) }
          let n = Int(packCount[g])
          if n == 0 { return }
          let target: Float = 1 + 2 * max(0, min(1, velocity))
          let last = Int(packLast[g])
          var pick = 0
          if patch.variation < 0.05 {
            var best = Float.greatestFiniteMagnitude
            for k in 0..<n {
              if n > 1 && k == last { continue }
              let d = abs(packTable[g * 256 + k].level - target)
              if d < best {
                best = d
                pick = k
              }
            }
          } else {
            var wsum: Float = 0
            for k in 0..<n {
              if n > 1 && k == last { continue }
              let d = packTable[g * 256 + k].level - target
              wsum += expf(-d * d * 1.6) + 0.04
            }
            var r = ((nextNoise() + 1) / 2) * wsum
            for k in 0..<n {
              if n > 1 && k == last { continue }
              let d = packTable[g * 256 + k].level - target
              r -= expf(-d * d * 1.6) + 0.04
              pick = k
              if r <= 0 { break }
            }
          }
          packLast[g] = Int32(pick)
          let s = packTable[g * 256 + pick]
          guard let p = s.ptr else { return }
          v.sp = p
          v.sn = Int(s.count)
          v.spos = 0
          // a little pitch wander, as much as the drum's variation allows
          v.tuneRatio *= powf(2, nextNoise() * 0.25 * patch.variation / 12)
        }
      } else {
        // No settings for this note: the General MIDI drum map decides.
        switch note {
        case 35, 36: v.kind = 0
        case 37: v.kind = 2
        case 38, 40: v.kind = 1
        case 39: v.kind = 3
        case 41, 43: v.kind = 10
        case 45, 47: v.kind = 11
        case 48, 50: v.kind = 12
        case 42, 44: v.kind = 4
        case 46: v.kind = 5
        case 54: v.kind = 9
        case 70, 82: v.kind = 14
        default: v.kind = 8
        }
      }
      // A new hat of the metal/noise kind cuts off any hat still ringing.
      if v.kind == 4 || (v.kind >= 21 && v.kind <= 24) {
        for i in 0..<drumCount where drums[i].active {
          let k = drums[i].kind
          if k == 4 || k == 5 || (k >= 21 && k <= 24) { drums[i].choking = true }
        }
      }
      // Reuse a free voice, else steal the one that has been sounding longest (it has died away the most).
      var slot = -1
      for i in 0..<drumCount where !drums[i].active { slot = i; break }
      if slot < 0 {
        slot = 0
        for i in 1..<drumCount where drums[i].t > drums[slot].t { slot = i }
      }
      drums[slot] = v
      return
    }
    if Int(channel) == fmChannel {
      startFM(part: 2, channel: channel, note: note, velocity: velocity, gain: gain)
      return
    }
    if Int(channel) == keysChannel {
      var kslot = -1
      for i in 0..<keysCount where !keysVoices[i].active { kslot = i; break }
      if kslot < 0 {
        // Steal a note that has been let go of, else the one that has been sounding longest.
        var bestScore = Float.greatestFiniteMagnitude
        for i in 0..<keysCount {
          let score = (keysVoices[i].gate ? 10000 : 0) - keysVoices[i].t
          if score < bestScore {
            bestScore = score
            kslot = i
          }
        }
      }
      keysVoices[kslot] = KeysVoice(active: true, gate: true, note: note, phase: 0, phaseB: 0, phaseT: 0, t: 0, rel: 1, velocity: velocity, channel: channel, gain: gain)
      startFM(part: 1, channel: channel, note: note, velocity: velocity, gain: gain)
      return
    }
    if partOfChannel[Int(channel)] == 1 { startFM(part: 0, channel: channel, note: note, velocity: velocity) }
    padAgeCounter += 1
    var slot = -1
    for i in 0..<padCount where !pads[i].active { slot = i; break }
    if slot < 0 {
      // Steal a voice that is already dying away (quietest first); only if every voice is held, the oldest.
      var quiet = -1
      for i in 0..<padCount where !pads[i].gate && (quiet < 0 || pads[i].env < pads[quiet].env) { quiet = i }
      if quiet >= 0 {
        slot = quiet
      } else {
        var oldest = 0
        for i in 0..<padCount where pads[i].age < pads[oldest].age { oldest = i }
        slot = oldest
      }
    }
    var fresh = PadVoice(active: true, gate: true, note: note, phaseA: 0, phaseB: 0.37, env: 0, velocity: velocity, ic1: 0, ic2: 0, age: padAgeCounter, channel: channel)
    if pads[slot].active && pads[slot].channel == channel {
      // A stolen voice carries on from where its wave and level are, so taking it over does not click.
      let old = pads[slot]
      fresh.phaseA = old.phaseA
      fresh.phaseB = old.phaseB
      fresh.ic1 = old.ic1
      fresh.ic2 = old.ic2
      fresh.env = min(1, old.env * old.velocity / max(0.01, velocity))
    }
    pads[slot] = fresh
  }

  /// Start a note of the FM layer on a part, if that part's layer is switched on (level above 0).
  private func startFM(part: Int, channel: UInt8, note: Int, velocity: Float, gain: Float = 1) {
    guard part == 2 || fmParams[part * 5] > 0.001 else { return }
    var slot = -1
    for i in 0..<fmCount where !fmVoices[i].active { slot = i; break }
    if slot < 0 {
      // Steal a note that has been let go of (the quietest), else the one sounding longest.
      var best = Float.greatestFiniteMagnitude
      for i in 0..<fmCount {
        let score = (fmVoices[i].gate ? 10000 : 0) + fmVoices[i].env * 100 - fmVoices[i].t
        if score < best {
          best = score
          slot = i
        }
      }
    }
    fmVoices[slot] = FMVoice(active: true, gate: true, part: part, note: note, phaseC: 0, phaseA: 0, phaseB: 0.31, phaseS: 0.77, t: 0, env: 0, velocity: velocity, channel: channel, gain: gain)
  }

  private func noteOff(channel: UInt8, note: Int) {
    if channel == 9 { return }
    for i in 0..<fmCount where fmVoices[i].active && fmVoices[i].gate && fmVoices[i].note == note && fmVoices[i].channel == channel {
      fmVoices[i].gate = false
    }
    // (Whatever channel the keys use NOW: a note may have started before their channel was changed.)
    for i in 0..<keysCount where keysVoices[i].active && keysVoices[i].gate && keysVoices[i].note == note && keysVoices[i].channel == channel {
      keysVoices[i].gate = false
    }
    // The CHANNEL must match too: the same pitch can be playing on two channels at once (a pad's fifth and a
    // MidiDancer or bass note), and a note-off for one must not release the other.
    for i in 0..<padCount where pads[i].active && pads[i].gate && pads[i].note == note && pads[i].channel == channel {
      pads[i].gate = false
    }
  }

  private func allNotesOff() {
    for i in 0..<padCount { pads[i].gate = false }
    for i in 0..<keysCount { keysVoices[i].gate = false }
    for i in 0..<fmCount { fmVoices[i].gate = false }
  }

  /// A drum hit's own noise (see DrumVoice.rng): a different stream per hit, so hits can be made identical.
  @inline(__always)
  private func voiceNoise(_ i: Int) -> Float {
    var s = drums[i].rng
    s ^= s << 13
    s ^= s >> 17
    s ^= s << 5
    drums[i].rng = s
    return Float(Int32(bitPattern: s)) / Float(Int32.max)
  }

  @inline(__always)
  private func nextNoise() -> Float {
    noiseState ^= noiseState << 13
    noiseState ^= noiseState >> 17
    noiseState ^= noiseState << 5
    return Float(Int32(bitPattern: noiseState)) / Float(Int32.max)
  }

  // MARK: - Transition noise

  private struct NoiseCommand {
    var shape: Int = 0
    var color: Int = 0
    var pre: Float = 0
    var post: Float = 0
    var offset: Float = 0
    var level: Float = 0
    /// A recorded swell from a sound pack instead of noise (shape is then ignored).
    var sp: UnsafePointer<Float>? = nil
    var sn: Int = 0
  }

  private struct NoiseVoice {
    var active = false
    var shape = 0
    var color = 0
    var t: Float = 0
    var pre: Float = 0
    var post: Float = 0
    var level: Float = 0
    var ic1: Float = 0
    var ic2: Float = 0
    var b0: Float = 0
    var b1: Float = 0
    var b2: Float = 0
    var brown: Float = 0
    var hpState: Float = 0
    var phase: Float = 0
    var sp: UnsafePointer<Float>? = nil // a recorded swell: played from its start at t seconds in
    var sn = 0
  }

  /// Level correction per shape (rows: Wave, Wind, Thunder, Boom, Crash) and colour
  /// (columns: white, pink, brown). Measured offline so every combination comes out at a
  /// similar loudness: a low-passed white Thunder or a high-passed brown Crash would
  /// otherwise be nearly silent next to the pink versions.
  ///
  /// Version 2 scale: every noise shape is about five times quieter than it was, and the
  /// Boom (mostly deep bass a phone barely reproduces) is unchanged, so at the same level
  /// setting they now sit closer together in how loud they SEEM. Rusty was setting the
  /// noise shapes to 5% and the Boom much higher.
  private let noiseGains: [Float] = [
    0.46, 0.17, 0.46,
    0.48, 0.24, 0.64,
    1.6, 0.24, 0.5,
    1.1, 1.1, 1.1,
    0.7, 0.7, 2.0,
  ]

  private func startNoise(_ c: NoiseCommand) {
    var slot = -1
    for i in 0..<noiseVoiceCount where !noiseVoices[i].active { slot = i; break }
    if slot < 0 {
      slot = 0
      for i in 1..<noiseVoiceCount where noiseVoices[i].t > noiseVoices[slot].t { slot = i }
    }
    noiseVoices[slot] = NoiseVoice(
      active: true, shape: c.shape, color: c.color, t: c.offset, pre: c.pre, post: c.post, level: c.level, sp: c.sp, sn: c.sn)
  }

  /// One sample of one transition voice. Shapes (the bar line is at t = pre):
  /// 0 Wave: swells up into the bar line and falls away after it.
  /// 1 Wind: filtered noise rises into the bar line, then a short cut.
  /// 2 Thunder: low rumble rolling in on the bar, slowly fading.
  /// 3 Boom: a low thump on the bar.
  /// 4 Crash: a bright burst on the bar that closes and fades.
  @inline(__always)
  private func renderNoise(_ i: Int, dt: Float, sr: Float) -> Float {
    if let sp = noiseVoices[i].sp {
      // A recorded swell: read it at its own speed from t seconds in; it ends where the recording ends.
      let pos = noiseVoices[i].t * sr
      let ip = max(0, safeInt(pos))
      if ip + 1 >= noiseVoices[i].sn {
        noiseVoices[i].active = false
        return 0
      }
      noiseVoices[i].t += dt
      let fr = pos - Float(ip)
      return (sp[ip] * (1 - fr) + sp[ip + 1] * fr) * noiseVoices[i].level
    }
    let t = noiseVoices[i].t
    let pre = noiseVoices[i].pre
    let post = noiseVoices[i].post
    if t >= pre + post {
      noiseVoices[i].active = false
      return 0
    }

    // Raw noise in the chosen colour.
    let w = nextNoise()
    var n: Float
    switch noiseVoices[i].color {
    case 1: // pink (Paul Kellet's economy filter)
      noiseVoices[i].b0 = 0.99765 * noiseVoices[i].b0 + w * 0.0990460
      noiseVoices[i].b1 = 0.96300 * noiseVoices[i].b1 + w * 0.2965164
      noiseVoices[i].b2 = 0.57000 * noiseVoices[i].b2 + w * 1.0526913
      n = (noiseVoices[i].b0 + noiseVoices[i].b1 + noiseVoices[i].b2 + w * 0.1848) * 0.3
    case 2: // brown (leaky-integrated white)
      noiseVoices[i].brown = (noiseVoices[i].brown + 0.02 * w) / 1.02
      n = noiseVoices[i].brown * 3.2
    default: // white
      n = w * 0.6
    }

    var amp: Float = 0
    var fc: Float = 1000
    var tone: Float = 0
    switch noiseVoices[i].shape {
    case 0: // Wave
      if t < pre {
        let s = sinf(t / max(0.001, pre) * Float.pi / 2)
        amp = s * s
      } else {
        let c = cosf(min(1, (t - pre) / max(0.001, post)) * Float.pi / 2)
        amp = c * c
      }
      fc = 300 * powf(24, amp)
    case 1: // Wind
      if t < pre {
        let x = t / max(0.001, pre)
        amp = powf(x, 2.2)
        fc = 250 * powf(56, x)
      } else {
        let y = min(1, (t - pre) / max(0.05, post))
        amp = (1 - y) * (1 - y)
        fc = 14000
      }
    case 2: // Thunder
      amp = (1 - expf(-t / 0.15)) * expf(-t * 3.5 / max(0.5, post)) * (0.75 + 0.25 * sinf(t * 7)) * 2.4
      fc = 110 + 260 * amp
    case 3: // Boom
      noiseVoices[i].phase += (38 + 100 * expf(-t * 22)) * dt
      if noiseVoices[i].phase >= 1 { noiseVoices[i].phase -= 1 }
      tone = sinf(2 * Float.pi * noiseVoices[i].phase) * expf(-t * 5 / max(0.4, post))
      amp = expf(-t * 12) * 0.5
      fc = 220
    default: // Crash
      let attack: Float = t < 0.004 ? t / 0.004 : 1
      amp = expf(-t * 5 / max(0.3, post)) * attack
      fc = 2500 + 11000 * expf(-t * 3 / max(0.3, post))
      noiseVoices[i].hpState += 0.2 * (n - noiseVoices[i].hpState)
      n -= noiseVoices[i].hpState // take out the lows
    }

    // 12 dB/oct low-pass whose cutoff follows the shape.
    let cutoff = min(max(fc, 40), 0.45 * sr)
    let g = tanf(Float.pi * cutoff / sr)
    let k: Float = 1.2
    let a1 = 1 / (1 + g * (g + k))
    let a2 = g * a1
    let a3 = g * a2
    let v3 = n - noiseVoices[i].ic2
    let v1 = a1 * noiseVoices[i].ic1 + a2 * v3
    let v2 = noiseVoices[i].ic2 + a2 * noiseVoices[i].ic1 + a3 * v3
    noiseVoices[i].ic1 = 2 * v1 - noiseVoices[i].ic1
    noiseVoices[i].ic2 = 2 * v2 - noiseVoices[i].ic2
    noiseVoices[i].t = t + dt
    let gain = noiseGains[min(4, max(0, noiseVoices[i].shape)) * 3 + min(2, max(0, noiseVoices[i].color))]
    return (v2 * amp + tone) * noiseVoices[i].level * 0.5 * gain
  }

  /// Work out this part's filter for the coming buffer: the normal CC-driven low-pass, or a preset gliding to
  /// its frequency, or (just after a preset is switched off) gliding back to the CC position before handing over.
  private func prepareFilter(_ p: Int, ccFc: Float, ccRes: Float, bufDur: Float, sr: Float) {
    let wanted = fMode[p]
    var modeEff = wanted
    var hz = ccFc
    var res = ccRes
    let a: Float = fGlide <= 0.02 ? 1 : 1 - expf(-bufDur / (fGlide / 3))
    if wanted != 0 {
      if !fActive[p] {
        fCur[p] = ccFc
        fResCur[p] = ccRes
        fActive[p] = true
      }
      fReturning[p] = false
      let from = max(20, fCur[p])
      let to = max(20, fTarget[p])
      fCur[p] = expf(logf(from) + (logf(to) - logf(from)) * a)
      fResCur[p] += (min(0.92, fRes[p] * 0.95) - fResCur[p]) * a
      hz = fCur[p]
      res = fResCur[p]
    } else {
      if fActive[p] {
        fActive[p] = false
        fReturning[p] = true
      }
      if fReturning[p] {
        let from = max(20, fCur[p])
        let to = max(20, ccFc)
        fCur[p] = expf(logf(from) + (logf(to) - logf(from)) * a)
        fResCur[p] += (ccRes - fResCur[p]) * a
        hz = fCur[p]
        res = fResCur[p]
        modeEff = 1
        if fabsf(logf(max(20, fCur[p]) / to)) < 0.03 { fReturning[p] = false }
      }
    }
    let f = min(max(hz, 20), 0.45 * sr)
    let g = tanf(Float.pi * f / sr)
    let k = 2 - 2 * min(0.92, max(0, res))
    let a1 = 1 / (1 + g * (g + k))
    fcA1[p] = a1
    fcA2[p] = g * a1
    fcA3[p] = g * g * a1
    fcK[p] = k
    fcMode[p] = modeEff
  }

  private func render(frameCount: Int, timestamp: UnsafePointer<AudioTimeStamp>, bufferList: UnsafeMutablePointer<AudioBufferList>) {
    let sr = sampleRate
    let dt = 1 / sr
    // When this buffer is heard, on the engine's clock, so events can land on their exact sample. Without a valid
    // host time every event is simply applied at once.
    var bufStart = Double.infinity
    if timestamp.pointee.mFlags.contains(.hostTimeValid) {
      bufStart = machSeconds(timestamp.pointee.mHostTime) + clockOffset
    }
    lastBufStart = bufStart
    let secPerFrame = 1.0 / Double(sr)
    scheduleLead = min(0.4, max(0.06, 3.5 * Double(frameCount) * secPerFrame))
    // Been away? (Compared on the host clock, which runs on while the audio is stopped.) Drop what was waiting.
    let nowHost = machSeconds(mach_absolute_time())
    if lastRender > 0 && nowHost - lastRender > 0.6 {
      catchUp = true
      schedHead = 0
      schedCount = 0
    }
    lastRender = nowHost
    drainEvents()

    let abl = UnsafeMutableAudioBufferListPointer(bufferList)
    let on = enabled

    // 12 dB/oct resonant state-variable filter (TPT). Normal: a low-pass, cutoff 60 Hz ... 3.6 kHz exponential
    // in CC 74, resonance from CC 71 (checked offline: ~22 dB swing in the audible band across the CC range).
    // A filter PRESET (setFilterTargets) can give a part a low-pass, high-pass or band-pass at a chosen
    // frequency instead, gliding there; the same filter makes all three.
    // Drum bus: a much wider range (150 Hz ... ~18 kHz) so the hats and snare are not dulled when open.
    let drumCcFc = min(150 * powf(120, drumCutoffCC / 127), 0.45 * sr)
    let drumCcRes = min(0.92, max(0, drumResonanceCC / 127 * 0.95))
    let bufDur = Float(frameCount) / sr
    for part in 0..<4 {
      if part == 3 {
        prepareFilter(3, ccFc: drumCcFc, ccRes: drumCcRes, bufDur: bufDur, sr: sr)
      } else {
        let ccFc = min(60 * powf(60, partCut[cutSource[part]] / 127), 0.45 * sr)
        let ccRes = min(0.92, max(0, partRes[resSource[part]] / 127 * 0.95))
        prepareFilter(part, ccFc: ccFc, ccRes: ccRes, bufDur: bufDur, sr: sr)
      }
    }
    let attack = 1 - expf(-dt / max(0.02, min(5, padParams[7])))
    let release = 1 - expf(-dt / max(0.05, min(8, padParams[8])))
    let expSmooth = 1 - expf(-dt / 0.03)
    // The electric piano's settings for this buffer. Each type is a recipe of two modulators on a sine carrier: the
    // body (a ratio, a start and a velocity-driven index that dies away) and the tine (a ratio and a quick ping).
    let kType = max(0, min(3, Int(keysParams[0].rounded())))
    let kTone = max(0, min(1, keysParams[1]))
    let kTremDepth = max(0, min(1, keysParams[2]))
    let kTremRate = max(0.1, keysParams[3])
    let kDecay = max(0.2, keysParams[4])
    let kAttack = max(0, keysParams[5])
    let kVelSens = max(0, min(1, keysParams[6]))
    let keysRelease = expf(-dt / max(0.02, keysParams[7]))
    var kbr: Float = 1, kbb: Float = 0.9, kbv: Float = 1.6, kbd: Float = 1.5
    var ktr: Float = 14, ktb: Float = 0.35, ktv: Float = 0.9, ktd: Float = 25
    var kad: Float = 1, ksus: Float = 0.25
    switch kType {
    case 1: // Wurlitzer: reedy, a bark from a second-harmonic modulator, a shorter ring
      kbr = 1; kbb = 1.3; kbv = 1.4; kbd = 2.2; ktr = 2; ktb = 0.4; ktv = 0.8; ktd = 9; kad = 1.5; ksus = 0.15
    case 2: // Mellow: soft, little tine, a longer ring
      kbr = 1; kbb = 0.35; kbv = 0.7; kbd = 1.2; ktr = 14; ktb = 0.08; ktv = 0.15; ktd = 30; kad = 0.8; ksus = 0.30
    case 3: // Vibes and bells: inharmonic modulators, a long glassy ring
      kbr = 3.5; kbb = 0.7; kbv = 1.0; kbd = 0.9; ktr = 7.1; ktb = 0.3; ktv = 0.5; ktd = 12; kad = 0.6; ksus = 0.40
    default: break
    }
    let kIndexScale = 0.35 + 1.3 * kTone
    // The pad's sound shape for this buffer.
    let pWave = max(0, min(1, padParams[0]))
    let pGainPos = pWave * 10
    let pGainI = max(0, min(9, safeInt(pGainPos)))
    let pWaveGain = MidiBedTestSynth.padWaveGains[pGainI] + (MidiBedTestSynth.padWaveGains[pGainI + 1] - MidiBedTestSynth.padWaveGains[pGainI]) * (pGainPos - Float(pGainI))
    let pDetune = max(0, min(40, padParams[1]))
    let pDrift = max(0, min(1, padParams[2]))
    var pRatioA = powf(2, -pDetune / 2400)
    var pRatioB = powf(2, pDetune / 2400)
    let flMix = max(0, min(1, padParams[3]))
    let flRate = max(0.1, padParams[4])
    let flDepth = max(0, min(1, padParams[5]))
    let flFeedback = max(0, min(0.75, padParams[6]))
    let kLPcoef = 1 - expf(-2 * Float.pi * (800 + kTone * kTone * 12000) / sr)

    // The loop player renders a whole buffer at once (false: nothing is playing).
    let haveLoops = loops.renderBlock(frames: frameCount, bufStart: bufStart, secPerFrame: secPerFrame)

    for frame in 0..<frameCount {
      // Apply the events whose time has come, on this exact frame.
      if schedHead < schedCount {
        let frameTime = bufStart + Double(frame) * secPerFrame
        while schedHead < schedCount, sched[schedHead].time <= frameTime {
          handle(sched[schedHead])
          schedHead += 1
        }
        if schedHead == schedCount {
          schedHead = 0
          schedCount = 0
        }
      }
      // Each part's mono signal, so the effects (UglyFX) can treat the parts separately.
      var partBass: Float = 0
      var partPad: Float = 0
      var partDancer: Float = 0
      var partKeys: Float = 0
      var drumSum: Float = 0

      for c in 0..<16 {
        expCurrent[c] += (expTarget[c] - expCurrent[c]) * expSmooth
      }

      if pDrift > 0 {
        padDriftPhase += 0.11 * dt
        if padDriftPhase >= 1 { padDriftPhase -= 1 }
        let dNow = pDetune * (1 + pDrift * 0.8 * sinf(2 * Float.pi * padDriftPhase))
        pRatioA = powf(2, -dNow / 2400)
        pRatioB = powf(2, dNow / 2400)
      }
      for i in 0..<padCount where pads[i].active {
        let f = 440 * powf(2, Float(pads[i].note - 69) / 12)
        pads[i].phaseA += f * pRatioA * dt
        if pads[i].phaseA >= 1 { pads[i].phaseA -= 1 }
        pads[i].phaseB += f * pRatioB * dt
        if pads[i].phaseB >= 1 { pads[i].phaseB -= 1 }
        let saw = (padOsc(pads[i].phaseA, pWave) + padOsc(pads[i].phaseB, pWave)) * pWaveGain
        let fp = min(2, max(0, partOfChannel[Int(pads[i].channel)]))
        let v3 = saw - pads[i].ic2
        let v1 = fcA1[fp] * pads[i].ic1 + fcA2[fp] * v3
        let v2 = pads[i].ic2 + fcA2[fp] * pads[i].ic1 + fcA3[fp] * v3
        pads[i].ic1 = 2 * v1 - pads[i].ic1
        pads[i].ic2 = 2 * v2 - pads[i].ic2
        let padFiltered: Float = fcMode[fp] == 3 ? v1 * fcK[fp] : (fcMode[fp] == 2 ? saw - fcK[fp] * v1 - v2 : v2)
        if pads[i].gate {
          pads[i].env += (1 - pads[i].env) * attack
        } else {
          pads[i].env -= pads[i].env * release
          if pads[i].env < 0.0005 { pads[i].active = false }
        }
        let padOut = padFiltered * pads[i].env * pads[i].velocity * 0.09 * expCurrent[Int(pads[i].channel)]
        switch partOfChannel[Int(pads[i].channel)] {
        case 0: partBass += padOut
        case 2: partDancer += padOut
        default: partPad += padOut
        }
      }

      // The electric piano, then a soft low-pass and the tremolo on the part.
      keysTremPhase += kTremRate * dt
      if keysTremPhase >= 1 { keysTremPhase -= 1 }
      let keysTrem = 1 - 0.5 * kTremDepth + 0.5 * kTremDepth * sinf(2 * Float.pi * keysTremPhase)
      var keysRaw: Float = 0
      for i in 0..<keysCount where keysVoices[i].active {
        let kn = keysVoices[i].note
        let kf = 440 * powf(2, Float(kn - 69) / 12)
        let kt = keysVoices[i].t
        let kv = 0.5 + (keysVoices[i].velocity - 0.5) * kVelSens
        keysVoices[i].phase += kf * dt
        if keysVoices[i].phase >= 1 { keysVoices[i].phase -= 1 }
        keysVoices[i].phaseB += kf * kbr * dt
        if keysVoices[i].phaseB >= 1 { keysVoices[i].phaseB -= 1 }
        keysVoices[i].phaseT += kf * ktr * dt
        if keysVoices[i].phaseT >= 1 { keysVoices[i].phaseT -= 1 }
        let decayRate = min(5, max(1.2, 2.2 * (1 + Float(kn - 60) / 36))) / kDecay * kad
        let tineScale = min(1, max(0.2, 1 - Float(kn - 72) / 36))
        let kamp = (1 - ksus) * expf(-kt * decayRate) + ksus * expf(-kt * decayRate * 0.25)
        let bodyIndex = (kbb + kbv * kv) * kIndexScale * expf(-kt * decayRate * kbd)
        let tineIndex = (ktb + ktv * kv) * kIndexScale * expf(-kt * ktd) * tineScale
        let twoPi = 2 * Float.pi
        let modBody = bodyIndex * sinf(twoPi * keysVoices[i].phaseB)
        let modTine = tineIndex * sinf(twoPi * keysVoices[i].phaseT)
        let ky = sinf(twoPi * keysVoices[i].phase + modBody + modTine)
        if !keysVoices[i].gate { keysVoices[i].rel *= keysRelease }
        keysVoices[i].t += dt
        let ka: Float = kAttack > 0 ? min(1, kt / kAttack) : 1
        keysRaw += ky * kamp * ka * keysVoices[i].rel * (0.35 + 0.65 * kv) * 0.2 * keysVoices[i].gain * expCurrent[Int(keysVoices[i].channel)]
        if kamp * keysVoices[i].rel < 0.0003 { keysVoices[i].active = false }
      }
      keysLP += kLPcoef * (keysRaw - keysLP)
      partKeys = keysLP * keysTrem

      // The FM layer (sizzle): its own voices, summed per part, softened by a gentle low-pass, and (for the pad) sent
      // through the pad part's filter like the pad notes, then added to that part.
      var fmPadRaw: Float = 0
      var fmKeysRaw: Float = 0
      var fmVoiceRaw: Float = 0
      for i in 0..<fmCount where fmVoices[i].active {
        let part = fmVoices[i].part
        if part == 2 {
          // The standalone FM voice: the carrier at the note, shaken by modulators whose brightness falls away at the
          // pluck rate. Character 0 uses whole-number ratios (a clean pluck), character 1 the inharmonic bell ratios.
          let lv = fmVoiceParams[0]
          let bright = fmVoiceParams[1]
          let decayS = max(0.05, fmVoiceParams[2])
          let pluckS = max(0.02, fmVoiceParams[3])
          let shim = max(0.05, fmVoiceParams[4])
          let bell = fmVoiceParams[5] > 0.5
          let oct = fmVoiceParams[6]
          let f = 440 * powf(2, Float(fmVoices[i].note - 69) / 12 + oct)
          let t = fmVoices[i].t
          fmVoices[i].phaseC += f * dt
          if fmVoices[i].phaseC >= 1 { fmVoices[i].phaseC -= 1 }
          fmVoices[i].phaseA += (bell ? f * 3.5 + shim * 0.5 : f) * dt
          if fmVoices[i].phaseA >= 1 { fmVoices[i].phaseA -= 1 }
          fmVoices[i].phaseB += (bell ? f * 3.5 - shim * 0.5 : f * 2 + shim * 0.25) * dt
          if fmVoices[i].phaseB >= 1 { fmVoices[i].phaseB -= 1 }
          fmVoices[i].phaseS += (bell ? f * 7.13 : f * 3) * dt
          if fmVoices[i].phaseS >= 1 { fmVoices[i].phaseS -= 1 }
          let twoPi = 2 * Float.pi
          let m = 0.5 * sinf(twoPi * fmVoices[i].phaseA) + 0.35 * sinf(twoPi * fmVoices[i].phaseB) + 0.15 * sinf(twoPi * fmVoices[i].phaseS)
          let idx = bright * 6 * (0.15 + 0.85 * expf(-t / pluckS))
          let y = sinf(twoPi * fmVoices[i].phaseC + idx * m)
          if !fmVoices[i].gate { fmVoices[i].rel *= expf(-dt / 0.12) }
          let amp = expf(-t / decayS) * min(1, t / 0.003) * fmVoices[i].rel
          fmVoices[i].t += dt
          fmVoiceRaw += y * amp * (0.35 + 0.65 * fmVoices[i].velocity) * lv * 0.14 * fmVoices[i].gain * expCurrent[Int(fmVoices[i].channel)]
          if amp < 0.0005 && t > 0.01 { fmVoices[i].active = false }
          continue
        }
        let lv = fmParams[part * 5]
        let sz = fmParams[part * 5 + 1]
        let shim = max(0.05, fmParams[part * 5 + 2])
        let oct = fmParams[part * 5 + 3]
        let bloom = max(0.05, fmParams[part * 5 + 4])
        let f = 440 * powf(2, Float(fmVoices[i].note - 69) / 12 + oct)
        let t = fmVoices[i].t
        fmVoices[i].phaseC += f * dt
        if fmVoices[i].phaseC >= 1 { fmVoices[i].phaseC -= 1 }
        fmVoices[i].phaseA += (f * 3.5 + shim * 0.5) * dt
        if fmVoices[i].phaseA >= 1 { fmVoices[i].phaseA -= 1 }
        fmVoices[i].phaseB += (f * 3.5 - shim * 0.5) * dt
        if fmVoices[i].phaseB >= 1 { fmVoices[i].phaseB -= 1 }
        fmVoices[i].phaseS += f * 7.13 * dt
        if fmVoices[i].phaseS >= 1 { fmVoices[i].phaseS -= 1 }
        let twoPi = 2 * Float.pi
        let m = 0.5 * sinf(twoPi * fmVoices[i].phaseA) + 0.35 * sinf(twoPi * fmVoices[i].phaseB) + 0.15 * sinf(twoPi * fmVoices[i].phaseS)
        let idx = sz * 4 * (1 - expf(-t / bloom))
        let y = sinf(twoPi * fmVoices[i].phaseC + idx * m)
        if part == 0 {
          // follows the pad's own swell and die-away
          if fmVoices[i].gate { fmVoices[i].env += (1 - fmVoices[i].env) * attack } else { fmVoices[i].env -= fmVoices[i].env * release }
        } else {
          // an electric-piano note dies away by itself
          if fmVoices[i].gate { fmVoices[i].env = expf(-t * 1.6) } else { fmVoices[i].env *= keysRelease }
        }
        let amp = fmVoices[i].env
        fmVoices[i].t += dt
        let out = y * amp * (0.35 + 0.65 * fmVoices[i].velocity) * lv * 0.12 * fmVoices[i].gain * expCurrent[Int(fmVoices[i].channel)]
        if part == 0 { fmPadRaw += out } else { fmKeysRaw += out }
        if amp < 0.0005 && (!fmVoices[i].gate || (part == 1 && t > 0.2)) { fmVoices[i].active = false }
      }
      let fmLPcoef = 1 - expf(-2 * Float.pi * 9000 / sr)
      fmLP.0 += fmLPcoef * (fmPadRaw - fmLP.0)
      fmLP.1 += fmLPcoef * (fmKeysRaw - fmLP.1)
      fmLP2 += fmLPcoef * (fmVoiceRaw - fmLP2)
      partDancer += fmLP2
      do {
        // the pad part's filter (state-variable, as for the pad notes) on the summed pad layer
        let v3 = fmLP.0 - fmIc2
        let v1 = fcA1[1] * fmIc1 + fcA2[1] * v3
        let v2 = fmIc2 + fcA2[1] * fmIc1 + fcA3[1] * v3
        fmIc1 = 2 * v1 - fmIc1
        fmIc2 = 2 * v2 - fmIc2
        partPad += fcMode[1] == 3 ? v1 * fcK[1] : (fcMode[1] == 2 ? fmLP.0 - fcK[1] * v1 - v2 : v2)
      }
      partKeys += fmLP.1 * keysTrem

      for i in 0..<drumCount where drums[i].active {
        let t = drums[i].t
        let D = max(0.2, drums[i].decay)
        let f = drums[i].tuneRatio
        let tone = drums[i].tone
        let snap = drums[i].snap
        let noise = voiceNoise(i)
        var s: Float = 0
        var alive = true
        switch drums[i].kind {
        case 0: // kick: sine sweep, plus a click when snap is above half
          let freq = (45 + 120 * expf(-t * 28)) * f
          drums[i].phase += freq * dt
          if drums[i].phase >= 1 { drums[i].phase -= 1 }
          s = sinf(2 * Float.pi * drums[i].phase) * expf(-t * 7 / D)
          s += noise * max(0, snap - 0.5) * 0.7 * expf(-t * 500)
          alive = t <= 0.5 * D + 0.05
        case 1: // snare: two tones plus band-passed noise
          let body = (sinf(2 * Float.pi * 190 * f * t) * 0.55 + sinf(2 * Float.pi * 330 * f * t) * 0.3) * expf(-t * 26 / D)
          let r = 0.95 - 0.10 * tone
          let hp = noise - drums[i].xPrev + r * drums[i].hpPrev
          drums[i].xPrev = noise
          drums[i].hpPrev = hp
          let a = 0.10 + 0.35 * tone
          drums[i].lp += a * (hp - drums[i].lp)
          drums[i].lp2 += a * (drums[i].lp - drums[i].lp2)
          s = body + drums[i].lp2 * snap * 1.3 * expf(-t * 17 / D)
          alive = t <= 0.35 * D + 0.1
        case 18, 19, 20: // snares with separate body and rattle: 18 round analog, 19 bright rattle, 20 crisp digital (scratchpad snare_check.py)
          let kd = drums[i].kind
          let f1: Float = kd == 18 ? 180 : (kd == 19 ? 200 : 210)
          let f2: Float = kd == 18 ? 330 : (kd == 19 ? 360 : 390)
          let bodyAmt = drums[i].body
          let rat = drums[i].rattle
          let ring: Float = kd == 18 ? 30 - 14 * bodyAmt : (kd == 19 ? 38 - 16 * bodyAmt : 50 - 20 * bodyAmt)
          let nRate: Float = kd == 18 ? 24 - 16 * rat : (kd == 19 ? 14 - 9 * rat : 30 - 14 * rat)
          let hpr: Float = kd == 18 ? 0.93 - 0.10 * tone : (kd == 19 ? 0.86 - 0.10 * tone : 0.90 - 0.10 * tone)
          let la: Float = kd == 18 ? 0.10 + 0.30 * tone : (kd == 19 ? 0.25 + 0.40 * tone : 0.18 + 0.35 * tone)
          let nGain: Float = kd == 18 ? 1.5 : (kd == 19 ? 1.1 : 1.4)
          let tones = sinf(2 * Float.pi * f1 * f * t) * 0.55 + sinf(2 * Float.pi * f2 * f * t) * 0.30
          let bodyPart = tones * expf(-t * ring / D) * (0.30 + 0.70 * bodyAmt)
          let hp = noise - drums[i].xPrev + hpr * drums[i].hpPrev
          drums[i].xPrev = noise
          drums[i].hpPrev = hp
          drums[i].lp += la * (hp - drums[i].lp)
          drums[i].lp2 += la * (drums[i].lp - drums[i].lp2)
          s = bodyPart + drums[i].lp2 * (0.2 + snap * nGain) * expf(-t * nRate / D)
          if kd == 19 { s += noise * snap * 0.25 * expf(-t * 700) }
          if kd == 20 { s = floorf(s * 48 + 0.5) / 48 } // the 707 grit: a coarse 8-bit-like step
          alive = t <= min(2.0, 6 * D / max(4, min(ring, nRate)))
        case 21, 22, 23: // hats with a metal/noise mix and a ring length: 21 tight analog, 22 bright crisp, 23 dusty lo-fi (scratchpad hat_check.py)
          let kd = drums[i].kind
          let metal = drums[i].body
          let ringAmt = drums[i].rattle
          // Six square waves at unrelated pitches (the classic analog hat), doubled in pitch for the crisp one.
          let mul: Float = (kd == 22 ? 2 : 1) * f
          var sq: Float = 0
          sq += sinf(2 * Float.pi * 205.3 * mul * t) >= 0 ? 1 : -1
          sq += sinf(2 * Float.pi * 304.4 * mul * t) >= 0 ? 1 : -1
          sq += sinf(2 * Float.pi * 369.6 * mul * t) >= 0 ? 1 : -1
          sq += sinf(2 * Float.pi * 522.7 * mul * t) >= 0 ? 1 : -1
          sq += sinf(2 * Float.pi * 540.0 * mul * t) >= 0 ? 1 : -1
          sq += sinf(2 * Float.pi * 800.0 * mul * t) >= 0 ? 1 : -1
          let mix = (sq / 6) * (0.3 + 1.1 * metal) + noise * (1.15 - metal) * (kd == 22 ? 0.9 : 0.55)
          let fc: Float = kd == 21 ? 5200 + 3600 * tone : (kd == 22 ? 6800 + 3600 * tone : 3200 + 3000 * tone)
          let r1 = expf(-2 * Float.pi * fc / sr)
          let r2 = expf(-2 * Float.pi * fc * 0.7 / sr)
          let h1 = mix - drums[i].xPrev + r1 * drums[i].hpPrev
          drums[i].xPrev = mix
          drums[i].hpPrev = h1
          let h2 = h1 - drums[i].xPrev2 + r2 * drums[i].hp2Prev
          drums[i].xPrev2 = h1
          drums[i].hp2Prev = h2
          drums[i].lp += (kd == 23 ? 0.30 : 0.55) * (h2 - drums[i].lp)
          let rate = max(4, 65 - 58 * ringAmt) / D
          var env = expf(-t * rate)
          if kd == 22 { env = 0.7 * env + 0.3 * expf(-t * rate * 0.35) }
          let gain: Float = kd == 21 ? 1.5 : (kd == 22 ? 0.95 : 2.0)
          s = drums[i].lp * env * gain + noise * snap * 0.3 * expf(-t * 900)
          if kd == 23 { s = floorf(s * 32 + 0.5) / 32 } // lo-fi grit
          alive = t <= min(2.5, 7 / rate)
        case 24: // 606 style hat: a swarm of six square waves, a resonant peak (tone moves it 4-7 kHz), distortion (metal = crunch), a quick burst, then a high-pass at 3.4 kHz (scratchpad hat606.py)
          let crunch = drums[i].body
          let ringAmt = drums[i].rattle
          let mul: Float = f
          var sq: Float = 0
          sq += sinf(2 * Float.pi * 328.5 * mul * t) >= 0 ? 1 : -1
          sq += sinf(2 * Float.pi * 487.0 * mul * t) >= 0 ? 1 : -1
          sq += sinf(2 * Float.pi * 591.4 * mul * t) >= 0 ? 1 : -1
          sq += sinf(2 * Float.pi * 836.3 * mul * t) >= 0 ? 1 : -1
          sq += sinf(2 * Float.pi * 864.0 * mul * t) >= 0 ? 1 : -1
          sq += sinf(2 * Float.pi * 1280.0 * mul * t) >= 0 ? 1 : -1
          sq /= 6
          // resonant band-pass (state-variable filter) added to the swarm
          let fc: Float = 4000 + 3000 * tone
          let g = tanf(Float.pi * min(fc, 0.45 * sr) / sr)
          let kq: Float = 1 / 3.5
          let a1 = 1 / (1 + g * (g + kq))
          let a2 = g * a1
          let a3 = g * a2
          let v3 = sq - drums[i].s2
          let v1 = a1 * drums[i].s1 + a2 * v3
          let v2 = drums[i].s2 + a2 * drums[i].s1 + a3 * v3
          drums[i].s1 = 2 * v1 - drums[i].s1
          drums[i].s2 = 2 * v2 - drums[i].s2
          let x = sq * 0.35 + v1 * 1.6
          // high-pass at 400 Hz, gentle roll-off above 10 kHz
          let r1 = expf(-2 * Float.pi * 400 / sr)
          let h1 = x - drums[i].xPrev + r1 * drums[i].hpPrev
          drums[i].xPrev = x
          drums[i].hpPrev = h1
          drums[i].lp += (1 - expf(-2 * Float.pi * 10000 / sr)) * (h1 - drums[i].lp)
          let drive: Float = 1 + 6 * crunch
          let y = tanhf(drums[i].lp * drive) / tanhf(drive)
          let rate = max(8, 70 - 62 * ringAmt) / D
          let z = y * expf(-t * rate)
          let r2 = expf(-2 * Float.pi * 3400 / sr)
          let h2 = z - drums[i].xPrev2 + r2 * drums[i].hp2Prev
          drums[i].xPrev2 = z
          drums[i].hp2Prev = h2
          s = h2 * 0.30 + noise * snap * 0.12 * expf(-t * 900)
          alive = t <= min(2.5, 7 / rate)
        case 2: // rim click: two short tones and a click

          let tones = (sinf(2 * Float.pi * 1700 * f * t) * 0.5 + sinf(2 * Float.pi * 480 * f * t) * 0.5) * expf(-t * 420 / D)
          s = tones * 0.9 + noise * snap * 0.6 * expf(-t * 1500)
          alive = t <= 0.05 * D + 0.02
        case 3: // clap: three quick noise bursts and a tail
          let r = 0.90 - 0.15 * tone
          let hp = noise - drums[i].xPrev + r * drums[i].hpPrev
          drums[i].xPrev = noise
          drums[i].hpPrev = hp
          let a = 0.08 + 0.30 * tone
          drums[i].lp += a * (hp - drums[i].lp)
          drums[i].lp2 += a * (drums[i].lp - drums[i].lp2)
          var burst: Float = 0
          if t >= 0 { burst += expf(-t * 300) }
          if t >= 0.0105 { burst += expf(-(t - 0.0105) * 300) }
          if t >= 0.0215 { burst += expf(-(t - 0.0215) * 300) }
          let tail: Float = t > 0.03 ? 0.55 * expf(-(t - 0.03) * 35 / D) : 0
          s = drums[i].lp2 * min(1.3, burst + tail) * (0.6 + snap) * 5.2
          alive = t <= 0.4 * D + 0.1
        case 4, 5: // closed and open hat: high-passed noise
          let r = 0.92 - 0.2 * tone
          let hp = noise - drums[i].xPrev + r * drums[i].hpPrev
          drums[i].xPrev = noise
          drums[i].hpPrev = hp
          let hp2 = hp - drums[i].xPrev2 + r * drums[i].hp2Prev
          drums[i].xPrev2 = hp
          drums[i].hp2Prev = hp2
          drums[i].lp += 0.6 * (hp2 - drums[i].lp)
          let rate: Float = drums[i].kind == 4 ? 70 : 11
          s = drums[i].lp * 0.92 * expf(-t * rate / D)
          alive = t <= (drums[i].kind == 4 ? 0.15 : 0.8) * D + 0.05
        case 6: // shaker: soft band-passed noise with a gentle attack
          let r = 0.80 - 0.25 * tone
          let hp = noise - drums[i].xPrev + r * drums[i].hpPrev
          drums[i].xPrev = noise
          drums[i].hpPrev = hp
          let a = 0.18 + 0.35 * tone
          drums[i].lp += a * (hp - drums[i].lp)
          drums[i].lp2 += a * (drums[i].lp - drums[i].lp2)
          let attack = max(0.002, 0.03 - 0.025 * snap)
          let env = (1 - expf(-t / attack)) * expf(-t * 30 / D)
          s = drums[i].lp2 * env * 5.45
          alive = t <= 0.25 * D + 0.05
        case 9: // tambourine: band-limited noise plus ringing jingle partials
          let r = 0.70 - 0.25 * tone
          let hp = noise - drums[i].xPrev + r * drums[i].hpPrev
          drums[i].xPrev = noise
          drums[i].hpPrev = hp
          let a = 0.22 + 0.45 * tone
          drums[i].lp += a * (hp - drums[i].lp)
          var jingle: Float = 0
          jingle += sinf(2 * Float.pi * 3900 * f * t + 3900) * 0.6
          jingle += sinf(2 * Float.pi * 4700 * f * t + 4700) * 1.0
          jingle += sinf(2 * Float.pi * 6100 * f * t + 6100) * 0.8
          jingle += sinf(2 * Float.pi * 7900 * f * t + 7900) * 0.6
          jingle += sinf(2 * Float.pi * 9300 * f * t + 9300) * 0.4
          let attack = max(0.002, 0.012 - 0.01 * snap)
          let env = 1 - expf(-t / attack)
          s = (drums[i].lp * 1.58 * expf(-t * 26 / D) + jingle * 0.158 * expf(-t * 14 / D)) * env
          alive = t <= 0.45 * D + 0.05
        case 14: // tube shaker: the round swish with more body, a low band added (scratchpad shaker2_check.py)
          let fLo = 380 * f
          let fHi = (1300 + 2400 * tone) * f
          let fBody = 900 * f
          let r = expf(-2 * Float.pi * fLo / sr)
          let a = 1 - expf(-2 * Float.pi * fHi / sr)
          let ab = 1 - expf(-2 * Float.pi * fBody / sr)
          let attack = max(0.006, 0.026 - 0.016 * snap)
          drums[i].xPrev2 += 0.02 * (voiceNoise(i) - drums[i].xPrev2)
          let grain = max(0.2, 0.72 + 0.7 * drums[i].xPrev2)
          let hp = noise - drums[i].xPrev + r * drums[i].hpPrev
          drums[i].xPrev = noise
          drums[i].hpPrev = hp
          drums[i].lp += a * (hp - drums[i].lp)
          drums[i].lp2 += a * (drums[i].lp - drums[i].lp2)
          drums[i].hp2Prev += a * (drums[i].lp2 - drums[i].hp2Prev)
          drums[i].s1 += ab * (hp - drums[i].s1)
          drums[i].s2 += ab * (drums[i].s1 - drums[i].s2)
          let env = (1 - expf(-t / attack)) * (0.65 * expf(-t * 15 / D) + 0.35 * expf(-t * 6 / D))
          s = (drums[i].hp2Prev + 0.9 * drums[i].s2) * env * grain * 3.0
          alive = t <= 0.8 * D + 0.1
        case 15: // seed shaker (maraca): a soft pre-stroke, then the main stroke 32 ms later, grainy and mid-bright
          let fLo = 900 * f
          let fHi = (1700 + 2400 * tone) * f
          let r = expf(-2 * Float.pi * fLo / sr)
          let a = 1 - expf(-2 * Float.pi * fHi / sr)
          let attack = max(0.003, 0.012 - 0.008 * snap)
          drums[i].xPrev2 += 0.05 * (voiceNoise(i) - drums[i].xPrev2)
          let grain = min(1.4, 0.6 + 0.9 * fabsf(drums[i].xPrev2) * 3)
          let hp = noise - drums[i].xPrev + r * drums[i].hpPrev
          drums[i].xPrev = noise
          drums[i].hpPrev = hp
          drums[i].lp += a * (hp - drums[i].lp)
          drums[i].lp2 += a * (drums[i].lp - drums[i].lp2)
          drums[i].hp2Prev += a * (drums[i].lp2 - drums[i].hp2Prev)
          let e1 = (1 - expf(-t / attack)) * expf(-t * 28 / D) * 0.45
          let t2 = t - 0.032
          let e2: Float = t2 > 0 ? (1 - expf(-t2 / attack)) * expf(-t2 * 13 / D) : 0
          s = drums[i].hp2Prev * (e1 + e2) * grain * 2.5
          alive = t <= 0.5 * D + 0.1
        case 16: // small egg shaker: short, light and soft, hardly any tail (scratchpad shaker2_check.py)
          let fLo = 1300 * f
          let fHi = (1900 + 2300 * tone) * f
          let r = expf(-2 * Float.pi * fLo / sr)
          let a = 1 - expf(-2 * Float.pi * fHi / sr)
          let attack = max(0.0025, 0.009 - 0.006 * snap)
          drums[i].xPrev2 += 0.06 * (voiceNoise(i) - drums[i].xPrev2)
          let grain = min(1.3, 0.7 + 1.6 * fabsf(drums[i].xPrev2))
          let hp = noise - drums[i].xPrev + r * drums[i].hpPrev
          drums[i].xPrev = noise
          drums[i].hpPrev = hp
          drums[i].lp += a * (hp - drums[i].lp)
          drums[i].lp2 += a * (drums[i].lp - drums[i].lp2)
          drums[i].hp2Prev += a * (drums[i].lp2 - drums[i].hp2Prev)
          let env = (1 - expf(-t / attack)) * (0.8 * expf(-t * 40 / D) + 0.2 * expf(-t * 14 / D))
          s = drums[i].hp2Prev * env * grain * 4.0
          alive = t <= 0.3 * D + 0.08
        case 13: // jingle tambourine: six ringing jingles that rattle, three quick re-strikes and a soft skin thump (scratchpad jingle.py)
          let jscale = (0.75 + 0.5 * tone) * f
          var ex: Float = 0
          if t >= 0 { ex += expf(-t * 70) }
          if t >= 0.017 { ex += 0.7 * expf(-(t - 0.017) * 70) }
          if t >= 0.038 { ex += 0.45 * expf(-(t - 0.038) * 70) }
          ex += 0.55 * expf(-t * 9 / D) * (1 - expf(-t / 0.004))
          var jg: Float = 0
          jg += sinf(2 * Float.pi * 3150 * jscale * t + 3150) * 0.8 * (0.65 + 0.35 * fabsf(sinf(2 * Float.pi * 11.5 * t + 0.0))) * expf(-t * 6.0 / D)
          jg += sinf(2 * Float.pi * 4020 * jscale * t + 4020) * 1.0 * (0.65 + 0.35 * fabsf(sinf(2 * Float.pi * 14.5 * t + 1.3))) * expf(-t * 7.2 / D)
          jg += sinf(2 * Float.pi * 4870 * jscale * t + 4870) * 0.9 * (0.65 + 0.35 * fabsf(sinf(2 * Float.pi * 9.5 * t + 2.6))) * expf(-t * 8.4 / D)
          jg += sinf(2 * Float.pi * 5930 * jscale * t + 5930) * 0.7 * (0.65 + 0.35 * fabsf(sinf(2 * Float.pi * 16.5 * t + 3.9))) * expf(-t * 9.6 / D)
          jg += sinf(2 * Float.pi * 7140 * jscale * t + 7140) * 0.55 * (0.65 + 0.35 * fabsf(sinf(2 * Float.pi * 13.5 * t + 5.2))) * expf(-t * 10.8 / D)
          jg += sinf(2 * Float.pi * 8600 * jscale * t + 8600) * 0.4 * (0.65 + 0.35 * fabsf(sinf(2 * Float.pi * 18.5 * t + 6.5))) * expf(-t * 12.0 / D)
          let jing = jg * ex * 0.12 * (0.5 + tone)
          let thump = sinf(2 * Float.pi * (150 + 70 * expf(-t * 60)) * f * t) * expf(-t * 38) * 0.40 * (0.4 + snap)
          drums[i].lp += 0.30 * (noise - drums[i].lp)
          drums[i].lp2 += 0.06 * (drums[i].lp - drums[i].lp2)
          let nz = (drums[i].lp - drums[i].lp2) * 0.9 * expf(-t * 22 / D)
          s = (jing + thump + nz) * 0.46
          alive = t <= 0.4 * D + 0.05
        case 7, 10, 11, 12: // toms: a quick pitch drop, membrane overtones, a bright stick attack and a little shell noise (scratchpad tom3.py)
          var b: Float = 105
          var drop: Float = 0.55
          var rate: Float = 32
          var dec: Float = 7.0
          if drums[i].kind == 10 { b = 82; rate = 30; dec = 6.2 }
          if drums[i].kind == 11 { b = 118; rate = 32; dec = 7.5 }
          if drums[i].kind == 12 { b = 168; rate = 34; dec = 9.0 }
          // Phase in closed form (the integral of the falling pitch), NOT wrapped: the overtones are multiples
          // of it, and wrapping it once per cycle would put a click into them every cycle (a buzz).
          let ph = b * f * (t + drop * (1 - expf(-t * rate)) / rate)
          let over = 0.35 + 1.3 * tone // tone brings the overtones up
          var body = sinf(2 * Float.pi * ph) * expf(-t * dec / D)
          body += sinf(2 * Float.pi * 1.59 * ph) * 0.55 * over * expf(-t * dec * 1.7 / D)
          body += sinf(2 * Float.pi * 2.14 * ph) * 0.32 * over * expf(-t * dec * 2.2 / D)
          body += sinf(2 * Float.pi * 2.65 * ph) * 0.18 * over * expf(-t * dec * 2.8 / D)
          body += sinf(2 * Float.pi * 2.92 * ph) * 0.10 * over * expf(-t * dec * 3.4 / D)
          // Stick attack: lightly filtered noise (bright), snap sets its level.
          drums[i].lp += 0.8 * (noise - drums[i].lp)
          let stick = drums[i].lp * snap * 0.5 * expf(-t * 170)
          // Shell noise: a band of noise that rings a little with the head; tone brings it up.
          drums[i].lp2 += 0.35 * (noise - drums[i].lp2)
          drums[i].hpPrev += 0.08 * (drums[i].lp2 - drums[i].hpPrev)
          let shell = (drums[i].lp2 - drums[i].hpPrev) * 0.4 * (0.5 + tone) * expf(-t * 28 / D)
          s = (body * 0.55 + stick + shell) * 0.91
          alive = t <= 0.9 * D + 0.05
        case 17: // a recorded sound from a sample pack: played from its buffer at the tuned speed, with a shorter ring if decay is turned down
          if let sp = drums[i].sp {
            let pos = drums[i].spos
            let ip = max(0, safeInt(pos))
            if ip + 1 >= drums[i].sn {
              alive = false
            } else {
              let fr = pos - Float(ip)
              s = sp[ip] * (1 - fr) + sp[ip + 1] * fr
              drums[i].spos = pos + f
              if D < 1 { s *= expf(-t / (0.4 * D)) }
            }
          } else {
            alive = false
          }
        default: // wood block
          s = sinf(2 * Float.pi * 820 * f * t) * expf(-t * 45 / D) * 0.7
          alive = t <= 0.25 * D + 0.02
        }
        if !alive { drums[i].active = false }
        if drums[i].choking {
          // A newer hat cuts this one off quickly, as on a drum machine.
          drums[i].chokeGain *= expf(-dt * 500)
          if drums[i].chokeGain < 0.003 { drums[i].active = false }
        }
        drums[i].t += dt
        drumSum += s * drums[i].velocity * 0.45 * drums[i].level * drums[i].chokeGain
      }
      drumSum *= expCurrent[9] // the drums' level (CC 7 on the drum channel)

      let dv3 = drumSum - drumIc2
      let dv1 = fcA1[3] * drumIc1 + fcA2[3] * dv3
      let dv2 = drumIc2 + fcA2[3] * drumIc1 + fcA3[3] * dv3
      drumIc1 = 2 * dv1 - drumIc1
      drumIc2 = 2 * dv2 - drumIc2
      let drumFiltered: Float = fcMode[3] == 3 ? dv1 * fcK[3] : (fcMode[3] == 2 ? drumSum - fcK[3] * dv1 - dv2 : dv2)

      if bassOn, bassChannel >= 0, bassChannel < 16 {
        var bassSample = bass.nextSample() * 0.85 * expCurrent[bassChannel]
        if fcMode[0] != 0 {
          let bv3 = bassSample - bassIc2
          let bv1 = fcA1[0] * bassIc1 + fcA2[0] * bv3
          let bv2 = bassIc2 + fcA2[0] * bassIc1 + fcA3[0] * bv3
          bassIc1 = 2 * bv1 - bassIc1
          bassIc2 = 2 * bv2 - bassIc2
          bassSample = fcMode[0] == 3 ? bv1 * fcK[0] : (fcMode[0] == 2 ? bassSample - fcK[0] * bv1 - bv2 : bv2)
        } else {
          bassIc1 = 0
          bassIc2 = 0
        }
        partBass += bassSample
      }

      // The built-in test sound switch silences the instruments, but NOT the
      // transition noise: you want that even when another app makes the music.
      if !on {
        partBass = 0
        partPad = 0
        partDancer = 0
        partKeys = 0
      }
      // A slow flange on the chord pad: a short modulated delay with feedback.
      if flMix > 0.001 {
        flangePhase += flRate * dt
        if flangePhase >= 1 { flangePhase -= 1 }
        let delaySamples = (0.5 + 5.5 * flDepth * (0.5 + 0.5 * sinf(2 * Float.pi * flangePhase))) * 0.001 * sr
        var readPos = Float(flangeIdx) - delaySamples
        if readPos < 0 { readPos += 4096 }
        let i0 = safeInt(readPos) & 4095
        let frac = readPos - Float(safeInt(readPos))
        let i1 = (i0 + 1) & 4095
        let wet = flangeBuf[i0] * (1 - frac) + flangeBuf[i1] * frac
        flangeBuf[flangeIdx] = partPad + flFeedback * wet
        flangeIdx = (flangeIdx + 1) & 4095
        partPad = (partPad + flMix * wet) / (1 + flMix * 0.5)
      } else {
        flangeBuf[flangeIdx] = 0
        flangeIdx = (flangeIdx + 1) & 4095
      }
      let partDrums: Float = on ? drumFiltered : 0
      var noiseOut: Float = 0
      for i in 0..<noiseVoiceCount where noiseVoices[i].active {
        noiseOut += renderNoise(i, dt: dt, sr: sr)
      }
      // The parts go through the effects (stereo out); the transition noise stays dry and centred.
      var left: Float = 0
      var right: Float = 0
      let loopL: Float = haveLoops ? loops.left[frame] : 0
      let loopR: Float = haveLoops ? loops.right[frame] : 0
      fx.process(partBass, partPad, partDancer, partDrums, keys: partKeys, loopL: loopL, loopR: loopR, left: &left, right: &right)
      // The output mode: mono sums both sides (3 dB down, so the level stays about the same) and puts the result
      // on both sides, or on the left only, or on the right only. Then a gentle soft clip so stacked voices
      // can't blast.
      var mixL = left + noiseOut
      var mixR = right + noiseOut
      let mode = outputMode
      if mode != 0 {
        let mono = (mixL + mixR) * 0.7071
        mixL = mode == 3 ? 0 : mono
        mixR = mode == 2 ? 0 : mono
      }
      left = tanhf(mixL)
      right = tanhf(mixR)

      var channelIndex = 0
      for buffer in abl {
        // iOS can hand over a buffer with no memory behind it (or one shorter than asked for); skip it rather than
        // crash the app on the audio thread.
        if let raw = buffer.mData, frame < Int(buffer.mDataByteSize) / MemoryLayout<Float>.size {
          raw.assumingMemoryBound(to: Float.self)[frame] = channelIndex == 1 ? right : left
        }
        channelIndex += 1
      }
    }
  }
}
