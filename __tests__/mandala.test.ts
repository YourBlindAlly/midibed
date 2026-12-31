import { breathAt, countBar, edgeMarks, flowerShape, markAt, newBarCount, partLook } from '../src/rings';

describe('the mandala without drums', () => {
  it('shows each held part as open, folded in, gone or off', () => {
    expect(partLook(false, true, 0)).toBe('off');
    expect(partLook(true, false, 1)).toBe('open');
    expect(partLook(true, true, 0)).toBe('folded');
    expect(partLook(true, true, 1)).toBe('gone');
  });

  it('breathes in and out once per cycle', () => {
    expect([0, 1, 2, 3, 4].map((b) => Math.round(breathAt(b, 4) * 100))).toEqual([0, 50, 100, 50, 0]);
    expect(breathAt(4, 8)).toBeCloseTo(1);
  });

  it('marks the chords, or the bars of a one-chord drone', () => {
    const four = edgeMarks(4, 2);
    expect([0, 1, 2, 7, 8].map((b) => markAt(b, four))).toEqual([0, 0, 1, 3, 0]);
    const drone = edgeMarks(1, 8);
    expect([0, 1, 7, 8].map((b) => markAt(b, drone))).toEqual([0, 1, 7, 0]);
  });

  it('each mode has its own petals, each key its own turn, and slow music wider petals', () => {
    expect(new Set([0, 1, 2, 3, 4, 5].map((m) => flowerShape(m, 0, 80).petals)).size).toBe(6);
    expect(new Set(Array.from({ length: 12 }, (_, k) => flowerShape(0, 36 + k, 80).turn)).size).toBe(12);
    expect(flowerShape(0, 36, 60).width).toBeGreaterThan(flowerShape(0, 36, 120).width);
  });

  it('counts from the start of the scene, and waits while a chord is held', () => {
    let c = newBarCount();
    for (const b of [1, 1, 2, 3]) c = countBar(c, b, false);
    expect(c.bars).toBe(2);
    c = countBar(c, 4, true);
    expect(c.bars).toBe(2);
    c = countBar(c, 5, false);
    expect(c.bars).toBe(3);
    // The scene's reset may arrive just after the first beat of its bar: the next beat still counts from that bar.
    c = countBar({ ...c, fresh: true }, 5, false);
    expect(c.bars).toBe(0);
    expect(countBar(c, 6, false).bars).toBe(1);
  });
});
