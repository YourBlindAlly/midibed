import React, { createContext, useContext } from 'react';
import { AccessibilityActionEvent, AccessibilityProps, Pressable, StyleSheet, Text, View } from 'react-native';
import { engine } from './engine';
import { Diamond, Octagon, colors, fonts } from './theme';
import { SectionUi, defaultSectionUi, isCollapsed } from './sectionui';

export { colors };

let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let refreshQuiet = true;
/**
 * After a change made with a VoiceOver gesture: once the screen has redrawn, make VoiceOver look at it again. Call it
 * BEFORE the change, because it first notes which control VoiceOver is on; if that control goes away, VoiceOver is put
 * on the nearest one left. `quiet` is for changes nobody asked for (a scene moving on by itself): then it only acts
 * if the control has gone.
 */
export function refreshSoon(quiet = false) {
  changeUntil = Date.now() + 1500;
  try {
    engine.rememberFocus();
  } catch {
    // no native engine here
  }
  refreshQuiet = refreshTimer ? refreshQuiet && quiet : quiet;
  refreshIn(250);
}

/** Until when a redraw counts as the result of the last change. */
let changeUntil = 0;

/**
 * The screen has been redrawn. A big section can take longer to go than the wait above, so VoiceOver is looked after
 * again once the change is really on the screen.
 */
export function afterRedraw() {
  if (Date.now() < changeUntil) refreshIn(150);
}

function refreshIn(ms: number) {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    try {
      engine.refreshAccessibility(refreshQuiet);
    } catch {
      // no native engine here
    }
  }, ms);
}

const SLOP = { top: 12, bottom: 12, left: 12, right: 12 };

/**
 * Whether the explanations are shown: the sentences of help text (Note) and the spoken hints that VoiceOver
 * reads after a control. Both can be switched off, so moving through the screen is quicker.
 */
export const HelpContext = createContext<{ notes: boolean; hints: boolean }>({ notes: true, hints: true });

/** A sentence of explanation. Not drawn at all when explanations are switched off. */
export function Note({ children }: { children?: React.ReactNode }) {
  const { notes } = useContext(HelpContext);
  if (!notes) return null;
  return <Text style={styles.note}>{children}</Text>;
}

type StepperProps = {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  /** Optional bigger jump, exposed as extra VoiceOver custom actions. */
  bigStep?: number;
  /** Past the last value comes the first, and before the first comes the last (for long lists). */
  wrap?: boolean;
  /** Text spoken/shown for the value, e.g. "D2" instead of "38". */
  format?: (v: number) => string;
  hint?: string;
  /** What a double tap does with the value it is on. */
  onChoose?: () => void;
};

/**
 * A value you change with VoiceOver's swipe up/down (adjustable role) or with
 * the visible -/+ buttons. The adjustable props sit on the wrapping View, not on
 * a Text, because on-device a Text with these props did not fire the actions.
 * The visible buttons are hidden from VoiceOver so each control is ONE stop.
 */
export function Stepper({ label, value, onChange, min, max, step = 1, bigStep, wrap, format, hint, onChoose }: StepperProps) {
  const { hints } = useContext(HelpContext);
  const clamp = (v: number) => (wrap ? (v > max ? min : v < min ? max : v) : Math.max(min, Math.min(max, v)));
  const text = format ? format(value) : String(value);

  const actions = [
    { name: 'increment' as const, label: 'increase' },
    { name: 'decrement' as const, label: 'decrease' },
    ...(bigStep
      ? [
          { name: 'bigUp', label: `increase by ${bigStep}` },
          { name: 'bigDown', label: `decrease by ${bigStep}` },
        ]
      : []),
  ];

  // With something to choose, a double tap (or a tap on the name) does it, the way a Toggle is switched.
  const Row: React.ElementType = onChoose ? Pressable : View;
  return (
    <Row
      style={styles.row}
      accessible
      {...(onChoose ? { onPress: () => { refreshSoon(); onChoose(); } } : {})}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text }}
      accessibilityHint={hints ? hint ?? 'Swipe up or down to adjust' : undefined}
      accessibilityActions={actions}
      onAccessibilityAction={(e: AccessibilityActionEvent) => {
        refreshSoon();
        switch (e.nativeEvent.actionName) {
          case 'increment':
            onChange(clamp(value + step));
            break;
          case 'decrement':
            onChange(clamp(value - step));
            break;
          case 'bigUp':
            onChange(clamp(value + (bigStep ?? step)));
            break;
          case 'bigDown':
            onChange(clamp(value - (bigStep ?? step)));
            break;
        }
      }}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.buttons} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Pressable accessible={false} hitSlop={SLOP} style={styles.btn} onPress={() => onChange(clamp(value - step))}>
          <Octagon fill={colors.control} edge={colors.line} cut={11} />
          <Text accessible={false} style={styles.btnText}>-</Text>
        </Pressable>
        <Text accessible={false} style={styles.value}>{text}</Text>
        <Pressable accessible={false} hitSlop={SLOP} style={styles.btn} onPress={() => onChange(clamp(value + step))}>
          <Octagon fill={colors.control} edge={colors.line} cut={11} />
          <Text accessible={false} style={styles.btnText}>+</Text>
        </Pressable>
      </View>
    </Row>
  );
}

type ToggleProps = {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
};

/**
 * An on/off switch you can flick: with VoiceOver, swipe UP for on and DOWN for
 * off (an "adjustable" element, same gesture as every other value control here).
 * Double-tap still flips it, and so does a plain tap with VoiceOver off. The
 * state is read out as the value ("On"/"Off") so it is announced after each change.
 */
export function toggleAdjust(value: boolean, action: string): boolean {
  if (action === 'increment') return true;
  if (action === 'decrement') return false;
  return value;
}

export function Toggle({ label, value, onChange, hint }: ToggleProps) {
  const { hints } = useContext(HelpContext);
  const flickHint = 'Swipe up for on, swipe down for off, or double tap to switch.';
  return (
    <Pressable
      hitSlop={SLOP}
      style={styles.row}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: value ? 'On' : 'Off' }}
      accessibilityHint={hints ? (hint ? `${hint}. ${flickHint}` : flickHint) : undefined}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        refreshSoon();
        const next = toggleAdjust(value, e.nativeEvent.actionName);
        if (next !== value) onChange(next);
      }}
      onPress={() => {
        refreshSoon();
        onChange(!value);
      }}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.pill}>
        <Octagon fill={value ? colors.on : colors.control} edge={value ? colors.on : colors.line} cut={10} />
        <Diamond size={7} color={value ? colors.onText : colors.dim} filled={value} />
        <Text style={[styles.pillText, value && { color: colors.onText }]}>{value ? 'On' : 'Off'}</Text>
      </View>
    </Pressable>
  );
}

/** `flick`: a VoiceOver flick up or down does it too, for things worth doing again and again, such as a test sound. */
export function ActionButton({ label, onPress, hint, flick }: { label: string; onPress: () => void; hint?: string; flick?: boolean }) {
  const { hints } = useContext(HelpContext);
  const flickProps: AccessibilityProps = flick
    ? {
        accessibilityRole: 'adjustable',
        accessibilityHint: hints ? `${hint ? `${hint}. ` : ''}Swipe up or down, or double tap, to play it` : undefined,
        accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }],
        onAccessibilityAction: (e) => {
          if (e.nativeEvent.actionName === 'increment' || e.nativeEvent.actionName === 'decrement') onPress();
        },
      }
    : {};
  return (
    <Pressable
      hitSlop={SLOP}
      style={styles.action}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hints ? hint : undefined}
      {...flickProps}
      onPress={() => {
        refreshSoon();
        onPress();
      }}
    >
      <Octagon fill={colors.control} edge={colors.line} cut={12} />
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

/** The screen's open/closed sections and the way to flip one (provided by App.tsx). */
export const SectionUiContext = createContext<{ ui: SectionUi; toggle: (id: string) => void }>({
  ui: defaultSectionUi,
  toggle: () => {},
});

/**
 * A group of controls under a heading. The heading is a button too: double tap to close or open the group.
 * A closed group is not drawn at all, so VoiceOver goes from one heading to the next. `fixed` groups
 * cannot be closed (the module chooser). `inner` is a smaller group inside a card (no card of its own).
 * The id is the title unless one is given.
 */
export function Section({
  title,
  children,
  id,
  fixed,
  inner,
}: {
  title: string;
  children: React.ReactNode;
  id?: string;
  fixed?: boolean;
  inner?: boolean;
}) {
  const { ui, toggle } = useContext(SectionUiContext);
  const { hints } = useContext(HelpContext);
  const key = id ?? title;
  const closed = !fixed && isCollapsed(ui, key);
  const head = fixed ? (
    <Text style={inner ? styles.innerTitle : styles.sectionTitle} accessibilityRole="header">
      {title}
    </Text>
  ) : (
    <Pressable
      hitSlop={SLOP}
      // Its name changes when it opens or closes, so VoiceOver's place is kept by this instead.
      testID={`section:${key}`}
      accessibilityRole="header"
      // The state is IN the label so it is always spoken (the expanded state alone was not read on the device).
      accessibilityLabel={`${title}, ${closed ? 'collapsed' : 'expanded'}`}
      accessibilityHint={!hints ? undefined : closed ? 'Double tap to open' : 'Double tap to close'}
      onPress={() => {
        refreshSoon();
        toggle(key);
      }}
      style={styles.sectionHead}
    >
      <Diamond size={inner ? 7 : 9} filled={!closed} />
      <Text style={[inner ? styles.innerTitle : styles.sectionTitle, styles.headText]}>{`${title}${closed ? ' (closed)' : ''}`}</Text>
    </Pressable>
  );
  return (
    <View style={inner ? styles.inner : styles.card}>
      {inner ? null : <Octagon fill={colors.card} edge={colors.line} cut={16} width={1} />}
      {head}
      {closed ? null : children}
    </View>
  );
}

const styles = StyleSheet.create({
  note: { fontFamily: fonts.body, color: colors.dim, fontSize: 16, lineHeight: 22, marginTop: 6, marginBottom: 6 },
  sectionHead: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  headText: { flexShrink: 1, marginLeft: 10, marginBottom: 0 },
  inner: { marginTop: 6, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: colors.line },
  innerTitle: { fontFamily: fonts.subheading, color: colors.accent, fontSize: 18, paddingVertical: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingVertical: 6,
  },
  label: { fontFamily: fonts.body, color: colors.text, fontSize: 17, flexShrink: 1, paddingRight: 12 },
  buttons: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, minWidth: 156, maxWidth: '65%' },
  btn: {
    width: 44,
    flexShrink: 0,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontFamily: fonts.bold, color: colors.text, fontSize: 24 },
  value: { fontFamily: fonts.bold, color: colors.accent, fontSize: 18, minWidth: 64, flexShrink: 1, paddingHorizontal: 6, textAlign: 'center' },
  pill: {
    minWidth: 84,
    minHeight: 40,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { fontFamily: fonts.bold, color: colors.text, fontSize: 16 },
  action: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  actionText: { fontFamily: fonts.bold, color: colors.accent, fontSize: 17, textAlign: 'center' },
  card: {
    padding: 16,
    marginBottom: 14,
  },
  sectionTitle: { fontFamily: fonts.heading, color: colors.text, fontSize: 22, marginBottom: 6 },
});
