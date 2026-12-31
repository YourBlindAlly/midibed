import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/**
 * MidiBed's look (Rusty approved it 2026-12-30): calm, warm and hypnotic. Teal is the signature colour, burnt orange
 * marks whatever is on, maroon is Stop, on a green so deep it is nearly black. Buttons are octagons (squares with cut
 * corners), markers are diamonds, tabs are pointed arches, and the Live screen has a mandala of the drum patterns.
 * Everything drawn here is decoration: hidden from VoiceOver, never touchable, and never the only way to know something.
 */
export const colors = {
  bg: '#06120f',
  card: '#0d201b',
  /** The face of an ordinary button. */
  control: '#17352e',
  /** Edges of buttons and cards. */
  line: '#3f7266',
  text: '#f5efe2',
  dim: '#b3c4bb',
  /** Teal, the signature colour. */
  accent: '#63cdbf',
  play: '#0f5f55',
  /** Burnt orange: whatever is on. */
  on: '#df7c33',
  onText: '#1a0d04',
  stop: '#7a2438',
  stopLine: '#c8798a',
  warn: '#f0a868',
};

/** The fonts are built into the app (app.config.js); these are the names iOS knows them by. */
export const fonts = {
  heading: 'JosefinSans-Bold',
  subheading: 'JosefinSans-SemiBold',
  body: 'AtkinsonHyperlegible-Regular',
  bold: 'AtkinsonHyperlegible-Bold',
};

const HIDDEN = { pointerEvents: 'none', accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/** One flat octagon, made of three plain views so it stretches to any size (even a very tall card) at no cost. */
function Slab({ color, cut }: { color: string; cut: number }) {
  const end = { height: cut, borderLeftWidth: cut, borderRightWidth: cut, borderLeftColor: 'transparent', borderRightColor: 'transparent' } as const;
  return (
    <>
      <View style={[end, { borderBottomWidth: cut, borderBottomColor: color }]} />
      <View style={{ flex: 1, backgroundColor: color, marginVertical: -0.5 }} />
      <View style={[end, { borderTopWidth: cut, borderTopColor: color }]} />
    </>
  );
}

/** The octagon behind a button or a card. Put it first inside the control; it fills it. */
export const Octagon = memo(function Octagon({ fill, edge, cut = 12, width = 1.5 }: { fill: string; edge?: string; cut?: number; width?: number }) {
  return (
    <View {...HIDDEN} style={StyleSheet.absoluteFill}>
      <Slab color={edge ?? fill} cut={cut} />
      {edge ? (
        <View style={{ position: 'absolute', top: width, left: width, right: width, bottom: width }}>
          <Slab color={fill} cut={cut - width * 0.586} />
        </View>
      ) : null}
    </View>
  );
});

/** A small diamond marker: filled for on or open, hollow for off or closed. */
export const Diamond = memo(function Diamond({ size = 10, color = colors.accent, filled = true }: { size?: number; color?: string; filled?: boolean }) {
  return (
    <View {...HIDDEN} style={{ width: size * 1.42, height: size * 1.42, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size, height: size, transform: [{ rotate: '45deg' }], borderWidth: 1.5, borderColor: color, backgroundColor: filled ? color : 'transparent' }} />
    </View>
  );
});

// One turn of a Greek key, 16 wide and 12 high, repeated across the widest screen; the container cuts it to length.
const KEY = Array.from({ length: 90 }, (_, i) => {
  const x = i * 16;
  return `M${x} 11H${x + 13}V1H${x + 3}V8H${x + 9}V4.5H${x + 6}M${x + 13} 11H${x + 16}`;
}).join('');

/** A thin Greek key border. */
export const GreekKey = memo(function GreekKey({ length, color = colors.line }: { length?: number; color?: string }) {
  return (
    <View {...HIDDEN} style={{ height: 12, overflow: 'hidden', width: length ?? '100%' }}>
      <Svg width={1440} height={12} viewBox="0 0 1440 12">
        <Path d={KEY} stroke={color} strokeWidth={1.5} fill="none" />
      </Svg>
    </View>
  );
});

/** A pointed arch, like a palace window, stretched to fill a tab. */
export const Arch = memo(function Arch({ fill, edge }: { fill: string; edge: string }) {
  return (
    <View {...HIDDEN} style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Path d="M2 99V46C2 28 34 30 50 2C66 30 98 28 98 46V99Z" fill={fill} stroke={edge} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </Svg>
    </View>
  );
});
