import { defaultState, migrateState, newJourney, switchJourney, toEngineJson } from '../src/config';
import { backupPluginSounds, backupText, parseBackup } from '../src/backup';
import {
  PLUGIN_PARTS, addEffect, choosePlugin, modeToSend, editEffect, effectPlace, moveEffect, removeEffect, drumNoteMap, editPlugin, isLumbeat, parsePlugins, pluginDrumNote, pluginLevels, pluginsJson, setPluginDrumNote, soundIdsIn,
} from '../src/plugins';

const piano = { type: 1635085685, kind: 1, maker: 2, name: 'Piano', makerName: 'Me' };
const kit = { type: 1635085685, kind: 3, maker: 4, name: 'Kit', makerName: 'Me' };
declare const process: { cwd(): string };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const swift = (f: string): string => require('fs').readFileSync(`${process.cwd()}/modules/midibed-engine/ios/${f}`, 'utf8');

test('the parts are numbered as the native side numbers them', () => {
  const line = swift('PluginRack.swift').match(/static let bass = .*/)![0];
  const nums = [...line.matchAll(/(\w+) = (\d+)/g)].map((m) => [m[1], Number(m[2])]);
  expect(nums).toEqual(PLUGIN_PARTS.map((p, i) => [p, i]));
});

test('every note a part queues natively names its part', () => {
  const s = swift('MidiBedEngine.swift');
  const notes = s.split(/\r?\n/).filter((l) => /pending\.append\(Pending\(/.test(l) && /status: 0x[89E]0/.test(l));
  expect(notes.length).toBeGreaterThan(20);
  expect(notes.filter((l) => !/part: /.test(l))).toEqual([]);
});

test('a plugin, its sound and its volume belong to the journey', () => {
  let s = choosePlugin(defaultState, 'keys', piano);
  s = editPlugin(s, 'keys', { soundId: 'abc', level: 50 });
  s = newJourney(s);
  expect(parsePlugins(s.plugins).keys?.soundId).toBe('abc'); // a new journey starts with the same sounds
  s = choosePlugin(s, 'keys', null);
  expect(parsePlugins(s.plugins)).toEqual({});
  s = switchJourney(s, 0);
  expect(parsePlugins(s.plugins).keys).toEqual({ ...piano, soundId: 'abc', level: 50, channel: 0, effects: [] });
  expect(soundIdsIn(s)).toEqual(['abc']);
});

test('settings from before plugins load with none, and rubbish is ignored', () => {
  const { plugins, pluginDrumNotes, ...rest } = defaultState as unknown as Record<string, unknown>;
  const old = { ...rest, journeys: defaultState.journeys.map(({ plugins: _p, ...j }) => j) };
  const s = migrateState(old);
  expect(parsePlugins(s.plugins)).toEqual({});
  expect(s.journeys[0].plugins).toBe('{}');
  expect(parsePlugins('nonsense')).toEqual({});
  expect(parsePlugins('{"bass":{"type":"x"}}')).toEqual({});
  expect(editPlugin(s, 'bass', { level: 3 })).toBe(s);
});

test('a drum plugin starts from the standard notes, and changes are remembered for it alone', () => {
  let s = choosePlugin(defaultState, 'drums', kit);
  expect(drumNoteMap(defaultState)).toEqual([]);
  const to = (name: string) => pluginDrumNote(s, kit, name);
  expect(['Kick', 'Snare', 'Hat', 'Open hat', 'Shaker', 'Tambourine', 'Low tom', 'Mid tom', 'High tom'].map(to)).toEqual([36, 38, 42, 46, 82, 54, 45, 47, 50]);
  expect(s.drums.every((d) => d.name in { Kick: 1, Snare: 1, Hat: 1, Shaker: 1, Tambourine: 1, 'Low tom': 1, 'Mid tom': 1, 'High tom': 1 })).toBe(true);
  // His own snare note for other apps stays as it is.
  s = { ...s, drums: s.drums.map((d) => (d.name === 'Snare' ? { ...d, note: 39 } : d)) };
  expect(drumNoteMap(s)).toContainEqual({ channel: s.drums[1].channel, from: 39, to: 38 });
  s = setPluginDrumNote(s, kit, 'Snare', 60);
  expect(drumNoteMap(s)).toContainEqual({ channel: s.drums[1].channel, from: 39, to: 60 });
  expect(s.drums[1].note).toBe(39);
  expect(pluginDrumNote(s, piano, 'Snare')).toBe(38);
});

test('the engine gets the sounds that are there, and a plain start for one that is not', () => {
  let s = editPlugin(choosePlugin(defaultState, 'pad', piano), 'pad', { soundId: 'abc' });
  expect(JSON.parse(pluginsJson(s, { abc: 'data' })).plugins).toEqual([
    { part: 1, type: piano.type, kind: 1, maker: 2, name: 'Piano', channel: 0, soundId: 'abc', sound: 'data' },
  ]);
  expect(JSON.parse(pluginsJson(s, {})).plugins[0].soundId).toBe('');
  s = { ...editPlugin(s, 'pad', { level: 50 }), mixer: { ...s.mixer, pad: 50 } };
  expect(pluginLevels(s)[1]).toBeCloseTo(0.25);
});

test('a backup carries the plugin sounds', () => {
  const s = editPlugin(choosePlugin(defaultState, 'bass', piano), 'bass', { soundId: 'abc' });
  const text = backupText(s, new Date(0), { abc: 'data' });
  expect(backupPluginSounds(text)).toEqual({ abc: 'data' });
  expect(parsePlugins(parseBackup(text)!.plugins).bass?.soundId).toBe('abc');
  expect(backupPluginSounds('{"app":"MidiBed"}')).toEqual({});
});

test('the app asks for the permission that shows other makers\' plugins', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  expect(require('../app.config.js').expo.ios.entitlements).toEqual({ 'inter-app-audio': true });
});

test('a drum plugin starts on channel 10, the others on 1, and a changed channel is sent on without starting it afresh', () => {
  let s = choosePlugin(choosePlugin(defaultState, 'drums', kit), 'keys', piano);
  const sent = (x: typeof s) => JSON.parse(pluginsJson(x, {})).plugins.map((p: { part: number; channel: number; soundId: string }) => [p.part, p.channel, p.soundId]);
  expect(sent(s)).toEqual([[2, 0, ''], [6, 9, '']]);
  s = editPlugin(s, 'drums', { channel: 0 });
  expect(sent(s)).toEqual([[2, 0, ''], [6, 0, '']]);
  // saved before there was a channel
  const old = JSON.stringify({ drums: { ...kit, soundId: '', level: 80 }, pad: { ...piano, soundId: '', level: 80 } });
  expect([parsePlugins(old).drums?.channel, parsePlugins(old).pad?.channel]).toEqual([9, 0]);
});

test("Lumbeat's drummers are known by maker or by name", () => {
  expect(['Pop Drummer', 'Soft Drummer', 'AfroLatin Percussion Machine', 'Rock Drum Machine', 'Hip Hop Drummer'].every((name) => isLumbeat({ name, makerName: '' }))).toBe(true);
  expect(isLumbeat({ name: 'Anything', makerName: 'Lumbeat' })).toBe(true);
  expect(isLumbeat({ name: '909 Drum Machine', makerName: 'AudioKit' })).toBe(false);
});

test('breath is sent only when it is on', () => {
  const dancer = (d: object) => JSON.parse(toEngineJson({ ...defaultState, dancer: { ...defaultState.dancer, enabled: true, ...d } })).dancer as Record<string, unknown>;
  expect('breath' in dancer({})).toBe(false);
  expect(dancer({ breath: 60, breathCC: 1 })).toMatchObject({ breath: 0.6, breathCC: 2 });
  // and it does not touch the phrases
  expect(dancer({ breath: 60 }).phrases).toEqual(dancer({}).phrases);
});

test('effects keep their order, their places and their sounds, and belong to the journey', () => {
  const fx = (name: string, kind: number) => ({ type: 1635083896, kind, maker: 9, name, makerName: 'Me' });
  const list = (x: typeof defaultState) => parsePlugins(x.plugins).pad?.effects.map((e) => `${e.name}${e.id}`);
  expect(addEffect(defaultState, 'pad', fx('Delay', 1))).toBe(defaultState); // no plugin to put it on
  let s = choosePlugin(defaultState, 'pad', piano);
  for (const [i, n] of ['Delay', 'Reverb', 'EQ', 'Chorus', 'Too many'].entries()) s = addEffect(s, 'pad', fx(n, i));
  expect(list(s)).toEqual(['Delay0', 'Reverb1', 'EQ2', 'Chorus3']);
  s = moveEffect(s, 'pad', 0, 2);
  expect(list(s)).toEqual(['Reverb1', 'EQ2', 'Delay0', 'Chorus3']);
  s = addEffect(removeEffect(s, 'pad', 2), 'pad', fx('Phaser', 7)); // takes the free place
  expect(list(s)).toEqual(['Reverb1', 'Delay0', 'Chorus3', 'Phaser2']);
  s = editEffect(editEffect(s, 'pad', 0, { soundId: 'echo' }), 'pad', 3, { on: false });
  expect(soundIdsIn(s)).toContain('echo');
  const sent = JSON.parse(pluginsJson(s, { echo: 'data' })).plugins;
  expect(sent.map((p: { part: number; host?: number; on?: boolean; sound?: string }) => [p.part, p.host, p.on, p.sound])).toEqual([
    [1, undefined, undefined, undefined], [1017, 1, true, undefined], [1016, 1, true, 'data'], [1019, 1, false, undefined], [1018, 1, true, undefined],
  ]);
  expect(new Set(PLUGIN_PARTS.flatMap((p) => [0, 1, 2, 3].map((id) => effectPlace(p, id)))).size).toBe(28);
  expect(list(choosePlugin(s, 'pad', { ...piano, kind: 77 }))).toHaveLength(4); // a different instrument keeps them
  expect(list(switchJourney(newJourney(s), 0))).toHaveLength(4);
  // saved before there were effects, or damaged
  const bad = JSON.stringify({ pad: { ...piano, effects: [{ id: 0 }, null, { ...fx('A', 1), id: 0 }, { ...fx('B', 1), id: 0 }] }, bass: piano });
  expect([parsePlugins(bad).pad?.effects.length, parsePlugins(bad).bass?.effects]).toEqual([1, []]);
});

test("a Lumbeat drummer on the drums is put in Sound Module, unless that is switched off", () => {
  const pop = { ...kit, name: 'Pop Drummer', makerName: 'Lumbeat' };
  const s = choosePlugin(defaultState, 'drums', pop);
  expect([modeToSend(s, 6), modeToSend(s, 1), modeToSend(choosePlugin(defaultState, 'drums', kit), 6)]).toEqual([2, null, null]);
  const off = editPlugin(s, 'drums', { soundModule: false });
  expect(modeToSend(off, 6)).toBeNull();
  expect(modeToSend(editPlugin(off, 'drums', { soundModule: true }), 6)).toBe(2);
});
