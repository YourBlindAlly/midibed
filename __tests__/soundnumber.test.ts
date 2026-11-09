declare const __dirname: string;
import { captureJourney, defaultState, migrateState, switchJourney, newJourney, toEngineJson, weaveLineChannel, slotProfileId, SLOT_NAMES } from '../src/config';
import { copyFavs, favKey, favsFor, addFav, spreadSharedFavs, stringifyFavMap } from '../src/soundFavs';
import {
  defaultSoundMode,
  describeSoundNumber,
  fromSoundNumber,
  setSoundMode,
  soundModeFor,
  soundNumberMax,
  toSoundNumber,
} from '../src/soundnumber';
import { PROBE_TESTS, probeNext } from '../src/soundprobe';
import { getProfile } from '../src/profiles';

describe('sound numbers', () => {
  it('program only: the number is the program, with no bank', () => {
    expect(fromSoundNumber(0, 42)).toEqual({ program: 42, sendBank: false, bankMSB: 0, bankLSB: 0 });
    expect(toSoundNumber(0, { program: 42, sendBank: true, bankMSB: 3, bankLSB: 4 })).toBe(42);
    expect(soundNumberMax(0)).toBe(127);
  });

  it('MSB and program: stepping past 127 moves on to the next bank', () => {
    expect(fromSoundNumber(1, 127)).toEqual({ program: 127, sendBank: true, bankMSB: 0, bankLSB: 0 });
    expect(fromSoundNumber(1, 128)).toEqual({ program: 0, sendBank: true, bankMSB: 1, bankLSB: 0 });
    expect(fromSoundNumber(1, 2 * 128 + 12)).toMatchObject({ program: 12, bankMSB: 2 });
    expect(toSoundNumber(1, { program: 12, sendBank: true, bankMSB: 2, bankLSB: 9 })).toBe(2 * 128 + 12);
  });

  it('MSB, LSB and program: the LSB comes between the MSB and the program', () => {
    const n = (3 * 128 + 5) * 128 + 9;
    expect(fromSoundNumber(2, n)).toEqual({ program: 9, sendBank: true, bankMSB: 3, bankLSB: 5 });
    expect(toSoundNumber(2, { program: 9, sendBank: true, bankMSB: 3, bankLSB: 5 })).toBe(n);
    expect(fromSoundNumber(2, 128)).toMatchObject({ bankMSB: 0, bankLSB: 1, program: 0 });
  });

  it('every number in a mode comes back to itself, in order, and stays within range', () => {
    for (const mode of [0, 1, 2] as const) {
      const max = soundNumberMax(mode);
      let last = -1;
      for (const n of [...new Set([0, 1, 127, 128, 129, 300, 5000, max])]) {
        if (n > max) continue;
        expect(toSoundNumber(mode, fromSoundNumber(mode, n))).toBe(n);
        expect(n).toBeGreaterThan(last);
        last = n;
      }
      expect(fromSoundNumber(mode, max + 1000)).toEqual(fromSoundNumber(mode, max));
      expect(fromSoundNumber(mode, -5)).toEqual(fromSoundNumber(mode, 0));
    }
  });

  it('is spoken with its bank and program', () => {
    expect(describeSoundNumber(0, 12)).toBe('sound 12');
    expect(describeSoundNumber(1, 128 + 5)).toBe('sound 133, bank 1, program 5');
    expect(describeSoundNumber(2, 128 + 5)).toBe('sound 133, bank 0 and 1, program 5');
  });

  it('each app starts with the way it is known to count, and your choice wins', () => {
    expect(defaultSoundMode(getProfile('synthone'))).toBe(0);
    expect(defaultSoundMode(getProfile('j6'))).toBe(1);
    expect(defaultSoundMode(getProfile('drumjam'))).toBe(2);
    expect(defaultSoundMode(getProfile('none'))).toBe(0);
    expect(soundModeFor('{}', getProfile('j6'))).toBe(1);
    const mine = setSoundMode('{}', 'j6', 2);
    expect(soundModeFor(mine, getProfile('j6'))).toBe(2);
    expect(soundModeFor('not json', getProfile('j6'))).toBe(1);
  });
});

describe('the sound check', () => {
  it('says so when Program Change does nothing', () => {
    const r = probeNext(0, false);
    expect(r).toMatchObject({ done: true, mode: 0 });
  });

  it('finds banks chosen by MSB alone, by MSB and LSB, by LSB alone, or none', () => {
    expect(probeNext(0, true)).toEqual({ done: false, next: 1 });
    expect(probeNext(1, true)).toEqual({ done: false, next: 3 });
    expect(probeNext(3, false)).toMatchObject({ done: true, mode: 1 });
    expect(probeNext(3, true)).toMatchObject({ done: true, mode: 2 });
    expect(probeNext(1, false)).toEqual({ done: false, next: 2 });
    expect(probeNext(2, true)).toMatchObject({ done: true, mode: 2 });
    expect(probeNext(2, false)).toMatchObject({ done: true, mode: 0 });
  });

  it('every path ends, and each test sends two different choices', () => {
    for (const answers of [[false], [true, false, false], [true, false, true], [true, true, false], [true, true, true]]) {
      let test = 0;
      let steps = 0;
      let done = false;
      let i = 0;
      while (!done && steps < 10) {
        const r = probeNext(test, answers[Math.min(i, answers.length - 1)]);
        i += 1;
        steps += 1;
        if (r.done) done = true;
        else test = r.next;
      }
      expect(done).toBe(true);
    }
    for (const t of PROBE_TESTS) expect(t.a).not.toEqual(t.b);
  });
});

describe('favorites kept per part', () => {
  it('the first three parts each start with a copy of the old shared list', () => {
    const synth = favsFor(defaultState.soundFavs, 'synthone');
    expect(synth.length).toBeGreaterThan(5);
    for (const name of ['Bass drone', 'Percussion', 'Chord pad']) {
      expect(favsFor(defaultState.soundFavs, favKey('synthone', name))).toEqual(synth);
    }
    // the newer parts start empty
    expect(favsFor(defaultState.soundFavs, favKey('synthone', 'MidiWeave line 1'))).toEqual([]);
  });

  it('changing one part list leaves the others alone', () => {
    const f = { name: 'New', program: 101, sendBank: false, bankMSB: 0, bankLSB: 0 };
    const after = addFav(defaultState.soundFavs, favKey('synthone', 'MidiWeave line 1'), f);
    expect(favsFor(after, favKey('synthone', 'MidiWeave line 1')).map((x) => x.program)).toEqual([101]);
    expect(favsFor(after, favKey('synthone', 'Chord pad')).some((x) => x.program === 101)).toBe(false);
  });

  it('settings saved with only a shared list get a copy per part, once', () => {
    const shared = stringifyFavMap({ j6: [{ name: '', program: 7, sendBank: false, bankMSB: 0, bankLSB: 0 }] });
    const once = spreadSharedFavs(shared, ['Bass drone', 'Chord pad']);
    expect(favsFor(once, favKey('j6', 'Chord pad')).map((f) => f.program)).toEqual([7]);
    // a list you emptied is not refilled on the next load
    const emptied = stringifyFavMap({ ...JSON.parse(once), [favKey('j6', 'Chord pad')]: [] });
    expect(favsFor(spreadSharedFavs(emptied, ['Bass drone', 'Chord pad']), favKey('j6', 'Chord pad'))).toEqual([]);
    const m = migrateState({ soundFavs: shared });
    expect(favsFor(m.soundFavs, favKey('j6', 'Bass drone')).map((f) => f.program)).toEqual([7]);
    expect(favsFor(m.soundFavs, 'j6').map((f) => f.program)).toEqual([7]);
  });

  it('copying favorites from another part adds them without doubles', () => {
    const a = favKey('synthone', 'Chord pad');
    const b = favKey('synthone', 'MidiWeave line 2');
    const once = copyFavs(defaultState.soundFavs, a, b);
    expect(favsFor(once, b)).toEqual(favsFor(defaultState.soundFavs, a));
    expect(favsFor(copyFavs(once, a, b), b)).toHaveLength(favsFor(once, b).length);
  });
});

describe('sound slots for the newer parts', () => {
  it('has a slot for the keys, MidiDancer and each MidiWeave line', () => {
    expect(defaultState.sounds.map((s) => s.name)).toEqual(SLOT_NAMES);
    expect(defaultState.sounds.slice(0, 3).every((s) => s.managed)).toBe(true);
    expect(defaultState.sounds.slice(3).every((s) => !s.managed)).toBe(true);
  });

  it('settings saved before the newer slots existed keep their three and gain four untouched ones', () => {
    const old = { sounds: [{ name: 'Bass drone', program: 7 }, { name: 'Percussion' }, { name: 'Chord pad', program: 20 }] };
    const s = migrateState(old);
    expect(s.sounds).toHaveLength(7);
    expect(s.sounds[0].program).toBe(7);
    expect(s.sounds[0].managed).toBe(true);
    expect(s.sounds[2].program).toBe(20);
    expect(s.sounds[5].managed).toBe(false);
  });

  it('each slot talks to its own app', () => {
    const profiles = { ...defaultState.profiles, keys: 'j6', dancer: 'modeld', weave1: 'drumjam', weave2: 'synthone' };
    expect(slotProfileId({ profiles }, 'Keys')).toBe('j6');
    expect(slotProfileId({ profiles }, 'MidiDancer')).toBe('modeld');
    expect(slotProfileId({ profiles }, 'MidiWeave line 1')).toBe('drumjam');
    expect(slotProfileId({ profiles }, 'MidiWeave line 2')).toBe('synthone');
    expect(slotProfileId({ profiles }, 'Chord pad')).toBe(profiles.pad);
  });

  it('a journey remembers which slots you chose a sound for', () => {
    expect(captureJourney(defaultState).sounds[5].managed).toBe(false);
    let s = { ...defaultState, sounds: defaultState.sounds.map((sl, i) => (i === 5 ? { ...sl, program: 30, managed: true } : sl)) };
    s = newJourney(s);
    s = { ...s, sounds: s.sounds.map((sl, i) => (i === 5 ? { ...sl, program: 44 } : sl)) };
    const other = switchJourney(s, 0);
    expect(other.sounds[5]).toMatchObject({ program: 30, managed: true });
    expect(switchJourney(other, 1).sounds[5]).toMatchObject({ program: 44, managed: true });
  });
});

describe('MidiWeave channels and level', () => {
  const base = { ...defaultState.weave, enabled: true };
  const lines = (a: number, b: number) => base.lines.map((l, i) => ({ ...l, on: true, sound: i === 0 ? a : b }));

  it('line 2 has its own channel for another app, apart from line 1', () => {
    const s = { ...defaultState, weave: { ...base, channel: 9, channel2: 11, lines: lines(2, 2) } };
    expect(weaveLineChannel(s, 0)).toBe(9);
    expect(weaveLineChannel(s, 1)).toBe(11);
    const w = JSON.parse(toEngineJson(s)).weave;
    expect(w.lines.map((l: { channel: number }) => l.channel)).toEqual([9, 11]);
    expect(w.lines.map((l: { sound: number }) => l.sound)).toEqual([2, 2]);
  });

  it('the keys and FM voice channels still win for the lines on them', () => {
    const s = { ...defaultState, weave: { ...base, lines: lines(0, 1) } };
    expect(weaveLineChannel(s, 0)).toBe(s.keys.channel);
    expect(weaveLineChannel(s, 1)).toBe(s.fmVoice.channel);
  });

  it('each line sends its level, from 0 to 100', () => {
    const l = base.lines.map((x, i) => ({ ...x, on: true, level: i === 0 ? 40 : 250 }));
    const w = JSON.parse(toEngineJson({ ...defaultState, weave: { ...base, lines: l } })).weave;
    expect(w.lines[0].level).toBe(40);
    expect(w.lines[1].level).toBe(100);
    expect(JSON.parse(toEngineJson({ ...defaultState, weave: base })).weave.lines[0].level).toBe(100);
  });

  it('the channels are global and the level belongs to the scene', () => {
    const s = { ...defaultState, weave: { ...base, channel: 3, channel2: 4, lines: base.lines.map((x) => ({ ...x, level: 55 })) } };
    const m = migrateState(JSON.parse(JSON.stringify(s)));
    expect(m.weave.channel2).toBe(4);
    expect(m.weave.lines[0].level).toBe(55);
    expect(migrateState({}).weave.channel2).toBe(7);
  });
});

describe('the Swift engine carries the line level', () => {
  it('plays the built-in sounds at the line level and scales velocity for another app', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path');
    const dir = path.join(__dirname, '..', 'modules', 'midibed-engine', 'ios');
    const engine: string = fs.readFileSync(path.join(dir, 'MidiBedEngine.swift'), 'utf8');
    const synth: string = fs.readFileSync(path.join(dir, 'MidiBedTestSynth.swift'), 'utf8');
    expect(engine).toContain('var level: Int?');
    expect(engine).toContain('gain: external ? 1 : Float(levelFrac)');
    expect(engine).toContain('if external { vel *= levelFrac }');
    expect(engine).toContain('synth.post(status: status, d1: d1, d2: d2, at: synthTime, gain: gain)');
    expect(synth).toContain('func post(status: UInt8, d1: UInt8, d2: UInt8, at: Double = 0, gain: Float = 1)');
    expect(synth).toContain('keysVoices[i].gain');
    expect(synth).toContain('fmVoices[i].gain');
  });
});
