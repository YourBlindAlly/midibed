import React, { useEffect, useState } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { onBeat } from './engine';

/**
 * The bar and beat counter, for people who look (VoiceOver skips it). It keeps its own count, so a beat redraws
 * only these few characters and not the whole screen.
 */
export function BeatCounter({ playing, style }: { playing: boolean; style?: StyleProp<TextStyle> }) {
  const [position, setPosition] = useState('1.1');
  useEffect(() => {
    if (!playing) {
      setPosition('1.1');
      return;
    }
    return onBeat(({ bar, beat }) => setPosition(`${bar}.${beat}`));
  }, [playing]);
  return (
    <Text style={style} accessibilityElementsHidden importantForAccessibility="no">
      {position}
    </Text>
  );
}
