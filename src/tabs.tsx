import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Arch, colors, fonts } from './theme';

export const TABS = [
  { id: 'live', label: 'Live' },
  { id: 'parts', label: 'Parts' },
  { id: 'player', label: 'Loop player' },
  { id: 'scene', label: 'Scene' },
  { id: 'setup', label: 'Setup' },
] as const;

export type TabId = (typeof TABS)[number]['id'];

export function tabIndex(id: TabId): number {
  return TABS.findIndex((t) => t.id === id);
}

/** The next or previous tab, stopping at the ends (no wrap-around). */
export function neighborTab(current: TabId, direction: 'next' | 'previous'): TabId {
  const i = tabIndex(current) + (direction === 'next' ? 1 : -1);
  return TABS[Math.max(0, Math.min(TABS.length - 1, i))].id;
}

/** What VoiceOver should say after changing tab, e.g. "Parts, tab 2 of 4". */
export function tabAnnouncement(id: TabId): string {
  return `${TABS[tabIndex(id)].label}, tab ${tabIndex(id) + 1} of ${TABS.length}`;
}

/**
 * The bottom tab bar. Plain buttons: double tap (or the usual select gesture) to
 * switch. The selected one says so. No special gestures are needed.
 */
export function TabBar({ selected, onSelect }: { selected: TabId; onSelect: (id: TabId) => void }) {
  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.id === selected;
        return (
          <Pressable
            key={t.id}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityLabel={t.label}
            accessibilityState={{ selected: on }}
            onPress={() => onSelect(t.id)}
          >
            <Arch fill={on ? colors.on : colors.control} edge={on ? colors.on : colors.line} />
            <Text style={[styles.text, on && styles.textOn]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    paddingHorizontal: 4,
    paddingTop: 6,
    // On a wide screen the arches keep their shape instead of stretching flat.
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },
  tab: { flex: 1, minHeight: 62, alignItems: 'center', justifyContent: 'flex-end', paddingTop: 26, paddingBottom: 10, paddingHorizontal: 4, marginHorizontal: 2 },
  text: { fontFamily: fonts.bold, color: colors.text, fontSize: 14, textAlign: 'center' },
  textOn: { color: colors.onText },
});
