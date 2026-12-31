// Instrument plugins (Audio Units) on MidiBed's parts: at most one each. The choice, its sound and its volume belong to
// the journey (BedState.plugins, JSON text, copied into each journey). The sound itself can be big, so the settings only
// hold its name (`soundId`); src/pluginsounds.ts keeps the sounds. The native side is PluginRack.swift.
import type { BedState } from './config';

/** In the order the native side numbers them (PluginPart in PluginRack.swift). */
export const PLUGIN_PARTS = ['bass', 'pad', 'keys', 'dancer', 'weave1', 'weave2', 'drums'] as const;
export type PluginPart = (typeof PLUGIN_PARTS)[number];
export const PLUGIN_PART_NAMES: Record<PluginPart, string> = {
  bass: 'Bass drone',
  pad: 'Chord pad',
  keys: 'Keys',
  dancer: 'MidiDancer',
  weave1: 'MidiWeave line 1',
  weave2: 'MidiWeave line 2',
  drums: 'Drums',
};

/** A plugin on this device: three numbers say which one it is. */
export type PluginChoice = { type: number; kind: number; maker: number; name: string; makerName: string };
/** A plugin on a part. `soundId` is empty until its sound has been changed here; level is a percentage; channel 0 to 15. */
export type PluginSlot = PluginChoice & { soundId: string; level: number; channel: number };
export type PluginSet = Partial<Record<PluginPart, PluginSlot>>;

export type PluginControl = { id: string; name: string; value: string };
export type PluginInfo = {
  part: number;
  state: 'none' | 'loading' | 'ready' | 'trouble';
  name: string;
  presetCount: number;
  preset: string;
  controlCount: number;
  controls: PluginControl[];
};
export type PluginNews = { part: number; state: PluginInfo['state']; name: string; message?: string | null };

export const DEFAULT_PLUGIN_LEVEL = 80;
/** Drums are on MIDI channel 10 by custom, and some drum plugins (Lumbeat's) listen to nothing else. */
export const defaultPluginChannel = (part: PluginPart) => (part === 'drums' ? 9 : 0);
/** Lumbeat's drummers play MidiBed's notes only in their Sound Module mode, which they change by this control change. */
export const LUMBEAT_MODE_CC = 102;
export const isLumbeat = (p: Pick<PluginChoice, 'name' | 'makerName'>) =>
  /lumbeat|(pop|soft|funk|jazz|hip ?hop|rock) drum|afro ?latin (percussion|drum)/i.test(`${p.makerName} ${p.name}`);
/** How many controls the page shows at a time. */
export const CONTROLS_PER_PAGE = 20;

const isWhole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 0xffffffff;

export function parsePlugins(text: string): PluginSet {
  const out: PluginSet = {};
  try {
    const raw = JSON.parse(text);
    if (raw === null || typeof raw !== 'object') return out;
    for (const part of PLUGIN_PARTS) {
      const p = raw[part];
      if (!p || typeof p !== 'object' || !isWhole(p.type) || !isWhole(p.kind) || !isWhole(p.maker)) continue;
      out[part] = {
        type: p.type,
        kind: p.kind,
        maker: p.maker,
        name: typeof p.name === 'string' ? p.name : 'Plugin',
        makerName: typeof p.makerName === 'string' ? p.makerName : '',
        soundId: typeof p.soundId === 'string' ? p.soundId : '',
        level: typeof p.level === 'number' && Number.isFinite(p.level) ? Math.max(0, Math.min(100, Math.round(p.level))) : DEFAULT_PLUGIN_LEVEL,
        channel: typeof p.channel === 'number' && Number.isInteger(p.channel) && p.channel >= 0 && p.channel <= 15 ? p.channel : defaultPluginChannel(part),
      };
    }
  } catch {
    // no plugins
  }
  return out;
}

export const samePlugin = (a: Pick<PluginChoice, 'type' | 'kind' | 'maker'>, b: Pick<PluginChoice, 'type' | 'kind' | 'maker'>) =>
  a.type === b.type && a.kind === b.kind && a.maker === b.maker;

/** Put a plugin on a part of this journey, or take it off (null). Choosing the one already there starts it afresh. */
export function choosePlugin(s: BedState, part: PluginPart, choice: PluginChoice | null): BedState {
  const set = parsePlugins(s.plugins);
  const level = set[part]?.level ?? DEFAULT_PLUGIN_LEVEL;
  if (choice) set[part] = { type: choice.type, kind: choice.kind, maker: choice.maker, name: choice.name, makerName: choice.makerName, soundId: '', level, channel: defaultPluginChannel(part) };
  else delete set[part];
  return { ...s, plugins: JSON.stringify(set) };
}

/** Change the volume, the channel or the saved sound of a part's plugin. Does nothing if the part has none. */
export function editPlugin(s: BedState, part: PluginPart, change: Partial<Pick<PluginSlot, 'soundId' | 'level' | 'channel'>>): BedState {
  const set = parsePlugins(s.plugins);
  const slot = set[part];
  if (!slot) return s;
  set[part] = { ...slot, ...change };
  const text = JSON.stringify(set);
  return text === s.plugins ? s : { ...s, plugins: text };
}

/** Each part's plugin volume, 0 to 1: its own level and the part's level in the mixer (whose starting value, 100, is full). */
export function pluginLevels(s: Pick<BedState, 'plugins' | 'mixer'>): number[] {
  const set = parsePlugins(s.plugins);
  return PLUGIN_PARTS.map((part) => {
    const mix = part === 'weave1' || part === 'weave2' ? 100 : s.mixer[part];
    return ((set[part]?.level ?? DEFAULT_PLUGIN_LEVEL) / 100) * Math.max(0, Math.min(1, mix / 100));
  });
}

// ---- Drum notes ----

/** The standard (General MIDI) drum notes a drum plugin starts from, by MidiBed's drum names. */
export const STANDARD_DRUM_NOTES: Record<string, number> = {
  Kick: 36,
  Snare: 38,
  Hat: 42,
  'Open hat': 46,
  Shaker: 82,
  Tambourine: 54,
  'Low tom': 45,
  'Mid tom': 47,
  'High tom': 50,
};

const drumKey = (p: Pick<PluginChoice, 'kind' | 'maker'>) => `${p.maker}:${p.kind}`;

function parseNotes(text: string): Record<string, Record<string, number>> {
  try {
    const raw = JSON.parse(text);
    return raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

/** The note this drum plugin plays for one of MidiBed's drums ("Open hat" is the hat's open hit). */
export function pluginDrumNote(s: Pick<BedState, 'pluginDrumNotes'>, plugin: Pick<PluginChoice, 'kind' | 'maker'>, drum: string): number {
  const own = parseNotes(s.pluginDrumNotes)[drumKey(plugin)]?.[drum];
  return typeof own === 'number' && own >= 0 && own <= 127 ? own : (STANDARD_DRUM_NOTES[drum] ?? 38);
}

/** Remember a changed note for this drum plugin. The built-in sound and other apps keep their own notes. */
export function setPluginDrumNote(s: BedState, plugin: Pick<PluginChoice, 'kind' | 'maker'>, drum: string, note: number): BedState {
  const all = parseNotes(s.pluginDrumNotes);
  const key = drumKey(plugin);
  return { ...s, pluginDrumNotes: JSON.stringify({ ...all, [key]: { ...all[key], [drum]: note } }) };
}

/** From the note MidiBed sends for each drum to the note the plugin wants. */
export function drumNoteMap(s: Pick<BedState, 'plugins' | 'pluginDrumNotes' | 'drums'>): { channel: number; from: number; to: number }[] {
  const plugin = parsePlugins(s.plugins).drums;
  if (!plugin) return [];
  const map = s.drums.map((d) => ({ channel: d.channel, from: d.note, to: pluginDrumNote(s, plugin, d.name) }));
  for (const d of s.drums) {
    if (d.name === 'Hat') map.push({ channel: d.channel, from: d.openNote ?? 46, to: pluginDrumNote(s, plugin, 'Open hat') });
  }
  return map;
}

/** What the native side needs. A sound that cannot be found is left out, and the plugin starts with its own. */
export function pluginsJson(s: Pick<BedState, 'plugins' | 'pluginDrumNotes' | 'drums'>, sounds: Record<string, string>): string {
  const set = parsePlugins(s.plugins);
  const plugins = PLUGIN_PARTS.flatMap((part, i) => {
    const p = set[part];
    if (!p) return [];
    const sound = sounds[p.soundId];
    return [{ part: i, type: p.type, kind: p.kind, maker: p.maker, name: p.name, channel: p.channel, soundId: sound ? p.soundId : '', ...(sound ? { sound } : {}) }];
  });
  return JSON.stringify({ plugins, drumNotes: drumNoteMap(s) });
}

/** Every saved sound the settings use, in this journey and the others. */
export function soundIdsIn(s: Pick<BedState, 'plugins' | 'journeys'>): string[] {
  const ids = new Set<string>();
  for (const text of [s.plugins, ...s.journeys.map((j) => j.plugins)]) {
    for (const slot of Object.values(parsePlugins(text))) if (slot?.soundId) ids.add(slot.soundId);
  }
  return [...ids];
}
