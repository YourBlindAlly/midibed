import type { BedState } from './config';
import { euclidPattern } from './euclid';
import { rhythmPattern } from './rhythms';
import { rotatedText } from './stepedit';

/**
 * The drum patterns that are switched on, as text for the mandala: 1 for a hit and 0 for a rest, one group per drum,
 * separated by |. Empty when no drums are playing. (Text, so the drawing only changes when a pattern does.)
 */
export function drumRings(s: Pick<BedState, 'drums' | 'percussion' | 'solo'>): string {
  if (s.solo ? s.solo !== 'drums' : !s.percussion) return '';
  return s.drums
    .filter((d) => d.enabled)
    .map((d) => {
      const steps = d.custom
        ? rotatedText(d.custom, d.rotation).replace(/\s/g, '').split('').map((c) => c !== '.')
        : d.rhythm > 0
          ? rhythmPattern(d.rhythm, d.rotation)
          : euclidPattern(d.hits, d.steps, d.rotation);
      return steps.map((on) => (on ? '1' : '0')).join('');
    })
    .filter((t) => t.includes('1'))
    .join('|');
}

/** How a held part looks in the mandala: open, folded in (its steady version), gone (dropped out) or off. */
export type PartLook = 'open' | 'folded' | 'gone' | 'off';

export function partLook(on: boolean, breathing: boolean, kind: number): PartLook {
  if (!on) return 'off';
  if (!breathing) return 'open';
  return kind === 1 ? 'gone' : 'folded';
}

/** How far open a part's petals are (0 to 1) at the start of a bar: one slow breath every `cycle` bars. */
export function breathAt(bars: number, cycle: number): number {
  return (1 - Math.cos((bars / Math.max(1, cycle)) * Math.PI * 2)) / 2;
}

/** The marks round the edge: one for each chord, or for each bar of the phrase when there is only one chord. */
export function edgeMarks(chords: number, barsPerChord: number): { marks: number; barsEach: number } {
  if (chords > 1) return { marks: chords, barsEach: Math.max(1, barsPerChord) };
  return { marks: Math.max(1, Math.min(16, barsPerChord)), barsEach: 1 };
}

export const markAt = (bars: number, m: { marks: number; barsEach: number }): number => Math.floor(Math.max(0, bars) / m.barsEach) % m.marks;

/** Counts bars since the scene began. Held chords wait; a new scene starts the count again on its first beat. */
export type BarCount = { bars: number; last: number; fresh: boolean };
export const newBarCount = (): BarCount => ({ bars: 0, last: 1, fresh: false });
export function countBar(c: BarCount, bar: number, held: boolean): BarCount {
  if (c.fresh) return { bars: 0, last: bar, fresh: false };
  return { bars: held ? c.bars : c.bars + Math.max(0, bar - c.last), last: bar, fresh: false };
}

/**
 * The journey's own flower: the mode sets how many petals (brighter modes have more), the key turns it (each of the
 * twelve keys a little further round), and a slower tempo makes the petals wider.
 */
export function flowerShape(mode: number, key: number, bpm: number): { petals: number; turn: number; width: number } {
  const petals = [8, 6, 5, 12, 10, 7][mode] ?? 8;
  const k = ((Math.round(key) % 12) + 12) % 12;
  return { petals, turn: (k / 12) * (360 / petals), width: Math.max(0.8, Math.min(1.6, 1.6 - (bpm - 50) / 100)) };
}
