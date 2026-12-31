import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { onBeat, onMotion } from './engine';
import { type PartLook, breathAt, countBar, edgeMarks, flowerShape, markAt, newBarCount } from './rings';
import { Diamond, colors } from './theme';

/** One drum as a ring: its steps in order, true where it plays. */
export type Ring = boolean[];

const C = 100;
/** Where step i of n sits on a ring: the first step is at the top, then clockwise. */
export function stepPoint(i: number, n: number, radius: number): { x: number; y: number } {
  const a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
  return { x: C + radius * Math.cos(a), y: C + radius * Math.sin(a) };
}

/** The radius of each ring, spread evenly between the star in the middle and the edge. */
export function ringRadii(count: number): number[] {
  const inner = 34;
  const outer = 84;
  if (count <= 1) return count ? [(inner + outer) / 2] : [];
  return Array.from({ length: count }, (_, i) => outer - ((outer - inner) * i) / (count - 1));
}

function ringPaths(steps: Ring, radius: number, size: number): { hits: string; rests: string } {
  let hits = '';
  let rests = '';
  steps.forEach((on, i) => {
    const { x, y } = stepPoint(i, steps.length, radius);
    const s = on ? size : 1.5;
    const d = `M${(x - s).toFixed(2)} ${y.toFixed(2)}L${x.toFixed(2)} ${(y - s).toFixed(2)}L${(x + s).toFixed(2)} ${y.toFixed(2)}L${x.toFixed(2)} ${(y + s).toFixed(2)}Z`;
    if (on) hits += d;
    else rests += d;
  });
  return { hits, rests };
}

/** A flower of n petals: each runs from the star out to the given radius. */
function petals(n: number, outer: number, turn: number, width: number): string {
  const inner = 20;
  const wide = (Math.PI / n) * width;
  const mid = (inner + outer) / 2;
  const at = (r: number, a: number) => `${(C + r * Math.cos(a)).toFixed(2)} ${(C + r * Math.sin(a)).toFixed(2)}`;
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2 + (turn * Math.PI) / 180;
    return `M${at(inner, a)}Q${at(mid, a - wide)} ${at(outer, a)}Q${at(mid, a + wide)} ${at(inner, a)}Z`;
  }).join('');
}

const LOOKS: Record<PartLook, number> = { open: 1, folded: 0.55, gone: 0.12, off: 0 };
const SMALL = 0.62;

/** One held part as a flower that slowly opens and closes. Folded in or faint while the part is breathing. */
const Flower = memo(function Flower({ look, breath, count, turn, width, outer, color, size, faint }: { look: PartLook; breath: Animated.Value; count: number; turn: number; width: number; outer: number; color: string; size: number; faint: boolean }) {
  const shown = useRef(new Animated.Value(LOOKS[look])).current;
  useEffect(() => {
    const a = Animated.timing(shown, { toValue: LOOKS[look], duration: 1200, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [look, shown]);
  const drawing = useMemo(
    () => (
      <Svg width={size} height={size} viewBox="0 0 200 200">
        <Path d={petals(count, outer, turn, width)} fill={color} fillOpacity={0.14} stroke={color} strokeWidth={1.4} />
      </Svg>
    ),
    [count, turn, width, outer, color, size],
  );
  const scale = breath.interpolate({ inputRange: [0, 1], outputRange: look === 'folded' ? [SMALL * 0.8, SMALL] : [SMALL, 1] });
  return (
    <Animated.View style={{ position: 'absolute', top: 0, left: 0, opacity: Animated.multiply(shown, faint ? 0.45 : 1), transform: [{ scale }] }}>{drawing}</Animated.View>
  );
});

/** The chords (or the bars of a one-chord phrase) round the edge, the one playing now lit. */
const EdgeMarks = memo(function EdgeMarks({ marks, lit, size }: { marks: number; lit: number; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 200 200" style={{ position: 'absolute', top: 0, left: 0 }}>
      {Array.from({ length: marks }, (_, i) => {
        const { x, y } = stepPoint(i, marks, 95);
        const s = i === lit ? 4.6 : 3;
        return <Path key={i} d={`M${x - s} ${y}L${x} ${y - s}L${x + s} ${y}L${x} ${y + s}Z`} fill={i === lit ? colors.text : colors.line} />;
      })}
    </Svg>
  );
});

/**
 * The bass and the pad as two flowers that open and close, the chords round the edge, and the drum patterns as rings around an eight-pointed star, with a diamond that goes round once a bar while playing.
 * Only for people who look: VoiceOver skips it, and it cannot be touched.
 */
type Props = { patterns: string; playing: boolean; bpm: number; size: number; bass: PartLook; pad: PartLook; chords: number; barsPerChord: number; held: boolean; mode: number; keyNote: number };

export const Mandala = memo(function Mandala({ patterns, playing, bpm, size, bass, pad, chords, barsPerChord, held, mode, keyNote }: Props) {
  const low = useRef(new Animated.Value(0.7)).current;
  const high = useRef(new Animated.Value(0.7)).current;
  const count = useRef(newBarCount());
  const heldNow = useRef(held);
  heldNow.current = held;
  const [bars, setBars] = useState(0);
  const edge = edgeMarks(chords, barsPerChord);
  const shape = flowerShape(mode, keyNote, bpm);

  useEffect(() => onMotion((e) => {
    if (e.reason === 'reset') count.current = { ...count.current, fresh: true };
  }), []);

  useEffect(() => {
    count.current = newBarCount();
    setBars(0);
    if (!playing) return;
    const off = onBeat(({ bar, beat }) => {
      count.current = countBar(count.current, bar, heldNow.current);
      setBars(count.current.bars);
      if (beat !== 1 || still.current) return;
      // The flowers follow the running bar, so they keep breathing while a chord is held. The pad takes twice as long.
      const breathe = (v: Animated.Value, cycle: number) =>
        Animated.timing(v, { toValue: breathAt(bar, cycle), duration: 240000 / Math.max(20, bpm), easing: Easing.linear, useNativeDriver: true }).start();
      breathe(low, 4);
      breathe(high, 8);
    });
    return () => {
      off();
      for (const v of [low, high]) Animated.timing(v, { toValue: 0.7, duration: 1500, useNativeDriver: true }).start();
    };
  }, [playing, bpm, low, high]);

  const turn = useRef(new Animated.Value(0)).current;
  const still = useRef(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => (still.current = v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => (still.current = v));
    return () => sub?.remove?.();
  }, []);

  useEffect(() => {
    if (!playing) {
      turn.stopAnimation();
      turn.setValue(0);
      return;
    }
    return onBeat(({ beat }) => {
      const from = (((beat - 1) % 4) + 4) % 4 / 4;
      turn.stopAnimation();
      turn.setValue(from);
      // With Reduce Motion on, the diamond simply sits at the beat.
      if (still.current) return;
      Animated.timing(turn, { toValue: from + 0.25, duration: 60000 / Math.max(20, bpm), easing: Easing.linear, useNativeDriver: true }).start();
    });
  }, [playing, bpm, turn]);

  const drawing = useMemo(() => {
    const rings: Ring[] = patterns ? patterns.split('|').map((p) => p.split('').map((c) => c === '1')) : [];
    const radii = ringRadii(rings.length);
    const mark = rings.length > 5 ? 2.7 : 3.6;
    return (
      <Svg width={size} height={size} viewBox="0 0 200 200">
        <Circle cx={C} cy={C} r={95} stroke={colors.line} strokeWidth={1} fill="none" />
        {(radii.length ? radii : [48, 66, 84]).map((r, i) => (
          <Circle key={i} cx={C} cy={C} r={r} stroke={colors.control} strokeWidth={1} fill="none" />
        ))}
        {rings.map((steps, i) => {
          const p = ringPaths(steps, radii[i], mark);
          return (
            <React.Fragment key={i}>
              {p.rests ? <Path d={p.rests} fill={colors.line} /> : null}
              {p.hits ? <Path d={p.hits} fill={i % 2 ? colors.on : colors.accent} /> : null}
            </React.Fragment>
          );
        })}
        <Rect x={86} y={86} width={28} height={28} fill="none" stroke={colors.accent} strokeWidth={1.5} />
        <Path d="M100 80.2L119.8 100L100 119.8L80.2 100Z" fill="none" stroke={colors.accent} strokeWidth={1.5} />
        <Path d="M100 93L107 100L100 107L93 100Z" fill={colors.on} />
      </Svg>
    );
  }, [patterns, size]);

  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, alignSelf: 'center', marginVertical: 8 }}
    >
      <Flower look={pad} breath={high} count={shape.petals * 2} turn={shape.turn} width={shape.width} outer={90} color={colors.accent} size={size} faint={!!patterns} />
      <Flower look={bass} breath={low} count={shape.petals} turn={shape.turn} width={shape.width} outer={66} color={colors.on} size={size} faint={!!patterns} />
      <View style={{ position: 'absolute', top: 0, left: 0 }}>{drawing}</View>
      <EdgeMarks marks={edge.marks} lit={playing ? markAt(bars, edge) : -1} size={size} />
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, width: size, height: size, alignItems: 'center', transform: [{ rotate }] }}>
        <View style={{ marginTop: size * 0.025 - 7.1 }}>
          <Diamond size={10} color={colors.on} />
        </View>
      </Animated.View>
    </View>
  );
});
