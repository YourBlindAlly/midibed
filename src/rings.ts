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
