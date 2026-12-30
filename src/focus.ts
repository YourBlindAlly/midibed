import type { RefObject } from 'react';
import { AccessibilityInfo, findNodeHandle } from 'react-native';

let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * Put VoiceOver on a control a moment from now (iOS needs about 0.6 seconds to settle after an app opens or comes
 * back; the same way as Tune2Me). Only the newest request counts, and nothing happens if the control has gone by then.
 */
export function focusSoon(ref: RefObject<unknown>, delay = 600) {
  cancelFocus();
  timer = setTimeout(() => {
    timer = null;
    try {
      const handle = ref.current ? findNodeHandle(ref.current as never) : null;
      if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
    } catch {
      // no screen reader or no native view here
    }
  }, delay);
}

export function cancelFocus() {
  if (timer) clearTimeout(timer);
  timer = null;
}

/** Tells a real return from another app apart from Control Center or a notification (which only make the app inactive). */
export function makeReturnWatcher(onReturn: () => void) {
  let away = false;
  return (state: string) => {
    if (state === 'background') away = true;
    else if (state === 'active' && away) {
      away = false;
      onReturn();
    }
  };
}
