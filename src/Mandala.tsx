import React, { memo, useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { onBeat } from './engine';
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

/**
 * The drum patterns as rings around an eight-pointed star, with a diamond that goes round once a bar while playing.
 * Only for people who look: VoiceOver skips it, and it cannot be touched.
 */
export const Mandala = memo(function Mandala({ patterns, playing, bpm, size }: { patterns: string; playing: boolean; bpm: number; size: number }) {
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
      {drawing}
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, width: size, height: size, alignItems: 'center', transform: [{ rotate }] }}>
        <View style={{ marginTop: size * 0.025 - 7.1 }}>
          <Diamond size={10} color={colors.on} />
        </View>
      </Animated.View>
    </View>
  );
});
