// Starter journeys: ready-made journeys Rusty can add and then change. Each is built from the
// plain defaults plus a few overrides, so it stays valid whenever a new setting is added.
import { BedState, DrumState, Journey, MAX_JOURNEYS, SceneData, applyJourney, captureJourney, captureScene, defaultState } from './config';
import { MAX_CHORDS, MODE_NAMES, chordLabel } from './chords';
import { LaneState, LibraryLoop, defaultLane, instrumentOf, kindOf, parseLibrary } from './looplib';
import { Pool, parsePools, stringifyPools } from './pools';
import { RHYTHMS } from './rhythms';
import { AdvanceRule } from './advance';
import { allGrooves, applyGroove } from './grooves';

const rhythmIndex = (name: string): number => Math.max(0, RHYTHMS.findIndex((r) => r.name === name));

type SceneSpec = {
  name: string;
  degrees: number[];
  /** Per chord: 0 from the scale, 1 major, 2 minor (see COLOR_NAMES). Default all from the scale. */
  colors?: number[];
  /** Semitones above the journey key; default -3 (the relative minor of a major journey key). */
  keyOffset?: number;
  mode?: number;
  /** Pad chord type (STYLE_NAMES); default 0 = triad, 6 = fifth only. */
  padStyle?: number;
  /** Patterns that wander by themselves: change every N bars. Default off. */
  evolve?: { everyBars: number; chance: number; returnAfter: number };
  /** Settings laid over a drum after the standard ones, by drum name. */
  drumOverrides?: Record<string, Record<string, number | boolean>>;
  /** A groove from the grooves list (by name): it sets the drums, which replace the standard ones. */
  groove?: string;
  /** Settings laid over the bass drone (for example no fifth or octave). */
  drone?: Partial<BedState['drone']>;
  /** Drum fills for this scene (default: the standard, off). */
  fill?: Partial<BedState['fill']>;
  /** What the scene does after a while (default: stay). */
  advance?: AdvanceRule;
  barsPerChord: number;
  follow: boolean; // bass and pad follow the chords
  drums: string[]; // names of the drums that are on
  snare: boolean;
  motion: Partial<BedState['motion']>;
};

/** Velocity of the built-in percussion other than kick, snare and hats in a starter (below 20: a hint, not a part). */
export const QUIET_VELOCITY = 18;

const HOUSE_FILL = { enabled: true, everyBars: 8, beforeScene: true, afterBreakdown: true, density: 50, chance: 70, maxBeats: 2 };

/**
 * House rules for the drums of every starter: the kick, snare and hats always play (chance 100); the hats are steady
 * eighth notes (or quarter notes when the groove's own hat is already on the quarters); a kick whose pattern lacks
 * the downbeat gets it back by keeping its first hit. Everything else about a drum (sounds, ghosts, accents) is left as set.
 */
function houseDrums(drums: DrumState[]): DrumState[] {
  const eighths = rhythmIndex('Straight eighths');
  const quarters = rhythmIndex('Four on the floor');
  return drums.map((d) => {
    if (d.name === 'Kick') return { ...d, probability: 100, keepFirst: true };
    if (d.name === 'Snare') return { ...d, probability: 100 };
    if (d.name === 'Hat') return { ...d, probability: 100, rhythm: d.rhythm === quarters ? quarters : eighths, steps: 16 };
    // The recorded loops carry the percussion now, so the built-in shaker, tambourine and toms stay but play very quietly.
    if (d.enabled) return { ...d, velocity: Math.min(d.velocity, QUIET_VELOCITY), ghostVelocity: Math.min(d.ghostVelocity, QUIET_VELOCITY) };
    return d;
  });
}

/** Build one scene on top of the defaults. Key A minor is the journey key C moved down 3 semitones. */
function minorScene(spec: SceneSpec): SceneData {
  const grooveAt = spec.groove ? allGrooves().findIndex((g) => g.name === spec.groove) : -1;
  const b = grooveAt >= 0 ? applyGroove(defaultState, grooveAt) : defaultState;
  const drums = grooveAt >= 0 ? b.drums.map((d) => ({ ...d, ...(spec.drumOverrides?.[d.name] ?? {}) })) : b.drums.map((d) => {
    const on = spec.drums.includes(d.name);
    if (d.name === 'Kick') {
      return { ...d, enabled: on, rhythm: rhythmIndex('Syncopated kick: 1, 2 e, 3'), steps: 16, hits: 3, rotation: 0, velocity: 100, accentEvery: 3, accentOffset: 1, accentBoost: 40, keepFirst: true };
    }
    if (d.name === 'Snare') {
      return { ...d, enabled: on, rhythm: rhythmIndex('Backbeat'), steps: 16, hits: 2, rotation: 0 };
    }
    if (d.name === 'Hat') return { ...d, enabled: on, rhythm: 0, steps: 16, hits: 11, rotation: 0, probability: 90 };
    if (d.name === 'Tambourine') return { ...d, enabled: on, rhythm: 0, steps: 16, hits: 6, rotation: 3, probability: 85 };
    return { ...d, enabled: on };
  }).map((d) => ({ ...d, ...(spec.drumOverrides?.[d.name] ?? {}) }));
  const count = spec.degrees.length;
  return captureScene({
    ...b,
    sceneName: spec.name,
    keyOffset: spec.keyOffset ?? -3,
    drums: houseDrums(drums),
    harmony: { ...b.harmony, mode: spec.mode ?? 5, preset: 0, count, degrees: Array.from({ length: MAX_CHORDS }, (_, k) => spec.degrees[k] ?? 1), colors: Array.from({ length: MAX_CHORDS }, (_, k) => spec.colors?.[k] ?? 0), barsPerChord: spec.barsPerChord },
    // House rule: the bass plays the root and its octave, never the fifth.
    drone: { ...b.drone, follow: spec.follow, ...(spec.drone ?? {}), fifth: false },
    advance: spec.advance ?? b.advance,
    // House rule: a fill leads into scene changes and the return of the drums, and one comes round every 8 bars.
    fill: { ...b.fill, ...HOUSE_FILL, ...(spec.fill ?? {}) },
    pad: { ...b.pad, follow: spec.follow, style: spec.padStyle ?? b.pad.style },
    // House rule: the drum patterns never wander by themselves.
    evolve: { ...b.evolve, everyBars: 0 },
    motion: { ...b.motion, preset: 0, ...spec.motion },
    dancer: { ...b.dancer, enabled: false },
    loops: { ...b.loops, enabled: false },
  });
}

const rule = (baseBars: number, altBars: number, kind = 0) => ({ baseBars, altBars, chance: 100, kind });
const noRule = rule(0, 2);
const drumsRule = (introBars: number, baseBars: number, breakBars: number, style: number) => ({ introBars, baseBars, breakBars, chance: 100, style });

export type StarterJourney = { name: string; about: string; build: () => Journey };

/** "Go with Guitar": 80 BPM, C major's relative minor (A minor). */
function goWithGuitar(): Journey {
  const motion = (drums: ReturnType<typeof drumsRule>, pad = noRule, bass = noRule) => ({ bass, pad, drums });
  const scenes = [
    // 1: bass drone and a steady Am chord; the drums come in after 16 bars.
    minorScene({ name: 'Intro', degrees: [1], barsPerChord: 1, follow: false, drums: ['Kick', 'Hat', 'Tambourine'], snare: false, motion: motion(drumsRule(16, 0, 2, 0)) }),
    // 2: F, G, Am (2 bars); snare on 2 and 4; the drums drop out for a while now and then.
    minorScene({ name: 'F, G, Am', degrees: [6, 7, 1, 1], barsPerChord: 1, follow: true, drums: ['Kick', 'Snare', 'Hat', 'Tambourine'], snare: true, motion: motion(drumsRule(0, 8, 8, 0)) }),
    // 3: Dm, C, G, G; the pad goes to a steady fifths drone and the bass goes steady too, together; the breakdown loses kick and snare.
    minorScene({ name: 'Dm, C, G', degrees: [4, 3, 7, 7], barsPerChord: 1, follow: true, drums: ['Kick', 'Snare', 'Hat', 'Tambourine'], snare: true, motion: motion(drumsRule(0, 8, 8, 1), rule(8, 8, 0), rule(8, 8, 0)) }),
    // 4: home to Am, with drums; the breathing takes all the drums out for a long stretch.
    minorScene({ name: 'Home', degrees: [1], barsPerChord: 1, follow: false, drums: ['Kick', 'Snare', 'Hat', 'Tambourine'], snare: true, motion: motion(drumsRule(4, 8, 16, 0)) }),
  ];
  return {
    ...captureJourney(defaultState),
    name: 'Go with Guitar',
    root: 36, // C2; every scene sits 3 semitones below it, on A
    bpm: 80,
    activeScene: 0,
    scenes,
  };
}

/** "E and C": 85 BPM, E (major) flip-flopping with C major, built as E Aeolian with chord 1 forced major. */
function eAndC(): Journey {
  const motion = (drums: ReturnType<typeof drumsRule>, pad = noRule, bass = noRule) => ({ bass, pad, drums });
  const e = { keyOffset: 0, mode: 5 };
  const all = ['Kick', 'Snare', 'Hat', 'Tambourine'];
  const scenes = [
    // 1: bass drone and a steady E major chord; the drums come in after 16 bars.
    minorScene({ ...e, name: 'Intro', degrees: [1], colors: [1], barsPerChord: 1, follow: false, drums: ['Kick', 'Hat', 'Tambourine'], snare: false, motion: motion(drumsRule(16, 0, 2, 0)) }),
    // 2: E, C, two bars each; snare on 2 and 4; the drums drop out now and then.
    minorScene({ ...e, name: 'E, C', degrees: [1, 6], colors: [1, 0], barsPerChord: 2, follow: true, drums: all, snare: true, motion: motion(drumsRule(0, 8, 8, 0)) }),
    // 3: C, E, C, E one bar each (the flip-flop gets quicker); bass and pad go steady together; the breakdown loses kick and snare.
    minorScene({ ...e, name: 'C, E quick', degrees: [6, 1, 6, 1], colors: [0, 1, 0, 1], barsPerChord: 1, follow: true, drums: all, snare: true, motion: motion(drumsRule(0, 8, 8, 1), rule(8, 8, 0), rule(8, 8, 0)) }),
    // 4: home to a steady E major, with drums; the breathing takes all the drums out for a long stretch.
    minorScene({ ...e, name: 'Home', degrees: [1], colors: [1], barsPerChord: 1, follow: false, drums: all, snare: true, motion: motion(drumsRule(4, 8, 16, 0)) }),
  ];
  return { ...captureJourney(defaultState), name: 'E and C', root: 28, bpm: 85, activeScene: 0, scenes };
}

/**
 * "Flute in G# minor / B": 90 BPM, for a Native American flute in G# minor (its relative major is B).
 * The journey key is G# so the home chord is G#m; the B-major drone scene moves the key up 3 semitones
 * and uses Ionian. In G# Aeolian the degrees are 1 G#m, 3 B, 4 C#m, 6 E, 7 F# (major), so no colours are needed.
 */
function fluteGsharpB(): Journey {
  const motion = (drums: ReturnType<typeof drumsRule>, pad = noRule, bass = noRule) => ({ bass, pad, drums });
  const wander = { everyBars: 4, chance: 60, returnAfter: 3 };
  const soft = {
    Kick: { rhythm: rhythmIndex('Kick on 1 and 3'), steps: 16, hits: 2, rotation: 0, velocity: 78, accentEvery: 0, keepFirst: false },
    Shaker: { velocity: 45, probability: 75 },
    'Low tom': { velocity: 66 },
    'Mid tom': { velocity: 58 },
    'High tom': { velocity: 54 },
  };
  const droneKit = ['Kick', 'Shaker', 'Low tom', 'Mid tom'];
  const groove = ['Kick', 'Shaker', 'Low tom', 'Mid tom'];
  const scenes = [
    // 1: a steady G# minor drone (bass and a fifths pad); soft hand drums wander in after 8 bars and keep changing.
    minorScene({ name: 'G# minor drone', keyOffset: 0, mode: 5, degrees: [1], barsPerChord: 1, follow: false, padStyle: 6, drums: droneKit, snare: false, evolve: wander, drumOverrides: soft, motion: motion(drumsRule(8, 0, 2, 0)) }),
    // 2: the same idea on B major (the relative major: 3 semitones up, Ionian).
    minorScene({ name: 'B major drone', keyOffset: 3, mode: 0, degrees: [1], barsPerChord: 1, follow: false, padStyle: 6, drums: [...droneKit, 'High tom'], snare: false, evolve: wander, drumOverrides: soft, motion: motion(drumsRule(8, 0, 2, 0)) }),
    // 3: B, G#m, C#m, F# (major, the turnaround), 2 bars each; the drums drop to the kick now and then.
    minorScene({ name: 'B, G#m, C#m, G#m twice, F#', keyOffset: 0, mode: 5, degrees: [3, 1, 4, 1, 3, 1, 4, 1, 7], barsPerChord: 2, follow: true, drums: groove, snare: false, drumOverrides: soft, motion: motion(drumsRule(0, 16, 8, 2)) }),
    // 4: a sister progression G#m, E, B, F#; the pad and bass both go steady together now and then.
    minorScene({ name: 'G#m, E, B, F#', keyOffset: 0, mode: 5, degrees: [1, 6, 3, 7], barsPerChord: 2, follow: true, drums: groove, snare: false, drumOverrides: soft, motion: motion(drumsRule(0, 16, 8, 2), rule(16, 8, 0), rule(16, 8, 0)) }),
  ];
  return { ...captureJourney(defaultState), name: 'Flute G# minor B', root: 32, bpm: 90, activeScene: 0, scenes };
}

function fluteTwoChords(): Journey {
  const motion = (drums: ReturnType<typeof drumsRule>, pad = noRule, bass = noRule) => ({ bass, pad, drums });
  const wander = { everyBars: 4, chance: 60, returnAfter: 3 };
  const soft = {
    Kick: { rhythm: rhythmIndex('Kick on 1 and 3'), steps: 16, hits: 2, rotation: 0, velocity: 78, accentEvery: 0, keepFirst: false },
    Shaker: { velocity: 45, probability: 75 },
    'Low tom': { velocity: 66 },
    'Mid tom': { velocity: 58 },
    'High tom': { velocity: 54 },
  };
  const droneKit = ['Kick', 'Shaker', 'Low tom', 'Mid tom'];
  const groove = ['Kick', 'Shaker', 'Low tom', 'Mid tom'];
  const scenes = [
    // 1: a steady G# minor drone (bass and a fifths pad); soft hand drums wander in after 8 bars and keep changing.
    minorScene({ name: 'G# minor drone', keyOffset: 0, mode: 5, degrees: [1], barsPerChord: 1, follow: false, padStyle: 6, drums: droneKit, snare: false, evolve: wander, drumOverrides: soft, motion: motion(drumsRule(8, 0, 2, 0)) }),
    // 2: the same idea on B major (the relative major: 3 semitones up, Ionian).
    minorScene({ name: 'B major drone', keyOffset: 3, mode: 0, degrees: [1], barsPerChord: 1, follow: false, padStyle: 6, drums: [...droneKit, 'High tom'], snare: false, evolve: wander, drumOverrides: soft, motion: motion(drumsRule(8, 0, 2, 0)) }),
    // 3: B and G#m, back and forth, 2 bars each.
    minorScene({ name: 'B, G#m cycle', keyOffset: 0, mode: 5, degrees: [3, 1], barsPerChord: 2, follow: true, drums: groove, snare: false, drumOverrides: soft, motion: motion(drumsRule(0, 16, 8, 2)) }),
    // 4: C#m and G#m, back and forth, 2 bars each; the pad and bass go steady together now and then; the drum breakdown keeps the kick.
    minorScene({ name: 'C#m, G#m cycle', keyOffset: 0, mode: 5, degrees: [4, 1], barsPerChord: 2, follow: true, drums: groove, snare: false, drumOverrides: soft, motion: motion(drumsRule(0, 16, 8, 2), rule(16, 8, 0), rule(16, 8, 0)) }),
  ];
  return { ...captureJourney(defaultState), name: 'Flute two-chord cycles', root: 32, bpm: 90, activeScene: 0, scenes };
}

type ModalSpec = {
  /** The mode's tonic as a MIDI note, low (the bass drone). */
  tonic: number;
  mode: number; // index into MODE_NAMES
  bpm: number;
  flip: number[]; // scale degrees of the two-chord flip-flop (scene 2)
  turn: number[]; // scale degrees of a second, different progression (scene 3)
  /** Scene 4 plays these chords (following them) instead of one steady tonic chord. */
  home?: number[];
};

const shortChord = (root: number, mode: number, degree: number) =>
  chordLabel(root, mode, degree, 0, 0).replace(' major', '').replace(' minor', 'm').replace(' diminished', ' dim');

/**
 * A journey for a C ocarina played modally: the chords are all notes of C major, with the tonic
 * on D, E, F, G or A. 1 a drone to improvise over, 2 a two-chord flip-flop, 3 a different short
 * progression, 4 home with a fuller kit. Two bars per chord; no MidiDancer (the player is the melody).
 */
function modalJourney(spec: ModalSpec): Journey {
  const motion = (drums: ReturnType<typeof drumsRule>, pad = noRule, bass = noRule) => ({ bass, pad, drums });
  const wander = { everyBars: 4, chance: 60, returnAfter: 3 };
  const soft = {
    Kick: { rhythm: rhythmIndex('Kick on 1 and 3'), steps: 16, hits: 2, rotation: 0, velocity: 78, accentEvery: 0, keepFirst: false },
    Shaker: { velocity: 45, probability: 75 },
    'Low tom': { velocity: 66 },
    'Mid tom': { velocity: 58 },
  };
  const e = { keyOffset: 0, mode: spec.mode };
  const name = (degrees: number[]) => degrees.map((d) => shortChord(spec.tonic, spec.mode, d)).join(', ');
  const scenes = [
    // 1: a steady tonic drone (bass and fifths pad) to improvise over; soft hand drums wander in after 8 bars.
    minorScene({ ...e, name: 'Drone', degrees: [1], barsPerChord: 1, follow: false, padStyle: 6, drums: ['Kick', 'Shaker', 'Low tom', 'Mid tom'], snare: false, evolve: wander, drumOverrides: soft, motion: motion(drumsRule(8, 0, 2, 0)) }),
    // 2: a two-chord flip-flop, two bars each.
    minorScene({ ...e, name: name(spec.flip), degrees: spec.flip, barsPerChord: 2, follow: true, drums: ['Kick', 'Shaker', 'Low tom', 'Mid tom'], snare: false, drumOverrides: soft, motion: motion(drumsRule(0, 16, 8, 2)) }),
    // 3: a different short progression; the bass and pad go steady together now and then.
    minorScene({ ...e, name: name(spec.turn), degrees: spec.turn, barsPerChord: 2, follow: true, drums: ['Kick', 'Shaker', 'Low tom', 'Mid tom'], snare: false, drumOverrides: soft, motion: motion(drumsRule(0, 16, 8, 2), rule(16, 8, 0), rule(16, 8, 0)) }),
    // 4: home on the tonic chord with a fuller kit: kick, snare, hats, tambourine, shaker and toms.
    minorScene({ ...e, name: spec.home ? `${name(spec.home)}, full kit` : 'Home, full kit', degrees: spec.home ?? [1], barsPerChord: spec.home ? 2 : 1, follow: !!spec.home, drums: ['Kick', 'Snare', 'Hat', 'Tambourine', 'Shaker', 'Low tom'], snare: true, drumOverrides: { Shaker: { velocity: 50 }, 'Low tom': { velocity: 70 } }, motion: motion(drumsRule(0, 16, 8, 2), rule(16, 8, 0), rule(16, 8, 0)) }),
  ];
  return { ...captureJourney(defaultState), name: `Ocarina ${MODE_NAMES[spec.mode].split(' ')[0]}`, root: spec.tonic, bpm: spec.bpm, activeScene: 0, scenes };
}

type TourScene = {
  name: string;
  /** Semitones above the journey key C. */
  offset: number;
  mode: number;
  degrees: number[];
  groove: string;
  bars: number;
  /** Style of the drum quiet spots: 0 everything out, 1 kick and snare out, 2 only the kick stays. */
  quiet: number;
};

/**
 * "Play in C": a C major scale (the white notes) over a different tonic in each scene, so the same notes take on a
 * different mode each time. About ten minutes at 70 BPM: each scene moves on by itself and the last ends the piece.
 * The bass plays the tonic and its octave (no fifth); the pad is a steady fifths drone that opens into chords;
 * both go steady together every so often. The drums come in after a drone start, follow the scene's own groove,
 * and drop out for a quiet stretch. MidiDancer is off, because you are the melody.
 */
function playInC(name: string, scenes: TourScene[]): Journey {
  const motion = (drums: ReturnType<typeof drumsRule>, pad = noRule, bass = noRule) => ({ bass, pad, drums });
  const built = scenes.map((t, i) => {
    const q = Math.max(8, Math.round(t.bars / 6));
    const on = Math.max(8, Math.round((t.bars - 8 - q) / 2));
    const last = i === scenes.length - 1;
    return minorScene({
      name: t.name,
      keyOffset: t.offset,
      mode: t.mode,
      degrees: t.degrees,
      barsPerChord: 4,
      // Starts as a steady drone, then follows the chords for 16 bars, and so on; the pad and bass do it together.
      follow: false,
      padStyle: 6,
      groove: t.groove,
      drone: { fifth: false },
      // A fill leads into each change of scene and the return of the drums, and one comes round every 8 bars.
      fill: { enabled: true, everyBars: 8, beforeScene: true, afterBreakdown: true, density: 50, chance: 70, maxBeats: 2 },
      drums: [],
      snare: true,
      evolve: { everyBars: 8, chance: 50, returnAfter: 3 },
      advance: { mode: last ? 4 : 1, count: t.bars, unit: 0, target: 0 },
      motion: motion(drumsRule(8, on, q, t.quiet), rule(8, 16, 0), rule(8, 16, 0)),
    });
  });
  return { ...captureJourney(defaultState), name, root: 36, bpm: 70, activeScene: 0, scenes: built };
}

const PLAY_IN_C_BRIGHT: TourScene[] = [
  { name: 'F Lydian, F and G', offset: 5, mode: 3, degrees: [1, 2], groove: 'Half-time ambient', bars: 48, quiet: 0 },
  { name: 'C major, C and F', offset: 0, mode: 0, degrees: [1, 4], groove: 'Downtempo', bars: 40, quiet: 2 },
  { name: 'G Mixolydian, G and F', offset: -5, mode: 4, degrees: [1, 7], groove: 'Reggae one-drop', bars: 48, quiet: 1 },
  { name: 'D Dorian, Dm and G', offset: 2, mode: 1, degrees: [1, 4], groove: 'Lo-fi hip-hop', bars: 40, quiet: 0 },
];

const PLAY_IN_C_DARK: TourScene[] = [
  { name: 'D Dorian, Dm and G', offset: 2, mode: 1, degrees: [1, 4], groove: 'Frame drum pulse', bars: 48, quiet: 0 },
  { name: 'A minor, Am and G', offset: -3, mode: 5, degrees: [1, 7], groove: 'Trip-hop', bars: 48, quiet: 1 },
  { name: 'E Phrygian, Em and F', offset: 4, mode: 2, degrees: [1, 2], groove: 'Dub steppers', bars: 40, quiet: 2 },
  { name: 'Home to C major, C and F', offset: 0, mode: 0, degrees: [1, 4], groove: 'Heartbeat', bars: 40, quiet: 0 },
];

/** Quiet ghost notes on the free steps for the kick and snare (they come and go, never touching the main hits). */
const ghosts = { Kick: { ghostHits: 2, ghostVelocity: 36, ghostChance: 45 }, Snare: { ghostHits: 3, ghostVelocity: 34, ghostChance: 45 } };

type FriendScene = {
  name: string;
  /** Semitones above the journey key. */
  offset: number;
  mode: number;
  degrees: number[];
  barsPerChord: number;
  /** Chord type for the pad: 0 triad, 1 sus 2, 3 add 9, 4 seventh, 6 fifths only. */
  style: number;
  /** true = bass and pad follow the chords; false = one steady chord. */
  follow: boolean;
  groove: string;
  /** Drums wait this many bars before they come in (0 = from the start). */
  intro?: number;
  /** The pad breathes between chords and a fifths drone (default on). */
  padBreath?: boolean;
};

/**
 * A guitar or handpan journey: the house drum rules (steady kick on the downbeat, snare and hats always playing, no
 * wandering patterns), kick and snare ghosts, fills, a bass of root and octave, and breathing: the drums drop out for a
 * stretch (kick stays), the pad swaps between chords and a fifths drone, the bass goes steady now and then.
 */
function friendJourney(name: string, root: number, bpm: number, list: FriendScene[], withGhosts = true): Journey {
  const motion = (drums: ReturnType<typeof drumsRule>, pad: ReturnType<typeof rule>, bass: ReturnType<typeof rule>) => ({ bass, pad, drums });
  const scenes = list.map((t) =>
    minorScene({
      name: t.name,
      keyOffset: t.offset,
      mode: t.mode,
      degrees: t.degrees,
      barsPerChord: t.barsPerChord,
      follow: t.follow,
      padStyle: t.style,
      groove: t.groove,
      drums: [],
      snare: true,
      drumOverrides: withGhosts ? ghosts : {},
      motion: motion(
        drumsRule(t.intro ?? 0, t.intro ? 0 : 16, t.intro ? 2 : 8, t.intro ? 0 : 2),
        t.padBreath === false ? noRule : rule(8, 8, 0),
        t.degrees.length > 1 ? rule(16, 8, 0) : noRule,
      ),
    }),
  );
  return { ...captureJourney(defaultState), name, root, bpm, activeScene: 0, scenes };
}

/**
 * "G is for Guitar": key of G with no G chord. Em (E bass) and Cmaj7, then D, Am, D, C. Em scenes are built as
 * E Aeolian (3 semitones below the key), so the bass plays E and its steady version is E too.
 */
function gForGuitar(): Journey {
  return friendJourney('G is for Guitar', 43, 84, [
    { name: 'Em, bass on E', offset: -3, mode: 5, degrees: [1], barsPerChord: 1, style: 0, follow: true, groove: 'Half-time ambient', intro: 8 },
    { name: 'Em7, Cmaj7', offset: -3, mode: 5, degrees: [1, 6], barsPerChord: 2, style: 4, follow: true, groove: 'Folk boom-chick' },
    { name: 'Em add 9, bass on E', offset: -3, mode: 5, degrees: [1], barsPerChord: 1, style: 3, follow: true, groove: 'Downtempo' },
    { name: 'D, Am, D, C', offset: 0, mode: 0, degrees: [5, 2, 5, 4], barsPerChord: 2, style: 0, follow: true, groove: 'Lo-fi hip-hop' },
  ]);
}

/** "D is for Drift": key of D, open and airy for a guitar. */
function dForDrift(): Journey {
  return friendJourney('D is for Drift', 38, 80, [
    { name: 'D drone, sus 2', offset: 0, mode: 0, degrees: [1], barsPerChord: 1, style: 1, follow: false, groove: 'Ambient pulse', intro: 8 },
    { name: 'G, D', offset: 0, mode: 0, degrees: [4, 1], barsPerChord: 2, style: 0, follow: true, groove: 'Half-time ambient' },
    { name: 'Bm, G, D, A', offset: 0, mode: 0, degrees: [6, 4, 1, 5], barsPerChord: 2, style: 0, follow: true, groove: 'Organic world' },
    { name: 'Em, A', offset: 0, mode: 0, degrees: [2, 5], barsPerChord: 2, style: 0, follow: true, groove: 'Bossa lounge' },
  ]);
}

/** "Handpan sweet": every note is G, B, C, D or E (a handpan in G with a C). Triads on G, Em and C only. */
function handpanSweet(): Journey {
  return friendJourney('Handpan sweet', 43, 72, [
    { name: 'G drone', offset: 0, mode: 0, degrees: [1], barsPerChord: 1, style: 0, follow: false, groove: 'Ambient pulse', intro: 8 },
    { name: 'G, Em, C, G', offset: 0, mode: 0, degrees: [1, 6, 4, 1], barsPerChord: 2, style: 0, follow: true, groove: 'Half-time ambient' },
    { name: 'C, G, fifths only', offset: 0, mode: 0, degrees: [4, 1], barsPerChord: 2, style: 6, follow: true, groove: 'Frame drum pulse', padBreath: false },
    { name: 'Em, C, G, G', offset: 0, mode: 0, degrees: [6, 4, 1, 1], barsPerChord: 2, style: 0, follow: true, groove: 'Heartbeat' },
  ], false);
}

/** "Handpan bright": C major with sevenths where every note is still G, B, C, D or E (Cmaj7, Em7). */
function handpanBright(): Journey {
  return friendJourney('Handpan bright', 36, 90, [
    { name: 'Cmaj7 drone', offset: 0, mode: 0, degrees: [1], barsPerChord: 1, style: 4, follow: false, groove: 'Ambient pulse', intro: 8 },
    { name: 'Cmaj7, Em7', offset: 0, mode: 0, degrees: [1, 3], barsPerChord: 2, style: 4, follow: true, groove: 'Downtempo' },
    { name: 'C, G, Em, G', offset: 0, mode: 0, degrees: [1, 5, 3, 5], barsPerChord: 2, style: 0, follow: true, groove: 'Organic world' },
    { name: 'Cmaj7 drone, full', offset: 0, mode: 0, degrees: [1], barsPerChord: 1, style: 4, follow: false, groove: 'Frame drum pulse' },
  ], false);
}

/** About how many bars a scene of a starter lasts before it moves on. */
export const SCENE_BARS = 32;

type Taste = {
  /** Scenes (1 to 4) that get a snare, with any settings of its own. */
  snare?: Record<number, Partial<DrumState>>;
  /** Scenes that play straight although they have more than one chord. */
  straight?: number[];
  /** The order the scenes play in; default 1, 2, 3, 4. */
  order?: number[];
};

/** Choices Rusty made for one starter (read from the settings backup of 2026-12-30). */
const TASTE: Record<string, Taste> = {
  'Go with Guitar': { snare: { 1: {} }, straight: [2, 3] },
  'Flute G# minor B': { snare: { 2: {}, 3: {} }, order: [1, 4, 2, 3] },
  'Flute two-chord cycles': { snare: { 3: {}, 4: {} }, order: [1, 3, 2, 4] },
  'D is for Drift': { snare: { 1: { velocity: 35 } }, straight: [2, 3] },
  'Handpan sweet': { snare: { 1: { velocity: 40 }, 4: {} }, straight: [2] },
  'Handpan bright': { snare: { 1: { hits: 1, rotation: 8 }, 3: {} }, straight: [2], order: [1, 3, 2, 4] },
};

/**
 * What Rusty kept changing in the starters, now done for all of them: a one-chord scene counts as an 8-bar phrase (with
 * one bar, everything that happens "at the end of the progression" happened every bar) and plays straight; no built-in
 * shaker or tambourine (the recorded loops do that); and a journey plays through its scenes by itself, about 32 bars
 * each, and then ends. Only musical choices: he set the loudness on headphones, so levels wait for a loudspeaker.
 */
export function houseStyle(j: Journey): Journey {
  const taste = TASTE[j.name] ?? {};
  const order = taste.order ?? [1, 2, 3, 4];
  const playsThrough = j.scenes.some((sc) => sc.advance.mode !== 0);
  return {
    ...j,
    scenes: j.scenes.map((sc, i) => {
      const n = i + 1;
      const oneChord = sc.harmony.count === 1;
      const barsPerChord = oneChord ? 8 : sc.harmony.barsPerChord;
      const at = order.indexOf(n);
      const last = at === order.length - 1;
      return {
        ...sc,
        swing: oneChord || taste.straight?.includes(n) ? 0 : sc.swing,
        harmony: { ...sc.harmony, barsPerChord },
        advance: playsThrough
          ? sc.advance
          : { mode: last ? 4 : 2, count: Math.max(1, Math.round(SCENE_BARS / (barsPerChord * sc.harmony.count))), unit: 1, target: last ? 0 : order[at + 1] - 1 },
        drums: sc.drums.map((d, k) => {
          const name = defaultState.drums[k].name;
          if (name === 'Shaker' || name === 'Tambourine') return { ...d, enabled: false };
          if (name === 'Snare' && taste.snare?.[n]) return { ...d, ...taste.snare[n], enabled: true };
          return d;
        }),
      };
    }),
  };
}

const STARTER_LIST: StarterJourney[] = [
  {
    name: 'Go with Guitar',
    about: '80 BPM in A minor. Scene 1 bass drone and one chord, drums after 16 bars. Scene 2 F, G, Am. Scene 3 Dm, C, G, G. Scene 4 home.',
    build: goWithGuitar,
  },
  {
    name: 'E and C',
    about: '85 BPM, E major flip-flopping with C major. Scene 1 bass drone and one E chord, drums after 16 bars. Scene 2 E, C. Scene 3 C, E quicker. Scene 4 home.',
    build: eAndC,
  },
  {
    name: 'Flute G# minor B',
    about: '90 BPM for a flute in G# minor / B. Scene 1 G# minor drone, scene 2 B major drone, both with soft wandering hand drums. Scene 3 B, G#m, C#m, G#m played twice and then F#, 9 chords. Scene 4 G#m, E, B, F#. Two bars per chord.',
    build: fluteGsharpB,
  },
  {
    name: 'Flute two-chord cycles',
    about: '90 BPM for a flute in G# minor / B. Scenes 1 and 2 the G# minor and B major drones. Scene 3 B and G#m back and forth. Scene 4 C#m and G#m back and forth. Two bars per chord.',
    build: fluteTwoChords,
  },
  {
    name: 'Ocarina Dorian',
    about: '88 BPM, C ocarina, tonic D (D Dorian, all white notes). Drone, then Dm and G, then Dm C G C, then home with a full kit.',
    build: () => modalJourney({ tonic: 38, mode: 1, bpm: 88, flip: [1, 4], turn: [1, 7, 4, 7] }),
  },
  {
    name: 'Ocarina Mixolydian',
    about: '92 BPM, C ocarina, tonic G (G Mixolydian). Drone, then G and F, then G F C F, then home with a full kit.',
    build: () => modalJourney({ tonic: 43, mode: 4, bpm: 92, flip: [1, 7], turn: [1, 7, 4, 7] }),
  },
  {
    name: 'Ocarina Aeolian',
    about: '80 BPM, C ocarina, tonic A (A minor). Drone, then Am and G, then Am F C G, then home with a full kit.',
    build: () => modalJourney({ tonic: 33, mode: 5, bpm: 80, flip: [1, 7], turn: [1, 6, 3, 7] }),
  },
  {
    name: 'Ocarina Lydian',
    about: '84 BPM, C ocarina, tonic F (F Lydian, dreamy). Drone, then F and G, then F G C G, then home with a full kit.',
    build: () => modalJourney({ tonic: 41, mode: 3, bpm: 84, flip: [1, 2], turn: [1, 2, 5, 2] }),
  },
  {
    name: 'Ocarina Ionian',
    about: '90 BPM, C ocarina, tonic C (C major). Drone, then C and F, then C G Am F, then home with a full kit.',
    build: () => modalJourney({ tonic: 36, mode: 0, bpm: 90, flip: [1, 4], turn: [1, 5, 6, 4] }),
  },
  {
    name: 'Ocarina Phrygian',
    about: '76 BPM, C ocarina, tonic E (E Phrygian, dark and a little Spanish). Drone, then Em and F, then Em F Em D, then Em and C with a full kit; the breathing there drops to a plain E drone with fifths.',
    build: () => modalJourney({ tonic: 40, mode: 2, bpm: 76, flip: [1, 2], turn: [1, 2, 1, 7], home: [1, 6] }),
  },
  {
    name: 'Play in C: bright',
    about: 'Play the C major scale (the white notes) all the way through, about 10 minutes at 70 BPM. The tonic changes by itself: F Lydian, C major, G Mixolydian, D Dorian, so your same notes turn dreamy, bright, bluesy and soft. Bass is the tonic and its octave, with no fifth. Each scene has its own groove, and the drums fade in and out with quiet stretches, with a fill leading into each change. The last scene ends the piece.',
    build: () => playInC('Play in C: bright', PLAY_IN_C_BRIGHT),
  },
  {
    name: 'Play in C: dark',
    about: 'Play the C major scale (the white notes) all the way through, about 10 minutes at 70 BPM. The tonic changes by itself: D Dorian, A minor, E Phrygian, then home to C major, so your same notes turn soft, sad, dark and Spanish and then settle. Bass is the tonic and its octave, with no fifth. Each scene has its own groove, and the drums fade in and out with quiet stretches, with a fill leading into each change. The last scene ends the piece.',
    build: () => playInC('Play in C: dark', PLAY_IN_C_DARK),
  },
  {
    name: 'G is for Guitar',
    about: '84 BPM in the key of G, with no G chord. Scene 1 Em with the bass on E, drums after 8 bars. Scene 2 Em7 and Cmaj7, two bars each. Scene 3 Em add 9. Scene 4 D, Am, D, C. Bass is the root and its octave. Steady kick and snare, hats always playing, quiet ghost notes, fills.',
    build: gForGuitar,
  },
  {
    name: 'D is for Drift',
    about: '80 BPM in the key of D, open and airy for guitar. Scene 1 D drone with a sus 2 pad. Scene 2 G and D. Scene 3 Bm, G, D, A. Scene 4 Em and A. Same steady drum rules.',
    build: dForDrift,
  },
  {
    name: 'Handpan sweet',
    about: '72 BPM, for a handpan with G, B, C, D and E. Only the chords G, Em and C, so nothing clashes. The pad sometimes plays chords and sometimes just fifths. Soft grooves.',
    build: handpanSweet,
  },
  {
    name: 'Handpan bright',
    about: '90 BPM, for a handpan with G, B, C, D and E. Cmaj7 and Em7 (all five of your notes), then C, G, Em, G. The pad sometimes plays chords and sometimes just fifths.',
    build: handpanBright,
  },
];

export const STARTER_JOURNEYS: StarterJourney[] = STARTER_LIST.map((s) => ({
  ...s,
  about: /ends the piece/.test(s.about) ? s.about : `${s.about} It plays through its scenes by itself and then ends.`,
  build: () => houseStyle(s.build()),
}));

const SHAKERZ_FOLDER = 'SHAKERZ flat FLAC 16 bit';
const TAMBOREENE_FOLDER = 'TAMBOREENE flat FLAC 16 bit';
// The tempos each flattened loop exists at (see the loops folders).
const CAXIXI_TEMPOS = [50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160];
const MARACAS_8THS_TEMPOS = [80, 90, 100, 110, 120, 130, 140, 150, 160];
const TAMB_2AND4_TEMPOS = [60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160];

/** The tempo in the list closest to this one; a tie goes to the higher tempo (the loop then plays a touch slower). */
export function nearestTempo(list: number[], bpm: number): number {
  return list.reduce((best, t) => (Math.abs(t - bpm) < Math.abs(best - bpm) || (Math.abs(t - bpm) === Math.abs(best - bpm) && t > best) ? t : best), list[0]);
}

/**
 * Loop lanes for a journey at this tempo: lane 1 a caxixi pulse (quarter notes), lane 2 maracas in straight
 * eighths, lane 3 a tambourine on 2 and 4. Each scene says which are playing: 1 the caxixi alone over the drone,
 * 2 and 3 maracas and tambourine, 4 all three. The loops are named for the flattened folders in Rusty's Dropbox
 * (SHAKERZ / TAMBOREENE); a lane stays quiet until those loops are imported (`resolveLaneIds` finds them even
 * if the folders are called something else).
 */
export function loopLanesFor(bpm: number, scene: number): LaneState[] {
  const caxixi = `${SHAKERZ_FOLDER}/CAXIXI QUARTERS ${nearestTempo(CAXIXI_TEMPOS, bpm)}bpm.flac`;
  const maracas = `${SHAKERZ_FOLDER}/MARACAS STR 8THS ${nearestTempo(MARACAS_8THS_TEMPOS, bpm)}bpm.flac`;
  const tambourine = `${TAMBOREENE_FOLDER}/TAMBOURINE 2 AND 4 ${nearestTempo(TAMB_2AND4_TEMPOS, bpm)}bpm.flac`;
  const on = [[true, false, false], [false, true, true], [false, true, true], [true, true, true]][Math.max(0, Math.min(3, scene))];
  return [
    { ...defaultLane, loop: caxixi, on: on[0], level: 70, pan: -40 },
    { ...defaultLane, loop: maracas, on: on[1], level: 80, pan: 40 },
    { ...defaultLane, loop: tambourine, on: on[2], level: 70, pan: 0 },
    { ...defaultLane },
  ];
}

/** The loops, by role, that suit a journey at this tempo (within 10 BPM), at most 8 of each, nearest first. */
export type StarterLoopSets = { quarter: LibraryLoop[]; eighth: LibraryLoop[]; tambourine: LibraryLoop[]; hand: LibraryLoop[] };

const HAND_DRUMS = new Set(['Congas', 'Bongos', 'Djembe', 'Cajon', 'Udu', 'Dumbek', 'Tabla', 'Frame drum', 'Kanjira', 'Ghatam']);

export function starterLoopSets(lib: LibraryLoop[], bpm: number): StarterLoopSets {
  const near = (l: LibraryLoop) => l.bpm !== null && Math.abs(l.bpm - bpm) <= 10 && kindOf(l) === 'rhythm';
  const pick = (test: (l: LibraryLoop, inst: string) => boolean) =>
    lib
      .filter((l) => near(l) && test(l, instrumentOf(l.name, l.folder)))
      .sort((a, b) => Math.abs((a.bpm ?? 0) - bpm) - Math.abs((b.bpm ?? 0) - bpm) || a.id.localeCompare(b.id))
      .slice(0, 8);
  return {
    quarter: pick((l, inst) => inst === 'Shaker' && /QUARTERS/i.test(l.name)),
    eighth: pick((l, inst) => inst === 'Shaker' && /STR 8THS/i.test(l.name)),
    tambourine: pick((l, inst) => inst === 'Tambourine' && /QUARTERS|2 ?AND ?4|STR 8THS NO ACCENT/i.test(l.name)),
    hand: pick((l, inst) => HAND_DRUMS.has(inst) && !/_Bigtoms/i.test(l.name)),
  };
}

const POOL_LANES: { key: keyof StarterLoopSets; lane: number; label: string }[] = [
  { key: 'quarter', lane: 0, label: 'quarter-note shakers' },
  { key: 'eighth', lane: 1, label: 'eighth-note shakers' },
  { key: 'tambourine', lane: 2, label: 'tambourines' },
  { key: 'hand', lane: 3, label: 'hand drums' },
];

/** Which scenes the hand-drum lane plays in (world-style journeys only: the guitar journeys leave it out). */
const HAND_SCENES = [false, false, true, true];

/**
 * Give a journey's loop lanes pools made from the loops in the library: lane 1 quarter-note shakers, lane 2
 * eighth-note shakers, lane 3 tambourines, lane 4 hand drums (not for the guitar journeys). A lane whose set has
 * fewer than two loops keeps its single fallback loop. Returns the journey and the pools to add.
 */
export function withLoopPools(j: Journey, lib: LibraryLoop[], firstId: number, handDrums: boolean): { journey: Journey; pools: Pool[] } {
  const sets = starterLoopSets(lib, j.bpm);
  const pools: Pool[] = [];
  const idFor: Record<number, string> = {};
  let n = firstId;
  for (const pl of POOL_LANES) {
    const loops = sets[pl.key];
    if (loops.length < 2 || (pl.key === 'hand' && !handDrums)) continue;
    const id = `pool${n++}`;
    pools.push({ id, name: `${j.name}: ${pl.label}`, loops: loops.map((l) => l.id) });
    idFor[pl.lane] = id;
  }
  const scenes = j.scenes.map((sc, i) => ({
    ...sc,
    lanes: sc.lanes.map((lane, k) => {
      let next = lane;
      if (k === 3 && idFor[3]) next = { ...defaultLane, on: HAND_SCENES[i] ?? false, level: 55, pan: 20 };
      return idFor[k] ? { ...next, pool: idFor[k], poolMode: 1, poolEvery: 8 } : next;
    }),
  }));
  return { journey: { ...j, scenes }, pools };
}

/** A journey with the loop lanes added to each of its four scenes. */
export function withLoops(j: Journey): Journey {
  return { ...j, scenes: j.scenes.map((sc, i) => ({ ...sc, lanes: loopLanesFor(j.bpm, i) })) };
}

/** Add a starter journey after the others and make it the active one. Does nothing when the list is full. */
export function addStarterJourney(s: BedState, index: number): BedState {
  const starter = STARTER_JOURNEYS[index];
  if (!starter || s.journeys.length >= MAX_JOURNEYS) return s;
  const saved = s.journeys.map((j, i) => (i === s.activeJourney ? captureJourney(s) : j));
  let journey = withLoops(starter.build());
  if (saved.some((j) => j.name === journey.name)) {
    let n = 2;
    while (saved.some((j) => j.name === `${starter.name} ${n}`)) n++;
    journey = { ...journey, name: `${starter.name} ${n}` };
  }
  // Pools of loops that suit this tempo, from the loops the phone actually holds (nothing changes if there are none).
  const existing = parsePools(s.pools);
  let firstId = existing.length + 1;
  while (existing.some((p) => p.id === `pool${firstId}`)) firstId++;
  const guitar = /guitar|drift/i.test(starter.name);
  const made = withLoopPools(journey, parseLibrary(s.loopLib), firstId, !guitar);
  journey = made.journey;
  const next = made.pools.length > 0 ? { ...s, pools: stringifyPools([...existing, ...made.pools]) } : s;
  return { ...applyJourney(next, journey), journeys: [...saved, journey], activeJourney: saved.length };
}
