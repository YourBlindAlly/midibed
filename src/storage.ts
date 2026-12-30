import AsyncStorage from '@react-native-async-storage/async-storage';
import { BedState, defaultState, migrateState } from './config';

const KEY = 'midibed.state.v1';
/** The settings as they were the last time they loaded properly (written at each good start). */
const LAST_GOOD_KEY = 'midibed.state.lastgood';
/** Settings that would not load, kept untouched so they can be repaired. */
const UNREADABLE_KEY = 'midibed.state.unreadable';

/**
 * How loading went:
 * ok = your settings (or a first start with none saved);
 * previous = your settings would not load, so these are the ones from the last good start;
 * failed = neither would load, so these are the starting settings (the old ones are kept aside);
 * locked = the phone's storage could not be read or the old settings could not be kept aside, so nothing is
 * saved until MidiBed is opened again (saving would write over settings that may be fine).
 */
export type LoadResult = { state: BedState; status: 'ok' | 'previous' | 'failed' | 'locked'; unreadable?: string };

let savingAllowed = true;

function read(raw: string): BedState {
  const parsed = JSON.parse(raw);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not settings');
  return migrateState(parsed);
}

export async function loadState(): Promise<LoadResult> {
  savingAllowed = true;
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(KEY);
  } catch {
    savingAllowed = false;
    return { state: defaultState, status: 'locked' };
  }
  if (!raw) return { state: defaultState, status: 'ok' };
  try {
    const state = read(raw);
    // A copy that is known to load. Failing to write it must not stop anything.
    AsyncStorage.setItem(LAST_GOOD_KEY, raw).catch(() => {});
    return { state, status: 'ok' };
  } catch {
    // Never let the next save write over settings that would not load: keep them aside first.
    try {
      await AsyncStorage.setItem(UNREADABLE_KEY, raw);
    } catch {
      savingAllowed = false;
      return { state: defaultState, status: 'locked', unreadable: raw };
    }
    try {
      const good = await AsyncStorage.getItem(LAST_GOOD_KEY);
      if (good) return { state: read(good), status: 'previous', unreadable: raw };
    } catch {
      // the older copy is no good either
    }
    return { state: defaultState, status: 'failed', unreadable: raw };
  }
}

export async function saveState(state: BedState): Promise<void> {
  if (!savingAllowed) return;
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Saving is a convenience; never let it break playing.
  }
}
