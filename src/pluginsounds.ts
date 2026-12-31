// The saved sounds of plugins (base64 text), each kept under a name made from its content, so the same sound is stored
// once however many journeys use it and a saved one never changes.
import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'midibed.pluginsound.';
const known: Record<string, string> = {};

export async function savePluginSound(id: string, data: string): Promise<void> {
  known[id] = data;
  try {
    await AsyncStorage.setItem(PREFIX + id, data);
  } catch {
    // it still works until the app closes
  }
}

/** The sounds with these names; ones that are not here are left out. */
export async function loadPluginSounds(ids: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const id of ids) {
    if (known[id] === undefined) {
      try {
        const data = await AsyncStorage.getItem(PREFIX + id);
        if (data) known[id] = data;
      } catch {
        // left out
      }
    }
    if (known[id] !== undefined) out[id] = known[id];
  }
  return out;
}

/**
 * Throw away sounds that no saved settings mention any more (every flick on a control saves a new one). Looks at every
 * copy of the settings that is kept, as plain text, so one that cannot be read right now still keeps its sounds.
 */
export async function tidyPluginSounds(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const mine = keys.filter((k) => k.startsWith(PREFIX));
    if (mine.length === 0) return;
    let text = '';
    for (const k of keys.filter((name) => name.startsWith('midibed.state'))) text += (await AsyncStorage.getItem(k)) ?? '';
    if (!text) return;
    for (const k of mine) if (!text.includes(k.slice(PREFIX.length))) await AsyncStorage.removeItem(k);
  } catch {
    // another time
  }
}
