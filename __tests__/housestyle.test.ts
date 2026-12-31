import { STARTER_JOURNEYS } from '../src/starters';
import { defaultState, migrateState } from '../src/config';

const names = defaultState.drums.map((d) => d.name);

describe('what Rusty kept changing is now how every starter begins', () => {
  for (const s of STARTER_JOURNEYS) {
    const j = s.build();
    it(`${s.name}: 8-bar drones that play straight, no built-in shaker or tambourine`, () => {
      for (const sc of j.scenes) {
        if (sc.harmony.count === 1) expect([sc.harmony.barsPerChord, sc.swing]).toEqual([8, 0]);
        expect(sc.drums[names.indexOf('Shaker')].enabled).toBe(false);
        expect(sc.drums[names.indexOf('Tambourine')].enabled).toBe(false);
      }
    });
    it(`${s.name}: plays every scene once by itself, then ends`, () => {
      const seen: number[] = [];
      let at = 0;
      while (!seen.includes(at)) {
        seen.push(at);
        const { advance: a, harmony: h } = j.scenes[at];
        const bars = a.unit === 1 ? a.count * h.count * h.barsPerChord : a.count;
        expect(bars).toBeGreaterThanOrEqual(24);
        expect(bars).toBeLessThanOrEqual(48);
        expect([1, 2, 4]).toContain(a.mode);
        if (a.mode === 4) break;
        at = a.mode === 1 ? at + 1 : a.target;
      }
      expect([...seen].sort()).toEqual([0, 1, 2, 3]);
    });
  }

  it('settings that are already saved keep their own values', () => {
    const mine = migrateState({ ...defaultState, sceneChangeAt: 0, chordLead: 0, ending: { ...defaultState.ending, style: 0, holdBeats: 0 }, fade: { ...defaultState.fade, drumIn: 20 } });
    expect([mine.sceneChangeAt, mine.chordLead, mine.ending.style, mine.ending.holdBeats, mine.fade.drumIn]).toEqual([0, 0, 0, 0, 20]);
  });

  it('levels were left alone', () => {
    expect(defaultState.loopMaster).toBe(100);
    expect(defaultState.mixer.keys).toBe(100);
  });
});
