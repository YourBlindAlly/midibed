jest.mock('../src/engine', () => ({
  engine: {
    pluginInfo: jest.fn(async () => ({
      part: 2, state: 'ready', name: 'Piano', presetCount: 3, preset: 'Soft, 1 of 3', controlCount: 25,
      controls: [{ id: '7', name: 'Cutoff', value: '200 hertz' }],
    })),
    stepPluginPreset: jest.fn(async () => 'Bright, 2 of 3'),
    stepPluginControl: jest.fn(async () => '220 hertz'),
    restartPlugin: jest.fn(),
    sendPluginControl: jest.fn(),
    rememberFocus: jest.fn(),
    refreshAccessibility: jest.fn(),
  },
}));

import React from 'react';
import { PluginPage } from '../src/PluginPage';
import { SectionUiContext } from '../src/controls';
import { engine } from '../src/engine';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const renderer = require('react-test-renderer');
const { act } = renderer;

const piano = { type: 1, kind: 2, maker: 3, name: 'Piano', makerName: 'Me' };
const flute = { type: 1, kind: 9, maker: 3, name: 'Flute', makerName: 'Me' };

function draw(props: Partial<React.ComponentProps<typeof PluginPage>>) {
  const all = {
    part: 'keys' as const, slot: undefined, news: undefined, choices: [flute, piano], onLook: jest.fn(), onChoose: jest.fn(), onLevel: jest.fn(), onChannel: jest.fn(), onSoundModule: jest.fn(),
    onSoundChanged: jest.fn(), onTest: jest.fn(), ...props,
  };
  const ui = { ui: { mode: 'expanded' as const, open: [], closed: [] } as never, toggle: () => {} };
  return { all, node: <SectionUiContext.Provider value={ui}><PluginPage {...all} /></SectionUiContext.Provider> };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const find = (r: any, label: string) => r.root.findAll((n: any) => n.props.accessibilityLabel === label && n.props.accessible !== false)[0];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const flick = (r: any, label: string) => act(async () => find(r, label).props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tap = (r: any) => act(async () => r.root.findAll((n: any) => n.props.accessibilityLabel === 'Choose a plugin' && n.props.onPress)[0].props.onPress());

test('with no plugin it says the built-in sound plays, and a double tap uses the one it is on', async () => {
  const { all, node } = draw({});
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let r: any;
  await act(async () => { r = renderer.create(node); });
  expect(find(r, 'Keys plugin').props.accessibilityValue.text).toContain('built-in sound');
  expect(find(r, 'Choose a plugin').props.accessibilityValue.text).toBe('None, built-in sound, in use');
  await tap(r);
  expect(all.onChoose).not.toHaveBeenCalled();
  await flick(r, 'Choose a plugin');
  await flick(r, 'Choose a plugin');
  expect(find(r, 'Choose a plugin').props.accessibilityValue.text).toBe('Piano, by Me, 2 of 2');
  expect(all.onChoose).not.toHaveBeenCalled();
  await tap(r);
  expect(all.onChoose).toHaveBeenCalledWith(piano);
});

test('the plugin in use keeps its sound when double tapped, and None takes it off', async () => {
  const { all, node } = draw({ slot: { ...piano, soundId: 'x', level: 80, channel: 0, effects: [] }, news: { part: 2, state: 'ready', name: 'Piano' } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let r: any;
  await act(async () => { r = renderer.create(node); });
  expect(find(r, 'Choose a plugin').props.accessibilityValue.text).toBe('Piano, by Me, 2 of 2, in use');
  await tap(r);
  expect(all.onChoose).not.toHaveBeenCalled();
  await flick(r, 'Choose a plugin');
  await tap(r);
  expect(all.onChoose).toHaveBeenCalledWith(null);
});

test('presets and controls speak what the plugin answers, and ask for a save', async () => {
  const slot = { ...piano, soundId: '', level: 80, channel: 0, effects: [] };
  const { all, node } = draw({ slot, news: { part: 2, state: 'ready', name: 'Piano' } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let r: any;
  await act(async () => { r = renderer.create(node); });
  expect(find(r, 'Piano preset').props.accessibilityValue.text).toBe('Soft, 1 of 3');
  expect(find(r, 'Controls shown').props.accessibilityValue.text).toBe('1 to 20 of 25');
  await flick(r, 'Cutoff');
  expect(engine.stepPluginControl).toHaveBeenCalledWith(2, '7', 1);
  expect(find(r, 'Cutoff').props.accessibilityValue.text).toBe('220 hertz');
  await flick(r, 'Piano preset');
  expect(find(r, 'Piano preset').props.accessibilityValue.text).toBe('Bright, 2 of 3');
  expect(all.onSoundChanged).toHaveBeenCalledTimes(2);
});

test('trouble is explained', async () => {
  const { node } = draw({ slot: { ...piano, soundId: '', level: 80, channel: 0, effects: [] }, news: { part: 2, state: 'trouble', name: 'Piano', message: 'Piano stopped working.' } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let r: any;
  await act(async () => { r = renderer.create(node); });
  expect(find(r, 'Keys plugin').props.accessibilityValue.text).toBe('Piano stopped working.');
  expect(find(r, 'Restart the plugin')).toBeTruthy();
});

test('the test sound plays on a flick and on a double tap', async () => {
  const { all, node } = draw({ slot: { ...piano, soundId: '', level: 80, channel: 0, effects: [] }, news: { part: 2, state: 'ready', name: 'Piano' } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let r: any;
  await act(async () => { r = renderer.create(node); });
  await flick(r, 'Play a Keys test sound');
  expect(all.onTest).toHaveBeenCalledTimes(1);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await act(async () => r.root.findAll((n: any) => n.props.accessibilityLabel === 'Play a Keys test sound' && n.props.onPress)[0].props.onPress());
  expect(all.onTest).toHaveBeenCalledTimes(2);
});

test('a Lumbeat drummer gets its mode control, and each flick sends the next value', async () => {
  const pop = { ...piano, name: 'Pop Drummer', makerName: 'Lumbeat' };
  const { all, node } = draw({ part: 'drums', slot: { ...pop, soundId: '', level: 80, channel: 9, effects: [] }, news: { part: 6, state: 'ready', name: 'Pop Drummer' } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let r: any;
  await act(async () => { r = renderer.create(node); });
  expect(find(r, 'Pop Drummer MIDI channel').props.accessibilityValue.text).toBe('10');
  expect(find(r, 'Sound Module').props.accessibilityValue.text).toBe('On');
  expect(find(r, 'Control number').props.accessibilityValue.text).toBe('102');
  await flick(r, 'Control value');
  await flick(r, 'Control value');
  expect((engine.sendPluginControl as jest.Mock).mock.calls).toEqual([[6, 102, 0], [6, 102, 1]]);
  expect(all.onSoundChanged).toHaveBeenCalledTimes(2);
  await flick(r, 'Pop Drummer MIDI channel');
  expect(all.onChannel).toHaveBeenCalledWith(10);
});

test("in Sound Module, Lumbeat's pattern controls are left out", async () => {
  const controls = ['Jam', 'Intensity', 'Pattern', 'Kit'].map((name, i) => ({ id: String(i), name, value: '1' }));
  (engine.pluginInfo as jest.Mock).mockResolvedValue({ part: 6, state: 'ready', name: 'Soft Drummer', presetCount: 0, preset: '', controlCount: 4, controls });
  for (const on of [true, false]) {
    const slot = { ...piano, name: 'Soft Drummer', soundId: '', level: 80, channel: 9, effects: [], ...(on ? {} : { soundModule: false }) };
    const { node } = draw({ part: 'drums', slot, news: { part: 6, state: 'ready', name: 'Soft Drummer' } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let r: any;
    await act(async () => { r = renderer.create(node); });
    expect(['Jam', 'Intensity', 'Pattern', 'Kit'].filter((n) => find(r, n))).toEqual(on ? ['Kit'] : ['Jam', 'Intensity', 'Pattern', 'Kit']);
  }
});

test('it says when the filter movement turns the plugin\'s own filter', async () => {
  const slot = { ...piano, soundId: '', level: 80, channel: 0, effects: [] };
  for (const [filters, end] of [['Filter movement turns its Cutoff and Resonance.', 'ready. Filter movement turns its Cutoff and Resonance.'], ['', 'ready.']]) {
    const { node } = draw({ slot, news: { part: 2, state: 'ready', name: 'Piano', filters } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let r: any;
    await act(async () => { r = renderer.create(node); });
    expect(find(r, 'Keys plugin').props.accessibilityValue.text).toBe(`Piano, ${end}`);
  }
});
