import Foundation
import CoreMIDI
import AVFoundation

// MARK: - Config (decoded from the JSON string the JS side sends)

struct MidiBedDrumConfig: Decodable {
  var enabled: Bool
  var role: String          // "kick", "snare" or "other" (which drums a breakdown silences)
  var note: Int
  var channel: Int
  var steps: Int
  var hits: Int
  var rotation: Int
  var mask: Int             // a library rhythm: bit n set = step n plays
  var useMask: Bool         // true: the mask replaces the Euclidean spread
  var velocity: Int
  var probability: Double   // 0...1 chance each scheduled hit actually plays
  var humanize: Double      // 0...1 random velocity wobble
  var ghostHits: Int        // a second, quiet Euclidean layer on the free steps (0 = none)
  var ghostRotation: Int
  var ghostVelocity: Int
  var ghostChance: Double?  // 0...1 chance a ghost note plays (missing = always)
  var ghostMask: Int?       // steps edited as ghosts one by one: bit n set = step n is a ghost (on top of the Euclidean ghosts)
  var accentEvery: Int      // every Nth hit of the main pattern is louder (0 = off)
  var accentBoost: Double   // 0...1 extra velocity for accents
  var accentOffset: Int     // the hit the accents start on (0 = the first)
  var keepFirst: Bool       // the pattern's first hit ignores the chance
  var looseMs: Double       // each hit up to this many ms late, at random
  var stepText: String?     // steps edited one by one with open hits ('o') or ratchets ('2' '3' '4'); one character per step
  var openNote: Int?        // the note an open step plays
  var ratchetShape: Int?    // 0 rising, 1 even, 2 fading
}

/// An orchestrated stop: where it lands and how it sounds.
struct MidiBedEndRequest: Decodable {
  var style: Int            // 1 end of this bar, 2 end of the progression, 3 end of the scene
  var fadeBars: Int         // 0 = cut on the bar line (notes and reverb ring out), 1 or 2 = fade over the last bars
  var finalHit: Bool        // a kick on the last downbeat
  var noise: Bool           // a transition noise on the last downbeat
  var holdBeats: Double?    // the bass, pad and keys keep the last chord ringing this many beats after the last bar line
  var noiseShape: Int
  var noiseLevel: Double
  var sample: Int?          // the ending sound is a swell from a sound-pack group
}

/// A lane's breathing (reference: src/lanebreath.ts): mode 0 steady, 1 its own play/rest cycle, 2 only while the
/// drums play, 3 only while the drums are out.
struct MidiBedLaneBreathe: Decodable {
  var mode: Int
  var onBars: Int
  var offBars: Int
  var chance: Double        // percent
}

/// One lane of the loop player: which file, how many bars it spans, its level and balance, and whether it plays.
struct MidiBedLaneConfig: Decodable {
  var path: String
  var bars: Int
  var repeats: Int          // a loop shorter than a bar plays this many times in it
  var level: Double
  var pan: Double
  var on: Bool
  var follow: Bool?         // the pitch follows the tempo (default true)
  var semis: Int?           // pitch shift in whole semitones (default 0)
  var ambience: Bool?       // the ambience lane: natural speed, never restarts, slow fades
  var seconds: Double?      // the file's own length (ambience lane)
  var breathe: MidiBedLaneBreathe?
  var pool: [MidiBedPoolChoice]?  // a pool of two or more loops: played in turn (the fields above describe the first)
  var poolMode: Int?        // 0 in order, 1 shuffled with no repeats until all have played
  var poolEvery: Int?       // also change loop every this many bars (0 = only when a scene starts)
  var nudge: Double?        // timing nudge in milliseconds (positive = later); measured offset plus the lane's own
}

/// One loop of a lane's pool, described the way the lane would play it.
struct MidiBedPoolChoice: Decodable {
  var path: String
  var bars: Int
  var repeats: Int
  var level: Double
  var seconds: Double?
  var nudge: Double?
}

/// Patterns that change by themselves (kick excluded).
struct MidiBedEvolveConfig: Decodable {
  var everyBars: Int        // 0 = off
  var chance: Double        // 0...1 per drum per interval
  var returnAfter: Int      // changes before a drum goes back to its own pattern
}

/// The bass playing notes locked to the kick instead of holding them (reference: src/bassrhythm.ts).
struct MidiBedBassRhythm: Decodable {
  var mode: Int             // 0 a held drone, 1 on the kick, 2 between the kicks
  var lengthPct: Double     // percent of the distance to the next kick hit
  var notes: Int            // 0 root only, 1 all the bass notes, 2 root with the octave on every other note
  var skip: Int             // mode 1: 0 every kick, 1 every other kick
  var colorChance: Double?  // 0...1: a note after the first of each bar is a colour note instead of the root
  var colorNotes: [[Int]]?  // the colour notes allowed, per chord (parallel to `chords`)
  var altColorNotes: [[Int]]? // the same for `altChords`
}

struct MidiBedDroneConfig: Decodable {
  var enabled: Bool
  var channel: Int
  var chords: [[Int]]       // MIDI notes per chord; one entry = a steady drone
  var altChords: [[Int]]    // the same bass the other way round (follow <-> steady), for breathing
  var velocity: Int
  var retriggerBars: Int    // 0 = hold until stopped
  var rhythm: MidiBedBassRhythm?
}

struct MidiBedWandererConfig: Decodable {
  var enabled: Bool
  var cc: Int
  var channel: Int
  var min: Int
  var max: Int
  var cycleBars: Double     // bars for one full cycle; also how fast free wandering crosses the range
  var looseness: Double     // 0 = a clean cycle ... 1 = free wandering
  var phase: Double         // 0...1, where in its cycle it starts
  var smoothBeats: Double   // beats of easing
  var opposes: Int          // -1 = none, else the index of the filter this one moves against
  var opposeAmount: Double  // 0...1
}

struct MidiBedPadConfig: Decodable {
  var enabled: Bool
  var channel: Int
  var velocity: Int
  var humanize: Double      // 0...1 random velocity wobble
  var strumMs: Double       // spread between chord-tone onsets, ascending
  var chords: [[Int]]       // MIDI notes per chord (one entry = a steady chord), computed on the JS side
  var altChords: [[Int]]    // what the pad flips to (a steady fifths drone), for breathing
}

/// The chord loop's timing. What each layer plays comes from its own `chords`
/// list, indexed by the chord the loop is on (modulo that list's length).
struct MidiBedHarmonyConfig: Decodable {
  var barsPerChord: Int
  var count: Int
}

/// Fades when a layer is switched on or off (and when Play is pressed).
/// Drone and pad fade by sending a volume-type CC on their channel; drums fade
/// by scaling note velocity, which works with any velocity-sensitive sound.
struct MidiBedFadeConfig: Decodable {
  var cc: Int               // 0 = no CC fade (notes just start/stop); usually 11 or 7
  var droneIn: Double       // seconds
  var droneOut: Double
  var padIn: Double
  var padOut: Double
  var drumIn: Double
  var drumOut: Double
  var drumsHard: Bool       // the drums start at full volume at Play and when a scene brings a drum in
}

/// A loop-playing app (like DrumJam's loops): not notes, just "choose this loop,
/// start, stop". Selection is Bank Select + Program Change; start and stop are
/// control changes (use the same number for both if the app has a play toggle).
struct MidiBedLoopsConfig: Decodable {
  var enabled: Bool
  var channel: Int
  var program: Int
  var bankMSB: Int          // negative = do not send
  var bankLSB: Int
  var startCC: Int          // 0 = none
  var stopCC: Int           // 0 = use startCC
  var ownPort: Bool         // send the loop choice, start/stop and the clock out a second source, "MidiBed Loops"
}

/// "Breathing": a layer stays in its normal state for baseBars, then (with
/// probability chance, percent) flips to its alternate for altBars, and so on,
/// counted in bars from the start of the scene. baseBars 0 = off.
struct MidiBedMotionRule: Decodable {
  var baseBars: Int
  var altBars: Int
  var chance: Double
  var kind: Int             // 0 = the layer's other version (follow/steady, or steady fifths), 1 = drop out completely
}

struct MidiBedBreakdown: Decodable {
  var baseBars: Int         // bars of normal drums; 0 = off
  var breakBars: Int
  var chance: Double
  var style: Int            // 0 all drums out, 1 kick and snare out, 2 everything but the kick out
  var introBars: Int        // bars at the start of the scene with the drums out; they come in on a bar line after this many
}

struct MidiBedMotionConfig: Decodable {
  var bass: MidiBedMotionRule
  var pad: MidiBedMotionRule
  var drums: MidiBedBreakdown
}

/// A transition sound: shape 0 Wave, 1 Wind, 2 Thunder, 3 Boom, 4 Crash; colour 0 white,
/// 1 pink, 2 brown. Wave and Wind are LEAD-INS (they rise into the bar line over
/// `beats`); the others play ON the bar line.
struct MidiBedTransitionSlot: Decodable {
  var on: Bool
  var shape: Int
  var color: Int
  var beats: Double
  var level: Double         // 0...1
  var sample: Int?          // a swell from a sound-pack group (its number in the engine's list) instead of noise
}

/// A sound that comes round now and then inside a scene (every N bars, or at the end of each
/// chord loop), with a chance, and optionally varying its shape and colour.
struct MidiBedRecurring: Decodable {
  var on: Bool
  var when: Int             // 0 every `everyBars` bars, 1 end of each chord loop
  var everyBars: Int
  var chance: Double        // percent
  var vary: Int             // 0 the same shape each time, 1 random from shapeMask, 2 shapeMask in turn
  var shape: Int
  var shapeMask: Int        // bit 0 = Wave ... bit 4 = Crash
  var colorMode: Int        // 0 the chosen colour, 1 a random colour each time
  var color: Int
  var beats: Double
  var level: Double         // 0...1
  var sample: Int?          // a swell from a sound-pack group instead of noise
}

struct MidiBedTransitionConfig: Decodable {
  var swellOnBar: Bool?     // a sound-pack swell starts on the bar line instead of peaking on it
  var minLeadBeats: Double  // a lead-in needs at least this long before the bar line, else its "downer" plays on the bar
  var entrance: MidiBedTransitionSlot   // when a scene starts
  var drumBreak: MidiBedTransitionSlot  // as the drums drop out in a breakdown
  var drumReturn: MidiBedTransitionSlot // as the drums come back from a breakdown
  var recurring: MidiBedRecurring
}

/// Auto-advance: after `bars` bars (0 = never) the scene moves on by itself. mode 1 next scene,
/// 2 a chosen scene (`target`), 3 a random other scene.
struct MidiBedAdvance: Decodable {
  var mode: Int          // 0 stay, 1 next, 2 chosen, 3 random, 4 end the piece
  var bars: Int
  var target: Int
  var ending: MidiBedEndRequest?   // mode 4: the ending to play when the bars are up
}

/// MidiDancer: a pool of phrases built on the JS side (src/dancer.ts). A phrase is `span` complete
/// bars and events [step in 16ths from the bar line it starts on, length in steps, note, velocity].
/// The engine plays one (a call), then stays quiet for span x spaceMult bars (the response space).
struct MidiBedDancerPhrase: Decodable {
  var span: Int
  var events: [[Int]]
}

struct MidiBedDancerConfig: Decodable {
  var enabled: Bool
  var channel: Int
  var mode: Int             // 0 call and response, 1 solo (plays by itself)
  var spaceMult: Int
  var restBars: Int         // solo: whole bars of rest between phrases
  var carryOn: Bool         // solo: carry on through a scene change
  var legato: Int           // 0...100: how much consecutive notes are joined
  var vibratoCents: Double  // 0 = off
  var vibratoHz: Double
  var vibratoDelay: Double  // seconds after a note starts
  var vibratoMode: Int      // 0 pitch bend, 1 mod wheel (CC 1)
  var bendRange: Int        // semitones the receiving sound bends for a full pitch bend
  var bendChance: Double    // 0...1: share of notes that get a scoop and/or a fall
  var scoopCents: Double    // start this far below and slide up (0 = none)
  var scoopSec: Double
  var fallCents: Double     // drop this far over the end of a phrase's last note (0 = none)
  var fallSec: Double
  var dipCents: Double      // sag on occasional long notes (0 = none)
  var dipChance: Double     // 0...1 of the long notes
  var dipSec: Double        // each way
  var pick: Int             // 0 in turn, 1 at random, 2 the same one every time, 3 back and forth
  var breath: Double? = nil   // 0...1: how much the breath swells and dies away (PlayerBreath)
  var breathCC: Int? = nil    // the control change it is sent as
  var phrases: [MidiBedDancerPhrase]
}

/// One drum a fill can use: its note and channel, a role (0 snare, 1 high tom, 2 mid tom, 3 low tom) and base velocity.
struct MidiBedFillVoice: Decodable {
  var note: Int
  var channel: Int
  var role: Int
  var velocity: Int
}

/// Drum fills (the reference is src/fill.ts): when to play one, how full, and which drums take part.
struct MidiBedFillConfig: Decodable {
  var enabled: Bool
  var everyBars: Int        // 0 = not on a count
  var beforeScene: Bool
  var afterBreakdown: Bool
  var density: Double       // 0...1
  var chance: Double        // 0...1
  var maxBeats: Int         // 1 or 2
  var palette: [MidiBedFillVoice]
}

/// Keys: a rhythmic electric piano comping the chords of the harmony loop (reference: src/keys.ts). The pattern
/// fields mirror a drum's so it is played the same way: a library mask or the Euclidean spread, ghost notes, accents.
/// MidiWeave: two looping, slowly changing melodic lines (see src/weave.ts for the rules, which weaveMutate mirrors).
struct MidiBedWeaveLine: Decodable {
  var on: Bool
  var channel: Int          // the MIDI channel this line plays on (the Keys', the FM voice's or another app's)
  var sound: Int?           // 0 the Keys' piano, 1 the FM voice, 2 another app
  var level: Int?           // 0...100: this line's own volume (100 = unchanged)
  var steps: Int
  var mask: Int             // bit n set = step n plays (rotation already applied)
  var degrees: [Int]        // a scale degree (or chord tone) for every step
  var velocity: Int
  var lengthPct: Double     // percent of the gap to the next note
  var octave: Int
  var spread: Int           // the melody ranges over this many degrees
  var lock: Int             // 100 = never drifts on its own
  var changeEvery: Int      // one small change every this many loops (0 = off)
  var changeChance: Int     // percent
  var returnAfter: Int      // changes before the line goes home (0 = never)
}

struct MidiBedWeaveConfig: Decodable {
  var enabled: Bool
  var channel: Int
  var pitch: Int            // 0 scale only, 1 follow the chords
  var base: Int             // the home note
  var intervals: [Int]      // the scale's notes within an octave
  var chords: [[Int]]       // one per chord of the harmony loop (follow the chords)
  var lines: [MidiBedWeaveLine]
}

struct MidiBedKeysConfig: Decodable {
  var enabled: Bool
  var channel: Int
  var steps: Int
  var hits: Int
  var mask: Int
  var useMask: Bool
  var rotation: Int
  var velocity: Int
  var probability: Double
  var humanize: Double
  var ghostHits: Int
  var ghostRotation: Int
  var ghostVelocity: Int
  var accentEvery: Int
  var accentBoost: Double
  var accentOffset: Int
  var keepFirst: Bool
  var looseMs: Double
  var lengthPct: Double     // percent of the distance to the next hit that a chord rings
  var strumMs: Double       // between the notes of a chord, low to high
  var susChance: Double     // 0...1: a hit plays the sus 4 version of its chord
  var follow: Int           // 0 its own pattern, 1 on the kick's hits, 2 between the kick's hits, 3 on the snare's hits
  var followSkip: Int       // 1: every other hit of that drum (follow 1 and 3)
  var chords: [[Int]]       // MIDI notes per chord of the harmony loop
  var susChords: [[Int]]
}

/// Where one part's sound goes: out as MIDI to other apps, and/or into MidiBed's own built-in sound.
struct MidiBedPartOutput: Decodable {
  var midi: Bool
  var synth: Bool
}

struct MidiBedOutputsConfig: Decodable {
  var bass: MidiBedPartOutput
  var pad: MidiBedPartOutput
  var dancer: MidiBedPartOutput
  var drums: MidiBedPartOutput
  var loops: MidiBedPartOutput
  var keys: MidiBedPartOutput?
}

/// Which parts have their own MIDI source ("MidiBed Bass", "MidiBed Pad", "MidiBed Dancer", "MidiBed Drums").
/// A part without one goes out the main "MidiBed" source. Messages are routed by MIDI channel.
struct MidiBedPortsConfig: Decodable {
  var bass: Bool
  var pad: Bool
  var dancer: Bool
  var drums: Bool
  var keys: Bool?
}

struct MidiBedConfig: Decodable {
  var bpm: Double
  var swing: Double         // 0...1, delays every other 16th
  var midiOut: Bool
  var synthOut: Bool
  var clock: Bool           // send MIDI clock while playing
  var clockTransport: Bool  // ...and also MIDI Start at the beginning and Stop at the end
  var clockAlways: Bool     // keep sending the clock while stopped, so a follower stays locked
  var sceneIndex: Int       // which scene this configuration is
  var frozen: Bool          // stop the bed changing by itself (breathing, recurring sound, auto-advance)
  var filterHold: Bool      // hold the filter wanderers where they are
  var sceneChangeAt: Int    // when a queued scene change lands: 0 next bar, 1 end of the progression, 2 end of the scene
  var tightTiming: Bool?    // sample-accurate timing for the built-in sound (default true)
  var advance: MidiBedAdvance
  var drums: [MidiBedDrumConfig]
  var drone: MidiBedDroneConfig
  var harmony: MidiBedHarmonyConfig
  var dancer: MidiBedDancerConfig
  var keys: MidiBedKeysConfig?
  var weave: MidiBedWeaveConfig?
  var fill: MidiBedFillConfig
  var ports: MidiBedPortsConfig
  var outputs: MidiBedOutputsConfig
  var evolve: MidiBedEvolveConfig
  var lanes: [MidiBedLaneConfig]
  var motion: MidiBedMotionConfig
  var transitions: MidiBedTransitionConfig
  var pad: MidiBedPadConfig
  var loops: MidiBedLoopsConfig
  var fade: MidiBedFadeConfig
  var wanderers: [MidiBedWandererConfig]
}

// MARK: - Engine

/// Generates MIDI on its own clock and sends it out a CoreMIDI virtual source
/// (named "MidiBed", visible to AUM etc.) and/or into the built-in test synth.
///
/// Everything below `queue` is touched only on that serial queue, so no locks are
/// needed. JS never schedules musical timing: it only pushes parameter changes.
///
/// Time base: 96 ticks per quarter note, 24 ticks per 16th step, 4/4.
final class MidiBedEngine {
  private let ticksPerBeat = 96
  private let ticksPerStep = 24
  private let beatsPerBar = 4

  private let queue = DispatchQueue(label: "midibed.engine", qos: .userInteractive)
  private var timer: DispatchSourceTimer?

  private var client = MIDIClientRef()
  private var source = MIDIEndpointRef()
  /// Extra virtual sources, indexed by port number: 1 loops, 2 bass, 3 pad, 4 dancer, 5 drums (0 is `source`).
  private var portSources = [MIDIEndpointRef](repeating: MIDIEndpointRef(), count: 7)
  /// For each MIDI channel, which ports its messages go out (rebuilt whenever the settings change).
  private var channelPorts: [[Int]] = Array(repeating: [0], count: 16)
  /// For each MIDI channel: may its messages go out as MIDI, and may they play the built-in sound? (Per part, see
  /// MidiBedOutputsConfig; a channel nobody uses is open, and a channel shared by parts is open if any of them is.)
  private var channelMidi = [Bool](repeating: true, count: 16)
  private var channelSynth = [Bool](repeating: true, count: 16)
  let synth = MidiBedTestSynth()

  // Plugins (PluginRack.swift): one instrument for each part. Notes are routed by PART, not by MIDI channel, because
  // parts can share a channel. A part whose plugin is ready is silent in the built-in sound; until it is ready, and
  // if it fails, the built-in sound plays the part.
  private lazy var plugFeed = PluginFeed(synth: synth)
  lazy var rack = PluginRack(feed: plugFeed)
  private var plugReady = [Bool](repeating: false, count: PluginPart.count)
  /// Notes a plugin is holding (part << 8 | note), and notes parts have started in the built-in sound
  /// (part << 12 | channel << 8 | note), so each note is ended where it was started.
  private var plugSounding = Set<Int>()
  private var synthHeld = Set<Int>()
  /// The drum plugin's own notes: (channel << 8 | note MidiBed sends) to the note the plugin wants.
  private var plugDrumNotes: [Int: Int] = [:]
  private var waitingChannels: [UInt8] = []
  /// A journey switch is waiting for its bar line, and its plugins are being got ready.
  private var pluginsWaiting = false
  private var breathLeft: Int?
  /// Which plugins' filters the filter movement is moving (part << 8 | controller) and where it last put them, and
  /// which ones a filter preset has moved.
  private var presetFilters = Set<Int>()
  private var movedFilters: [Int: Double] = [:]
  private var inWanderers = false
  private var waitingDrumNotes: [Int: Int] = [:]
  /// Which parts will have a plugin once those are in place, and which of them a different one (nil: not known yet).
  private var pluginsSoon: (ready: Set<Int>, changed: Set<Int>)?

  /// Called on the main queue once per beat with (bar, beat), both 1-based.
  var onBeat: ((Int, Int) -> Void)?

  /// Called on the main queue when a breathing rule changes (or restarts with a scene).
  var onMotion: (([String: Any?]) -> Void)?

  /// Called on the main queue for each MIDI message from a controller (a pedal, a keyboard): note on,
  /// control change, program change. {kind: cc|note|pc, channel 0-15, number, value}.
  var onMidiIn: (([String: Any?]) -> Void)?
  /// Called on the main queue when a MIDI source (a pedal, a keyboard) appears or goes away: {state, name}.
  var onMidiDevice: (([String: Any?]) -> Void)?
  private var knownSources: [MIDIEndpointRef: String] = [:]
  private var devicesPrimed = false
  private let devicesLock = NSLock()
  private var inputPort = MIDIPortRef()
  private var inputDestination = MIDIEndpointRef()
  private var lastControlTime: [Int: Double] = [:]

  /// Called on the main queue when an orchestrated stop is set (bars left) and every bar line after,
  /// and once more (onEnded) when the engine has stopped by itself at the end.
  var onEnding: (([String: Any?]) -> Void)?
  var onEnded: (() -> Void)?

  /// Called on the main queue every bar line (how long is left in this scene) and when the engine
  /// moved to another scene by itself.
  var onScene: (([String: Any?]) -> Void)?

  // Control state (queue-only).
  private var config: MidiBedConfig?
  /// A scene switch waiting for the next bar line. While set, further settings
  /// edits update this instead, so the whole new scene lands together.
  private var pendingConfig: MidiBedConfig?
  /// The bar line (absolute tick) the waiting scene switch lands on.
  private var pendingLandTick = 0
  /// The pending switch was started by auto-advance (not by the player).
  private var pendingIsAuto = false
  /// Every scene as a full configuration, so the engine can move between them by itself.
  private var sceneConfigs: [MidiBedConfig] = []
  private var advanceBarsLeft = 0
  private var advanceTarget = -1
  private var advanceEntranceScheduled = false
  /// Tick where the pad's chord loop starts counting (0, or the bar a scene switched in).
  private var padStartTick = 0
  private var running = false
  /// The clock while stopped (see updateIdleClock): its own timer, and the time of its next pulse.
  private var idleTimer: DispatchSourceTimer?
  private var idleNextPulse: Double = 0
  private var tickIndex = 0
  private var nextTickTime: Double = 0
  private var lastWandererTime: Double = 0
  private var lastFadeTime: Double = 0

  private struct Pending {
    var time: Double
    var status: UInt8
    var d1: UInt8
    var d2: UInt8
    var port: Int = 0 // 1 = the loops app's own MIDI source (when the loops use their own port)
    var gain: Float = 1 // the built-in sound's volume for this one note (MidiWeave line level)
    var part: Int = -1 // the part that plays it (PluginPart), so it can find that part's plugin; -1 = no part
  }
  private var pending: [Pending] = []

  /// MIDI waiting to be sent: with tight timing every event is heard a short, fixed time after it is made (so the
  /// built-in sound can place it on an exact sample), and what goes out as MIDI is held for the same time so
  /// other apps stay in step with it.
  private struct DelayedMIDI {
    var time: Double
    var seq: Int
    var status: UInt8
    var d1: UInt8
    var d2: UInt8
    var ports: [Int]
  }
  private var delayedMIDI: [DelayedMIDI] = []
  private var midiSeq = 0
  /// The lead in use (see `emit`). While playing it never gets shorter, so nothing made later can overtake what was made
  /// before it (a note's end going out ahead of its start), and it only grows if iOS moves to clearly bigger buffers.
  private var leadNow: Double = 0.08
  private func currentLead() -> Double {
    let wanted = synth.scheduleLead
    if wanted > leadNow * 1.25 { leadNow = wanted }
    return leadNow
  }
  private var lastClockSync: Double = 0
  /// While a tick is being made, that tick's own time: anything sent straight from it (a bass note started on a bar
  /// line, say) lands on the tick, exactly like the notes queued with a time.
  private var eventTime: Double? = nil

  // Live link to a recording program: everything the parts play is also sent to a Network MIDI session (RTP-MIDI),
  // and a "record" message goes out just before the music starts at Play, a "stop" message when it stops.
  private struct NetworkSettings: Decodable {
    var enabled: Bool
    var record: Bool
    var channel: Int
    var startCC: Int
    var stopCC: Int
    var prerollMs: Double
    var prerollBeats: Double
  }
  private var network = NetworkSettings(enabled: false, record: false, channel: 15, startCC: 102, stopCC: 103, prerollMs: 500, prerollBeats: 0)
  private var netOutPort = MIDIPortRef()
  private var reaperRecording = false

  // Recording a take as a MIDI file (MidiRecorder.swift). 0 off, 1 waiting for Play, 2 recording.
  private let recorder = MidiRecorder()
  private var recState = 0
  /// Called on the main queue when recording starts, waits, stops or is saved: {state, path, bars}.
  var onRecording: (([String: Any?]) -> Void)?

  private struct PendingLoop {
    var time: Double
    var lane: Int
    var start: Bool
    var seconds: Double
    var repeats: Int = 1
    var fade: Float = 0.03
    var fadeIn: Float = 0.008
    var swapPath = ""
  }
  private var pendingLoop: [PendingLoop] = []

  private struct PendingNoise {
    var time: Double
    var tag: Int // 0 scene entrance, 1 drum return, 2 drum break, 3 recurring
    var shape: Int
    var color: Int
    var pre: Double
    var post: Double
    var offset: Double
    var level: Double
    /// A recorded swell from a sound pack instead of noise.
    var samplePtr: UnsafePointer<Float>? = nil
    var sampleCount = 0
  }
  private var pendingNoise: [PendingNoise] = []
  /// The swell chosen for the next recurring sound (so its lead-up is known when it is scheduled).
  private var recurPick: (ptr: UnsafePointer<Float>, count: Int, peak: Double, seconds: Double)? = nil

  // The recurring sound: the bar (counted from the scene start) of the next boundary, whether
  // that boundary gets a sound, which, and whether it has been scheduled yet.
  private var recurBoundary = 0
  private var recurPlay = false
  private var recurShape = 0
  private var recurColor = 0
  private var recurScheduled = true
  private var recurTurn = 0

  // Drum fills: the normal pattern is silent from fillStartTick up to (not including) fillEndTick.
  private var fillStartTick = 0
  // Loop player: which lanes the engine has started, and the tick each one started on.
  private var previewToken = 0
  // Loop pools (per lane): which loop of the lane's pool is playing, which is next, and when it last changed.
  private var poolSig = [String](repeating: "", count: LoopPlayer.laneCount)
  private var poolPick = [Int](repeating: 0, count: LoopPlayer.laneCount)
  private var poolNext = [Int](repeating: 0, count: LoopPlayer.laneCount)
  private var poolBag = [[Int]](repeating: [], count: LoopPlayer.laneCount)
  private var poolSince = [Int](repeating: -1, count: LoopPlayer.laneCount)
  private var poolScene = [Bool](repeating: false, count: LoopPlayer.laneCount)
  private var laneActive = [Bool](repeating: false, count: LoopPlayer.laneCount)
  private var laneStart = [Int](repeating: 0, count: LoopPlayer.laneCount)
  private var lanePath = [String](repeating: "", count: LoopPlayer.laneCount)
  // Loop lane breathing: each lane's own rest/play rule (alt = resting).
  private var laneRT = [RuleRuntime](repeating: RuleRuntime(), count: LoopPlayer.laneCount)
  // Orchestrated stop: beats the last chord rings after the final bar line (0 = none).
  private var endHoldBeats = 0.0
  // Orchestrated stop: the bar line (absolute tick) the music ends on, its plan, and the fade factor.
  private var endTick = -1
  private var endPlan: MidiBedEndRequest?
  /// The ending was set up by a scene that ends the piece (advance mode 4), not by the Stop button.
  private var endFromAdvance = false
  private var endFade = 1.0
  private var ended = false
  // Evolving patterns: per drum, how far the hit count and rotation have been nudged, and how many nudges so far.
  private var evoHits: [Int] = []
  private var evoRot: [Int] = []
  private var evoCount: [Int] = []

  /// What each MidiWeave line is doing now: the pattern as it has drifted, and the one it started as.
  private struct WeaveRT {
    var sig = ""
    var deg: [Int] = []
    var hit: [Bool] = []
    var origDeg: [Int] = []
    var origHit: [Bool] = []
    var loops = 0
    var changes = 0
  }
  private var weaveRT = [WeaveRT(), WeaveRT()]
  private var fillEndTick = 0
  private var fillRequested = false

  // MidiDancer: bars left until the next call, and which phrase is next when going in turn.
  private var dancerWait = 0
  private var dancerTurn = 0
  private var dancerLast = -1

  private struct HeldNote: Equatable {
    var channel: Int
    var note: Int
  }
  private var heldDrone: [HeldNote] = []
  /// Bass rhythm: how many notes it has played this scene (the octave goes on every other one).
  private var bassHitCount = 0
  /// Every note that has been started and not yet ended (channel << 8 | note), so Stop and Panic can end
  /// exactly those, even if their note-offs were still waiting to be sent.
  private var sounding = Set<Int>()
  private var heldPad: [HeldNote] = []
  /// Which chord of the harmony loop we are on.
  private var chordIndex = 0
  /// 'Chord changes start early' (milliseconds, global; one setting for the pad and one for a held bass that follows the
  /// chords): each starts a new chord this long before the bar line. `earlyPadDone` / `earlyBassDone` remember that the
  /// coming chord has already been started, so the bar line itself only moves chordIndex on (everything else, such as a
  /// rhythmic bass or the keys, still changes exactly on the bar line).
  private var chordLeadMs: Double = 0
  private var bassLeadMs: Double = 0
  private var earlyPadDone = false
  private var earlyBassDone = false
  /// "Hold this chord": the chord loop stops moving on, so the pad, the bass, the keys (everything that follows
  /// chordIndex) stay on the chord that is sounding. `chordHoldWanted` is what the player asked for; `chordHeld` is
  /// that request latched on a bar line (a hold starts and ends only on bar lines, so the chord changes keep
  /// landing on the bar). `chordHoldTicks` is the time spent holding: the chord loop is counted from
  /// `chordStartTick` = scene start + held time, so it picks up exactly where it left off. While held, the
  /// auto-advance countdown waits like Freeze (but Freeze itself, breathing, drums and loops are not touched).
  private var chordHoldWanted = false
  private var chordHeld = false
  private var chordHoldTicks = 0
  var onChordHold: (([String: Any?]) -> Void)?
  private var chordStartTick: Int { padStartTick + chordHoldTicks }

  // Breathing state: alt = the layer is currently in its alternate state.
  private struct RuleRuntime {
    var alt = false
    var barsLeft = 0
    /// A chance roll decided one bar early (the drums' return), so a lead-in can play into it.
    var roll: Double? = nil
  }
  private var bassRT = RuleRuntime()
  private var padRT = RuleRuntime()
  private var drumRT = RuleRuntime()
  /// Bars of intro left at the start of a scene (the drums are out until it reaches 0).
  private var drumIntroLeft = 0

  // Fade state: 0...1 per layer. Drone/pad levels go out as CC on their channel
  // (squared, for a more natural volume taper); drum levels scale velocity.
  private var droneLevel = 1.0
  private var padLevel = 1.0
  private var drumLevels: [Double] = []
  private var channelLastCC: [Int: Int] = [:]

  private struct WandererState {
    var pos: Double
    var target: Double
    var shown: Double
    var lastSent: Int
  }
  private var wanderers: [WandererState] = []
  /// When the filter hold began (the clean cycle is shifted by the held time on release, so nothing jumps).
  private var holdSince: Double?
  /// When the current scene began (a scene switch's bar line, or Play): the filters' cycles count from here.
  private var sceneStartTime: Double = 0

  private var rng = SystemRandomNumberGenerator()

  init() {
    // The notification block rescans the sources whenever one appears (a Bluetooth pedal connecting).
    MIDIClientCreateWithBlock("MidiBed" as CFString, &client) { [weak self] _ in
      self?.connectInputs()
    }
    // MIDISourceCreate is deprecated on iOS 14+ in favour of the protocol-based
    // variant but still works and is what every receiving app understands.
    MIDISourceCreate(client, "MidiBed" as CFString, &source)
    portSources[0] = source
    for (i, name) in [(1, "MidiBed Loops"), (2, "MidiBed Bass"), (3, "MidiBed Pad"), (4, "MidiBed Dancer"), (5, "MidiBed Drums"), (6, "MidiBed Keys")] {
      var endpoint = MIDIEndpointRef()
      MIDISourceCreate(client, name as CFString, &endpoint)
      portSources[i] = endpoint
    }
    // Input: listen to every other MIDI source (pedals, keyboards), and offer a destination other apps
    // (or AUM) can send to.
    MIDIInputPortCreateWithBlock(client, "MidiBed Input" as CFString, &inputPort) { [weak self] list, _ in
      self?.handleIncoming(list)
    }
    MIDIDestinationCreateWithBlock(client, "MidiBed In" as CFString, &inputDestination) { [weak self] list, _ in
      self?.handleIncoming(list)
    }
    MIDIOutputPortCreate(client, "MidiBed Network Out" as CFString, &netOutPort)
    connectInputs()
    synth.startEngine()
    rack.onReady = { [weak self] part, ready in self?.queue.async { self?.pluginReady(part, ready) } }
    rack.onFilters = { [weak self] part in
      self?.queue.async {
        self?.movedFilters = self?.movedFilters.filter { $0.key >> 8 != part } ?? [:]
      }
    }
    rack.onSoon = { [weak self] ready, changed in self?.queue.async { self?.pluginsSoon = (ready, changed) } }
    synth.onNewEngine = { [weak self] e in self?.rack.use(e) }
    DispatchQueue.main.async { self.rack.use(self.synth.engine) }

    NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
    ) { [weak self] note in
      guard
        let info = note.userInfo,
        let raw = info[AVAudioSessionInterruptionTypeKey] as? UInt,
        let type = AVAudioSession.InterruptionType(rawValue: raw),
        type == .ended
      else { return }
      self?.synth.restartIfNeeded()
    }
  }

  // MARK: Public (thread-safe: everything hops onto `queue`)

  /// `queued` (scene switches) waits for the next bar line while playing.
  func applyConfig(json: String, queued: Bool) {
    guard let data = json.data(using: .utf8),
      let decoded = try? JSONDecoder().decode(MidiBedConfig.self, from: data)
    else {
      NSLog("MidiBedEngine: could not decode config")
      return
    }
    queue.async {
      if self.running && (queued || self.pendingConfig != nil) {
        self.pendingConfig = decoded
        if queued { self.pendingIsAuto = false }
        if queued {
          // A scene switch was just requested: it lands on the next bar line, or later (the end of the
          // progression, the end of the scene), and its entrance sound is timed to that bar line. A newer
          // request replaces an older one that has not started yet.
          self.pendingNoise.removeAll { $0.tag == 0 }
          if let cur = self.config {
            self.pendingLandTick = self.landingTick(cur)
            self.scheduleTransition(decoded.transitions.entrance, tag: 0, barTime: self.timeOfTick(self.pendingLandTick, cur), cfg: decoded)
          }
          self.preloadLanes(decoded)
        }
        return
      }
      self.pendingConfig = nil
      self.install(decoded, atBar: false)
    }
  }

  /// Work out, per MIDI channel, which sources carry it: a part with its own port uses that source,
  /// everything else the main one. (If two parts share a channel they may both apply.)
  private func rebuildChannelPorts(_ c: MidiBedConfig) {
    var map = [[Int]](repeating: [], count: 16)
    var used = [Bool](repeating: false, count: 16)
    var midi = [Bool](repeating: false, count: 16)
    var synthOn = [Bool](repeating: false, count: 16)
    func add(_ channel: Int, _ own: Bool, _ port: Int, _ out: MidiBedPartOutput) {
      let ch = max(0, min(15, channel))
      let p = own ? port : 0
      if !map[ch].contains(p) { map[ch].append(p) }
      used[ch] = true
      if out.midi { midi[ch] = true }
      if out.synth { synthOn[ch] = true }
    }
    add(c.drone.channel, c.ports.bass, 2, c.outputs.bass)
    add(c.pad.channel, c.ports.pad, 3, c.outputs.pad)
    add(c.dancer.channel, c.ports.dancer, 4, c.outputs.dancer)
    for d in c.drums { add(d.channel, c.ports.drums, 5, c.outputs.drums) }
    if let k = c.keys { add(k.channel, c.ports.keys ?? false, 6, c.outputs.keys ?? MidiBedPartOutput(midi: true, synth: true)) }
    channelPorts = map.map { $0.isEmpty ? [0] : $0 }
    channelMidi = (0..<16).map { used[$0] ? midi[$0] : true }
    channelSynth = (0..<16).map { used[$0] ? synthOn[$0] : true }
  }

  private func install(_ decoded: MidiBedConfig, atBar: Bool) {
    let previous = config
    config = decoded
    if pluginsWaiting {
      pluginsWaiting = false
      plugDrumNotes = waitingDrumNotes
      changeChannels(waitingChannels)
      let soon = pluginsSoon
      if let soon {
        for part in 0..<PluginPart.count where plugReady[part] != soon.ready.contains(part) || soon.changed.contains(part) {
          handOver(part, soon.ready.contains(part))
        }
      }
      DispatchQueue.main.async { self.rack.commit(told: soon != nil) }
    }
    earlyPadDone = false
    earlyBassDone = false
    // A scene that brings a drum in on a bar line: with 'drums hard' it hits at full volume (a strong
    // downbeat) instead of fading up. Drums that were already on are not touched.
    if atBar, decoded.fade.drumsHard {
      while drumLevels.count < decoded.drums.count { drumLevels.append(0) }
      for (i, d) in decoded.drums.enumerated() where d.enabled {
        let wasOn = (previous?.drums.indices.contains(i) ?? false) ? previous!.drums[i].enabled : false
        if !wasOn { drumLevels[i] = 1 }
      }
    }
    plugFeed.tempo.pointee = max(20, min(300, decoded.bpm))
    synth.enabled = decoded.synthOut
    syncWanderers()
    rebuildChannelPorts(decoded)
    if synth.bassChannel != decoded.drone.channel { synth.releaseBassVoice() }
    synth.bassChannel = decoded.drone.channel
    synth.keysChannel = decoded.keys?.channel ?? -1
    synth.setPartChannels(bass: decoded.drone.channel, pad: decoded.pad.channel, dancer: decoded.dancer.channel)
    // Which parts have a filter movement of their own (bass, pad, MidiDancer), so one part's does not move another's.
    func moves(_ cc: Int) -> [Bool] {
      [decoded.drone.channel, decoded.pad.channel, decoded.dancer.channel].map { ch in
        decoded.wanderers.contains { $0.enabled && $0.cc == cc && $0.channel == ch }
      }
    }
    synth.setFilterSources(cutoff: moves(74), resonance: moves(71))
    applyLanes(decoded)
    updateIdleClock()
    if running {
      reconcileDrone()
      // At a bar line, processTick starts the new pad chord itself right after
      // this; starting it here too would double-trigger it.
      if !atBar || !padOn(decoded) { reconcilePadEnabled() }
      reconcileLoops(decoded)
    }
  }

  /// Connect the input port to every MIDI source except MidiBed's own (so it never hears itself).
  private func connectInputs() {
    guard inputPort != 0 else { return }
    var current: [MIDIEndpointRef: String] = [:]
    let count = MIDIGetNumberOfSources()
    for i in 0..<count {
      let src = MIDIGetSource(i)
      if src == 0 || portSources.contains(src) { continue }
      MIDIPortConnectSource(inputPort, src, nil)
      current[src] = sourceName(src)
    }
    // Tell the screen which sources came and went (not for the ones already there at start-up).
    devicesLock.lock()
    let before = knownSources
    let primed = devicesPrimed
    knownSources = current
    devicesPrimed = true
    devicesLock.unlock()
    guard primed else { return }
    let cb = onMidiDevice
    for (ref, name) in current where before[ref] == nil {
      DispatchQueue.main.async { cb?(["state": "connected", "name": name]) }
    }
    for (ref, name) in before where current[ref] == nil {
      DispatchQueue.main.async { cb?(["state": "disconnected", "name": name]) }
    }
  }

  private func sourceName(_ ep: MIDIEndpointRef) -> String {
    var cf: Unmanaged<CFString>?
    if MIDIObjectGetStringProperty(ep, kMIDIPropertyDisplayName, &cf) == noErr, let s = cf?.takeRetainedValue() {
      return s as String
    }
    return "MIDI device"
  }

  /// The names of the MIDI sources (pedals, keyboards, other apps) MidiBed is listening to now.
  func midiDeviceNames() -> [String] {
    devicesLock.lock()
    defer { devicesLock.unlock() }
    return Array(Set(knownSources.values)).sorted()
  }

  /// Parse the MIDI packets of a controller and report presses to JS.
  private func handleIncoming(_ list: UnsafePointer<MIDIPacketList>) {
    var packet = list.pointee.packet
    for _ in 0..<Int(list.pointee.numPackets) {
      let len = min(Int(packet.length), 256)
      withUnsafeBytes(of: packet.data) { raw in
        var i = 0
        while i < len {
          let status = raw[i]
          if status >= 0xF8 { i += 1; continue }   // real-time (clock etc.)
          if status >= 0xF0 { break }              // system exclusive and friends: skip the rest
          if status < 0x80 { i += 1; continue }    // stray data byte
          let kind = status & 0xF0
          let need = (kind == 0xC0 || kind == 0xD0) ? 1 : 2
          if i + need >= len { break }
          let d1 = Int(raw[i + 1])
          let d2 = need == 2 ? Int(raw[i + 2]) : 0
          report(status: status, d1: d1, d2: d2)
          i += 1 + need
        }
      }
      packet = MIDIPacketNext(&packet).pointee
    }
  }

  private func report(status: UInt8, d1: Int, d2: Int) {
    let kind = status & 0xF0
    let channel = Int(status & 0x0F)
    var name: String
    switch kind {
    case 0x90 where d2 > 0: name = "note"
    case 0x80, 0x90: name = "note"   // a note off (or a note on with velocity 0): the release of a button
    case 0xB0: name = "cc"
    case 0xC0: name = "pc"
    default: return
    }
    // A knob or an expression pedal sends a flood of control changes: let only the ends and a few
    // in between through, so the bridge to JS is never swamped.
    if name == "cc", d2 != 0, d2 != 127 {
      let key = (channel << 8) | d1
      let now = ProcessInfo.processInfo.systemUptime
      if let last = lastControlTime[key], now - last < 0.04 { return }
      lastControlTime[key] = now
    }
    let released = name == "note" && (kind == 0x80 || d2 == 0)
    let body: [String: Any?] = ["kind": name, "channel": channel, "number": d1, "value": name == "pc" ? 127 : (released ? 0 : d2)]
    let cb = onMidiIn
    DispatchQueue.main.async { cb?(body) }
  }

  /// The built-in drum sounds: type and settings for each drum, looked up by note. Kept out of the main
  /// configuration so editing a knob never re-queues a scene.
  func setDrumVoices(json: String) {
    struct DrumVoiceConfig: Decodable {
      var note: Int
      var channel: Int
      var type: Int
      var tune: Double
      var decay: Double
      var tone: Double
      var snap: Double
      var body: Double?
      var rattle: Double?
      var level: Double
      var variation: Double?
      var group: Int?
      var openNote: Int?
    }
    guard let data = json.data(using: .utf8), let list = try? JSONDecoder().decode([DrumVoiceConfig].self, from: data) else {
      NSLog("MidiBedEngine: could not decode drum voices")
      return
    }
    queue.async {
      // A hat that has an open note gets a second sound on it: the same hat with a long ring (the plain closed hat
      // becomes the open hat). They come first, so a drum that really uses that note wins.
      let opens = list.compactMap { d -> DrumVoiceConfig? in
        guard let on = d.openNote, on >= 0, on < 128, [4, 21, 22, 23, 24].contains(d.type) else { return nil }
        var o = d
        o.note = on
        o.openNote = nil
        if d.type == 4 { o.type = 5 } else { o.rattle = max(d.rattle ?? 0.5, 0.85) }
        return o
      }
      self.synth.configureDrums(
        (opens + list).map { (note: $0.note, kind: $0.type, tune: Float($0.tune), decay: Float($0.decay), tone: Float($0.tone), snap: Float($0.snap), body: Float($0.body ?? 0.5), rattle: Float($0.rattle ?? 0.5), level: Float($0.level), variation: Float($0.variation ?? 1), group: $0.group ?? -1) })
    }
  }

  /// The sample-pack groups the drums use: each group a list of audio file paths with a loudness class. Loaded in the
  /// background by the synth; kept out of the main configuration like the other sound settings.
  func setPacks(json: String) {
    struct PackFile: Decodable {
      var path: String
      var level: Double
    }
    struct PackGroup: Decodable { var files: [PackFile] }
    struct PackConfig: Decodable { var groups: [PackGroup] }
    guard let data = json.data(using: .utf8), let c = try? JSONDecoder().decode(PackConfig.self, from: data) else {
      NSLog("MidiBedEngine: could not decode sample packs")
      return
    }
    synth.loadPacks(c.groups.map { g in g.files.map { (path: $0.path, level: Float($0.level)) } })
  }

  /// The built-in bass voice: whether it is on, whether the built-in sound plays only it, and its settings.
  /// Kept out of the main configuration so editing a knob never re-queues a scene.
  func setBassVoice(json: String) {
    struct BassVoiceConfig: Decodable {
      var enabled: Bool
      var exclusive: Bool
      var values: [Double]
    }
    guard let data = json.data(using: .utf8), let c = try? JSONDecoder().decode(BassVoiceConfig.self, from: data) else {
      NSLog("MidiBedEngine: could not decode bass voice")
      return
    }
    queue.async {
      if let ch = self.config?.drone.channel { self.synth.bassChannel = ch }
      let changed = self.synth.bassOn != c.enabled
      self.synth.configureBass(on: c.enabled, exclusive: c.exclusive, values: c.values.map { Float($0) })
      // The held bass note moves over to its new sound straight away.
      if changed && !self.plugReady[PluginPart.bass] { self.resoundHeld(drone: true, pad: false) }
    }
  }

  /// The built-in sound's output: 0 stereo, 1 mono both sides, 2 mono left only, 3 mono right only.
  func setOutputMode(mode: Int) {
    let m = max(0, min(3, mode))
    synth.outputMode = m
    DispatchQueue.main.async { self.rack.setOutputMode(m) }
  }

  /// Filter presets for the built-in sound: per part (bass, pad, MidiDancer, drums) a mode (0 none, 1 low-pass,
  /// 2 high-pass, 3 band-pass), a frequency and a resonance, and the glide time. Kept out of the main
  /// configuration so changing a preset never re-queues a scene.
  func setFilter(json: String) {
    struct FilterPart: Decodable { var mode: Int; var hz: Double; var res: Double }
    struct FilterConfig: Decodable { var glide: Double; var parts: [FilterPart] }
    guard let data = json.data(using: .utf8), let c = try? JSONDecoder().decode(FilterConfig.self, from: data) else {
      NSLog("MidiBedEngine: could not decode filter")
      return
    }
    queue.async {
      self.synth.setFilterTargets(
        glide: Float(c.glide),
        parts: c.parts.map { (mode: $0.mode, hz: Float($0.hz), res: Float($0.res)) })
      // Plugins the last preset moved go back, unless this one moves them too (the low passes, mode 1, do) or the
      // filter movement has them now.
      let places = [PluginPart.bass, PluginPart.pad, PluginPart.dancer, PluginPart.drums]
      for key in self.presetFilters {
        if let i = places.firstIndex(of: key >> 8), i < c.parts.count, c.parts[i].mode == 1 { continue }
        self.presetFilters.remove(key)
        if self.movedFilters[key] == nil { DispatchQueue.main.async { self.rack.releaseFilter(key >> 8, key & 0xFF) } }
      }
    }
  }

  /// The built-in effects (UglyFX): the settings as one list of numbers in `UglyFXParam` order.
  /// Kept out of the main configuration so editing a knob never re-queues a scene.
  /// The chord pad's sound shape (see src/padvoice.ts for the order of the values).
  /// The player asked to hold (or let go of) the current chord. Takes effect on the next bar line.
  func setChordHold(_ on: Bool) {
    queue.async {
      guard self.running || !on else { return }
      self.chordHoldWanted = on
      if !self.running { self.chordHeld = false }
    }
  }

  /// On a bar line: make the request real. When a hold starts and the pad or bass had already begun the next chord a
  /// little early, put the held chord back (common tones stay, the early notes are released).
  private func latchChordHold(at time: Double) {
    guard let cfg = config else { return }
    let was = chordHeld
    chordHeld = chordHoldWanted
    if chordHeld, !was {
      if earlyPadDone {
        earlyPadDone = false
        let padList = activePadChords(cfg)
        if padOn(cfg), !padList.isEmpty {
          playPad(padList[chordIndex % padList.count], pad: cfg.pad, at: time, retrigger: false)
        }
      }
      if earlyBassDone {
        earlyBassDone = false
        if droneOn(cfg), activeDroneChords(cfg).count > 1, !heldDrone.isEmpty {
          reconcileDrone(keepLevel: true)
        }
      }
      let cb = onChordHold
      DispatchQueue.main.async { cb?(["on": true]) }
    } else if !chordHeld, was {
      let cb = onChordHold
      DispatchQueue.main.async { cb?(["on": false]) }
    }
  }

  /// A hold ends for good (a new scene, or Stop).
  private func clearChordHold(tellUI: Bool) {
    let had = chordHeld || chordHoldWanted
    chordHeld = false
    chordHoldWanted = false
    chordHoldTicks = 0
    if had, tellUI {
      let cb = onChordHold
      DispatchQueue.main.async { cb?(["on": false]) }
    }
  }

  func setChordLead(ms: Double) {
    queue.async { self.chordLeadMs = max(0, min(1000, ms.isFinite ? ms : 0)) }
  }

  func setBassLead(ms: Double) {
    queue.async { self.bassLeadMs = max(0, min(1000, ms.isFinite ? ms : 0)) }
  }

  func setPadVoice(json: String) {
    struct PadVoiceConfig: Decodable { var values: [Double] }
    guard let data = json.data(using: .utf8), let c = try? JSONDecoder().decode(PadVoiceConfig.self, from: data) else {
      NSLog("MidiBedEngine: could not decode the pad voice")
      return
    }
    queue.async { self.synth.configurePad(c.values.map { Float($0) }) }
  }

  /// The Keys' electric piano: type and sound controls (see src/keysvoice.ts for the order of the values).
  func setKeysVoice(json: String) {
    struct KeysVoiceConfig: Decodable { var values: [Double] }
    guard let data = json.data(using: .utf8), let c = try? JSONDecoder().decode(KeysVoiceConfig.self, from: data) else {
      NSLog("MidiBedEngine: could not decode the keys voice")
      return
    }
    queue.async { self.synth.configureKeys(c.values.map { Float($0) }) }
  }

  /// The standalone FM voice: a bell or pluck on its own MIDI channel (see src/fmvoice.ts for the order of the values).
  func setFMVoice(json: String) {
    struct FMVoiceConfig: Decodable { var values: [Double] }
    guard let data = json.data(using: .utf8), let c = try? JSONDecoder().decode(FMVoiceConfig.self, from: data) else {
      NSLog("MidiBedEngine: could not decode the FM voice")
      return
    }
    queue.async { self.synth.configureFMVoice(c.values.map { Float($0) }) }
  }

  /// The FM layer (sizzle) on the chord pad and the Keys (see src/fmlayer.ts for the order of the values).
  func setFMLayer(json: String) {
    struct FMLayerConfig: Decodable { var values: [Double] }
    guard let data = json.data(using: .utf8), let c = try? JSONDecoder().decode(FMLayerConfig.self, from: data) else {
      NSLog("MidiBedEngine: could not decode the FM layer")
      return
    }
    queue.async { self.synth.configureFM(c.values.map { Float($0) }) }
  }

  func setFX(json: String) {
    struct FXConfig: Decodable { var values: [Double] }
    guard let data = json.data(using: .utf8), let c = try? JSONDecoder().decode(FXConfig.self, from: data) else {
      NSLog("MidiBedEngine: could not decode effects")
      return
    }
    queue.async {
      for i in 0..<min(c.values.count, UglyFXParam.count) { self.synth.fx.params[i] = Float(c.values[i]) }
    }
  }

  /// All scenes as full configurations (a JSON array), for auto-advance.
  func setScenes(json: String) {
    guard let data = json.data(using: .utf8),
      let decoded = try? JSONDecoder().decode([MidiBedConfig].self, from: data)
    else {
      NSLog("MidiBedEngine: could not decode scenes")
      return
    }
    queue.async { self.sceneConfigs = decoded }
  }

  func start() {
    // Self-heal the built-in synth if iOS stopped its audio engine (route change).
    DispatchQueue.main.async { self.synth.restartIfNeeded() }
    queue.async {
      guard !self.running else { return }
      self.running = true
      self.tickIndex = 0
      self.padStartTick = 0
      self.chordIndex = 0
      self.weaveRT = [WeaveRT(), WeaveRT()]
      self.earlyPadDone = false
      self.earlyBassDone = false
      self.chordHeld = false
      self.chordHoldTicks = 0
      self.pendingConfig = nil
      self.loopsPlaying = false
      self.lastLoopSelect = []
      let startNow = ProcessInfo.processInfo.systemUptime
      self.synth.syncClock()
      self.lastClockSync = startNow
      self.leadNow = self.synth.scheduleLead
      _ = self.synth.takeWasAway()
      self.nextTickTime = startNow + 0.05
      // The clock was already running while stopped: start on its next pulse, so the pulses carry on
      // at the same steady spacing and the follower stays locked (no gap, no hiccup).
      if self.idleTimer != nil, let c = self.config {
        let interval = 60.0 / (max(20.0, min(300.0, c.bpm)) * 24.0)
        var t = self.idleNextPulse
        while t < startNow + 0.02 { t += interval }
        self.nextTickTime = t
      }
      // Tell the recording program to record, and let the music wait a moment so it is ready.
      self.reaperRecording = false
      if self.network.enabled && self.network.record, let c = self.config {
        self.sendReaperSignal(start: true)
        let bpm = max(20.0, min(300.0, c.bpm))
        let pulse = 60.0 / (bpm * 24.0)
        let wait = self.network.prerollMs / 1000.0 + self.network.prerollBeats * 60.0 / bpm
        // a whole number of clock pulses, so the idle clock keeps its spacing
        self.nextTickTime += (wait / pulse).rounded() * pulse
      }
      if self.recState == 1 {
        self.recorder.reset(startTime: self.nextTickTime, bpm: max(20.0, min(300.0, self.config?.bpm ?? 90)))
        self.recState = 2
        self.emitRecording("recording")
      }
      self.updateIdleClock()
      self.lastWandererTime = self.nextTickTime
      self.sceneStartTime = self.nextTickTime
      self.lastFadeTime = self.nextTickTime
      self.channelLastCC.removeAll()
      self.initDrumLevels()
      self.syncWanderers()
      if let c = self.config { self.resetMotion(c) }
      self.reconcileDrone()
      let t = DispatchSource.makeTimerSource(flags: .strict, queue: self.queue)
      t.schedule(deadline: .now(), repeating: .milliseconds(2), leeway: .microseconds(200))
      t.setEventHandler { [weak self] in self?.pump() }
      self.timer = t
      t.resume()
    }
  }

  func stop() {
    queue.async {
      // Even if the engine thinks it is already stopped (e.g. after the phone slept), a Stop must silence any
      // loop lane that is still sounding.
      if !self.running {
        self.pendingLoop.removeAll()
        self.synth.loops.stopAll(fade: 0.03)
        for i in 0..<LoopPlayer.laneCount { self.laneActive[i] = false }
      }
      self.stopOnQueue(soft: false)
      self.silenceLoopsSoon()
    }
  }

  /// A safety net after a stop: a moment later, any lane that is somehow still marked as playing is cut dead.
  private func silenceLoopsSoon() {
    queue.asyncAfter(deadline: .now() + 0.8) { [weak self] in
      guard let self = self, !self.running else { return }
      self.pendingLoop.removeAll()
      self.synth.loops.silenceNow()
    }
  }

  // MARK: Live link (Network MIDI) and the record signal

  /// New settings for the live link. Switching it on makes this phone visible as a Network MIDI session.
  func setNetwork(json: String) {
    guard let data = json.data(using: .utf8), let s = try? JSONDecoder().decode(NetworkSettings.self, from: data) else { return }
    queue.async {
      self.network = s
    }
    DispatchQueue.main.async {
      let session = MIDINetworkSession.default()
      session.isEnabled = s.enabled
      if s.enabled { session.connectionPolicy = .anyone }
    }
  }

  /// A message by hand (the test buttons): the record signal or the stop signal.
  func sendReaperSignalNow(start: Bool) {
    queue.async { self.sendReaperSignal(start: start) }
  }

  private func sendReaperSignal(start: Bool) {
    let cc = start ? network.startCC : network.stopCC
    sendNetwork([0xB0 | UInt8(max(0, min(15, network.channel))), UInt8(max(0, min(127, cc))), 127])
    reaperRecording = start
  }

  /// Raw bytes to the Network MIDI session, if it is on.
  private func sendNetwork(_ bytes: [UInt8]) {
    guard network.enabled else { return }
    let dest = MIDINetworkSession.default().destinationEndpoint()
    guard dest != 0 else { return }
    var packetList = MIDIPacketList()
    let packet = MIDIPacketListInit(&packetList)
    _ = MIDIPacketListAdd(&packetList, MemoryLayout<MIDIPacketList>.size, packet, 0, bytes.count, bytes)
    MIDISend(netOutPort, dest, &packetList)
  }

  /// For the screen: is the session on, what is it called, and how many computers are connected.
  func networkInfo() -> [String: Any] {
    let s = MIDINetworkSession.default()
    return ["enabled": s.isEnabled, "name": s.networkName, "port": Int(s.networkPort), "connections": s.connections().count]
  }

  // MARK: Recording a take as a MIDI file

  private func emitRecording(_ state: String, path: String? = nil, bars: Int = 0) {
    let body: [String: Any?] = ["state": state, "path": path, "bars": bars]
    let cb = onRecording
    DispatchQueue.main.async { cb?(body) }
  }

  /// Start a take. While playing it begins on the next bar line; while stopped it waits for Play and begins on
  /// the first bar line, so bar 1 of the file is bar 1 of the music.
  func startRecording() {
    queue.async {
      guard self.recState == 0 else { return }
      if self.running, let cfg = self.config {
        let barTicks = self.ticksPerBeat * self.beatsPerBar
        let tickDur = 60.0 / (max(20.0, min(300.0, cfg.bpm)) * Double(self.ticksPerBeat))
        let startTick = ((self.tickIndex + barTicks - 1) / barTicks) * barTicks
        let startTime = self.nextTickTime + Double(startTick - self.tickIndex) * tickDur
        self.recorder.reset(startTime: startTime, bpm: max(20.0, min(300.0, cfg.bpm)))
        self.recState = 2
        self.emitRecording("recording")
      } else {
        self.recState = 1
        self.emitRecording("armed")
      }
    }
  }

  /// End the take and save the file (or cancel, if it was only waiting for Play).
  func stopRecording() {
    queue.async {
      if self.recState == 1 {
        self.recState = 0
        self.emitRecording("off")
      } else if self.recState == 2 {
        self.finishRecording()
      }
    }
  }

  /// Write the take to Documents/recordings and tell the screen. Runs on the engine queue.
  private func finishRecording() {
    guard recState == 2 else { return }
    recState = 0
    let cfg = config
    // After an orchestrated ending the file ends with the music, not with the quiet second the engine waits.
    var endTime = nextTickTime
    if ended, let last = recorder.events.map({ $0.time }).max() { endTime = last }
    var names: [Int: String] = [:]
    func label(_ ch: Int, _ text: String) { names[ch] = names[ch].map { $0 + " + " + text } ?? text }
    if let c = cfg {
      label(c.drone.channel, "Bass drone")
      label(c.pad.channel, "Chord pad")
      if let k = c.keys { label(k.channel, "Keys") }
      label(c.dancer.channel, "MidiDancer")
      for d in c.drums { if names[d.channel] == nil || !(names[d.channel] ?? "").contains("Drums") { label(d.channel, "Drums") } }
    }
    guard let made = recorder.fileData(endTime: endTime, beatsPerBar: beatsPerBar, names: names) else {
      emitRecording("empty")
      return
    }
    do {
      let docs = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      let dir = docs.appendingPathComponent("recordings", isDirectory: true)
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      let f = DateFormatter()
      f.locale = Locale(identifier: "en_US_POSIX")
      f.dateFormat = "yyyy-MM-dd HH-mm-ss"
      let url = dir.appendingPathComponent("MidiBed take \(f.string(from: Date())).mid")
      try made.data.write(to: url, options: .atomic)
      emitRecording("saved", path: url.path, bars: made.bars)
    } catch {
      emitRecording("failed")
    }
  }

  /// `soft`: the end of an orchestrated stop. Notes are released one by one and all-notes-off is sent, but
  /// NOT all-sound-off (CC 120), so a synth lets its release and reverb ring out.
  private func stopOnQueue(soft: Bool) {
    do {
      guard self.running else { return }
      if self.recState == 2 { self.finishRecording() }
      if self.reaperRecording { self.sendReaperSignal(start: false) }
      self.endTick = -1
      self.endPlan = nil
      self.endFromAdvance = false
      self.endFade = 1
      self.endHoldBeats = 0
      self.ended = false
      self.running = false
      self.clearChordHold(tellUI: true)
      self.pendingLoop.removeAll()
      self.synth.loops.stopAll(fade: soft ? 0.25 : 0.03)
      self.silenceLoopsSoon()
      for i in 0..<LoopPlayer.laneCount { self.laneActive[i] = false }
      self.timer?.cancel()
      self.timer = nil
      // Hand the clock back to the idle timer on the next pulse boundary (every 4th tick).
      if let c = self.config {
        let tickDur = 60.0 / (max(20.0, min(300.0, c.bpm)) * Double(self.ticksPerBeat))
        self.idleNextPulse = self.nextTickTime + Double((4 - self.tickIndex % 4) % 4) * tickDur
      }
      self.pending.removeAll()
      // The held-back MIDI is dropped, except the note-offs: those notes are already counted as ended, so nothing
      // else would end them in the other app.
      let releases = self.delayedMIDI.filter { ($0.status & 0xF0) == 0x80 || (($0.status & 0xF0) == 0x90 && $0.d2 == 0) }
      self.delayedMIDI.removeAll()
      for m in releases.sorted(by: { $0.time < $1.time || ($0.time == $1.time && $0.seq < $1.seq) }) {
        self.sendMIDI(m.status, m.d1, m.d2, to: m.ports)
      }
      self.synth.flush()
      self.plugFeed.flush()
      self.pendingNoise.removeAll()
      self.pendingIsAuto = false
      self.fillStartTick = 0
      self.fillEndTick = 0
      self.fillRequested = false
      self.advanceBarsLeft = 0
      self.advanceTarget = -1
      // A scene switch that was still waiting for its bar line takes effect now.
      if let p = self.pendingConfig {
        self.pendingConfig = nil
        self.install(p, atBar: false)
      }
      let droneCh = self.config?.drone.channel
      let padCh = self.config?.pad.channel
      self.releaseDrone()
      self.releasePad()
      self.silence(soft: soft)
      if let cfg = self.config {
        if self.loopsPlaying { self.stopLoops(cfg) }
        if cfg.clock && cfg.clockTransport { self.emit(0xFC, 0, 0) } // MIDI Stop
      }
      if let c = droneCh { self.scheduleCCRestore(c) }
      if let c = padCh { self.scheduleCCRestore(c) }
      self.updateIdleClock()
    }
  }

  /// One-off control change, usable whether or not the transport is running
  /// (MIDI-learn sweeps, manual nudges).
  func sendControlChange(channel: Int, cc: Int, value: Int, loops: Bool) {
    queue.async {
      self.emit(0xB0 | UInt8(max(0, min(15, channel))), UInt8(max(0, min(127, cc))), UInt8(max(0, min(127, value))), port: loops ? 1 : 0)
    }
  }

  /// A part's level for the built-in sound only: a volume control change that is not sent to any other app.
  func setSynthLevel(channel: Int, value: Int) {
    queue.async {
      self.synth.post(status: 0xB0 | UInt8(max(0, min(15, channel))), d1: 7, d2: UInt8(max(0, min(127, value))))
    }
  }

  /// Optional Bank Select (CC 0 / CC 32; pass a negative number to skip) then
  /// Program Change, so the receiving app switches sound.
  func sendProgramChange(channel: Int, program: Int, bankMSB: Int, bankLSB: Int, loops: Bool) {
    queue.async {
      let ch = UInt8(max(0, min(15, channel)))
      let port = loops ? 1 : 0
      // Spaced out a little: some apps load a preset on another thread, and a Program Change that
      // arrives in the same instant as its Bank Select can be lost or applied to the old bank.
      var delay = 0.0
      func send(_ status: UInt8, _ d1: UInt8, _ d2: UInt8) {
        if delay == 0 {
          self.emit(status, d1, d2, port: port)
        } else {
          self.queue.asyncAfter(deadline: .now() + delay) { [weak self] in self?.emit(status, d1, d2, port: port) }
        }
        delay += 0.015
      }
      if bankMSB >= 0 { send(0xB0 | ch, 0, UInt8(min(127, bankMSB))) }
      if bankLSB >= 0 { send(0xB0 | ch, 32, UInt8(min(127, bankLSB))) }
      send(0xC0 | ch, UInt8(max(0, min(127, program))), 0)
    }
  }

  /// A single note for auditioning routing (which channel/note a receiving app
  /// answers to). Works whether or not the transport is running.
  /// With a `part`, that part's plugin plays it if it has one.
  func sendNote(channel: Int, note: Int, velocity: Int, durationMs: Int, part: Int = -1) {
    queue.async {
      let ch = UInt8(max(0, min(15, channel)))
      let n = UInt8(max(0, min(127, note)))
      let v = UInt8(max(1, min(127, velocity)))
      self.emit(0x90 | ch, n, v, part: part)
      let ms = max(20, min(5000, durationMs))
      self.queue.asyncAfter(deadline: .now() + .milliseconds(ms)) { [weak self] in
        self?.emit(0x80 | ch, n, 0, part: part)
      }
    }
  }

  /// Keeps sending MIDI clock pulses while stopped (if the clock and "keep running" are on), on its own
  /// timer, so a follower such as DrumJam stays locked to the tempo and a Play starts cleanly. While the
  /// transport runs, `pump` sends the pulses instead (tick-aligned).
  private func updateIdleClock() {
    let want = !running && (config?.clock ?? false) && (config?.clockAlways ?? false)
    if want, idleTimer == nil {
      if idleNextPulse == 0 { idleNextPulse = ProcessInfo.processInfo.systemUptime + 0.005 }
      let t = DispatchSource.makeTimerSource(flags: .strict, queue: queue)
      t.schedule(deadline: .now(), repeating: .milliseconds(1), leeway: .microseconds(100))
      t.setEventHandler { [weak self] in self?.idlePump() }
      idleTimer = t
      t.resume()
    } else if !want, let t = idleTimer {
      t.cancel()
      idleTimer = nil
    }
  }

  private func idlePump() {
    guard !running, let c = config, c.clock, c.clockAlways else { return }
    let now = ProcessInfo.processInfo.systemUptime
    if now - idleNextPulse > 0.5 { idleNextPulse = now }
    let interval = 60.0 / (max(20.0, min(300.0, c.bpm)) * 24.0)
    while idleNextPulse <= now {
      emit(0xF8, 0, 0)
      idleNextPulse += interval
    }
    drainDelayedMIDI(now: now)
  }

  /// Panic: end every sounding note and cancel any waiting to start, on every port. If the transport is
  /// running the bass drone and the pad start again right after, so the bed carries on.
  func panic() {
    queue.async {
      self.pending.removeAll { ($0.status & 0xF0) == 0x90 && $0.d2 > 0 }
      self.delayedMIDI.removeAll { ($0.status & 0xF0) == 0x90 && $0.d2 > 0 }
      self.synth.flush()
      self.plugFeed.flush()
      self.heldDrone.removeAll()
      self.heldPad.removeAll()
      self.silence()
      DispatchQueue.main.async { self.rack.hush() }
      if self.running {
        self.queue.asyncAfter(deadline: .now() + 0.15) { [weak self] in
          guard let self = self, self.running else { return }
          self.reconcileDrone(keepLevel: true, immediate: true)
          self.reconcilePadEnabled()
        }
      }
    }
  }

  /// Start the held bass and pad notes again in the part's plugin or the built-in sound (other apps are still holding
  /// theirs).
  /// `missingOnly`: leave alone the ones the part's plugin is already holding.
  private func resoundHeld(drone: Bool, pad: Bool, missingOnly: Bool = false) {
    guard running, let cfg = config else { return }
    let at = afterWaiting()
    func again(_ part: Int, _ notes: [HeldNote], _ velocity: Int) {
      let v = UInt8(max(1, min(127, velocity)))
      // A strummed note that has not started yet starts by itself.
      for h in notes where sounding.contains(h.channel << 8 | h.note) {
        if plugReady[part] {
          let key = part << 8 | h.note
          if plugSounding.contains(key) {
            if missingOnly { continue }
            plugFeed.post(part: part, status: 0x80, d1: UInt8(h.note), d2: 0, at: at)
          }
          plugSounding.insert(key)
          plugFeed.post(part: part, status: 0x90, d1: UInt8(h.note), d2: v, at: at)
        } else if cfg.synthOut, channelSynth[h.channel] {
          synthHeld.insert(part << 12 | h.channel << 8 | h.note)
          synth.post(status: 0x90 | UInt8(h.channel), d1: UInt8(h.note), d2: v)
        }
      }
    }
    if drone { again(PluginPart.bass, heldDrone, Int(cfg.drone.velocity)) }
    if pad { again(PluginPart.pad, heldPad, Int(cfg.pad.velocity)) }
  }

  /// The time by which every note already handed to the sound has started: notes wait there for the lead.
  private func afterWaiting() -> Double {
    guard config?.tightTiming ?? true, running || idleTimer != nil else { return 0 }
    return ProcessInfo.processInfo.systemUptime + currentLead() + 0.002
  }

  // MARK: Plugins

  /// Which plugin plays which part. While a journey or scene switch waits for its bar line they are only got ready, and
  /// take over on that bar line.
  func setPlugins(json: String) {
    struct Setup: Decodable {
      struct DrumNote: Decodable { var channel: Int; var from: Int; var to: Int }
      var plugins: [PluginRack.Wanted]
      var drumNotes: [DrumNote]
    }
    guard let data = json.data(using: .utf8), let c = try? JSONDecoder().decode(Setup.self, from: data) else {
      NSLog("MidiBedEngine: could not decode plugins")
      return
    }
    queue.async {
      var notes: [Int: Int] = [:]
      for n in c.drumNotes where notes[n.channel << 8 | n.from] == nil {
        notes[n.channel << 8 | n.from] = max(0, min(127, n.to))
      }
      var channels = [UInt8](repeating: 0, count: PluginPart.count)
      for p in c.plugins where p.part >= 0 && p.part < PluginPart.count { channels[p.part] = UInt8(max(0, min(15, p.channel ?? 0))) }
      let wait = self.running && self.pendingConfig != nil
      self.pluginsWaiting = wait
      if wait { self.waitingChannels = channels } else { self.changeChannels(channels) }
      self.pluginsSoon = nil
      if wait {
        self.waitingDrumNotes = notes
      } else if notes != self.plugDrumNotes {
        // Drums still ringing end under their old notes.
        let at = self.afterWaiting()
        for key in self.plugSounding where key >> 8 == PluginPart.drums {
          self.plugFeed.post(part: PluginPart.drums, status: 0x80, d1: UInt8(key & 0x7F), d2: 0, at: at)
        }
        self.plugSounding = self.plugSounding.filter { $0 >> 8 != PluginPart.drums }
        self.plugDrumNotes = notes
      }
      DispatchQueue.main.async {
        self.rack.prepare(c.plugins)
        if !wait { self.rack.commit() }
      }
    }
  }

  /// Plugins move to other MIDI channels. What a plugin is holding ends on its old one first, and held bass and pad
  /// notes start again on the new one.
  private func changeChannels(_ new: [UInt8]) {
    guard new.count == PluginPart.count, new != plugFeed.channel else { return }
    let at = afterWaiting()
    var moved = Set<Int>()
    for part in 0..<PluginPart.count where new[part] != plugFeed.channel[part] {
      moved.insert(part)
      for key in plugSounding where key >> 8 == part { plugFeed.post(part: part, status: 0x80, d1: UInt8(key & 0x7F), d2: 0, at: at) }
      plugFeed.channel[part] = new[part]
    }
    plugSounding = plugSounding.filter { !moved.contains($0 >> 8) }
    let bass = moved.contains(PluginPart.bass) && plugReady[PluginPart.bass]
    let pad = moved.contains(PluginPart.pad) && plugReady[PluginPart.pad]
    if bass || pad { queue.async { self.resoundHeld(drone: bass, pad: pad, missingOnly: true) } }
  }

  /// One control change for a part's plugin alone, for things a plugin only does by MIDI (Lumbeat's Sound Module).
  func sendPluginControl(part: Int, number: Int, value: Int) {
    queue.async {
      guard part >= 0, part < PluginPart.count, self.plugReady[part] else { return }
      self.plugFeed.post(part: part, status: 0xB0, d1: UInt8(max(0, min(119, number))), d2: UInt8(max(0, min(127, value))), at: 0)
    }
  }

  /// A part's plugin has just become able to play, or no longer is.
  private func pluginReady(_ part: Int, _ ready: Bool) {
    guard part >= 0, part < PluginPart.count, plugReady[part] != ready else { return }
    handOver(part, ready)
  }

  /// From now on a different sound plays the part: notes held in the old one end, and held bass and pad notes start in
  /// the new one, once the tick being made is finished.
  private func handOver(_ part: Int, _ ready: Bool) {
    plugReady[part] = ready
    plugSounding = plugSounding.filter { $0 >> 8 != part }
    if ready {
      let at = afterWaiting()
      for key in synthHeld where key >> 12 == part {
        synth.post(status: 0x80 | UInt8((key >> 8) & 0x0F), d1: UInt8(key & 0x7F), d2: 0, at: at)
      }
      synthHeld = synthHeld.filter { $0 >> 12 != part }
      if let cfg = config, part == PluginPart.bass || part == PluginPart.pad {
        let ch = max(0, min(15, part == PluginPart.bass ? cfg.drone.channel : cfg.pad.channel))
        setPluginFade(part, channelLastCC[ch] ?? 127)
      }
    }
    guard part == PluginPart.bass || part == PluginPart.pad else { return }
    queue.async {
      guard self.plugReady[part] == ready else { return }
      self.resoundHeld(drone: part == PluginPart.bass, pad: part == PluginPart.pad, missingOnly: ready)
    }
  }

  private func setPluginFade(_ part: Int, _ value: Int) {
    let v = Float(max(0, min(127, value))) / 127
    DispatchQueue.main.async { self.rack.setFade(part, v) }
  }

  /// The plugin that plays a part's notes, or -1 for the built-in sound. MidiDancer or a MidiWeave line that plays the
  /// keys' sound plays the keys' plugin too, unless it has one of its own.
  private func pluginFor(_ part: Int, channel: Int) -> Int {
    guard part >= 0, part < PluginPart.count else { return -1 }
    if plugReady[part] { return part }
    if part >= PluginPart.dancer, part <= PluginPart.weave2, plugReady[PluginPart.keys], config?.keys?.channel == channel { return PluginPart.keys }
    return -1
  }

  /// Hands one message to the plugins. True when the built-in sound should not have it.
  private func sendToPlugins(_ status: UInt8, _ d1: UInt8, _ d2: UInt8, part: Int, at time: Double, gain: Float) -> Bool {
    let kind = status & 0xF0
    let ch = Int(status & 0x0F)
    let plug = pluginFor(part, channel: ch)
    if kind == 0x80 || kind == 0x90 {
      guard part >= 0, part < PluginPart.count else { return false }
      let key = part << 12 | ch << 8 | Int(d1)
      func own(_ p: Int) -> Int { p == PluginPart.drums ? plugDrumNotes[ch << 8 | Int(d1)] ?? Int(d1) : Int(d1) }
      if kind == 0x90 && d2 > 0 {
        guard plug >= 0 else {
          synthHeld.insert(key)
          return false
        }
        let note = own(plug)
        let v = max(1, min(127, Int((Float(d2) * gain).rounded())))
        plugSounding.insert(plug << 8 | note)
        plugFeed.post(part: plug, status: 0x90, d1: UInt8(note), d2: UInt8(v), at: time)
        return true
      }
      // The end of a note goes wherever the note was started.
      for p in Set([part, plug]) where p >= 0 {
        if plugSounding.remove(p << 8 | own(p)) != nil { plugFeed.post(part: p, status: 0x80, d1: UInt8(own(p)), d2: 0, at: time) }
      }
      let began = synthHeld.remove(key) != nil
      return plug >= 0 && !began
    }
    guard kind == 0xB0 || kind == 0xE0 else { return false }
    if part >= 0 {
      // MidiDancer's bends and vibrato.
      if plug >= 0 { plugFeed.post(part: plug, status: kind, d1: d1, d2: d2, at: time) }
      return plug >= 0
    }
    // Control changes sent to a channel (fades, filter movement) reach every plugin whose part is on that channel. Fades
    // move the plugin's own volume, because many plugins ignore volume messages. Levels, bank changes and the
    // all-notes-off messages have their own ways there.
    guard kind == 0xB0, let cfg = config, plugReady.contains(true), ![0, 7, 32, 120, 123].contains(d1) else { return false }
    for p in pluginParts(on: ch, cfg) {
      if Int(d1) == cfg.fade.cc {
        if p == PluginPart.bass || p == PluginPart.pad { setPluginFade(p, Int(d2)) }
      } else if d1 == 74 || d1 == 71 {
        // Turned as a control of the plugin, of an effect or of MidiBed's own filter (PluginRack.findFilters), not sent
        // as MIDI, which many plugins ignore. The filter movement does this itself, more finely (updateWanderers).
        if !inWanderers {
          presetFilters.insert(p << 8 | Int(d1))
          DispatchQueue.main.async { self.rack.moveFilter(p, Int(d1), Double(d2)) }
        }
      } else {
        plugFeed.post(part: p, status: 0xB0, d1: d1, d2: d2, at: time)
      }
    }
    return false
  }

  /// The parts on a channel that a plugin plays.
  private func pluginParts(on ch: Int, _ cfg: MidiBedConfig) -> [Int] {
    let channels = [cfg.drone.channel, cfg.pad.channel, cfg.keys?.channel ?? -1, cfg.dancer.channel, -1, -1, cfg.drums.first?.channel ?? -1]
    return (0..<PluginPart.count).filter { plugReady[$0] && channels[$0] == ch }
  }

  /// Every note a plugin is holding ends now.
  private func silencePlugins(soft: Bool) {
    for key in plugSounding { plugFeed.post(part: key >> 8, status: 0x80, d1: UInt8(key & 0x7F), d2: 0, at: 0) }
    plugSounding.removeAll()
    synthHeld.removeAll()
    for p in 0..<PluginPart.count where plugReady[p] {
      plugFeed.post(part: p, status: 0xB0, d1: 123, d2: 0, at: 0)
      if !soft { plugFeed.post(part: p, status: 0xE0, d1: 0, d2: 0x40, at: 0) }
    }
  }

  /// A drum fill at the next opportunity: the last beats of this bar, or of the next one.
  func playFill() {
    queue.async { self.fillRequested = true }
  }

  func status() -> [String: Any] {
    // Cheap snapshot for the UI; reading these without the queue is benign.
    return ["running": running, "tick": tickIndex]
  }

  // MARK: Clock

  private func pump() {
    guard running, let cfg = config else { return }
    let now = ProcessInfo.processInfo.systemUptime

    // If the process was stalled (backgrounded without audio, debugger), resync
    // instead of firing a burst of catch-up ticks.
    if now - nextTickTime > 0.5 {
      nextTickTime = now
      lastWandererTime = now
      lastFadeTime = now
    }

    let tickDur = 60.0 / (max(20.0, min(300.0, cfg.bpm)) * Double(ticksPerBeat))
    let barTicks = ticksPerBeat * beatsPerBar
    while nextTickTime <= now {
      eventTime = nextTickTime
      // A queued scene switch lands exactly on a bar line, and the pad's chord
      // loop restarts from its first chord there.
      if tickIndex % barTicks == 0 { latchChordHold(at: nextTickTime) }
      if chordHeld { chordHoldTicks += 1 }
      if tickIndex % barTicks == 0 { stepAdvance(atTick: tickIndex) }
      if tickIndex % barTicks == 0, tickIndex >= pendingLandTick, let p = pendingConfig {
        pendingConfig = nil
        // A new scene starts on its first chord: the hold ends.
        clearChordHold(tellUI: true)
        // Restart the chord loop first, so installing the new settings starts the
        // drone on chord 1 straight away instead of on the old position.
        chordIndex = 0
        padStartTick = tickIndex
        sceneStartTime = nextTickTime
        resetMotion(p)
        install(p, atBar: true)
        if pendingIsAuto {
          pendingIsAuto = false
          emitScene(index: p.sceneIndex, reason: "auto")
        }
      }
      guard let current = config else { break }
      if recState == 2 { recorder.tempo(max(20.0, min(300.0, current.bpm)), at: nextTickTime) }
      processTick(tickIndex, at: nextTickTime, tickDur: tickDur, cfg: current)
      tickIndex += 1
      nextTickTime += tickDur
    }
    eventTime = nil

    let live = config ?? cfg
    updateWanderers(now: now, cfg: live)
    updateFades(now: now, cfg: live)
    if now - lastClockSync > 0.25 {
      synth.syncClock()
      lastClockSync = now
      // The audio was away and is back: the pad and bass notes that should be sounding start again in the built-in sound.
      if synth.takeWasAway() { resoundHeld(drone: true, pad: true) }
    }
    drainPending(now: now)
    drainDelayedMIDI(now: now)
    drainLoops(now: now)
    drainNoise(now: now)
  }

  private func processTick(_ tick: Int, at time: Double, tickDur: Double, cfg: MidiBedConfig) {
    let barTicks = ticksPerBeat * beatsPerBar

    if tick % ticksPerBeat == 0 {
      let beatTotal = tick / ticksPerBeat
      let bar = beatTotal / beatsPerBar + 1
      let beat = beatTotal % beatsPerBar + 1
      let cb = onBeat
      DispatchQueue.main.async { cb?(bar, beat) }
    }

    updateDrumLevels(tickDur: tickDur, cfg: cfg)

    // MIDI clock: 24 pulses per quarter note = every 4th of our 96 ticks, with
    // Start on the very first tick, so a follower locks to our tempo.
    if cfg.clock, tick % 4 == 0 {
      let withStart = tick == 0 && cfg.clockTransport
      if withStart { pending.append(Pending(time: time, status: 0xFA, d1: 0, d2: 0)) }
      pending.append(Pending(time: time + (withStart ? 0.001 : 0), status: 0xF8, d1: 0, d2: 0))
    }
    if tick == 0 { startLoops(cfg, at: time) }

    // Orchestrated stop: fade, the fill into the last bar line, and the ending itself.
    if ended { return }
    if endTick >= 0 {
      if let plan = endPlan, plan.fadeBars > 0 {
        let start = endTick - plan.fadeBars * barTicks
        endFade = tick < start ? 1 : max(0, Double(endTick - tick) / Double(max(1, endTick - start)))
      } else {
        endFade = 1
      }
      if tick >= endTick {
        // (If the planned bar line was missed because the engine stalled, end now.)
        performEnding(at: time, tickDur: tickDur, cfg: cfg)
        return
      }
      if (endTick - tick) % barTicks == 0, !endFromAdvance || (endTick - tick) / barTicks <= 4 {
        let left = (endTick - tick) / barTicks
        let cb = onEnding
        DispatchQueue.main.async { cb?(["barsLeft": left, "reason": "tick"]) }
      }
    }

    // Breathing: at every bar line after the scene's first, step each rule.
    let sceneTick = tick - padStartTick
    if sceneTick > 0, sceneTick % barTicks == 0, !cfg.frozen {
      stepMotion(at: time, cfg: cfg)
      stepRecurring(time: time, bar: sceneTick / barTicks, cfg: cfg)
      stepEvolve(bar: sceneTick / barTicks, cfg: cfg)
    }

    // Loop player: start, restart and stop lanes on bar lines (a loop restarts every `bars` bars, so the audio
    // clock never drifts away from the bed).
    if tick % barTicks == 0 { stepLanes(tick: tick, time: time, tickDur: tickDur, cfg: cfg) }

    // MidiDancer: a call on a bar line, then a response space. Freeze does not pause it.
    if sceneTick >= 0, sceneTick % barTicks == 0 {
      stepDancer(at: time, tickDur: tickDur, cfg: cfg)
    }

    // Harmony: the chord loop changes chord every `barsPerChord` bars (counted from
    // the last scene switch). The pad and a following bass both change then.
    // Common tones are left sounding, never retriggered, so changes glide. Nothing
    // here is rhythmic: these are sustained notes.
    let chordTicks = barTicks * max(1, cfg.harmony.barsPerChord)
    let rel = tick - chordStartTick
    // Early start: a little before the bar line, start the coming chord on the pad and on a held bass that follows the
    // chords. Not when a scene change is waiting or the scene is on its last bar (the bar line is then about to install
    // other settings), and never closer than half a chord to the previous change.
    let padLeadTicks = min(chordTicks / 2, max(0, Int(((chordLeadMs / 1000) / tickDur).rounded())))
    let bassLeadTicks = min(chordTicks / 2, max(0, Int(((bassLeadMs / 1000) / tickDur).rounded())))
    let earlyAllowed = rel >= 0 && cfg.harmony.count > 1 && pendingConfig == nil
      && !(cfg.advance.mode > 0 && advanceBarsLeft == 1) && !chordHoldWanted && !chordHeld
    if padLeadTicks > 0, earlyAllowed, (rel + padLeadTicks) % chordTicks == 0 {
      let upcoming = ((rel + padLeadTicks) / chordTicks) % max(1, cfg.harmony.count)
      let padList = activePadChords(cfg)
      if padOn(cfg), !padList.isEmpty {
        playPad(padList[upcoming % padList.count], pad: cfg.pad, at: time, retrigger: false)
      }
      earlyPadDone = true
    }
    if bassLeadTicks > 0, earlyAllowed, (rel + bassLeadTicks) % chordTicks == 0 {
      let upcoming = ((rel + bassLeadTicks) / chordTicks) % max(1, cfg.harmony.count)
      if droneOn(cfg), activeDroneChords(cfg).count > 1, !heldDrone.isEmpty {
        reconcileDrone(keepLevel: true, chord: upcoming)
      }
      earlyBassDone = true
    }
    if rel >= 0, rel % chordTicks == 0, !chordHeld {
      chordIndex = (rel / chordTicks) % max(1, cfg.harmony.count)
      if earlyPadDone && rel > 0 {
        earlyPadDone = false // already started a little early
      } else {
        earlyPadDone = false
        let padList = activePadChords(cfg)
        if padOn(cfg), !padList.isEmpty {
          playPad(padList[chordIndex % padList.count], pad: cfg.pad, at: time, retrigger: false)
        }
      }
      if earlyBassDone && rel > 0 {
        earlyBassDone = false
      } else {
        earlyBassDone = false
        if droneOn(cfg), activeDroneChords(cfg).count > 1, !heldDrone.isEmpty {
          reconcileDrone(keepLevel: true)
        }
      }
    }

    // Drone retrigger (keeps the current fade level, so it does not fade in again).
    if droneOn(cfg), cfg.drone.retriggerBars > 0, tick > 0,
      tick % (barTicks * cfg.drone.retriggerBars) == 0
    {
      releaseDrone()
      reconcileDrone(keepLevel: true)
    }

    guard tick % ticksPerStep == 0 else { return }
    let step = tick / ticksPerStep
    let stepDur = tickDur * Double(ticksPerStep)

    // The keys comp on, through fills too (they are not part of the drum pattern).
    stepKeys(step: step, time: time, stepDur: stepDur, cfg: cfg)
    stepWeave(step: step, time: time, stepDur: stepDur, cfg: cfg)

    // Fills: plan one if one is due, and keep the normal pattern silent while it plays.
    planFillIfDue(tick: tick, time: time, tickDur: tickDur, cfg: cfg)
    if tick >= fillStartTick && tick < fillEndTick { return }

    // Swing: push every second 16th later, up to half a step.
    let swingDelay = (step % 2 == 1) ? max(0, min(1, cfg.swing)) * stepDur * 0.5 : 0

    // A bass that plays along with the kick (nothing when it holds a drone). Fills silence it with the kick.
    stepBassRhythm(step: step, time: time + swingDelay, stepDur: stepDur, cfg: cfg)

    for (i, drum) in cfg.drums.enumerated() where drum.enabled || (i < drumLevels.count && drumLevels[i] > 0.001) {
      let steps = max(1, min(64, drum.steps))
      var hits = max(0, min(steps, drum.hits))
      var rotation = drum.rotation
      if i < evoHits.count {
        if hits > 0, !drum.useMask { hits = max(1, min(steps, hits + evoHits[i])) }
        rotation += evoRot[i]
      }
      let local = step % steps
      let pos = ((local - rotation % steps) % steps + steps) % steps
      let mainHit = drumHit(drum, position: pos, hits: hits, steps: steps)
      // Ghost notes: a second, quiet pattern, only on steps the main pattern leaves free.
      var ghost = false
      if !mainHit, drum.ghostHits > 0 {
        let gpos = ((local - drum.ghostRotation % steps) % steps + steps) % steps
        ghost = euclidHit(position: gpos, hits: min(steps, drum.ghostHits), steps: steps)
      }
      if !mainHit, !ghost, let gm = drum.ghostMask, gm != 0, pos >= 0, pos < 62, ((gm >> pos) & 1) == 1 { ghost = true }
      if ghost {
        if let gc = drum.ghostChance, gc < 1, Double.random(in: 0..<1, using: &rng) > gc { ghost = false }
      }
      guard mainHit || ghost else { continue }
      let sure = mainHit && drum.keepFirst && pos == 0
      if !sure, drum.probability < 1, Double.random(in: 0..<1, using: &rng) > drum.probability { continue }

      var vel = Double(ghost ? drum.ghostVelocity : drum.velocity)
      if mainHit, drum.accentEvery > 1 {
        // Which hit of the pattern this is (0 for the first); every Nth one is the accent.
        var rank = 0
        for j in 0..<pos where drumHit(drum, position: j, hits: hits, steps: steps) { rank += 1 }
        let shifted = rank - max(0, drum.accentOffset)
        if ((shifted % drum.accentEvery) + drum.accentEvery) % drum.accentEvery == 0 { vel *= 1 + max(0, min(1, drum.accentBoost)) }
      }
      if drum.humanize > 0 {
        vel *= 1 - drum.humanize * 0.4 * Double.random(in: 0..<1, using: &rng)
      }
      if i < drumLevels.count { vel *= drumLevels[i] }
      vel *= endFade
      guard vel >= 1 else { continue }
      let ch = UInt8(max(0, min(15, drum.channel)))
      let loose = drum.looseMs > 0 ? Double.random(in: 0..<1, using: &rng) * drum.looseMs / 1000 : 0
      let start = time + swingDelay + loose
      // A step edited as an open hit plays the open note; a double, triple or four-hit step plays that many quick
      // hits, evenly spread over the step, shaped rising, even or fading.
      var noteToPlay = drum.note
      var count = 1
      if !ghost, let st = drum.stepText?.utf8, pos >= 0, pos < st.count {
        let c = st[st.index(st.startIndex, offsetBy: pos)]
        if c == UInt8(ascii: "o") { noteToPlay = drum.openNote ?? drum.note }
        if c == UInt8(ascii: "2") { count = 2 } else if c == UInt8(ascii: "3") { count = 3 } else if c == UInt8(ascii: "4") { count = 4 }
      }
      let nb = UInt8(max(0, min(127, noteToPlay)))
      let sub = stepDur / Double(count)
      for k in 0..<count {
        var kv = vel
        if count > 1 {
          let f = Double(k) / Double(count - 1)
          switch drum.ratchetShape ?? 0 {
          case 0: kv *= 0.55 + 0.45 * f
          case 2: kv *= 1 - 0.45 * f
          default: break
          }
        }
        let v = UInt8(max(1, min(127, Int(kv))))
        let t0 = start + Double(k) * sub
        pending.append(Pending(time: t0, status: 0x90 | ch, d1: nb, d2: v, part: PluginPart.drums))
        pending.append(Pending(time: t0 + min(0.09, sub * 0.8), status: 0x80 | ch, d1: nb, d2: 0, part: PluginPart.drums))
      }
    }
  }

  // MARK: Keys

  private func keysHit(_ k: MidiBedKeysConfig, position: Int, hits: Int, steps: Int) -> Bool {
    if k.useMask { return position >= 0 && position < 62 && ((k.mask >> position) & 1) == 1 }
    return euclidHit(position: position, hits: hits, steps: steps)
  }

  /// A step's place in the keys' pattern, with the rotation applied.
  private func keysPosition(_ k: MidiBedKeysConfig, step: Int) -> Int {
    let steps = max(1, min(64, k.steps))
    let local = ((step % steps) + steps) % steps
    return ((local - k.rotation % steps) % steps + steps) % steps
  }

  /// Steps from this one to the next hit of the keys' pattern (the whole loop if it has a single hit).
  private func keysGap(_ k: MidiBedKeysConfig, from step: Int) -> Int {
    let steps = max(1, min(64, k.steps))
    let hits = max(0, min(steps, k.hits))
    for j in 1...steps where keysHit(k, position: keysPosition(k, step: step + j), hits: hits, steps: steps) { return j }
    return steps
  }

  /// At each 16th step: if the keys' pattern hits, play the current chord of the harmony loop (its sus 4 version
  /// now and then), the notes spread a few milliseconds low to high, each ringing for lengthPct of the gap to
  /// the next hit. The pattern is played as a drum's would be (chance, ghost notes, accents, looseness).
  // MARK: MidiWeave

  /// Plays MidiWeave's lines on each sixteenth step. A line loops by its own length (so the two drift against each
  /// other); when it comes round to its start the change rules run (weaveMutate). The pattern as it has drifted is kept
  /// while the starting pattern in the settings stays the same, and starts again from it on Play.
  private func stepWeave(step: Int, time: Double, stepDur: Double, cfg: MidiBedConfig) {
    guard let w = cfg.weave, w.enabled else { return }
    for li in 0..<min(2, w.lines.count) {
      let line = w.lines[li]
      guard line.on else { continue }
      let n = max(1, min(32, line.steps))
      let sig = "\(n)|\(line.mask)|\(line.degrees.map(String.init).joined(separator: ","))|\(line.spread)"
      if weaveRT[li].sig != sig {
        var hits = [Bool](repeating: false, count: n)
        for k in 0..<n where k < 62 { hits[k] = ((line.mask >> k) & 1) == 1 }
        var deg = line.degrees
        while deg.count < n { deg.append(0) }
        if deg.count > n { deg = Array(deg[0..<n]) }
        weaveRT[li] = WeaveRT(sig: sig, deg: deg, hit: hits, origDeg: deg, origHit: hits, loops: 0, changes: 0)
      }
      let local = ((step % n) + n) % n
      if local == 0, step > 0, !cfg.frozen { weaveMutate(li, line) }
      guard weaveRT[li].hit[local] else { continue }

      let d = max(0, weaveRT[li].deg[local])
      var note: Int
      if w.pitch == 1, !w.chords.isEmpty {
        let chord = w.chords[chordIndex % w.chords.count].sorted()
        if chord.isEmpty { continue }
        note = chord[d % chord.count] + 12 * (d / chord.count) + 12 * line.octave
      } else {
        let cnt = w.intervals.count
        if cnt == 0 { continue }
        note = w.base + w.intervals[d % cnt] + 12 * (d / cnt) + 12 * line.octave
      }
      note = max(0, min(127, note))

      var vel = Double(line.velocity)
      // The line's own level: a real volume on the built-in sounds, a gentler velocity for another app.
      let levelFrac = Double(max(0, min(100, line.level ?? 100))) / 100
      let external = (line.sound ?? 0) == 2
      if external { vel *= levelFrac }
      if local % 4 == 0 { vel *= 1.12 }
      vel *= 1 - 0.1 * Double.random(in: 0..<1, using: &rng)
      vel *= endFade
      guard vel >= 1 else { continue }

      var gap = n
      for j in 1...n where weaveRT[li].hit[(local + j) % n] {
        gap = j
        break
      }
      let length = max(0.05, min(4, Double(gap) * stepDur * max(0.1, min(1.5, line.lengthPct / 100)) - 0.003))
      let swing = (step % 2 == 1) ? max(0, min(1, cfg.swing)) * stepDur * 0.5 : 0
      let start = time + swing
      let ch = UInt8(max(0, min(15, line.channel)))
      let nb = UInt8(note)
      guard levelFrac > 0 else { continue }
      pending.append(Pending(time: start, status: 0x90 | ch, d1: nb, d2: UInt8(max(1, min(127, Int(vel)))), gain: external ? 1 : Float(levelFrac), part: PluginPart.weave1 + li))
      pending.append(Pending(time: start + length, status: 0x80 | ch, d1: nb, d2: 0, part: PluginPart.weave1 + li))
    }
  }

  /// A line's loop has come round: maybe one scheduled change, and the lock dial's wandering. Mirrors mutateAtLoop in
  /// src/weave.ts.
  private func weaveMutate(_ li: Int, _ line: MidiBedWeaveLine) {
    weaveRT[li].loops += 1
    if line.returnAfter > 0, weaveRT[li].changes >= line.returnAfter {
      weaveRT[li].deg = weaveRT[li].origDeg
      weaveRT[li].hit = weaveRT[li].origHit
      weaveRT[li].changes = 0
      return
    }
    let top = max(0, line.spread - 1)
    if line.changeEvery > 0, weaveRT[li].loops % line.changeEvery == 0,
      Double.random(in: 0..<1, using: &rng) * 100 < Double(line.changeChance)
    {
      weaveOneChange(li, top: top)
      weaveRT[li].changes += 1
    }
    let p = Double(100 - line.lock) / 100 * 0.2
    if p > 0 {
      for s in 0..<weaveRT[li].hit.count {
        guard weaveRT[li].hit[s] else { continue }
        if Double.random(in: 0..<1, using: &rng) >= p { continue }
        let dir = Bool.random(using: &rng) ? -1 : 1
        let amount = Double.random(in: 0..<1, using: &rng) < 0.3 ? 2 : 1
        weaveRT[li].deg[s] = max(0, min(top, weaveRT[li].deg[s] + dir * amount))
      }
    }
  }

  /// One small change: a note moves a step in the scale, a note shifts to the next step, one is added, or one is taken
  /// away. The first note of the line (its anchor) is never moved or removed.
  private func weaveOneChange(_ li: Int, top: Int) {
    let n = weaveRT[li].hit.count
    let hitIdx = (0..<n).filter { weaveRT[li].hit[$0] }
    guard let anchor = hitIdx.first else { return }
    let movable = hitIdx.filter { $0 != anchor }
    let r = Double.random(in: 0..<1, using: &rng)
    if r < 0.55 {
      let s = hitIdx[Int.random(in: 0..<hitIdx.count, using: &rng)]
      let dir = Bool.random(using: &rng) ? -1 : 1
      let amount = Double.random(in: 0..<1, using: &rng) < 0.1 ? 2 : 1
      weaveRT[li].deg[s] = max(0, min(top, weaveRT[li].deg[s] + dir * amount))
    } else if r < 0.8 {
      guard !movable.isEmpty else { return }
      let s = movable[Int.random(in: 0..<movable.count, using: &rng)]
      let to = s + (Bool.random(using: &rng) ? -1 : 1)
      if to > anchor, to < n, !weaveRT[li].hit[to] {
        weaveRT[li].hit[s] = false
        weaveRT[li].hit[to] = true
        weaveRT[li].deg[to] = weaveRT[li].deg[s]
      }
    } else if r < 0.9 {
      let empty = (0..<n).filter { !weaveRT[li].hit[$0] }
      if empty.isEmpty || hitIdx.count >= max(3, n / 2) { return }
      let e = empty[Int.random(in: 0..<empty.count, using: &rng)]
      weaveRT[li].hit[e] = true
      weaveRT[li].deg[e] = max(0, min(top, weaveRT[li].deg[(e + n - 1) % n] + (Bool.random(using: &rng) ? -1 : 1)))
    } else {
      guard hitIdx.count > 2, !movable.isEmpty else { return }
      weaveRT[li].hit[movable[Int.random(in: 0..<movable.count, using: &rng)]] = false
    }
  }

  private func stepKeys(step: Int, time: Double, stepDur: Double, cfg: MidiBedConfig) {
    guard let k = cfg.keys, k.enabled, !k.chords.isEmpty else { return }
    let steps = max(1, min(64, k.steps))
    let hits = max(0, min(steps, k.hits))
    var main = false
    var ghost = false
    var pos = -1
    var followGap: Int? = nil
    var followRank = 0
    if k.follow > 0 {
      // Locked to a drum (same rules as the bass: on its hits, or halfway between them).
      let role = k.follow == 3 ? "snare" : "kick"
      if k.follow == 2 {
        guard roleHit(cfg, role: role, step: step) == nil,
          let after = roleDistance(cfg, role: role, from: step, back: false),
          let before = roleDistance(cfg, role: role, from: step, back: true),
          before >= after, before - after <= 1, before + after >= 2
        else { return }
        followGap = after
      } else {
        guard let rank = roleHit(cfg, role: role, step: step) else { return }
        if k.followSkip == 1, rank % 2 == 1 { return }
        followRank = rank
        followGap = roleDistance(cfg, role: role, from: step, back: false) ?? 16
      }
      main = true
    } else {
      pos = keysPosition(k, step: step)
      main = keysHit(k, position: pos, hits: hits, steps: steps)
      if !main, k.ghostHits > 0 {
        let local = ((step % steps) + steps) % steps
        let gpos = ((local - k.ghostRotation % steps) % steps + steps) % steps
        ghost = euclidHit(position: gpos, hits: min(steps, k.ghostHits), steps: steps)
      }
    }
    guard main || ghost else { return }
    let sure = main && k.keepFirst && pos == 0
    if !sure, k.probability < 1, Double.random(in: 0..<1, using: &rng) > k.probability { return }

    var vel = Double(ghost ? k.ghostVelocity : k.velocity)
    if main, k.accentEvery > 1 {
      var rank = followRank
      if k.follow == 0 {
        rank = 0
        for j in 0..<max(0, pos) where keysHit(k, position: j, hits: hits, steps: steps) { rank += 1 }
      }
      let shifted = rank - max(0, k.accentOffset)
      if ((shifted % k.accentEvery) + k.accentEvery) % k.accentEvery == 0 { vel *= 1 + max(0, min(1, k.accentBoost)) }
    }
    if k.humanize > 0 { vel *= 1 - k.humanize * 0.4 * Double.random(in: 0..<1, using: &rng) }
    vel *= endFade
    guard vel >= 1 else { return }

    var list = k.chords
    if !k.susChords.isEmpty, k.susChance > 0, Double.random(in: 0..<1, using: &rng) < k.susChance { list = k.susChords }
    guard !list.isEmpty else { return }
    let notes = list[chordIndex % list.count].sorted()

    let swing = (step % 2 == 1) ? max(0, min(1, cfg.swing)) * stepDur * 0.5 : 0
    let loose = k.looseMs > 0 ? Double.random(in: 0..<1, using: &rng) * k.looseMs / 1000 : 0
    let start = time + swing + loose
    let gap = followGap ?? keysGap(k, from: step)
    let length = max(0.05, Double(gap) * stepDur * max(0.1, min(1.5, k.lengthPct / 100)) - 0.003)
    let strum = max(0, k.strumMs) / 1000
    let ch = UInt8(max(0, min(15, k.channel)))
    let v = UInt8(max(1, min(127, Int(vel))))
    for (i, n) in notes.enumerated() {
      let note = UInt8(max(0, min(127, n)))
      let at = start + Double(i) * strum
      pending.append(Pending(time: at, status: 0x90 | ch, d1: note, d2: v, part: PluginPart.keys))
      pending.append(Pending(time: at + length, status: 0x80 | ch, d1: note, d2: 0, part: PluginPart.keys))
    }
  }

  // MARK: Bass rhythm

  /// Does the kick play on this 16th step? Its pattern (a library rhythm or the Euclidean spread, with the
  /// scene's evolving nudges) is used; its chance and looseness are ignored so the bass stays steady. Returns
  /// the hit's number within the pattern (0 for the first) or nil. The kick is the first drum whose role is
  /// "kick", switched on or not.
  private func kickHit(_ cfg: MidiBedConfig, step: Int) -> Int? { roleHit(cfg, role: "kick", step: step) }

  /// The same for any drum role ("kick" or "snare"): the first drum with that role, switched on or not.
  private func roleHit(_ cfg: MidiBedConfig, role: String, step: Int) -> Int? {
    guard let i = cfg.drums.firstIndex(where: { $0.role == role }) else { return nil }
    let drum = cfg.drums[i]
    let steps = max(1, min(64, drum.steps))
    var hits = max(0, min(steps, drum.hits))
    var rotation = drum.rotation
    if i < evoHits.count {
      if hits > 0, !drum.useMask { hits = max(1, min(steps, hits + evoHits[i])) }
      rotation += evoRot[i]
    }
    let local = ((step % steps) + steps) % steps
    let pos = ((local - rotation % steps) % steps + steps) % steps
    guard drumHit(drum, position: pos, hits: hits, steps: steps) else { return nil }
    var rank = 0
    for j in 0..<pos where drumHit(drum, position: j, hits: hits, steps: steps) { rank += 1 }
    return rank
  }

  /// Steps from `step` to the next kick hit (forwards, or backwards when `back`), nil if the kick never plays.
  private func kickDistance(_ cfg: MidiBedConfig, from step: Int, back: Bool) -> Int? { roleDistance(cfg, role: "kick", from: step, back: back) }

  private func roleDistance(_ cfg: MidiBedConfig, role: String, from step: Int, back: Bool) -> Int? {
    for j in 1...64 where roleHit(cfg, role: role, step: back ? step - j : step + j) != nil { return j }
    return nil
  }

  /// Must behave exactly like bassRhythmSteps in src/bassrhythm.ts (which is unit-tested): mode 1 puts a bass
  /// note on each kick hit, mode 2 one halfway between kick hits; a note lasts lengthPct of the gap to the next hit.
  private func stepBassRhythm(step: Int, time: Double, stepDur: Double, cfg: MidiBedConfig) {
    guard let r = cfg.drone.rhythm, r.mode > 0, droneOn(cfg) else { return }
    let list = activeDroneChords(cfg)
    guard !list.isEmpty else { return }
    let chord = list[chordIndex % list.count].sorted()
    guard let root = chord.first else { return }

    var gapSteps = 0
    if r.mode == 1 {
      guard let rank = kickHit(cfg, step: step) else { return }
      if r.skip == 1, rank % 2 == 1 { return }
      gapSteps = kickDistance(cfg, from: step, back: false) ?? 16
    } else if r.mode == 2 {
      guard kickHit(cfg, step: step) == nil,
        let after = kickDistance(cfg, from: step, back: false),
        let before = kickDistance(cfg, from: step, back: true),
        before >= after, before - after <= 1, before + after >= 2
      else { return }
      gapSteps = after
    } else {
      return
    }

    var notes: [Int]
    switch r.notes {
    case 1: notes = chord
    case 2: notes = [bassHitCount % 2 == 1 ? root + 12 : root]
    default: notes = [root]
    }
    bassHitCount += 1
    // Colour notes: now and then something other than the root (never on the bar's first step).
    if let chance = r.colorChance, chance > 0, step % 16 != 0 {
      let useAlt = bassRT.alt && cfg.motion.bass.kind == 0 && !cfg.drone.altChords.isEmpty
      let colours = (useAlt ? r.altColorNotes : r.colorNotes) ?? []
      if !colours.isEmpty {
        let own = colours[chordIndex % colours.count]
        if !own.isEmpty, Double.random(in: 0..<1, using: &rng) < chance {
          notes = [own[Int.random(in: 0..<own.count, using: &rng)]]
        }
      }
    }
    notes = notes.map { max(0, min(127, $0)) }
    let ch = UInt8(max(0, min(15, cfg.drone.channel)))
    var vel = Double(cfg.drone.velocity)
    if step % 16 == 0 { vel *= 1.1 }
    vel *= endFade
    let v = UInt8(max(1, min(127, Int(vel))))
    let length = max(0.03, Double(gapSteps) * stepDur * max(0.1, min(1, r.lengthPct / 100)) - 0.003)
    for n in notes {
      pending.append(Pending(time: time, status: 0x90 | ch, d1: UInt8(n), d2: v, part: PluginPart.bass))
      pending.append(Pending(time: time + length, status: 0x80 | ch, d1: UInt8(n), d2: 0, part: PluginPart.bass))
    }
  }

  /// The planned bar line has arrived: the last hit, release everything softly and let the tails ring,
  /// then stop the transport a moment later (so the final hit and the noise are still delivered).
  private func performEnding(at time: Double, tickDur: Double, cfg: MidiBedConfig) {
    guard let plan = endPlan else {
      endTick = -1
      return
    }
    if plan.finalHit, let k = cfg.drums.first(where: { $0.role == "kick" && $0.enabled }) {
      let ch = UInt8(max(0, min(15, k.channel)))
      let note = UInt8(max(0, min(127, k.note)))
      pending.append(Pending(time: time, status: 0x90 | ch, d1: note, d2: 124, part: PluginPart.drums))
      pending.append(Pending(time: time + 0.25, status: 0x80 | ch, d1: note, d2: 0, part: PluginPart.drums))
    }
    if plan.noise, let g = plan.sample, g >= 0, let pick = synth.pickTransitionSample(group: g) {
      // a recorded swell on the last downbeat: a build-up cannot start before the end, so it plays from its loudest part
      let offset = pick.peak > 0.25 ? pick.peak : 0
      pendingNoise.append(
        PendingNoise(
          time: time, tag: 9, shape: -1, color: 0, pre: pick.peak, post: max(0, pick.seconds - pick.peak), offset: offset,
          level: plan.noiseLevel, samplePtr: pick.ptr, sampleCount: pick.count))
    } else if plan.noise {
      let bpm = max(20.0, min(300.0, cfg.bpm))
      let secs = noiseSeconds(shape: plan.noiseShape, beats: 8, bpm: bpm)
      pendingNoise.append(
        PendingNoise(time: time, tag: 9, shape: plan.noiseShape, color: 2, pre: 0, post: max(secs.post, 1.5), offset: 0, level: plan.noiseLevel))
    }
    // The loop lanes stop on the bar line too.
    for i in 0..<LoopPlayer.laneCount where laneActive[i] {
      pendingLoop.append(PendingLoop(time: time, lane: i, start: false, seconds: 0))
      laneActive[i] = false
    }
    // The held bass and pad notes end exactly on the bar line (not a lookahead early), or, when the last chord
    // is to ring on, after that many beats. A bass that was not holding anything (a rhythmic bass) and the keys
    // play the last chord once so the ending is not left to the pad alone.
    let hold = max(0, plan.holdBeats ?? 0)
    let holdSecs = hold * 60.0 / max(20.0, min(300.0, cfg.bpm))
    let releaseAt = time + holdSecs
    if hold > 0 {
      if droneOn(cfg), heldDrone.isEmpty {
        let list = activeDroneChords(cfg)
        if !list.isEmpty {
          let ch = UInt8(max(0, min(15, cfg.drone.channel)))
          let v = UInt8(max(1, min(127, cfg.drone.velocity)))
          for n in list[chordIndex % list.count] {
            let note = UInt8(max(0, min(127, n)))
            pending.append(Pending(time: time, status: 0x90 | ch, d1: note, d2: v, part: PluginPart.bass))
            pending.append(Pending(time: releaseAt, status: 0x80 | ch, d1: note, d2: 0, part: PluginPart.bass))
          }
        }
      }
      if let k = cfg.keys, k.enabled, !k.chords.isEmpty {
        let ch = UInt8(max(0, min(15, k.channel)))
        let v = UInt8(max(1, min(127, k.velocity)))
        for n in k.chords[chordIndex % k.chords.count] {
          let note = UInt8(max(0, min(127, n)))
          pending.append(Pending(time: time, status: 0x90 | ch, d1: note, d2: v, part: PluginPart.keys))
          pending.append(Pending(time: time + min(holdSecs, 4.0), status: 0x80 | ch, d1: note, d2: 0, part: PluginPart.keys))
        }
      }
    }
    for (part, held) in [(PluginPart.bass, heldDrone), (PluginPart.pad, heldPad)] {
      for h in held {
        pending.append(Pending(time: releaseAt, status: 0x80 | UInt8(h.channel), d1: UInt8(h.note), d2: 0, part: part))
      }
    }
    heldDrone = []
    heldPad = []
    ended = true
    endTick = -1
    endPlan = nil
    endFromAdvance = false
    endFade = 1
    endHoldBeats = 0
    let cb = onEnding
    DispatchQueue.main.async { cb?(["barsLeft": 0, "reason": "end"]) }
    queue.asyncAfter(deadline: .now() + 1.0 + holdSecs) { [weak self] in
      guard let self = self, self.running, self.ended else { return }
      self.stopOnQueue(soft: true)
      let done = self.onEnded
      DispatchQueue.main.async { done?() }
    }
  }

  /// Set an orchestrated stop. Works out the bar line it lands on (never closer than a beat away).
  func requestEnd(json: String) {
    guard let data = json.data(using: .utf8), let plan = try? JSONDecoder().decode(MidiBedEndRequest.self, from: data) else {
      NSLog("MidiBedEngine: could not decode end request")
      return
    }
    queue.async {
      guard self.running, let cfg = self.config, !self.ended else { return }
      let barTicks = self.ticksPerBeat * self.beatsPerBar
      let toBar = (barTicks - (self.tickIndex % barTicks)) % barTicks
      var firstBar = self.tickIndex + toBar
      if toBar < self.ticksPerBeat { firstBar += barTicks }
      var target = firstBar
      let progression = { () -> Int in
        let chordTicks = barTicks * max(1, cfg.harmony.barsPerChord)
        let loop = chordTicks * max(1, cfg.harmony.count)
        let rel = firstBar - self.chordStartTick
        let n = max(1, (rel + loop - 1) / loop)
        return self.chordStartTick + n * loop
      }
      switch plan.style {
      case 2:
        target = progression()
      case 3:
        if cfg.advance.mode > 0, self.advanceBarsLeft > 0 {
          target = max(firstBar, (self.tickIndex + toBar) + (self.advanceBarsLeft - 1) * barTicks)
        } else {
          target = progression()
        }
      default:
        break
      }
      self.endTick = target
      self.endPlan = plan
      self.endFromAdvance = false
      self.endHoldBeats = max(0, plan.holdBeats ?? 0)
      // A fill into the last bar line, when fills are on.
      if cfg.fill.enabled, !cfg.fill.palette.isEmpty { self.fillRequested = true }
      let left = (target - self.tickIndex) / barTicks
      let cb = self.onEnding
      DispatchQueue.main.async { cb?(["barsLeft": left, "reason": "set"]) }
    }
  }

  // MARK: Loop player

  private func loopSeconds(_ bars: Int, _ cfg: MidiBedConfig) -> Double {
    let beat = 60.0 / max(20.0, min(300.0, cfg.bpm))
    return Double(max(1, bars)) * Double(beatsPerBar) * beat
  }

  /// At a bar line: a lane that should play and is not yet playing starts here; one that has run its `bars`
  /// bars starts over here; one that is switched off (or whose file is gone) stops here.
  private func stepLanes(tick: Int, time: Double, tickDur: Double, cfg: MidiBedConfig) {
    let barTicks = ticksPerBeat * beatsPerBar
    for i in 0..<min(LoopPlayer.laneCount, cfg.lanes.count) {
      var lane = effective(i, cfg)
      // A pool: change to its next loop on a bar line when a scene has started (or every N bars), at a point
      // where the lane restarts anyway. The next file was decoded ahead of time, so there is no gap.
      var swapped = false
      var swapTo = ""
      if let pool = cfg.lanes[i].pool, pool.count > 1, lane.ambience != true, poolSig[i] != "" {
        if poolSince[i] < 0 { poolSince[i] = tick }
        let span = max(1, lane.bars) * barTicks
        let atBoundary = !laneActive[i] || (tick - laneStart[i]) % span == 0
        let every = cfg.lanes[i].poolEvery ?? 0
        let due = poolScene[i] || (every > 0 && tick - poolSince[i] >= every * barTicks)
        let nxt = min(max(0, poolNext[i]), pool.count - 1)
        if cfg.lanes[i].on, atBoundary, due, synth.loops.nextReady(lane: i, path: pool[nxt].path) {
          let np = pool[nxt].path
          let plain = (lane.follow ?? true) && (lane.semis ?? 0) == 0
          let seamless = plain && laneActive[i] && synth.loops.isReady(i)
          poolPick[i] = nxt
          poolScene[i] = false
          poolSince[i] = tick
          lane = effective(i, cfg)
          synth.loops.setMix(lane: i, level: Float(lane.level), pan: Float(lane.pan))
          synth.loops.setNudge(lane: i, ms: lane.nudge ?? 0)
          if seamless {
            swapTo = np
            swapped = true
            lanePath[i] = np
          } else if synth.loops.swapNow(lane: i, path: np) {
            lanePath[i] = np
            laneActive[i] = false
            swapped = true
            synth.loops.fit(lane: i, seconds: loopSeconds(lane.bars, cfg), repeats: max(1, lane.repeats), follow: lane.follow ?? true, semis: lane.semis ?? 0)
          }
          if swapped {
            poolNext[i] = pickNextPool(i, count: pool.count, mode: cfg.lanes[i].poolMode ?? 0)
            synth.loops.prepare(lane: i, path: pool[poolNext[i]].path)
          }
        }
      }
      let ready = !lane.path.isEmpty && (swapTo.isEmpty ? synth.loops.isReady(i) : true)
      let allowed = laneMayPlay(i, lane, cfg)
      if lane.ambience == true {
        // The ambience lane ignores the tempo and the bar count: it fades in when it starts and keeps going across
        // scenes (the same file stays on) until it is switched off, when it fades out slowly.
        let secs = max(0.5, lane.seconds ?? 10)
        if lane.on && ready && allowed {
          if !laneActive[i] {
            pendingLoop.append(PendingLoop(time: time, lane: i, start: true, seconds: secs, repeats: 1, fadeIn: 3.0))
            laneActive[i] = true
            laneStart[i] = tick
          }
        } else if laneActive[i] {
          pendingLoop.append(PendingLoop(time: time, lane: i, start: false, seconds: 0, fade: 3.0))
          laneActive[i] = false
        }
        continue
      }
      if lane.on && ready && allowed {
        let span = max(1, lane.bars) * barTicks
        if !laneActive[i] || swapped || (tick - laneStart[i]) % span == 0 {
          pendingLoop.append(PendingLoop(time: time, lane: i, start: true, seconds: loopSeconds(lane.bars, cfg), repeats: max(1, lane.repeats), swapPath: swapTo))
          laneActive[i] = true
          laneStart[i] = tick
        }
      } else if laneActive[i] {
        // A lane that is resting by its breathing eases out; one switched off or changed stops quickly.
        let resting = lane.on && ready && !allowed
        pendingLoop.append(PendingLoop(time: time, lane: i, start: false, seconds: 0, fade: resting ? 0.3 : 0.03))
        laneActive[i] = false
      }
    }
  }

  /// The drums count as out in the intro, in any breakdown, and when none is switched on.
  private func drumsAreOut(_ cfg: MidiBedConfig) -> Bool {
    drumIntroLeft > 0 || drumRT.alt || !cfg.drums.contains { $0.enabled }
  }

  /// Must behave exactly like laneMayPlay in src/lanebreath.ts (which is unit-tested).
  private func laneMayPlay(_ i: Int, _ lane: MidiBedLaneConfig, _ cfg: MidiBedConfig) -> Bool {
    guard let br = lane.breathe else { return true }
    switch br.mode {
    case 1: return !(i < laneRT.count && laneRT[i].alt)
    case 2: return !drumsAreOut(cfg)
    case 3: return drumsAreOut(cfg)
    default: return true
    }
  }

  /// The lane as it plays right now: for a pool lane, the current loop of its pool.
  private func effective(_ i: Int, _ cfg: MidiBedConfig) -> MidiBedLaneConfig {
    var l = cfg.lanes[i]
    if let pool = l.pool, pool.count > 1, l.ambience != true, i < poolPick.count, poolSig[i] != "" {
      let c = pool[min(max(0, poolPick[i]), pool.count - 1)]
      l.path = c.path
      l.bars = c.bars
      l.repeats = c.repeats
      l.level = c.level
      l.seconds = c.seconds
      l.nudge = c.nudge
    }
    return l
  }

  /// The pool lane's next loop: the following one in order, or the next of a shuffled bag that holds each of the
  /// others once (so nothing repeats until all have played).
  private func pickNextPool(_ i: Int, count n: Int, mode: Int) -> Int {
    if n <= 1 { return 0 }
    if mode == 1 {
      if poolBag[i].isEmpty {
        var bag = Array(0..<n).filter { $0 != poolPick[i] }
        bag.shuffle(using: &rng)
        poolBag[i] = bag
      }
      return poolBag[i].removeFirst()
    }
    return (poolPick[i] + 1) % n
  }

  /// A scene switch is waiting for its bar line: start decoding the loops it will use now, so they are ready when it
  /// lands. Only plain lanes that are switched on and whose file differs from what the lane holds; pool lanes are
  /// left alone (they use the same hold-ready slot for their own next loop).
  private func preloadLanes(_ cfg: MidiBedConfig) {
    for i in 0..<min(LoopPlayer.laneCount, cfg.lanes.count) {
      let l = cfg.lanes[i]
      guard l.on, !l.path.isEmpty, poolSig[i] == "", l.path != lanePath[i] else { continue }
      if let pool = l.pool, pool.count > 1, l.ambience != true { continue }
      synth.loops.prepare(lane: i, path: l.path)
    }
  }

  /// The lanes of a configuration just installed: load the files, set the levels, and cut a lane whose file
  /// changed (the new one starts on the next bar line when it has finished loading).
  private func applyLanes(_ cfg: MidiBedConfig) {
    for i in 0..<LoopPlayer.laneCount {
      let rawLane = i < cfg.lanes.count ? cfg.lanes[i] : nil
      if let r = rawLane, let pool = r.pool, pool.count > 1, r.ambience != true {
        // A pool lane keeps its place while the pool stays the same (so a setting change does not restart it).
        let sig = pool.map { $0.path }.joined(separator: "|") + "#\(r.poolMode ?? 0)"
        if poolSig[i] != sig {
          poolSig[i] = sig
          poolBag[i] = []
          poolPick[i] = (r.poolMode ?? 0) == 1 ? Int.random(in: 0..<pool.count, using: &rng) : 0
          poolNext[i] = pickNextPool(i, count: pool.count, mode: r.poolMode ?? 0)
          poolScene[i] = false
          poolSince[i] = -1
        }
      } else {
        poolSig[i] = ""
        poolPick[i] = 0
      }
      let lane: MidiBedLaneConfig? = rawLane == nil ? nil : effective(i, cfg)
      let path = lane?.path ?? ""
      if lanePath[i] != path {
        lanePath[i] = path
        if laneActive[i] {
          synth.loops.stop(lane: i, fade: 0.02)
          laneActive[i] = false
        }
      }
      synth.loops.load(lane: i, path: path)
      synth.loops.setMix(lane: i, level: Float(lane?.level ?? 1), pan: Float(lane?.pan ?? 0))
      synth.loops.setNudge(lane: i, ms: lane?.nudge ?? 0)
      if poolSig[i] != "", let pool = rawLane?.pool, pool.count > 1 {
        synth.loops.prepare(lane: i, path: pool[min(max(0, poolNext[i]), pool.count - 1)].path)
      }
      // A tempo change: the lane keeps its place at its new speed.
      if let l = lane { synth.loops.fit(lane: i, seconds: l.ambience == true ? max(0.5, l.seconds ?? 10) : loopSeconds(l.bars, cfg), repeats: max(1, l.repeats), follow: l.follow ?? true, semis: l.semis ?? 0) }
    }
  }

  private func drainLoops(now: Double) {
    guard !pendingLoop.isEmpty else { return }
    var later: [PendingLoop] = []
    for p in pendingLoop {
      if p.time <= now {
        // With tight timing the lane starts or stops on the exact sample the bar line falls on, the same lead after
        // its time as the notes (so a loop and the drums land together).
        let at = (config?.tightTiming ?? true) ? p.time + currentLead() : 0
        if p.start { synth.loops.start(lane: p.lane, seconds: p.seconds, repeats: p.repeats, at: at, fadeIn: p.fadeIn, swapTo: p.swapPath) } else { synth.loops.stop(lane: p.lane, fade: p.fade, at: at) }
      } else {
        later.append(p)
      }
    }
    pendingLoop = later
  }

  /// Audition a file from the library: it plays on its own at its natural speed, round and round, until
  /// `stopPreview` (or another preview). It uses a spare slot of the loop player, so it never disturbs the lanes.
  /// `seconds` is the file's length (from the library). It starts as soon as the file has been decoded.
  func previewLoop(path: String, seconds: Double, level: Double) {
    queue.async {
      self.previewToken += 1
      let token = self.previewToken
      let lane = LoopPlayer.previewLane
      let secs = max(0.2, seconds)
      self.synth.loops.load(lane: lane, path: path)
      self.synth.loops.setMix(lane: lane, level: Float(max(0, min(4, level))), pan: 0)
      self.synth.loops.fit(lane: lane, seconds: secs, repeats: 1, follow: true, semis: 0)
      DispatchQueue.main.async { self.synth.restartIfNeeded() }
      var tries = 0
      func attempt() {
        guard token == self.previewToken else { return }
        if self.synth.loops.isReady(lane) {
          self.synth.loops.start(lane: lane, seconds: secs, repeats: 1, at: 0, fadeIn: 0.02)
        } else if tries < 100 {
          tries += 1
          self.queue.asyncAfter(deadline: .now() + .milliseconds(60)) { attempt() }
        }
      }
      attempt()
    }
  }

  func stopPreview() {
    queue.async {
      self.previewToken += 1
      self.synth.loops.stop(lane: LoopPlayer.previewLane, fade: 0.08)
    }
  }

  /// Length, sample rate and channels of an audio file, for the library.
  static func probeLoop(path: String) -> [String: Any]? {
    guard let p = LoopPlayer.probe(path: path) else { return nil }
    return ["seconds": p.seconds, "sampleRate": p.sampleRate, "channels": p.channels, "peak": p.peak, "rms": p.rms, "onsets": p.onsets]
  }

  /// Evolving patterns: every `everyBars` bars each drum (except the kick) has a chance to be nudged: one hit
  /// more or fewer, or its rotation moved a step, never more than two away from its own pattern. After
  /// `returnAfter` changes it goes back to the original. Freeze pauses it (the caller checks).
  private func stepEvolve(bar: Int, cfg: MidiBedConfig) {
    let e = cfg.evolve
    guard e.everyBars > 0, bar % e.everyBars == 0 else { return }
    if evoHits.count != cfg.drums.count {
      evoHits = [Int](repeating: 0, count: cfg.drums.count)
      evoRot = [Int](repeating: 0, count: cfg.drums.count)
      evoCount = [Int](repeating: 0, count: cfg.drums.count)
    }
    for (i, d) in cfg.drums.enumerated() where d.enabled && d.role != "kick" && d.hits > 0 {
      guard Double.random(in: 0..<1, using: &rng) < e.chance else { continue }
      evoCount[i] += 1
      if evoCount[i] > max(1, e.returnAfter) {
        evoHits[i] = 0
        evoRot[i] = 0
        evoCount[i] = 0
        continue
      }
      let step = Bool.random(using: &rng) ? 1 : -1
      if Bool.random(using: &rng) {
        evoRot[i] = max(-2, min(2, evoRot[i] + step))
      } else {
        evoHits[i] = max(-2, min(2, evoHits[i] + step))
      }
    }
  }

  // MARK: Drum fills

  /// Is a fill due at this tick (a sixteenth-note step)? If so, schedule its hits as ordinary drum notes and
  /// silence the normal pattern until the downbeat. The shape of a fill is src/fill.ts (planFill).
  private func planFillIfDue(tick: Int, time: Double, tickDur: Double, cfg: MidiBedConfig) {
    let f = cfg.fill
    guard f.enabled, !f.palette.isEmpty, tick >= fillEndTick else { return }
    let barTicks = ticksPerBeat * beatsPerBar
    let pos = tick % barTicks
    let remaining = barTicks - pos
    let maxTicks = ticksPerBeat * max(1, min(2, f.maxBeats))
    var play = false

    if pos == barTicks - maxTicks {
      // The moment to decide for this bar: the start of the longest fill that could happen.
      let barIndex = (tick - padStartTick) / barTicks
      var due = f.everyBars > 0 && (barIndex + 1) % f.everyBars == 0
      if !due, f.beforeScene {
        if pendingConfig != nil, tick - pos + barTicks >= pendingLandTick { due = true } // a switch lands on the next bar line
        else if cfg.advance.mode > 0, advanceBarsLeft == 1, !cfg.frozen { due = true } // auto-advance is next
      }
      if !due, f.afterBreakdown, cfg.motion.drums.baseBars > 0, drumRT.alt, drumRT.barsLeft == 1,
        let r = drumRT.roll, r * 100 < cfg.motion.drums.chance
      {
        due = true // the drums come back at the next bar line
      }
      // During a breakdown the drums are out on purpose: no scheduled fill, except the one that leads the
      // drums back in (the afterBreakdown trigger above).
      if due, drumRT.alt, !(f.afterBreakdown && drumRT.barsLeft == 1) { due = false }
      if due, Double.random(in: 0..<1, using: &rng) < f.chance { play = true }
      if fillRequested {
        play = true
        fillRequested = false
      }
    } else if fillRequested, pos > barTicks - maxTicks, remaining >= ticksPerStep * 2 {
      // Asked for after the usual start: fit what is left of the bar.
      play = true
      fillRequested = false
    }
    guard play else { return }

    // A length of 1, 1.5 or 2 beats, within the maximum and within what is left of the bar.
    let options = f.maxBeats >= 2 ? [4, 6, 8] : [4]
    var steps = options[Int.random(in: 0..<options.count, using: &rng)]
    steps = max(2, min(steps, remaining / ticksPerStep))
    let lenTicks = steps * ticksPerStep
    let barEndTick = tick + remaining
    let startTick = barEndTick - lenTicks
    let stepDur = tickDur * Double(ticksPerStep)
    let startTime = time + Double(startTick - tick) * tickDur
    let endTime = time + Double(remaining) * tickDur

    // Which sixteenths: always the last, then random others, at the density.
    let k = max(2, min(steps, Int((1 + f.density * Double(steps - 1)).rounded())))
    var pool = Array(0..<(steps - 1))
    pool.shuffle(using: &rng)
    var slots = [steps - 1] + Array(pool.prefix(k - 1))
    slots.sort()

    var snares: [Int] = []
    var toms: [Int] = []
    for (i, v) in f.palette.enumerated() { if v.role == 0 { snares.append(i) } else { toms.append(i) } }
    toms.sort { f.palette[$0].role < f.palette[$1].role } // high to low
    guard !snares.isEmpty || !toms.isEmpty else { return }

    var tomPos = 0
    func hit(at when: Double, voice: Int, velocity: Int) {
      let v = f.palette[voice]
      let ch = UInt8(max(0, min(15, v.channel)))
      let note = UInt8(max(0, min(127, v.note)))
      pending.append(Pending(time: when, status: 0x90 | ch, d1: note, d2: UInt8(max(1, min(127, velocity))), part: PluginPart.drums))
      pending.append(Pending(time: when + 0.09, status: 0x80 | ch, d1: note, d2: 0, part: PluginPart.drums))
    }
    for (i, s) in slots.enumerated() {
      let p = slots.count > 1 ? Double(i) / Double(slots.count - 1) : 1
      var voice: Int
      if toms.isEmpty {
        voice = snares[Int.random(in: 0..<snares.count, using: &rng)]
      } else if snares.isEmpty {
        voice = toms[tomPos]
      } else {
        voice = Double.random(in: 0..<1, using: &rng) < 0.35 + 0.2 * p ? snares[Int.random(in: 0..<snares.count, using: &rng)] : toms[tomPos]
      }
      if !toms.isEmpty, Double.random(in: 0..<1, using: &rng) < 0.6 { tomPos = min(toms.count - 1, tomPos + 1) }
      let base = Double(f.palette[voice].velocity)
      let vel = Int((base * (0.7 + 0.4 * p) * (0.92 + 0.16 * Double.random(in: 0..<1, using: &rng))).rounded())
      // Swing like the groove: every second sixteenth of the bar is pushed later (the fill ends on a bar line,
      // so the step number counted from the bar's start has the same odd/even pattern as the groove's).
      let stepInBar = (startTick / ticksPerStep) + s
      let swingDelay = (stepInBar % 2 == 1) ? max(0, min(1, cfg.swing)) * stepDur * 0.5 : 0
      hit(at: startTime + Double(s) * stepDur + swingDelay, voice: voice, velocity: vel)
    }
    // The last hit lands on the downbeat of the next bar, where the normal pattern comes back.
    let finalVoice = toms.isEmpty ? snares[0] : toms[toms.count - 1]
    hit(at: endTime, voice: finalVoice, velocity: Int((Double(f.palette[finalVoice].velocity) * 1.15).rounded()))

    fillStartTick = startTick
    fillEndTick = barEndTick
  }

  /// Standard Euclidean spread: hit when (pos * hits) mod steps < hits.
  /// Does this drum play at `position` of its cycle? A library rhythm uses its fixed mask; otherwise the
  /// Euclidean spread of `hits` over `steps`.
  private func drumHit(_ drum: MidiBedDrumConfig, position: Int, hits: Int, steps: Int) -> Bool {
    if drum.useMask { return position >= 0 && position < 62 && ((drum.mask >> position) & 1) == 1 }
    return euclidHit(position: position, hits: hits, steps: steps)
  }

  private func euclidHit(position: Int, hits: Int, steps: Int) -> Bool {
    if hits <= 0 { return false }
    return (position * hits) % steps < hits
  }

  // MARK: Transitions

  /// The bar line a scene switch asked for now lands on: the next bar line, the end of the progression
  /// (the chord loop comes back to its first chord, counted from the scene start), or the end of the scene
  /// (the auto-advance countdown when there is one, else the end of the progression).
  private func landingTick(_ cfg: MidiBedConfig) -> Int {
    let barTicks = ticksPerBeat * beatsPerBar
    let toBar = (barTicks - (tickIndex % barTicks)) % barTicks
    let first = tickIndex + toBar
    func progression() -> Int {
      let chordTicks = barTicks * max(1, cfg.harmony.barsPerChord)
      let loop = chordTicks * max(1, cfg.harmony.count)
      let rel = first - chordStartTick
      if rel <= 0 { return first }
      return chordStartTick + ((rel + loop - 1) / loop) * loop
    }
    switch cfg.sceneChangeAt {
    case 1:
      return progression()
    case 2:
      if cfg.advance.mode > 0, advanceBarsLeft > 0 { return first + (advanceBarsLeft - 1) * barTicks }
      return progression()
    default:
      return first
    }
  }

  /// The time (the engine's clock) a tick will be processed.
  private func timeOfTick(_ tick: Int, _ cfg: MidiBedConfig) -> Double {
    let tickDur = 60.0 / (max(20.0, min(300.0, cfg.bpm)) * Double(ticksPerBeat))
    return nextTickTime + Double(tick - tickIndex) * tickDur
  }

  /// When the next bar line falls, in the engine's clock.
  private func nextBarTime(_ cfg: MidiBedConfig) -> Double {
    let barTicks = ticksPerBeat * beatsPerBar
    let tickDur = 60.0 / (max(20.0, min(300.0, cfg.bpm)) * Double(ticksPerBeat))
    let toBar = (barTicks - (tickIndex % barTicks)) % barTicks
    return nextTickTime + Double(toBar) * tickDur
  }

  /// Seconds of lead-up (before the bar line) and tail (after it) for a shape.
  private func noiseSeconds(shape: Int, beats: Double, bpm: Double) -> (pre: Double, post: Double) {
    let len = max(0.25, beats) * 60.0 / bpm
    switch shape {
    case 0: return (len, len)                       // Wave: rises into the bar, falls away after
    case 1: return (len, 0.18)                      // Wind: rises into the bar, then a short cut
    case 2: return (0, max(len, 1.5))               // Thunder
    case 3: return (0, max(min(len, 3.0), 0.7))     // Boom
    default: return (0, len)                        // Crash
    }
  }

  /// Must behave exactly like `planTransition` in src/transitions.ts (which is unit-tested):
  /// enough room -> the lead-in plays, joining its sweep part-way if it is late; too close
  /// (less than minLeadBeats) -> only the "downer" on the bar: Wave its falling half, Wind a Crash.
  /// Place a recorded swell so that its loudest part lands on `barTime`.
  private func scheduleSwell(_ pick: (ptr: UnsafePointer<Float>, count: Int, peak: Double, seconds: Double), tag: Int, barTime: Double, level: Double, cfg: MidiBedConfig) {
    let bpm = max(20.0, min(300.0, cfg.bpm))
    let beat = 60.0 / bpm
    let now = ProcessInfo.processInfo.systemUptime
    let tp = pick.peak
    if cfg.transitions.swellOnBar == true {
      pendingNoise.append(
        PendingNoise(
          time: max(now, barTime), tag: tag, shape: -1, color: 0, pre: tp, post: max(0, pick.seconds - tp), offset: 0, level: level,
          samplePtr: pick.ptr, sampleCount: pick.count))
      return
    }
    var offset = 0.0
    if tp > 0.25 {
      let remaining = barTime - now
      offset = remaining >= cfg.transitions.minLeadBeats * beat ? max(0, tp - remaining) : tp
    }
    let startTime = max(now, barTime - (tp - offset))
    pendingNoise.append(
      PendingNoise(
        time: startTime, tag: tag, shape: -1, color: 0, pre: tp, post: max(0, pick.seconds - tp), offset: offset, level: level,
        samplePtr: pick.ptr, sampleCount: pick.count))
  }

  private func scheduleTransition(_ slot: MidiBedTransitionSlot, tag: Int, barTime: Double, cfg: MidiBedConfig, preset: (ptr: UnsafePointer<Float>, count: Int, peak: Double, seconds: Double)? = nil) {
    guard slot.on else { return }
    let bpm = max(20.0, min(300.0, cfg.bpm))
    let beat = 60.0 / bpm
    let now = ProcessInfo.processInfo.systemUptime
    // A swell from a sound pack: placed so its loudest part lands on the bar line. One that is loud at once plays ON the
    // bar; one that builds up starts early (joining part-way if there is not time, or only what follows its loudest part
    // when the bar is too close, like the noise lead-ins).
    if let g = slot.sample, g >= 0 {
      if let pick = preset ?? synth.pickTransitionSample(group: g) {
        scheduleSwell(pick, tag: tag, barTime: barTime, level: slot.level, cfg: cfg)
        return
      }
    }
    var shape = slot.shape
    var (pre, post) = noiseSeconds(shape: shape, beats: slot.beats, bpm: bpm)
    var offset = 0.0
    if pre > 0 {
      let remaining = barTime - now
      if remaining >= cfg.transitions.minLeadBeats * beat {
        offset = max(0, pre - remaining)
      } else if shape == 0 {
        offset = pre
      } else {
        shape = 4
        (pre, post) = noiseSeconds(shape: 4, beats: slot.beats, bpm: bpm)
        offset = 0
      }
    }
    pendingNoise.append(
      PendingNoise(
        time: max(now, barTime - (pre - offset)), tag: tag, shape: shape, color: slot.color,
        pre: pre, post: post, offset: offset, level: slot.level))
  }

  /// Hear a swell from a sound-pack group right now, from its start.
  func playPackTransitionNow(group: Int, level: Double) {
    queue.async {
      guard let pick = self.synth.pickTransitionSample(group: group) else { return }
      self.synth.postNoise(shape: -1, color: 0, pre: pick.peak, post: max(0, pick.seconds - pick.peak), offset: 0, level: level, samplePtr: pick.ptr, sampleCount: pick.count)
    }
  }

  /// Play a transition right now, for hearing what a setting sounds like.
  func playTransitionNow(shape: Int, color: Int, beats: Double, level: Double) {
    queue.async {
      let bpm = max(20.0, min(300.0, self.config?.bpm ?? 88))
      let secs = self.noiseSeconds(shape: shape, beats: beats, bpm: bpm)
      self.synth.postNoise(shape: shape, color: color, pre: secs.pre, post: secs.post, offset: 0, level: level)
    }
  }

  private func drainNoise(now: Double) {
    guard !pendingNoise.isEmpty else { return }
    var later: [PendingNoise] = []
    let noiseLead = (config?.tightTiming ?? true) ? currentLead() : 0
    for n in pendingNoise {
      if n.time + noiseLead <= now {
        synth.postNoise(shape: n.shape, color: n.color, pre: n.pre, post: n.post, offset: n.offset, level: n.level, samplePtr: n.samplePtr, sampleCount: n.sampleCount)
      } else {
        later.append(n)
      }
    }
    pendingNoise = later
  }

  // MARK: Auto-advance

  /// Which scene comes next, or -1. Must behave like `pickTarget` in src/advance.ts (unit-tested).
  private func pickAdvanceTarget(_ cfg: MidiBedConfig) -> Int {
    let n = sceneConfigs.count
    guard cfg.advance.mode > 0, cfg.advance.mode != 4, n >= 2 else { return -1 }
    switch cfg.advance.mode {
    case 1:
      return (cfg.sceneIndex + 1) % n
    case 2:
      let t = cfg.advance.target
      return (t == cfg.sceneIndex || t < 0 || t >= n) ? (cfg.sceneIndex + 1) % n : t
    default:
      let others = (0..<n).filter { $0 != cfg.sceneIndex }
      return others.randomElement(using: &rng) ?? -1
    }
  }

  private func emitScene(index: Int, reason: String) {
    let body: [String: Any?] = ["index": index, "barsLeft": advanceBarsLeft, "target": advanceTarget, "reason": reason]
    let cb = onScene
    DispatchQueue.main.async { cb?(body) }
  }

  /// Called at every bar line, before any pending scene switch is installed. Must behave like
  /// `stepAdvance` in src/advance.ts (unit-tested): the scene plays exactly `bars` bars, then the
  /// next scene begins on that bar line. Frozen: the count holds. A switch the player has already
  /// asked for wins. The new scene's entrance sound is scheduled in advance, so a lead-in gets its
  /// full rise.
  private func stepAdvance(atTick tick: Int) {
    guard let cfg = config else { return }
    let bars = cfg.advance.mode > 0 ? cfg.advance.bars : 0
    if bars <= 0 {
      advanceBarsLeft = 0
      // staying on the scene sets aside an ending the scene had set up
      if endFromAdvance {
        endTick = -1
        endPlan = nil
        endFromAdvance = false
        endFade = 1
        endHoldBeats = 0
      }
      return
    }
    guard tick - padStartTick > 0, pendingConfig == nil else { return }
    var left = advanceBarsLeft <= 0 ? bars : min(advanceBarsLeft, bars)
    if cfg.frozen || chordHeld {
      // a frozen scene does not run out, so neither does the ending it set up
      if endFromAdvance, endTick >= 0 { endTick += ticksPerBeat * beatsPerBar }
      advanceBarsLeft = left
      emitScene(index: cfg.sceneIndex, reason: "tick")
      return
    }
    left -= 1
    // "End the piece": the scene plays its bars, and the ending lands on the bar line where it would have moved on.
    if cfg.advance.mode == 4, !ended, endTick < 0 || endFromAdvance {
      let barTicks = ticksPerBeat * beatsPerBar
      var plan = cfg.advance.ending ?? MidiBedEndRequest(style: 3, fadeBars: 0, finalHit: true, noise: true, holdBeats: nil, noiseShape: 3, noiseLevel: 0.6)
      plan.style = 3
      endPlan = plan
      endTick = tick + max(0, left) * barTicks
      endFromAdvance = true
      endHoldBeats = max(0, plan.holdBeats ?? 0)
      // a fill into the last bar line, when fills are on
      if left == 1, cfg.fill.enabled, !cfg.fill.palette.isEmpty { fillRequested = true }
    }
    if advanceTarget < 0 || advanceTarget >= sceneConfigs.count { advanceTarget = pickAdvanceTarget(cfg) }
    let target = advanceTarget
    if left <= 0 {
      advanceBarsLeft = 0
      if target >= 0, target < sceneConfigs.count {
        pendingConfig = sceneConfigs[target]
        pendingLandTick = tick
        pendingIsAuto = true
      }
    } else {
      advanceBarsLeft = left
    }

    // The entrance sound of the scene we are going to.
    if target >= 0, target < sceneConfigs.count, !advanceEntranceScheduled {
      let next = sceneConfigs[target]
      let slot = next.transitions.entrance
      if slot.on {
        let bpm = max(20.0, min(300.0, cfg.bpm))
        let barDur = 60.0 / bpm * Double(beatsPerBar)
        let pre = noiseSeconds(shape: slot.shape, beats: slot.beats, bpm: bpm).pre
        let boundaryTime = nextTickTime + Double(left) * barDur
        if boundaryTime - pre < nextTickTime + barDur {
          scheduleTransition(slot, tag: 0, barTime: boundaryTime, cfg: next)
          advanceEntranceScheduled = true
        }
      }
    }
    // The scene it is going to: get its loops decoded during the last bars (asking again is harmless).
    if left > 0, left <= 4, target >= 0, target < sceneConfigs.count { preloadLanes(sceneConfigs[target]) }
    if left > 0 { emitScene(index: cfg.sceneIndex, reason: "tick") }
  }

  // MARK: Recurring sound

  /// Bars between recurring sounds.
  private func recurringSpacing(_ cfg: MidiBedConfig) -> Int {
    let r = cfg.transitions.recurring
    return r.when == 0 ? max(1, r.everyBars) : max(1, cfg.harmony.barsPerChord) * max(1, cfg.harmony.count)
  }

  /// Decide, once, what the next boundary will play (or whether it lets its turn pass).
  private func rollRecurring(_ rec: MidiBedRecurring) {
    recurScheduled = false
    recurPick = nil
    recurPlay = Double.random(in: 0..<1, using: &rng) * 100 < rec.chance
    guard recurPlay else { return }
    if let g = rec.sample, g >= 0 {
      // a swell from a sound pack: chosen now, so its lead-up (where its loudest part is) is known
      recurPick = synth.pickTransitionSample(group: g)
      if recurPick != nil { return }
    }
    let allowed = (0..<5).filter { rec.shapeMask & (1 << $0) != 0 }
    if rec.vary == 1, let pick = allowed.randomElement(using: &rng) {
      recurShape = pick
    } else if rec.vary == 2, !allowed.isEmpty {
      recurShape = allowed[recurTurn % allowed.count]
      recurTurn += 1
    } else {
      recurShape = rec.shape
    }
    recurColor = rec.colorMode == 1 ? Int.random(in: 0..<3, using: &rng) : rec.color
  }

  /// Must behave exactly like `simulateRecurring` in src/transitions.ts (which is unit-tested).
  /// Called at every bar line after the scene's first, with the bar number counted from the
  /// scene start. A sound is scheduled at the first bar line whose bar contains its start
  /// (its boundary minus its lead-up); if that moment has already passed, scheduleTransition
  /// makes it join its sweep part-way.
  private func stepRecurring(time: Double, bar r: Int, cfg: MidiBedConfig) {
    let rec = cfg.transitions.recurring
    guard rec.on else {
      recurPlay = false
      return
    }
    let spacing = recurringSpacing(cfg)
    // 1. A sound already waiting goes out first, if its start falls in this bar. (A sound that
    //    plays ON the boundary is due at the very bar line where that boundary is reached, so it
    //    must be scheduled BEFORE the next boundary is rolled, or the roll would replace it.)
    scheduleRecurringIfDue(time: time, bar: r, cfg: cfg)
    // 2. Reaching a boundary: decide the next one, and schedule it at once if it is already due.
    if recurBoundary <= r {
      recurBoundary = (r / spacing + 1) * spacing
      rollRecurring(rec)
      scheduleRecurringIfDue(time: time, bar: r, cfg: cfg)
    }
  }

  private func scheduleRecurringIfDue(time: Double, bar r: Int, cfg: MidiBedConfig) {
    guard recurPlay, !recurScheduled else { return }
    let rec = cfg.transitions.recurring
    let bpm = max(20.0, min(300.0, cfg.bpm))
    let barDur = 60.0 / bpm * Double(beatsPerBar)
    let pre = recurPick != nil ? (recurPick!.peak > 0.25 ? recurPick!.peak : 0) : noiseSeconds(shape: recurShape, beats: rec.beats, bpm: bpm).pre
    let boundaryTime = time - Double(r) * barDur + Double(recurBoundary) * barDur
    if boundaryTime - pre < time + barDur {
      let slot = MidiBedTransitionSlot(on: true, shape: recurShape, color: recurColor, beats: rec.beats, level: rec.level, sample: recurPick != nil ? (rec.sample ?? -1) : nil)
      scheduleTransition(slot, tag: 3, barTime: boundaryTime, cfg: cfg, preset: recurPick)
      recurScheduled = true
    }
  }

  // MARK: Breathing

  /// The notes to play: the other version only when the rule's alternate IS another
  /// version (kind 0). A drop-out (kind 1) keeps the normal notes; the layer is just off.
  private func activeDroneChords(_ cfg: MidiBedConfig) -> [[Int]] {
    bassRT.alt && cfg.motion.bass.kind == 0 && !cfg.drone.altChords.isEmpty ? cfg.drone.altChords : cfg.drone.chords
  }

  private func activePadChords(_ cfg: MidiBedConfig) -> [[Int]] {
    padRT.alt && cfg.motion.pad.kind == 0 && !cfg.pad.altChords.isEmpty ? cfg.pad.altChords : cfg.pad.chords
  }

  /// Switched on AND not currently dropped out by its breathing rule.
  private func droneOn(_ cfg: MidiBedConfig) -> Bool {
    cfg.drone.enabled && !(bassRT.alt && cfg.motion.bass.kind == 1)
  }

  private func padOn(_ cfg: MidiBedConfig) -> Bool {
    cfg.pad.enabled && !(padRT.alt && cfg.motion.pad.kind == 1)
  }

  /// A drum plays if it is switched on and the current breakdown (if one is in
  /// progress) does not silence it.
  private func drumIsOn(_ d: MidiBedDrumConfig, _ cfg: MidiBedConfig) -> Bool {
    guard d.enabled else { return false }
    if drumIntroLeft > 0 { return false }
    guard drumRT.alt else { return true }
    switch cfg.motion.drums.style {
    case 1: return !(d.role == "kick" || d.role == "snare")
    case 2: return d.role == "kick"
    default: return false
    }
  }

  /// Must behave exactly like `stepRule` in src/motion.ts (which is unit-tested).
  private func stepRule(_ rt: inout RuleRuntime, baseBars: Int, altBars: Int, chance: Double) -> Bool {
    if baseBars <= 0 {
      let changed = rt.alt
      rt = RuleRuntime(alt: false, barsLeft: 0)
      return changed
    }
    if rt.barsLeft <= 0 { rt.barsLeft = rt.alt ? max(1, altBars) : baseBars }
    rt.barsLeft -= 1
    if rt.barsLeft > 0 { return false }
    var changed = false
    let r = rt.roll ?? Double.random(in: 0..<1, using: &rng)
    rt.roll = nil
    if r * 100 < chance {
      rt.alt.toggle()
      changed = true
    }
    rt.barsLeft = rt.alt ? max(1, altBars) : baseBars
    return changed
  }

  /// A new scene (or Play) starts every rule from its normal state.
  private func resetMotion(_ cfg: MidiBedConfig) {
    bassRT = RuleRuntime(alt: false, barsLeft: max(0, cfg.motion.bass.baseBars))
    padRT = RuleRuntime(alt: false, barsLeft: max(0, cfg.motion.pad.baseBars))
    drumRT = RuleRuntime(alt: false, barsLeft: max(0, cfg.motion.drums.baseBars))
    // An intro: the scene starts with the drums OUT for `introBars` bars (alt shows them as out); stepMotion
    // brings them in at full strength on the bar line, then the normal rules carry on from there.
    drumIntroLeft = max(0, cfg.motion.drums.introBars)
    if drumIntroLeft > 0 {
      drumRT = RuleRuntime(alt: true, barsLeft: 0)
      drumLevels = [Double](repeating: 0, count: cfg.drums.count)
    }
    // Each loop lane starts its breathing from the top of the scene.
    laneRT = (0..<LoopPlayer.laneCount).map { i in
      var rt = RuleRuntime()
      if i < cfg.lanes.count, let br = cfg.lanes[i].breathe, br.mode == 1 { rt.barsLeft = max(0, br.onBars) }
      return rt
    }
    // Lead-ins the old scene had scheduled but not started are dropped (the new scene's own
    // scene-start sound, tag 0, is kept: it is due on this very bar line).
    pendingNoise.removeAll { $0.tag != 0 }
    // The recurring sound: the first boundary is skipped, so nothing recurring plays in the first loop.
    // Pool lanes move on to their next loop when a scene starts, and count their bars from here.
    for i in 0..<LoopPlayer.laneCount {
      poolScene[i] = true
      poolSince[i] = -1
    }
    recurBoundary = recurringSpacing(cfg)
    recurPlay = false
    recurScheduled = true
    recurTurn = 0
    // Solo mode with carry-on keeps its place through a scene change.
    if !(cfg.dancer.mode == 1 && cfg.dancer.carryOn) {
      dancerWait = 0
      dancerTurn = 0
    }
    advanceBarsLeft = cfg.advance.mode > 0 ? max(0, cfg.advance.bars) : 0
    advanceTarget = pickAdvanceTarget(cfg)
    // A new scene that does not end the piece cancels the ending the previous scene had set up.
    if endFromAdvance, cfg.advance.mode != 4 {
      endTick = -1
      endPlan = nil
      endFromAdvance = false
      endFade = 1
      endHoldBeats = 0
    }
    evoHits = [Int](repeating: 0, count: cfg.drums.count)
    evoRot = [Int](repeating: 0, count: cfg.drums.count)
    evoCount = [Int](repeating: 0, count: cfg.drums.count)
    bassHitCount = 0
    advanceEntranceScheduled = false
    emitMotion("reset")
    emitScene(index: cfg.sceneIndex, reason: "tick")
  }

  /// At each bar line: count down the space, and when it is over play the next phrase.
  private func stepDancer(at time: Double, tickDur: Double, cfg: MidiBedConfig) {
    let d = cfg.dancer
    guard d.enabled, !d.phrases.isEmpty else {
      if dancerWait == 0 { restBreath() }
      dancerWait = 0
      return
    }
    if dancerWait > 0 { dancerWait -= 1 }
    guard dancerWait == 0 else { return }
    let n = d.phrases.count
    var idx = 0
    if d.pick == 0 {
      idx = dancerTurn % n
      dancerTurn += 1
    } else if d.pick == 1 {
      idx = Int.random(in: 0..<n, using: &rng)
      // Never the same phrase twice running (when there is a choice).
      if n > 1, idx == dancerLast { idx = (idx + 1 + Int.random(in: 0..<(n - 1), using: &rng)) % n }
    } else if d.pick == 3 {
      // Back and forth through the pool (it runs from sparse to busy in solo mode).
      let period = max(1, 2 * (n - 1))
      let t = dancerTurn % period
      idx = t < n ? t : period - t
      dancerTurn += 1
    }
    dancerLast = idx
    let phrase = d.phrases[idx]
    // The phrase's own bars, then the response space (the same again, times spaceMult).
    if d.mode == 1 {
      // Solo: the phrase, then the rest (0 = the next phrase follows straight on).
      dancerWait = max(1, phrase.span) + max(0, d.restBars)
    } else {
      dancerWait = max(1, phrase.span) * (1 + max(1, d.spaceMult))
    }
    let stepDur = tickDur * Double(ticksPerStep)
    let ch = UInt8(max(0, min(15, d.channel)))
    let legato = Double(max(0, min(100, d.legato))) / 100
    let events = phrase.events.filter { $0.count >= 4 }
    // Breath, one for each run of joined notes. Not where another part's sound would swell along with it.
    let shared = [cfg.drone.channel, cfg.pad.channel, cfg.keys?.channel ?? -1].contains(d.channel) && !plugReady[PluginPart.dancer]
    let breath = shared ? 0 : max(0, min(1, d.breath ?? 0))
    let breathCC = max(1, min(119, d.breathCC ?? 11))
    if breath == 0 || (breathLeft != nil && breathLeft != breathCC) { restBreath() }
    if breath > 0 {
      breathLeft = breathCC
      for run in PlayerBreath.runs(events) {
        let from = time + Double(run.start) * stepDur
        let seconds = Double(run.end - run.start) * stepDur
        var t = 0.0, last = -1
        while t < seconds {
          let v = PlayerBreath.value(t / seconds, seconds: seconds, amount: breath)
          if v != last {
            pending.append(Pending(time: t == 0 ? from - 0.002 : from + t, status: 0xB0 | ch, d1: UInt8(breathCC), d2: UInt8(v), part: PluginPart.dancer))
            last = v
          }
          t += 0.03
        }
      }
    }
    for (i, e) in events.enumerated() {
      let startStep = max(0, e[0])
      let start = time + Double(startStep) * stepDur
      let len = Double(max(1, e[1]))
      let note = UInt8(max(0, min(127, e[2])))
      let vel = UInt8(max(1, min(127, e[3])))
      var off = start + len * stepDur * 0.92
      // Legato: when the next note follows straight on, let this one overlap it a little, so a mono sound
      // joins them and a sampled instrument does not breathe between them.
      if legato > 0, i + 1 < events.count, events[i + 1][0] == startStep + Int(len) {
        let joined = start + len * stepDur + 0.03
        off += (joined - off) * legato
      }
      // Pitch: vibrato, scoop and fall-off, sent as pitch bend (and the mod wheel for vibrato in mode 1).
      let dur = off - start
      let range = Double(max(1, min(48, d.bendRange)))
      let bends = d.bendChance > 0 && Double.random(in: 0..<1, using: &rng) < d.bendChance
      let scoop = bends ? d.scoopCents : 0
      // A fall-off belongs at the END of a phrase, before a rest: the last note, or one the next note
      // does not follow straight on from. Never in the middle of a joined run.
      let phraseEnd = i + 1 >= events.count || events[i + 1][0] != startStep + Int(len)
      let fall = (bends && phraseEnd) ? d.fallCents : 0
      // A dip is an occasional sag partway through a LONG note (a beat and a half or more).
      let dip = (d.dipCents > 0 && Int(len) >= 6 && Double.random(in: 0..<1, using: &rng) < d.dipChance) ? d.dipCents : 0
      let dipAt = dur * Double.random(in: 0.40..<0.65, using: &rng)
      let vibrato = d.vibratoCents
      if scoop > 0 || fall > 0 || dip > 0 || vibrato > 0 {
        func pb(_ cents: Double) -> (UInt8, UInt8) {
          let v = Int((8192 + cents / (range * 100) * 8192).rounded())
          let c = max(0, min(16383, v))
          return (UInt8(c & 0x7F), UInt8((c >> 7) & 0x7F))
        }
        var t = 0.0
        var lastPB = -1
        var lastMod = -1
        let stepSec = 0.012
        while t <= dur {
          var cents = 0.0
          if scoop > 0 {
            let k = min(1, t / max(0.01, d.scoopSec))
            cents -= scoop * (1 - k) * (1 - k)
          }
          if fall > 0 {
            let fs = dur - d.fallSec
            if t > fs {
              let k = min(1, (t - fs) / max(0.01, d.fallSec))
              cents -= fall * k * k
            }
          }
          if dip > 0 {
            let dt = max(0.03, d.dipSec)
            let x = (t - dipAt) / dt
            func ease(_ v: Double) -> Double { let c = max(0, min(1, v)); return c * c * (3 - 2 * c) }
            if x > 0 && x < 2 { cents -= dip * (x <= 1 ? ease(x) : 1 - ease(x - 1)) }
          }
          var vib = 0.0
          if vibrato > 0, t > d.vibratoDelay {
            let ramp = min(1, (t - d.vibratoDelay) / 0.15)
            vib = vibrato * ramp * sin(2 * Double.pi * d.vibratoHz * (t - d.vibratoDelay))
          }
          let total = d.vibratoMode == 0 ? cents + vib : cents
          let (lsb, msb) = pb(total)
          let packed = Int(msb) << 7 | Int(lsb)
          if packed != lastPB {
            // the first one goes just before the note so it starts already bent
            let when = t == 0 ? start - 0.003 : start + t
            pending.append(Pending(time: when, status: 0xE0 | ch, d1: lsb, d2: msb, part: PluginPart.dancer))
            lastPB = packed
          }
          if d.vibratoMode == 1, vibrato > 0 {
            let ramp = t > d.vibratoDelay ? min(1, (t - d.vibratoDelay) / 0.2) : 0
            let m = Int((min(1, vibrato / 100) * 127 * ramp).rounded())
            if m != lastMod {
              pending.append(Pending(time: start + t, status: 0xB0 | ch, d1: 1, d2: UInt8(m), part: PluginPart.dancer))
              lastMod = m
            }
          }
          t += stepSec
        }
        // Back to the centre when the note ends, unless the next note follows straight on and sets its own.
        let nextStarts = i + 1 < events.count ? time + Double(max(0, events[i + 1][0])) * stepDur : Double.infinity
        if nextStarts - off > 0.15 {
          let (lsb, msb) = pb(0)
          pending.append(Pending(time: off + 0.03, status: 0xE0 | ch, d1: lsb, d2: msb, part: PluginPart.dancer))
          if d.vibratoMode == 1 { pending.append(Pending(time: off + 0.03, status: 0xB0 | ch, d1: 1, d2: 0, part: PluginPart.dancer)) }
        }
      }
      pending.append(Pending(time: start, status: 0x90 | ch, d1: note, d2: vel, part: PluginPart.dancer))
      pending.append(Pending(time: off, status: 0x80 | ch, d1: note, d2: 0, part: PluginPart.dancer))
    }
  }

  /// The control change MidiDancer's breath last moved, so it can be put back to full and nothing is left quiet.
  private func restBreath() {
    guard let cc = breathLeft, let cfg = config else { return }
    breathLeft = nil
    emit(0xB0 | UInt8(max(0, min(15, cfg.dancer.channel))), UInt8(cc), 127, part: PluginPart.dancer)
  }

  private func emitMotion(_ reason: String) {
    let body: [String: Any?] = ["bass": bassRT.alt, "pad": padRT.alt, "drums": drumRT.alt, "reason": reason]
    let cb = onMotion
    DispatchQueue.main.async { cb?(body) }
  }

  private func stepMotion(at time: Double, cfg: MidiBedConfig) {
    var changed = false
    let m = cfg.motion
    if stepRule(&bassRT, baseBars: m.bass.baseBars, altBars: m.bass.altBars, chance: m.bass.chance) {
      changed = true
      if m.bass.kind == 1 {
        // Drop-out: going out eases out through updateFades. Coming back is immediate:
        // full level, notes on right now, on the bar line.
        if !bassRT.alt, cfg.drone.enabled {
          droneLevel = 1
          if !heldDrone.isEmpty { sendChannelLevel(cfg.drone.channel, force: true) }
          reconcileDrone(keepLevel: true, immediate: true)
        }
      } else if cfg.drone.enabled {
        // The bass notes change right now, on the bar line; shared notes keep sounding.
        reconcileDrone(keepLevel: true)
      }
    }
    if stepRule(&padRT, baseBars: m.pad.baseBars, altBars: m.pad.altBars, chance: m.pad.chance) {
      changed = true
      let list = activePadChords(cfg)
      if m.pad.kind == 1 {
        if !padRT.alt, cfg.pad.enabled, !list.isEmpty {
          padLevel = 1
          if !heldPad.isEmpty { sendChannelLevel(cfg.pad.channel, force: true) }
          playPad(list[chordIndex % list.count], pad: cfg.pad, at: time, retrigger: false, immediate: true)
        }
      } else if cfg.pad.enabled, !list.isEmpty {
        playPad(list[chordIndex % list.count], pad: cfg.pad, at: time, retrigger: false)
      }
    }
    // A drum breakdown needs no note changes: drumIsOn() decides who plays and the
    // drum fade times ease them out and back in.
    if drumIntroLeft > 0 {
      drumIntroLeft -= 1
      if drumIntroLeft == 0 {
        // The intro is over: the drums land at full strength on this bar line.
        drumRT = RuleRuntime(alt: false, barsLeft: max(0, m.drums.baseBars))
        changed = true
        for (i, d) in cfg.drums.enumerated() where i < drumLevels.count && drumIsOn(d, cfg) {
          drumLevels[i] = 1
        }
      }
    } else if stepRule(&drumRT, baseBars: m.drums.baseBars, altBars: m.drums.breakBars, chance: m.drums.chance) {
      changed = true
      if !drumRT.alt {
        // Coming back from a breakdown: the drums land at FULL strength on this bar
        // line, so the kick hits on the downbeat. Easing them in over the drum fade
        // time would leave that first kick nearly silent. (Going INTO a breakdown
        // still eases out. This runs before this tick's drum step plays.)
        for (i, d) in cfg.drums.enumerated() where i < drumLevels.count && drumIsOn(d, cfg) {
          drumLevels[i] = 1
        }
      }
    }
    // Loop lanes that breathe in their own cycle (the ones tied to the drums just follow drumRT in stepLanes).
    for i in 0..<min(LoopPlayer.laneCount, cfg.lanes.count) {
      guard let br = cfg.lanes[i].breathe, br.mode == 1 else { continue }
      _ = stepRule(&laneRT[i], baseBars: br.onBars, altBars: br.offBars, chance: br.chance)
    }
    // Lookahead: on the FINAL bar of a drum phase, settle the chance roll for the coming
    // change now (once), so a lead-in can rise into it. At the end of the normal phase
    // the change is a BREAK; at the end of a breakdown it is the RETURN (kick on the downbeat).
    if m.drums.baseBars > 0, drumIntroLeft == 0, drumRT.barsLeft == 1, drumRT.roll == nil {
      let r = Double.random(in: 0..<1, using: &rng)
      drumRT.roll = r
      if r * 100 < m.drums.chance {
        let tickDur = 60.0 / (max(20.0, min(300.0, cfg.bpm)) * Double(ticksPerBeat))
        let barDur = tickDur * Double(ticksPerBeat * beatsPerBar)
        if drumRT.alt {
          scheduleTransition(cfg.transitions.drumReturn, tag: 1, barTime: time + barDur, cfg: cfg)
        } else {
          scheduleTransition(cfg.transitions.drumBreak, tag: 2, barTime: time + barDur, cfg: cfg)
        }
      }
    }
    if changed { emitMotion("flip") }
  }

  // MARK: Fades

  private func stepLevel(_ level: Double, up: Bool, dt: Double, fadeIn: Double, fadeOut: Double) -> Double {
    if up {
      return fadeIn <= 0 ? 1 : min(1, level + dt / fadeIn)
    }
    return fadeOut <= 0 ? 0 : max(0, level - dt / fadeOut)
  }

  private func initDrumLevels() {
    guard let cfg = config else { return }
    drumLevels = cfg.drums.map { $0.enabled && drumIntroLeft == 0 ? ((cfg.fade.drumIn > 0 && !cfg.fade.drumsHard) ? 0 : 1) : 0 }
  }

  private func updateDrumLevels(tickDur: Double, cfg: MidiBedConfig) {
    while drumLevels.count < cfg.drums.count {
      drumLevels.append(cfg.drums[drumLevels.count].enabled ? 1 : 0)
    }
    if drumLevels.count > cfg.drums.count {
      drumLevels.removeLast(drumLevels.count - cfg.drums.count)
    }
    for (i, d) in cfg.drums.enumerated() {
      drumLevels[i] = stepLevel(drumLevels[i], up: drumIsOn(d, cfg), dt: tickDur, fadeIn: cfg.fade.drumIn, fadeOut: cfg.fade.drumOut)
    }
  }

  /// Highest fade level among the layers currently sounding on a channel, or
  /// nil if nothing is. Drone and pad can share a channel (one synth); then the
  /// louder of the two wins, so one layer's fade never mutes the other.
  private func channelLevel(_ ch: Int, _ cfg: MidiBedConfig) -> Double? {
    var level: Double?
    if !heldDrone.isEmpty, max(0, min(15, cfg.drone.channel)) == ch { level = max(level ?? 0, droneLevel) }
    if !heldPad.isEmpty, max(0, min(15, cfg.pad.channel)) == ch { level = max(level ?? 0, padLevel) }
    return level
  }

  private func sendChannelLevel(_ rawChannel: Int, force: Bool = false) {
    guard let cfg = config, cfg.fade.cc > 0 else { return }
    let ch = max(0, min(15, rawChannel))
    guard let level = channelLevel(ch, cfg) else { return }
    // While the last chord is to ring on after the ending, the ending's fade does not take the pad and bass down.
    let lvl = level * (endHoldBeats > 0 ? 1 : endFade)
    let v = Int((lvl * lvl * 127).rounded())
    if force || channelLastCC[ch] != v {
      channelLastCC[ch] = v
      emit(0xB0 | UInt8(ch), UInt8(max(1, min(127, cfg.fade.cc))), UInt8(max(0, min(127, v))))
    }
  }

  /// After a layer has faded out and released, put the fade CC back to full a
  /// few seconds later (once its release tail is gone) so the synth is not left
  /// silent for anything else you play on it. Skipped if something is sounding.
  private func scheduleCCRestore(_ rawChannel: Int) {
    let ch = max(0, min(15, rawChannel))
    queue.asyncAfter(deadline: .now() + 3.0) { [weak self] in
      guard let self, let cfg = self.config, cfg.fade.cc > 0 else { return }
      if self.channelLevel(ch, cfg) == nil {
        self.channelLastCC[ch] = 127
        self.emit(0xB0 | UInt8(ch), UInt8(max(1, min(127, cfg.fade.cc))), 127)
      }
    }
  }

  private func updateFades(now: Double, cfg: MidiBedConfig) {
    let dt = now - lastFadeTime
    guard dt >= 0.02 else { return }
    lastFadeTime = now

    guard cfg.fade.cc > 0 else {
      // CC fades were switched off while something was mid-fade: finish cleanly.
      if !droneOn(cfg), !heldDrone.isEmpty { releaseDrone() }
      if !padOn(cfg), !heldPad.isEmpty { releasePad() }
      return
    }

    if !heldDrone.isEmpty {
      let up = droneOn(cfg)
      droneLevel = stepLevel(droneLevel, up: up, dt: dt, fadeIn: cfg.fade.droneIn, fadeOut: cfg.fade.droneOut)
      sendChannelLevel(cfg.drone.channel)
      if !up, droneLevel <= 0.001 {
        releaseDrone()
        droneLevel = 0
        scheduleCCRestore(cfg.drone.channel)
      }
    }
    if !heldPad.isEmpty {
      let up = padOn(cfg)
      padLevel = stepLevel(padLevel, up: up, dt: dt, fadeIn: cfg.fade.padIn, fadeOut: cfg.fade.padOut)
      sendChannelLevel(cfg.pad.channel)
      if !up, padLevel <= 0.001 {
        releasePad()
        padLevel = 0
        scheduleCCRestore(cfg.pad.channel)
      }
    }
  }

  // MARK: Drone

  private func reconcileDrone(keepLevel: Bool = false, immediate: Bool = false, chord: Int? = nil) {
    guard let cfg = config else { return }
    let d = cfg.drone
    let ch = max(0, min(15, d.channel))

    // A rhythmic bass plays separate notes (stepBassRhythm), so nothing is held.
    if let r = d.rhythm, r.mode > 0, droneOn(cfg), running {
      releaseDrone()
      return
    }

    guard droneOn(cfg), running else {
      // Switched off. With a fade-out and CC fading on, the notes stay held and
      // updateFades ramps them down, then releases. Otherwise stop right away.
      if !running || cfg.fade.cc <= 0 || cfg.fade.droneOut <= 0 {
        releaseDrone()
        droneLevel = 0
      }
      return
    }

    let list = activeDroneChords(cfg)
    let notes = list.isEmpty ? [] : list[(chord ?? chordIndex) % list.count]
    let wanted = notes.map { HeldNote(channel: ch, note: max(0, min(127, $0))) }
    let vel = UInt8(max(1, min(127, d.velocity)))
    let startingFromSilence = heldDrone.isEmpty
    let toRelease = heldDrone.filter { !wanted.contains($0) }
    let toStart = wanted.filter { !heldDrone.contains($0) }

    heldDrone = wanted
    if startingFromSilence && immediate {
      droneLevel = 1 // a return on the beat comes in at full strength, no fade-in
    } else if startingFromSilence && !keepLevel {
      droneLevel = (cfg.fade.cc > 0 && cfg.fade.droneIn > 0) ? 0 : 1
    }
    // Set the starting volume BEFORE the notes so they never blip at the old level.
    if startingFromSilence { sendChannelLevel(ch, force: true) }

    for held in toRelease {
      emit(0x80 | UInt8(held.channel), UInt8(held.note), 0, part: PluginPart.bass)
    }
    for note in toStart {
      emit(0x90 | UInt8(note.channel), UInt8(note.note), vel, part: PluginPart.bass)
    }
  }

  private func releaseDrone() {
    for held in heldDrone {
      emit(0x80 | UInt8(held.channel), UInt8(held.note), 0, part: PluginPart.bass)
    }
    heldDrone = []
  }

  // MARK: Loops (start/stop + choose, no notes)

  private var loopsPlaying = false
  private var lastLoopSelect: [Int] = []

  private func loopSelectKey(_ l: MidiBedLoopsConfig) -> [Int] {
    [l.channel, l.program, l.bankMSB, l.bankLSB]
  }

  /// Bank Select (if set) then Program Change, in order, a couple of ms apart.
  private func sendLoopSelect(_ l: MidiBedLoopsConfig, at time: Double) {
    let ch = UInt8(max(0, min(15, l.channel)))
    var t = time
    if l.bankMSB >= 0 {
      pending.append(Pending(time: t, status: 0xB0 | ch, d1: 0, d2: UInt8(min(127, l.bankMSB)), port: 1))
      t += 0.002
    }
    if l.bankLSB >= 0 {
      pending.append(Pending(time: t, status: 0xB0 | ch, d1: 32, d2: UInt8(min(127, l.bankLSB)), port: 1))
      t += 0.002
    }
    pending.append(Pending(time: t, status: 0xC0 | ch, d1: UInt8(max(0, min(127, l.program))), d2: 0, port: 1))
    lastLoopSelect = loopSelectKey(l)
  }

  private func startLoops(_ cfg: MidiBedConfig, at time: Double) {
    let l = cfg.loops
    guard l.enabled else { return }
    sendLoopSelect(l, at: time)
    if l.startCC > 0 {
      // Give the loop selection time to land before telling it to play.
      pending.append(Pending(time: time + 0.05, status: 0xB0 | UInt8(max(0, min(15, l.channel))), d1: UInt8(min(127, l.startCC)), d2: 127, port: 1))
    }
    loopsPlaying = true
  }

  private func stopLoops(_ cfg: MidiBedConfig) {
    let l = cfg.loops
    let cc = l.stopCC > 0 ? l.stopCC : l.startCC
    if cc > 0 { emit(0xB0 | UInt8(max(0, min(15, l.channel))), UInt8(min(127, cc)), 127, port: 1) }
    loopsPlaying = false
  }

  /// Settings changed while playing: start or stop the loops, or switch to a
  /// different loop. (Scene changes arrive here on a bar line.)
  private func reconcileLoops(_ cfg: MidiBedConfig) {
    let l = cfg.loops
    let now = ProcessInfo.processInfo.systemUptime
    if l.enabled && !loopsPlaying {
      startLoops(cfg, at: now)
    } else if !l.enabled && loopsPlaying {
      stopLoops(cfg)
    } else if l.enabled && loopsPlaying && loopSelectKey(l) != lastLoopSelect {
      sendLoopSelect(l, at: now)
    }
  }

  // MARK: Chord pad

  private func playPad(_ notes: [Int], pad: MidiBedPadConfig, at time: Double, retrigger: Bool, immediate: Bool = false) {
    let ch = max(0, min(15, pad.channel))
    let wanted = notes.map { HeldNote(channel: ch, note: max(0, min(127, $0))) }
    let startingFromSilence = heldPad.isEmpty
    let toRelease = heldPad.filter { retrigger || !wanted.contains($0) }
    var toStart = wanted.filter { retrigger || !heldPad.contains($0) }
    toStart.sort { $0.note < $1.note }

    heldPad = wanted
    if startingFromSilence, let cfg = config {
      padLevel = (!immediate && cfg.fade.cc > 0 && cfg.fade.padIn > 0) ? 0 : 1
      sendChannelLevel(ch, force: true)
    }

    for h in toRelease {
      pending.append(Pending(time: time, status: 0x80 | UInt8(h.channel), d1: UInt8(h.note), d2: 0, part: PluginPart.pad))
    }
    let strum = max(0, pad.strumMs) / 1000
    for (i, n) in toStart.enumerated() {
      var vel = Double(pad.velocity)
      if pad.humanize > 0 {
        vel *= 1 - pad.humanize * 0.3 * Double.random(in: 0..<1, using: &rng)
      }
      let v = UInt8(max(1, min(127, Int(vel))))
      // +3 ms keeps a retriggered note's off ahead of its on.
      pending.append(Pending(time: time + 0.003 + Double(i) * strum, status: 0x90 | UInt8(n.channel), d1: UInt8(n.note), d2: v, part: PluginPart.pad))
    }
  }

  private func releasePad() {
    // Cancel strummed note-ons that haven't fired yet, so nothing hangs.
    pending.removeAll { p in
      (p.status & 0xF0) == 0x90 && heldPad.contains { UInt8($0.channel) == (p.status & 0x0F) && UInt8($0.note) == p.d1 }
    }
    for held in heldPad {
      emit(0x80 | UInt8(held.channel), UInt8(held.note), 0, part: PluginPart.pad)
    }
    heldPad = []
  }

  /// Handles the Pad switch being toggled while playing.
  private func reconcilePadEnabled() {
    guard let cfg = config else { return }
    if !padOn(cfg) {
      // With a fade-out and CC fading on, updateFades ramps down then releases.
      if cfg.fade.cc <= 0 || cfg.fade.padOut <= 0 {
        releasePad()
        padLevel = 0
      }
    } else if heldPad.isEmpty, !activePadChords(cfg).isEmpty {
      let list = activePadChords(cfg)
      playPad(list[chordIndex % list.count], pad: cfg.pad, at: ProcessInfo.processInfo.systemUptime, retrigger: false)
    }
  }

  // MARK: CC wanderers

  private func syncWanderers() {
    guard let cfg = config else { return }
    while wanderers.count < cfg.wanderers.count {
      let p = Double.random(in: 0..<1, using: &rng)
      wanderers.append(WandererState(pos: p, target: Double.random(in: 0..<1, using: &rng), shown: p, lastSent: -1))
    }
    if wanderers.count > cfg.wanderers.count {
      wanderers.removeLast(wanderers.count - cfg.wanderers.count)
    }
  }

  /// Must behave exactly like src/wander.ts (which is unit-tested). Each filter blends a clean
  /// cycle (counted in bars from the scene start) with free wandering; the result is eased over
  /// `smoothBeats`; then filters set to oppose another take the opposite of its movement.
  private func updateWanderers(now: Double, cfg: MidiBedConfig) {
    let dt = now - lastWandererTime
    guard dt >= 0.02 else { return }
    lastWandererTime = now

    // Hold: nothing moves, nothing is sent; on release the cycle carries on from where it stopped.
    if cfg.filterHold {
      if holdSince == nil { holdSince = now }
      return
    }
    if let h = holdSince {
      sceneStartTime += now - h
      holdSince = nil
    }

    let beatDur = 60.0 / max(20.0, min(300.0, cfg.bpm))
    let barDur = beatDur * Double(beatsPerBar)
    let elapsedBars = max(0, now - sceneStartTime) / barDur

    // Pass 1: every filter moves on its own (disabled ones keep moving, so another can oppose them).
    var norms = [Double](repeating: 0, count: cfg.wanderers.count)
    for (i, w) in cfg.wanderers.enumerated() where i < wanderers.count {
      var st = wanderers[i]
      let cycle = max(0.25, w.cycleBars)
      // Free wandering: towards a random target, able to cross the whole range in `cycle` bars.
      if abs(st.target - st.pos) < 0.002 {
        st.target = Double.random(in: 0..<1, using: &rng)
      }
      let maxStep = dt / (cycle * barDur)
      st.pos += max(-maxStep, min(maxStep, st.target - st.pos))
      // The clean cycle: 0 at its start, 1 half way, back to 0.
      let p = (elapsedBars / cycle + w.phase).truncatingRemainder(dividingBy: 1)
      let lfo = 0.5 - 0.5 * cos(2 * Double.pi * p)
      let l = max(0, min(1, w.looseness))
      let raw = (1 - l) * lfo + l * st.pos
      st.shown += (raw - st.shown) * (1 - exp(-dt / max(0.05, w.smoothBeats * beatDur)))
      wanderers[i] = st
      norms[i] = st.shown
    }

    // Pass 2: opposition (from the ORIGINAL positions), then send what changed.
    var driven = Set<Int>()
    inWanderers = true
    defer { inWanderers = false }
    for (i, w) in cfg.wanderers.enumerated() where i < wanderers.count && w.enabled {
      var value = norms[i]
      if w.opposes >= 0, w.opposes < norms.count, w.opposes != i {
        let a = max(0, min(1, w.opposeAmount))
        value = (1 - a) * value + a * (1 - norms[w.opposes])
      }
      let lo = Double(min(w.min, w.max))
      let hi = Double(max(w.min, w.max))
      let exact = lo + (hi - lo) * max(0, min(1, value))
      if w.cc == 74 || w.cc == 71 {
        for p in pluginParts(on: w.channel, cfg) {
          let key = p << 8 | w.cc
          driven.insert(key)
          if abs(exact - (movedFilters[key] ?? -1)) >= 0.15 {
            movedFilters[key] = exact
            let cc = w.cc
            DispatchQueue.main.async { self.rack.moveFilter(p, cc, exact) }
          }
        }
      }
      let sent = Int(exact.rounded())
      if sent != wanderers[i].lastSent {
        wanderers[i].lastSent = sent
        emit(0xB0 | UInt8(max(0, min(15, w.channel))), UInt8(max(0, min(127, w.cc))), UInt8(max(0, min(127, sent))))
      }
    }
    // Movement switched off: the plugin's filter goes back to where the player had it.
    for key in Array(movedFilters.keys) where !driven.contains(key) {
      movedFilters[key] = nil
      DispatchQueue.main.async { self.rack.releaseFilter(key >> 8, key & 0xFF) }
    }
  }

  // MARK: Output

  private func drainPending(now: Double) {
    guard !pending.isEmpty else { return }
    var due: [Pending] = []
    var later: [Pending] = []
    for p in pending {
      if p.time <= now { due.append(p) } else { later.append(p) }
    }
    pending = later
    // Time order, and events with the same time keep the order they were made in (note-off before note-on).
    let order = due.indices.sorted { due[$0].time < due[$1].time || (due[$0].time == due[$1].time && $0 < $1) }
    for k in order { emit(due[k].status, due[k].d1, due[k].d2, port: due[k].port, at: due[k].time, gain: due[k].gain, part: due[k].part) }
  }

  /// Send the held MIDI whose time has come.
  private func drainDelayedMIDI(now: Double) {
    guard !delayedMIDI.isEmpty else { return }
    var due: [DelayedMIDI] = []
    var later: [DelayedMIDI] = []
    for m in delayedMIDI {
      if m.time <= now { due.append(m) } else { later.append(m) }
    }
    delayedMIDI = later
    due.sort { $0.time < $1.time || ($0.time == $1.time && $0.seq < $1.seq) }
    for m in due { sendMIDI(m.status, m.d1, m.d2, to: m.ports) }
  }

  /// End every note we know is sounding (a note-off to every port), then all-notes-off and all-sound-off
  /// on every channel as a backstop for anything we lost track of.
  private func silence(soft: Bool = false) {
    let midi = config?.midiOut ?? true
    for key in sounding {
      let ch = UInt8((key >> 8) & 0x0F)
      let note = UInt8(key & 0x7F)
      if midi { sendMIDI(0x80 | ch, note, 0, to: [0, 1, 2, 3, 4, 5, 6]) }
      synth.post(status: 0x80 | ch, d1: note, d2: 0)
    }
    sounding.removeAll()
    silencePlugins(soft: soft)
    allNotesOff()
    if !soft { restBreath() }
    if midi, !soft {
      for ch in 0..<16 { sendMIDI(0xB0 | UInt8(ch), 120, 0, to: [0, 1, 2, 3, 4, 5, 6]) }
      // and put the pitch bend back to the centre on the MidiDancer channel
      if let dch = config?.dancer.channel {
        sendMIDI(0xE0 | UInt8(max(0, min(15, dch))), 0, 0x40, to: [0, 1, 2, 3, 4, 5, 6])
      }
    }
  }

  private func allNotesOff() {
    for ch in 0..<16 {
      emit(0xB0 | UInt8(ch), 123, 0)
      // ...and out every source, in case a part's port or channel changed while notes were sounding.
      if config?.midiOut ?? true { sendMIDI(0xB0 | UInt8(ch), 123, 0, to: [0, 1, 2, 3, 4, 5, 6]) }
    }
  }

  /// Send one message. `when` is the engine-clock time it was meant for (a note's own time); without it, now. With
  /// tight timing the message is heard (and sent as MIDI) a short fixed lead after that time: the built-in sound
  /// then plays it on its exact sample, and the MIDI is held back by the same lead so everything stays in step.
  private func emit(_ status: UInt8, _ d1: UInt8, _ d2: UInt8, port: Int = 0, at when: Double? = nil, gain: Float = 1, part: Int = -1) {
    if recState == 2 && port != 1 && status < 0xF0 {
      recorder.add(time: when ?? eventTime ?? ProcessInfo.processInfo.systemUptime, status: status, d1: d1, d2: d2)
    }
    // Remember which notes are sounding (see `sounding`).
    if port != 1 {
      let kind = status & 0xF0
      let key = (Int(status & 0x0F) << 8) | Int(d1)
      if kind == 0x90 && d2 > 0 {
        sounding.insert(key)
      } else if kind == 0x80 || kind == 0x90 {
        sounding.remove(key)
      }
    }
    let now = ProcessInfo.processInfo.systemUptime
    // The lead only applies while something drains the held MIDI: the transport running, or the idle clock.
    let tight = (config?.tightTiming ?? true) && (running || idleTimer != nil)
    let lead = tight ? currentLead() : 0
    let playAt = (when ?? eventTime ?? now) + lead
    let holdMIDI = lead > 0 && playAt > now + 0.001
    func deliver(_ targets: [Int]) {
      if holdMIDI {
        midiSeq += 1
        delayedMIDI.append(DelayedMIDI(time: playAt, seq: midiSeq, status: status, d1: d1, d2: d2, ports: targets))
      } else {
        sendMIDI(status, d1, d2, to: targets)
      }
    }
    let loopsOwn = config?.loops.ownPort ?? false
    // System messages (clock, start, stop) are for other apps only. With the loops on their own port
    // they go out that source only.
    if status >= 0xF0 {
      if config?.midiOut ?? true { deliver(loopsOwn ? [1] : [0]) }
      return
    }
    // Loop messages go out the loops source when it has one; everything else by its MIDI channel.
    let ch = Int(status & 0x0F)
    let targets = port == 1 ? (loopsOwn ? [1] : [0]) : channelPorts[ch]
    // A part switched off for MIDI (or for the built-in sound) is not sent there. Note-offs and all-notes-off
    // always go through, so switching something off never leaves a note hanging.
    let kind = status & 0xF0
    let release = kind == 0x80 || (kind == 0x90 && d2 == 0) || (kind == 0xB0 && (d1 == 123 || d1 == 120))
    let allowMIDI = port == 1 ? (config?.outputs.loops.midi ?? true) : channelMidi[ch]
    if (config?.midiOut ?? true) && (allowMIDI || release) { deliver(targets) }
    // Loop messages are for the loops app, not the built-in sound.
    if port == 1 { return }
    if sendToPlugins(status, d1, d2, part: part, at: playAt, gain: gain) { return }
    let synthTime = tight ? playAt : 0
    if (config?.synthOut ?? true) && (channelSynth[ch] || release) { synth.post(status: status, d1: d1, d2: d2, at: synthTime, gain: gain) }
    // Note-offs and all-notes-off must always reach the synth even if the
    // switch was just turned off, or a pad could hang. It ignores them harmlessly.
    else if (status & 0xF0) == 0x80 || ((status & 0xF0) == 0xB0 && d1 == 123) {
      synth.post(status: status, d1: d1, d2: d2, at: synthTime)
    }
  }

  private func sendMIDI(_ status: UInt8, _ d1: UInt8, _ d2: UInt8, to ports: [Int] = [0]) {
    var packetList = MIDIPacketList()
    let packet = MIDIPacketListInit(&packetList)
    let bytes: [UInt8]
    if status >= 0xF8 {
      bytes = [status] // real-time messages (clock, start, stop) are a single byte
    } else if (status & 0xF0) == 0xC0 || (status & 0xF0) == 0xD0 {
      bytes = [status, d1]
    } else {
      bytes = [status, d1, d2]
    }
    _ = MIDIPacketListAdd(&packetList, MemoryLayout<MIDIPacketList>.size, packet, 0, bytes.count, bytes)
    // the same message goes to the recording program, once (not for the loops app's own messages or clock)
    if network.enabled && status < 0xF0 && ports.contains(where: { $0 != 1 }) { sendNetwork(bytes) }
    for p in ports where p >= 0 && p < portSources.count && portSources[p] != 0 {
      MIDIReceived(portSources[p], &packetList)
    }
  }
}
