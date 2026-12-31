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
export type PluginSlot = PluginChoice & { soundId: string; level: number; channel: number; effects: PluginEffect[]; soundModule?: boolean };
/** An effect plugin after a part's instrument, in the order the sound passes through. `id` is its own among the part's. */
export type PluginEffect = PluginChoice & { id: number; soundId: string; on: boolean };
export const MAX_EFFECTS = 4;
/** Where the native side keeps an effect (PluginPart.effects and up). It stays put when the effects change order. */
export const effectPlace = (part: PluginPart, id: number) => 1000 + PLUGIN_PARTS.indexOf(part) * 16 + id;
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
export type PluginNews = { part: number; state: PluginInfo['state']; name: string; message?: string | null; filters?: string };

export const DEFAULT_PLUGIN_LEVEL = 80;
/** Drums are on MIDI channel 10 by custom, and some drum plugins (Lumbeat's) listen to nothing else. */
export const defaultPluginChannel = (part: PluginPart) => (part === 'drums' ? 9 : 0);
/** Lumbeat's drummers play MidiBed's notes only in their Sound Module mode, which they change by this control change. */
export const LUMBEAT_MODE_CC = 102;
/** Its value for Sound Module, found by ear on the phone (2026-12-31). 0 is one of its other modes, Live Pads or Song. */
export const LUMBEAT_SOUND_MODULE = 2;
export const isLumbeat = (p: Pick<PluginChoice, 'name' | 'makerName'>) =>
  /lumbeat|(pop|soft|funk|jazz|hip ?hop|rock) drum|afro ?latin (percussion|drum)/i.test(`${p.makerName} ${p.name}`);
function parseEffects(raw: unknown): PluginEffect[] {
  const out: PluginEffect[] = [];
  for (const e of Array.isArray(raw) ? raw : []) {
    if (!e || typeof e !== 'object' || !isWhole(e.type) || !isWhole(e.kind) || !isWhole(e.maker) || !isWhole(e.id) || e.id > 15) continue;
    if (out.length >= MAX_EFFECTS || out.some((o) => o.id === e.id)) continue;
    out.push({
      id: e.id,
      type: e.type,
      kind: e.kind,
      maker: e.maker,
      name: typeof e.name === 'string' ? e.name : 'Effect',
      makerName: typeof e.makerName === 'string' ? e.makerName : '',
      soundId: typeof e.soundId === 'string' ? e.soundId : '',
      on: e.on !== false,
    });
  }
  return out;
}
/** Lumbeat's controls that only shape its own patterns, so they do nothing in Sound Module (Rusty, on Soft Drummer). */
export const LUMBEAT_PATTERN_CONTROLS = /^(jam|intensity|pattern)\b/i;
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
        effects: parseEffects(p.effects),
        ...(p.soundModule === false ? { soundModule: false } : {}),
      };
    }
  } catch {
    // no plugins
  }
  return out;
}

export const samePlugin = (a: Pick<PluginChoice, 'type' | 'kind' | 'maker'>, b: Pick<PluginChoice, 'type' | 'kind' | 'maker'>) =>
  a.type === b.type && a.kind === b.kind && a.maker === b.maker;

/** Put a plugin on a part of this journey, or take it off (null). Choosing the one already there starts it afresh. The effects stay for the next one, and go when there is none. */
export function choosePlugin(s: BedState, part: PluginPart, choice: PluginChoice | null): BedState {
  const set = parsePlugins(s.plugins);
  const level = set[part]?.level ?? DEFAULT_PLUGIN_LEVEL;
  const effects = set[part]?.effects ?? [];
  if (choice) set[part] = { type: choice.type, kind: choice.kind, maker: choice.maker, name: choice.name, makerName: choice.makerName, soundId: '', level, channel: defaultPluginChannel(part), effects };
  else delete set[part];
  return { ...s, plugins: JSON.stringify(set) };
}

/** The mode to put this part's plugin in when it is ready, or null: a Lumbeat drummer on the drums, unless switched off. */
export function modeToSend(s: Pick<BedState, 'plugins'>, place: number): number | null {
  const slot = PLUGIN_PARTS[place] === 'drums' ? parsePlugins(s.plugins).drums : undefined;
  return slot && isLumbeat(slot) && slot.soundModule !== false ? LUMBEAT_SOUND_MODULE : null;
}

/** Change the volume, the channel or the saved sound of a part's plugin. Does nothing if the part has none. */
export function editPlugin(s: BedState, part: PluginPart, change: Partial<Pick<PluginSlot, 'soundId' | 'level' | 'channel' | 'soundModule'>>): BedState {
  const set = parsePlugins(s.plugins);
  const slot = set[part];
  if (!slot) return s;
  set[part] = { ...slot, ...change };
  const text = JSON.stringify(set);
  return text === s.plugins ? s : { ...s, plugins: text };
}

const changeEffects = (s: BedState, part: PluginPart, change: (e: PluginEffect[]) => PluginEffect[]): BedState => {
  const slot = parsePlugins(s.plugins)[part];
  if (!slot) return s;
  const set = parsePlugins(s.plugins);
  set[part] = { ...slot, effects: change(slot.effects) };
  const text = JSON.stringify(set);
  return text === s.plugins ? s : { ...s, plugins: text };
};

/** Put an effect at the end of a part's effects. Does nothing if the part has no plugin or is full. */
export const addEffect = (s: BedState, part: PluginPart, choice: PluginChoice): BedState =>
  changeEffects(s, part, (all) => {
    if (all.length >= MAX_EFFECTS) return all;
    let id = 0;
    while (all.some((e) => e.id === id)) id++;
    return [...all, { id, type: choice.type, kind: choice.kind, maker: choice.maker, name: choice.name, makerName: choice.makerName, soundId: '', on: true }];
  });
export const editEffect = (s: BedState, part: PluginPart, id: number, change: Partial<Pick<PluginEffect, 'soundId' | 'on'>>): BedState =>
  changeEffects(s, part, (all) => all.map((e) => (e.id === id ? { ...e, ...change } : e)));
export const removeEffect = (s: BedState, part: PluginPart, id: number): BedState => changeEffects(s, part, (all) => all.filter((e) => e.id !== id));
/** Move an effect to another place in the order (0 is first). */
export const moveEffect = (s: BedState, part: PluginPart, id: number, to: number): BedState =>
  changeEffects(s, part, (all) => {
    const one = all.find((e) => e.id === id);
    if (!one) return all;
    const rest = all.filter((e) => e !== one);
    const at = Math.max(0, Math.min(rest.length, to));
    return [...rest.slice(0, at), one, ...rest.slice(at)];
  });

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
    const which = (o: PluginChoice & { soundId: string }) => {
      const sound = sounds[o.soundId];
      return { type: o.type, kind: o.kind, maker: o.maker, name: o.name, soundId: sound ? o.soundId : '', ...(sound ? { sound } : {}) };
    };
    return [
      { part: i, channel: p.channel, ...which(p) },
      ...p.effects.map((e) => ({ part: effectPlace(part, e.id), host: i, on: e.on, ...which(e) })),
    ];
  });
  return JSON.stringify({ plugins, drumNotes: drumNoteMap(s) });
}

/** Every saved sound the settings use, in this journey and the others. */
export function soundIdsIn(s: Pick<BedState, 'plugins' | 'journeys'>): string[] {
  const ids = new Set<string>();
  for (const text of [s.plugins, ...s.journeys.map((j) => j.plugins)]) {
    for (const slot of Object.values(parsePlugins(text))) {
      for (const p of slot ? [slot, ...slot.effects] : []) if (p.soundId) ids.add(p.soundId);
    }
  }
  return [...ids];
}
