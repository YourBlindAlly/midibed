import { defaultState, keyRoot, applyScene, toEngineJson, migrateState, MAX_JOURNEYS } from '../src/config';
import { chordLabel } from '../src/chords';
import { RHYTHMS } from '../src/rhythms';
import { STARTER_JOURNEYS, addStarterJourney } from '../src/starters';
import { barsToSeconds, journeyLength } from '../src/journeylength';

const labels = (s: ReturnType<typeof addStarterJourney>) =>
  s.harmony.degrees.slice(0, s.harmony.count).map((d, i) => chordLabel(keyRoot(s), s.harmony.mode, d, s.pad.style, s.harmony.colors[i]));

describe('Go with Guitar starter journey', () => {
  const added = addStarterJourney(defaultState, 0);

  it('is added after the others at 80 BPM with four scenes', () => {
    expect(added.journeys.length).toBe(2);
    expect(added.activeJourney).toBe(1);
    expect(added.journeyName).toBe('Go with Guitar');
    expect(added.bpm).toBe(80);
    expect(added.scenes.length).toBe(4);
  });

  it('plays the right chords in each scene (A minor home)', () => {
    const at = (i: number) => applyScene(added, added.scenes[i]);
    expect(labels(at(0)).length).toBe(1);
    expect(labels(at(0))[0]).toMatch(/^A/);
    const names = (i: number) => labels(at(i)).map((l) => l.split(' ')[0]);
    expect(names(1)).toEqual(['F', 'G', 'A', 'A']);
    expect(names(2)).toEqual(['D', 'C', 'G', 'G']);
    expect(labels(at(3)).length).toBe(1);
  });

  it('sets the drum intro, the kick and the breathing', () => {
    const s1 = applyScene(added, added.scenes[0]);
    expect(s1.motion.drums.introBars).toBe(16);
    const kick = s1.drums.find((d) => d.name === 'Kick')!;
    expect(RHYTHMS[kick.rhythm].hits).toEqual([0, 5, 8]);
    expect(kick.accentEvery).toBe(3);
    expect(kick.accentOffset).toBe(1);
    expect(s1.drums.find((d) => d.name === 'Snare')!.enabled).toBe(true);
    const s2 = applyScene(added, added.scenes[1]);
    expect(s2.drums.find((d) => d.name === 'Snare')!.enabled).toBe(true);
    expect(s2.motion.drums.style).toBe(0);
    const s3 = applyScene(added, added.scenes[2]);
    expect(s3.motion.drums.style).toBe(1);
    expect(s3.motion.pad.baseBars).toBeGreaterThan(0);
    expect(JSON.parse(toEngineJson(s1)).motion.drums.introBars).toBe(16);
  });

  it('a second add gets a new name, and the limit is respected', () => {
    const twice = addStarterJourney(added, 0);
    expect(twice.journeyName).toBe('Go with Guitar 2');
    let s = defaultState;
    for (let i = 0; i < MAX_JOURNEYS + 2; i++) s = addStarterJourney(s, 0);
    expect(s.journeys.length).toBe(MAX_JOURNEYS);
    expect(STARTER_JOURNEYS.length).toBeGreaterThan(0);
  });
});

it('scene 3: bass and pad both go steady together', () => {
  const s3 = applyScene(addStarterJourney(defaultState, 0), addStarterJourney(defaultState, 0).scenes[2]);
  expect(s3.motion.bass).toMatchObject({ baseBars: 8, altBars: 8, kind: 0 });
  expect(s3.motion.pad).toMatchObject({ baseBars: 8, altBars: 8, kind: 0 });
  expect(s3.drone.follow).toBe(true);
});

describe('E and C starter journey', () => {
  const added = addStarterJourney(defaultState, 1);
  const names = (i: number) => {
    const s = applyScene(added, added.scenes[i]);
    return s.harmony.degrees.slice(0, s.harmony.count).map((d, k) => chordLabel(keyRoot(s), s.harmony.mode, d, s.pad.style, s.harmony.colors[k]));
  };
  it('is 85 BPM on E and plays E major and C major', () => {
    expect(added.journeyName).toBe('E and C');
    expect(added.bpm).toBe(85);
    expect(added.drone.root % 12).toBe(4);
    expect(names(0)).toHaveLength(1);
    expect(names(0)[0]).toMatch(/^E/);
    expect(names(0)[0]).toBe('E major');
    expect(names(1).map((l) => l.split(' ')[0])).toEqual(['E', 'C']);
    expect(names(2).map((l) => l.split(' ')[0])).toEqual(['C', 'E', 'C', 'E']);
  });
  it('has the drum intro and steady scene 3 breathing', () => {
    expect(applyScene(added, added.scenes[0]).motion.drums.introBars).toBe(16);
    const s3 = applyScene(added, added.scenes[2]);
    expect(s3.motion.bass.baseBars).toBe(8);
    expect(s3.motion.pad.baseBars).toBe(8);
  });
});

describe('Flute G# minor B starter journey', () => {
  const added = addStarterJourney(defaultState, 2);
  const at = (i: number) => applyScene(added, added.scenes[i]);
  const names = (i: number) => {
    const s = at(i);
    return s.harmony.degrees.slice(0, s.harmony.count).map((d, k) => chordLabel(keyRoot(s), s.harmony.mode, d, s.pad.style, s.harmony.colors[k]));
  };
  it('is 90 BPM with the right chords, two bars each', () => {
    expect(added.bpm).toBe(90);
    expect(names(0)[0].startsWith('G#')).toBe(true);
    expect(names(2)[1]).toBe('G# minor');
    expect(names(1)[0].startsWith('B')).toBe(true);
    expect(names(2)[0]).toBe('B major');
    expect(names(2).map((l) => l.split(' ')[0])).toEqual(['B', 'G#', 'C#', 'G#', 'B', 'G#', 'C#', 'G#', 'F#']);
    expect(names(2)[8]).toBe('F# major');
    expect(names(3).map((l) => l.split(' ')[0])).toEqual(['G#', 'E', 'B', 'F#']);
    expect(at(2).harmony.barsPerChord).toBe(2);
  });
  it('drone scenes are steady with wandering soft hand drums', () => {
    for (const i of [0, 1]) {
      const s = at(i);
      expect(s.drone.follow).toBe(false);
      expect(s.pad.follow).toBe(false);
      expect(s.evolve.everyBars).toBe(0); // house rule: patterns never wander
      expect(s.drums.find((d) => d.name === 'Kick')!.enabled).toBe(true);
      expect(s.drums.find((d) => d.name === 'Low tom')!.enabled).toBe(true);
    }
  });
});

describe('twelve chords in a progression', () => {
  it('a 9-chord scene plays nine chords of two bars each and keeps all of them', () => {
    const added = addStarterJourney(defaultState, 2);
    const s = applyScene(added, added.scenes[2]);
    expect(s.harmony.count).toBe(9);
    expect(s.harmony.degrees).toHaveLength(12);
    const j = JSON.parse(toEngineJson(s));
    expect(j.harmony).toEqual({ barsPerChord: 2, count: 9 });
    expect(j.drone.chords).toHaveLength(9);
    expect(j.pad.chords).toHaveLength(9);
  });
  it('old saved four-chord settings grow to twelve slots without changing', () => {
    const old: any = JSON.parse(JSON.stringify(defaultState));
    old.harmony.degrees = [1, 4, 5, 6];
    old.harmony.colors = [1, 0, 2, 0];
    const m = migrateState(old);
    expect(m.harmony.degrees.slice(0, 4)).toEqual([1, 4, 5, 6]);
    expect(m.harmony.colors.slice(0, 4)).toEqual([1, 0, 2, 0]);
    expect(m.harmony.degrees).toHaveLength(12);
  });
  it('the two-chord flute journey cycles between two chords', () => {
    const added = addStarterJourney(defaultState, 3);
    expect(added.journeyName).toBe('Flute two-chord cycles');
    const s3 = applyScene(added, added.scenes[2]);
    const s4 = applyScene(added, added.scenes[3]);
    expect([s3.harmony.count, s3.harmony.degrees[0], s3.harmony.degrees[1]]).toEqual([2, 3, 1]);
    expect([s4.harmony.count, s4.harmony.degrees[0], s4.harmony.degrees[1]]).toEqual([2, 4, 1]);
    expect(applyScene(added, added.scenes[0]).evolve.everyBars).toBe(0);
  });
});

describe('Ocarina modal starter journeys (all notes of C major)', () => {
  const whiteNotes = new Set([0, 2, 4, 5, 7, 9, 11]);
  const cases: [number, string, string, number, string[], string[]][] = [
    [4, 'Ocarina Dorian', 'D', 88, ['D', 'G'], ['D', 'C', 'G', 'C']],
    [5, 'Ocarina Mixolydian', 'G', 92, ['G', 'F'], ['G', 'F', 'C', 'F']],
    [6, 'Ocarina Aeolian', 'A', 80, ['A', 'G'], ['A', 'F', 'C', 'G']],
    [7, 'Ocarina Lydian', 'F', 84, ['F', 'G'], ['F', 'G', 'C', 'G']],
    [8, 'Ocarina Ionian', 'C', 90, ['C', 'F'], ['C', 'G', 'A', 'F']],
    [9, 'Ocarina Phrygian', 'E', 76, ['E', 'F'], ['E', 'F', 'E', 'D']],
  ];
  it.each(cases)('journey %i %s: tempo, chords, and no notes outside C major', (idx, name, tonic, bpm, flip, turn) => {
    const home = name === 'Ocarina Phrygian' ? ['E', 'C'] : undefined;
    const added = addStarterJourney(defaultState, idx);
    expect(added.journeyName).toBe(name);
    expect(added.bpm).toBe(bpm);
    const lab = (i: number) => {
      const s = applyScene(added, added.scenes[i]);
      return s.harmony.degrees.slice(0, s.harmony.count).map((d, k) => chordLabel(keyRoot(s), s.harmony.mode, d, 0, s.harmony.colors[k]).split(' ')[0]);
    };
    expect(lab(0)).toEqual([tonic]);
    expect(lab(1)).toEqual(flip);
    expect(lab(2)).toEqual(turn);
    expect(lab(3)).toEqual(home ?? [tonic]);
    for (let i = 0; i < 4; i++) {
      const s = applyScene(added, added.scenes[i]);
      const j = JSON.parse(toEngineJson(s));
      for (const list of [...j.drone.chords, ...j.pad.chords] as number[][]) {
        for (const n of list) expect(whiteNotes.has(n % 12)).toBe(true);
      }
    }
    const s4 = applyScene(added, added.scenes[3]);
    // Kick, snare, hat and low tom (the recorded loops play the shaker and tambourine).
    expect(s4.drums.filter((d) => d.enabled).length).toBeGreaterThanOrEqual(4);
    expect(applyScene(added, added.scenes[0]).drums.find((d) => d.name === 'Kick')!.enabled).toBe(true);
  });
});

it('Phrygian scene 4 is Em and C, breathing to a steady E with fifths', () => {
  const added = addStarterJourney(defaultState, 9);
  const s4 = applyScene(added, added.scenes[3]);
  expect(s4.drone.follow).toBe(true);
  expect(s4.pad.follow).toBe(true);
  expect(s4.motion.pad).toMatchObject({ baseBars: 16, altBars: 8, kind: 0 });
  expect(s4.motion.bass).toMatchObject({ baseBars: 16, altBars: 8, kind: 0 });
  const j = JSON.parse(toEngineJson(s4));
  // the pad's other version is the root and fifth of E only
  const alt = j.pad.altChords[0] as number[];
  expect(alt.map((n) => n % 12).sort((a, b) => a - b)).toEqual([4, 11]);
});

describe('loops in the starter journeys', () => {
  const fs = require('fs');
  const folderOf = (id: string) => id.slice(0, id.indexOf('/'));
  const fileOf = (id: string) => id.slice(id.indexOf('/') + 1);

  it('every starter gets a caxixi, a maracas and a tambourine lane at the nearest tempo', () => {
    const { loopLanesFor, nearestTempo } = require('../src/starters');
    expect(nearestTempo([80, 90, 100], 85)).toBe(90);
    expect(nearestTempo([80, 90, 100], 76)).toBe(80);
    const l = loopLanesFor(88, 0);
    expect(l[0].loop).toBe('SHAKERZ flat FLAC 16 bit/CAXIXI QUARTERS 90bpm.flac');
    expect(l[1].loop).toBe('SHAKERZ flat FLAC 16 bit/MARACAS STR 8THS 90bpm.flac');
    expect(l[2].loop).toBe('TAMBOREENE flat FLAC 16 bit/TAMBOURINE 2 AND 4 90bpm.flac');
    expect(l.map((x: any) => x.on)).toEqual([true, false, false, false]);
    expect(loopLanesFor(88, 1).map((x: any) => x.on)).toEqual([false, true, true, false]);
    expect(loopLanesFor(88, 3).map((x: any) => x.on)).toEqual([true, true, true, false]);
  });

  it('adding a starter puts those lanes in all four scenes, using the journey tempo', () => {
    for (let idx = 0; idx < STARTER_JOURNEYS.length; idx++) {
      const added = addStarterJourney(defaultState, idx);
      for (let i = 0; i < 4; i++) {
        const lanes = applyScene(added, added.scenes[i]).lanes;
        expect(lanes[0].loop).toContain(`${[50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160].reduce((b, t) => (Math.abs(t - added.bpm) < Math.abs(b - added.bpm) || (Math.abs(t - added.bpm) === Math.abs(b - added.bpm) && t > b) ? t : b), 50)}bpm`);
        expect(lanes.filter((x) => x.on).length).toBe([1, 2, 2, 3][i]);
      }
    }
  });

  it('every loop a starter names exists in the flattened folders (when those are present on this machine)', () => {
    const base = 'loops';
    if (!fs.existsSync(`${base}/SHAKERZ flat FLAC 16 bit`)) return;
    const missing: string[] = [];
    for (let idx = 0; idx < STARTER_JOURNEYS.length; idx++) {
      const added = addStarterJourney(defaultState, idx);
      for (const sc of added.scenes) {
        for (const lane of sc.lanes) {
          if (lane.loop && !fs.existsSync(`${base}/${folderOf(lane.loop)}/${fileOf(lane.loop)}`)) missing.push(lane.loop);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('lanes find their loops by file name when the folder is called something else', () => {
    const { resolveLaneIds } = require('../src/config');
    const added = addStarterJourney(defaultState, 0);
    const wanted = added.scenes[0].lanes[0].loop as string;
    const file = fileOf(wanted);
    const lib = JSON.stringify([{ id: `My shakers/${file}`, name: file, folder: 'My shakers', file: 'x.flac', seconds: 9.6, bpm: 90, bars: 4, repeats: 1 }]);
    const fixed = resolveLaneIds({ ...added, loopLib: lib });
    expect(fixed.scenes[0].lanes[0].loop).toBe(`My shakers/${file}`);
    expect(fixed.journeys[1].scenes[0].lanes[0].loop).toBe(`My shakers/${file}`);
    // nothing to fix: the very same object comes back
    expect(resolveLaneIds(fixed)).toBe(fixed);
    // an empty library changes nothing
    expect(resolveLaneIds(added)).toBe(added);
  });
});

describe('every starter has a kick foundation', () => {
  it('a kick on beats 1 and 3 in every scene of every starter', () => {
    for (let idx = 0; idx < 10; idx++) { // the first ten; the Play in C journeys use whole-kit grooves with their own kicks
      const added = addStarterJourney(defaultState, idx);
      added.scenes.forEach((sc, i) => {
        const s = applyScene(added, sc);
        const kick = s.drums.find((d) => d.name === 'Kick')!;
        const hits = RHYTHMS[kick.rhythm].hits;
        expect([STARTER_JOURNEYS[idx].name, i, kick.enabled, hits.includes(0), hits.includes(8)]).toEqual([STARTER_JOURNEYS[idx].name, i, true, true, true]);
      });
    }
  });
  it('the flute and ocarina breakdowns keep the kick (kick-only style)', () => {
    for (const idx of [2, 3, 4, 5, 6, 7, 8, 9]) {
      const added = addStarterJourney(defaultState, idx);
      // the two flute journeys start with two drone scenes (no breakdown); the ocarina ones with one
      for (const i of idx < 4 ? [2, 3] : [1, 2, 3]) {
        const style = applyScene(added, added.scenes[i]).motion.drums.style;
        expect([STARTER_JOURNEYS[idx].name, i, style]).toEqual([STARTER_JOURNEYS[idx].name, i, 2]);
      }
    }
  });
});

describe('Play in C journeys (the C scale over different tonics)', () => {
  const whiteNotes = new Set([0, 2, 4, 5, 7, 9, 11]);
  const cases: [number, string, number[], number[]][] = [
    [10, 'Play in C: bright', [5, 0, 7, 2], [3, 0, 4, 1]],
    [11, 'Play in C: dark', [2, 9, 4, 0], [1, 5, 2, 0]],
  ];
  it.each(cases)('journey %i %s: about 10 minutes, bass tonic and octave, fills, C scale notes, a groove per scene', (idx, name, tonics, modes) => {
    const added = addStarterJourney(defaultState, idx);
    expect(added.journeyName).toBe(name);
    expect(added.bpm).toBe(70);
    const seen = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const s = applyScene(added, added.scenes[i]);
      expect(keyRoot(s) % 12).toBe(tonics[i]);
      expect(s.harmony.mode).toBe(modes[i]);
      expect(s.drone.fifth).toBe(false);
      expect(s.drone.octave).toBe(true);
      expect(s.fill).toMatchObject({ enabled: true, beforeScene: true, afterBreakdown: true });
      expect(s.sceneName.length).toBeGreaterThan(5);
      expect(s.dancer.enabled).toBe(false);
      expect(s.advance.mode).toBe(i === 3 ? 4 : 1);
      const j = JSON.parse(toEngineJson(s));
      for (const list of [...j.drone.chords, ...j.pad.chords] as number[][]) {
        for (const n of list) expect(whiteNotes.has(n % 12)).toBe(true);
      }
      // the bass plays the tonic and its octave, no fifth
      for (const list of j.drone.chords as number[][]) expect(list[1] - list[0]).toBe(12);
      for (const list of j.drone.chords as number[][]) expect(list).toHaveLength(2);
      seen.add(s.drums.map((d) => `${d.enabled}${d.rhythm}${d.hits}${d.steps}`).join('|'));
      // drums come in after a drone start and drop out for a quiet stretch
      expect(s.motion.drums.introBars).toBe(8);
      expect(s.motion.drums.breakBars).toBeGreaterThanOrEqual(8);
    }
    expect(seen.size).toBe(4); // every scene has a different groove
    const len = journeyLength(
      added.scenes.map((sc) => ({ advance: sc.advance, harmony: sc.harmony })),
      0,
    );
    expect(len.kind).toBe('ends');
    const minutes = barsToSeconds(len.bars, added.bpm) / 60;
    expect(minutes).toBeGreaterThan(9.5);
    expect(minutes).toBeLessThan(10.5);
  });
});

describe('house rules for every starter', () => {
  it('no wandering patterns, no bass fifth, fills on, kick/snare/hats always play, hats steady, kick on the downbeat', () => {
    const quarters = RHYTHMS.findIndex((r) => r.name === 'Four on the floor');
    const eighths = RHYTHMS.findIndex((r) => r.name === 'Straight eighths');
    STARTER_JOURNEYS.forEach((st, idx) => {
      const added = addStarterJourney(defaultState, idx);
      added.scenes.forEach((sc, i) => {
        const s = applyScene(added, sc);
        const tag = `${st.name} scene ${i + 1}`;
        expect([tag, s.evolve.everyBars]).toEqual([tag, 0]);
        expect([tag, s.drone.fifth]).toEqual([tag, false]);
        expect([tag, s.fill.enabled]).toEqual([tag, true]);
        for (const d of s.drums.filter((x) => x.enabled)) {
          if (d.name === 'Kick' || d.name === 'Snare' || d.name === 'Hat') expect([tag, d.name, d.probability]).toEqual([tag, d.name, 100]);
          if (d.name === 'Hat') expect([tag, d.rhythm === quarters || d.rhythm === eighths]).toEqual([tag, true]);
          if (d.name === 'Kick') {
            const hasDownbeat = d.keepFirst || (d.rhythm > 0 ? RHYTHMS[d.rhythm].hits.includes(0) : d.hits > 0);
            expect([tag, hasDownbeat]).toEqual([tag, true]);
          }
        }
      });
    });
  });
});

describe('guitar and handpan starters', () => {
  const find = (name: string) => STARTER_JOURNEYS.findIndex((s) => s.name === name);
  const roots = (s: ReturnType<typeof applyScene>) => JSON.parse(toEngineJson(s)).drone.chords as number[][];
  const names = (s: ReturnType<typeof applyScene>) =>
    s.harmony.degrees.slice(0, s.harmony.count).map((d, k) => chordLabel(keyRoot(s), s.harmony.mode, d, s.pad.style, s.harmony.colors[k]));

  it('G is for Guitar: Em with the bass on E, Em7 and Cmaj7, then D, Am, D, C', () => {
    const added = addStarterJourney(defaultState, find('G is for Guitar'));
    expect(added.bpm).toBe(84);
    const at = (i: number) => applyScene(added, added.scenes[i]);
    expect(names(at(0))[0].startsWith('E')).toBe(true);
    expect(names(at(1)).map((l) => l.split(' ')[0])).toEqual(['E', 'C']);
    expect(names(at(1))[1]).toMatch(/major 7|maj7|7/i);
    expect(names(at(3)).map((l) => l.split(' ')[0])).toEqual(['D', 'A', 'D', 'C']);
    // the bass plays E (and its octave, no fifth) in the Em scenes
    for (const i of [0, 2]) {
      expect(at(i).drone.follow).toBe(true);
      const bass = roots(at(i))[0];
      expect(bass[0] % 12).toBe(4);
      expect(bass).toHaveLength(2);
      expect(bass[1] - bass[0]).toBe(12);
    }
    expect(at(0).motion.drums.introBars).toBe(8);
    expect(at(3).harmony.barsPerChord).toBe(2);
    // kick and snare ghosts are on, and ghosts may fail to play
    const kick = at(1).drums.find((d) => d.name === 'Kick')!;
    expect(kick.ghostHits).toBeGreaterThan(0);
    expect(kick.ghostChance).toBeLessThan(100);
  });

  it('D is for Drift is in D at 80 BPM with the chords it names', () => {
    const added = addStarterJourney(defaultState, find('D is for Drift'));
    expect(added.bpm).toBe(80);
    const at = (i: number) => applyScene(added, added.scenes[i]);
    expect(names(at(1)).map((l) => l.split(' ')[0])).toEqual(['G', 'D']);
    expect(names(at(2)).map((l) => l.split(' ')[0])).toEqual(['B', 'G', 'D', 'A']);
    expect(names(at(3)).map((l) => l.split(' ')[0])).toEqual(['E', 'A']);
  });

  it.each(['Handpan sweet', 'Handpan bright'])('%s: every bass and pad note is G, B, C, D or E, in both pad versions', (name) => {
    const ok = new Set([7, 11, 0, 2, 4]);
    const added = addStarterJourney(defaultState, find(name));
    for (let i = 0; i < 4; i++) {
      const s = applyScene(added, added.scenes[i]);
      const j = JSON.parse(toEngineJson(s));
      for (const list of [...j.drone.chords, ...j.pad.chords, ...(j.pad.altChords ?? []), ...(j.drone.altChords ?? [])] as number[][]) {
        for (const n of list) expect([name, i, n % 12, ok.has(n % 12)]).toEqual([name, i, n % 12, true]);
      }
      // the pad breathes between chords and fifths (except the fifths-only scene of "sweet")
      if (!(name === 'Handpan sweet' && i === 2)) expect(s.motion.pad.baseBars).toBeGreaterThan(0);
    }
  });
});

describe('quiet percussion and loop pools in the starters', () => {
  const { STARTER_JOURNEYS, addStarterJourney, QUIET_VELOCITY } = require('../src/starters');
  const { defaultState } = require('../src/config');
  const { parsePools } = require('../src/pools');
  const mk = (name: string, bpm: number, folder = 'SHAKERZ flat FLAC 16 bit') => ({ id: `${folder}/${name}`, name, folder, file: `${folder}__${name}.flac`, seconds: 5, bpm, bars: 2, repeats: 1 });
  const library = () => {
    const out: any[] = [];
    for (const bpm of [80, 90, 100]) {
      out.push(mk(`CAXIXI QUARTERS ${bpm}bpm`, bpm), mk(`NUTS N BOLTS QUARTERS ${bpm}bpm`, bpm), mk(`MARACAS STR 8THS ${bpm}bpm`, bpm), mk(`CANISTER1 STR 8THS ${bpm}bpm`, bpm), mk(`MARACAS INB 16THS ${bpm}bpm`, bpm));
      out.push(mk(`TAMBOURINE QUARTERS ${bpm}bpm`, bpm, 'TAMBOREENE flat FLAC 16 bit'), mk(`TAMBOURINE 2 AND 4 ${bpm}bpm`, bpm, 'TAMBOREENE flat FLAC 16 bit'));
      out.push(mk(`Single Congas - Conga_${bpm}_01`, bpm, 'Pete'), mk(`Single Djembe - Djembe_${bpm}_01`, bpm, 'Pete'));
    }
    return JSON.stringify(out);
  };

  it('every scene of every starter plays the built-in extras only as a whisper', () => {
    for (let i = 0; i < STARTER_JOURNEYS.length; i++) {
      const j = STARTER_JOURNEYS[i].build();
      for (const sc of j.scenes) {
        // Scene drums are in slot order: 0 kick, 1 snare, 2 hat, then shaker, tambourine and the toms.
        sc.drums.forEach((d: any, k: number) => {
          if (k < 3 || !d.enabled) return;
          expect([STARTER_JOURNEYS[i].name, sc.name, k, d.velocity]).toEqual([STARTER_JOURNEYS[i].name, sc.name, k, Math.min(d.velocity, QUIET_VELOCITY)]);
        });
      }
    }
    expect(QUIET_VELOCITY).toBeLessThan(20);
  });

  it('adds pools of loops near the journey tempo, shuffled, changing every 8 bars', () => {
    const idx = STARTER_JOURNEYS.findIndex((s: any) => s.name === 'Handpan sweet'); // 72 BPM
    const s0 = { ...defaultState, loopLib: library() };
    const s = addStarterJourney(s0, idx);
    const pools = parsePools(s.pools);
    expect(pools.length).toBe(4);
    expect(pools.every((p: any) => p.loops.length >= 2)).toBe(true);
    const lane0 = s.lanes[0];
    expect(lane0.pool).toBe(pools[0].id);
    expect(lane0.poolMode).toBe(1);
    expect(lane0.poolEvery).toBe(8);
    expect(pools[0].loops.every((id: string) => /QUARTERS/.test(id))).toBe(true);
    expect(pools[2].loops.every((id: string) => /TAMBOURINE/.test(id))).toBe(true);
  });

  it('a guitar journey gets no hand-drum pool, and no library means no pools', () => {
    const idx = STARTER_JOURNEYS.findIndex((s: any) => s.name === 'G is for Guitar');
    const g = addStarterJourney({ ...defaultState, loopLib: library() }, idx);
    expect(parsePools(g.pools).length).toBe(3);
    const none = addStarterJourney({ ...defaultState }, idx);
    expect(parsePools(none.pools).length).toBe(0);
    expect(none.lanes[0].pool).toBe('');
  });
});
