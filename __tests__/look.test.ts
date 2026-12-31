import { layoutFor } from '../src/layout';
import { ringRadii, stepPoint } from '../src/Mandala';
import { drumRings } from '../src/rings';
import { colors } from '../src/theme';
import { defaultState } from '../src/config';

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('the look', () => {
  it('text stands out well from what is behind it (7 to 1 or better)', () => {
    const pairs: [string, string, string][] = [
      ['text on background', colors.text, colors.bg],
      ['text on card', colors.text, colors.card],
      ['text on button', colors.text, colors.control],
      ['small text on background', colors.dim, colors.bg],
      ['small text on card', colors.dim, colors.card],
      ['teal on background', colors.accent, colors.bg],
      ['teal on card', colors.accent, colors.card],
      ['warning on background', colors.warn, colors.bg],
      ['Stop', colors.text, colors.stop],
    ];
    expect(pairs.filter(([, a, b]) => contrast(a, b) < 7).map(([n, a, b]) => `${n} ${contrast(a, b).toFixed(1)}`)).toEqual([]);
    // Big or bold lettering on coloured buttons: 4.5 to 1 or better.
    expect(contrast(colors.text, colors.play)).toBeGreaterThan(4.5);
    expect(contrast(colors.accent, colors.control)).toBeGreaterThan(4.5);
    expect(contrast(colors.onText, colors.on)).toBeGreaterThan(4.5);
    // The edges of buttons: 3 to 1 or better.
    expect(contrast(colors.line, colors.bg)).toBeGreaterThan(3);
    expect(contrast(colors.line, colors.card)).toBeGreaterThan(3);
  });

  it('two columns only for an iPad on its side', () => {
    expect(layoutFor(1180, 820).wide).toBe(true);
    expect(layoutFor(820, 1180).wide).toBe(false); // upright
    expect(layoutFor(585, 820).wide).toBe(false); // sharing the screen with another app
    expect(layoutFor(414, 896).wide).toBe(false);
    expect(layoutFor(1180, 820).side).toBeLessThanOrEqual(420);
  });

  it('the rings show the drums that are playing, and none when the drums are off', () => {
    const s = defaultState;
    const on = s.drums.filter((d) => d.enabled && (d.hits > 0 || d.rhythm > 0));
    const rings = drumRings({ ...s, percussion: true, solo: null }).split('|');
    expect(rings.length).toBe(on.length);
    expect(rings[0].length).toBe(on[0].steps);
    expect(drumRings({ ...s, percussion: false, solo: null })).toBe('');
    expect(drumRings({ ...s, percussion: true, solo: 'bass' })).toBe('');
    expect(drumRings({ ...s, percussion: true, solo: null, drums: [{ ...s.drums[0], enabled: true, custom: 'x..g', rotation: 0 }] })).toBe('1001');
  });

  it('a ring starts at the top and goes clockwise', () => {
    expect(stepPoint(0, 4, 50).y).toBeCloseTo(50);
    expect(stepPoint(1, 4, 50).x).toBeCloseTo(150);
    expect(ringRadii(8).length).toBe(8);
    expect(Math.min(...ringRadii(8))).toBeGreaterThanOrEqual(34);
  });
});
