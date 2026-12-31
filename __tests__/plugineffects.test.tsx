jest.mock('../src/engine', () => ({
  engine: {
    pluginInfo: jest.fn(async (place: number) => ({ part: place, state: 'ready', name: '', presetCount: 0, preset: '', controlCount: 1, controls: [{ id: '1', name: 'Mix', value: '30 percent' }] })),
    stepPluginControl: jest.fn(async () => '35 percent'),
    restartPlugin: jest.fn(),
    rememberFocus: jest.fn(),
    refreshAccessibility: jest.fn(),
  },
}));

import React from 'react';
import { PluginEffects } from '../src/PluginEffects';
import { SectionUiContext } from '../src/controls';
import { engine } from '../src/engine';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const renderer = require('react-test-renderer');
const { act } = renderer;

const kind = (name: string, k: number) => ({ type: 1, kind: k, maker: 3, name, makerName: 'Apple' });
const reverb = { ...kind('Reverb', 1), id: 0, soundId: '', on: true };
const delay = { ...kind('Delay', 2), id: 1, soundId: '', on: true };
const ready = (place: number, name: string) => ({ [place]: { part: place, state: 'ready' as const, name } });

/* eslint-disable @typescript-eslint/no-explicit-any */
async function show(props: Partial<React.ComponentProps<typeof PluginEffects>>) {
  const all = {
    part: 'pad' as const, effects: [reverb, delay], news: { ...ready(1016, 'Reverb'), ...ready(1017, 'Delay') }, choices: [kind('Reverb', 1), kind('Delay', 2)],
    onAdd: jest.fn(), onRemove: jest.fn(), onSwitch: jest.fn(), onMove: jest.fn(), onSoundChanged: jest.fn(), ...props,
  };
  const ui = { ui: { mode: 'expanded' as const, open: [], closed: [] } as never, toggle: () => {} };
  const node = (p: object) => <SectionUiContext.Provider value={ui}><PluginEffects {...all} {...p} /></SectionUiContext.Provider>;
  let r: any;
  await act(async () => { r = renderer.create(node({})); });
  const find = (label: string) => r.root.findAll((n: any) => n.props.accessibilityLabel === label && n.props.accessible !== false)[0];
  return {
    all, find,
    said: (label: string) => find(label).props.accessibilityValue.text,
    flick: (label: string) => act(async () => find(label).props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } })),
    tap: (label: string) => act(async () => r.root.findAll((n: any) => n.props.accessibilityLabel === label && n.props.onPress)[0].props.onPress()),
    again: (p: object) => act(async () => { r.update(node(p)); }),
  };
}

test('with none, flicking looks through the effects and a double tap adds one, which is then shown', async () => {
  const s = await show({ effects: [] });
  expect(s.find('Effect')).toBeUndefined();
  await s.flick('Add an effect');
  expect(s.said('Add an effect')).toBe('Delay, by Apple, 2 of 2');
  expect(s.all.onAdd).not.toHaveBeenCalled();
  await s.tap('Add an effect');
  expect(s.all.onAdd).toHaveBeenCalledWith(kind('Delay', 2));
  await s.again({ effects: [{ ...delay, id: 0 }], news: ready(1016, 'Delay') });
  expect(s.said('Effect')).toBe('Delay, on, 1 of 1');
  expect(s.said('Mix')).toBe('30 percent');
});

test('flicking to an effect shows its own settings, and it stays shown when it is moved', async () => {
  const s = await show({});
  await s.flick('Effect');
  expect(s.said('Effect')).toBe('Delay, on, 2 of 2');
  await s.flick('Mix');
  expect(engine.stepPluginControl).toHaveBeenCalledWith(1017, '1', 1);
  expect(s.all.onSoundChanged).toHaveBeenCalledWith(delay);
  await s.again({ effects: [delay, reverb] });
  expect(s.said('Effect')).toBe('Delay, on, 1 of 2');
  await s.flick('Delay place in the order');
  expect(s.all.onMove).toHaveBeenCalledWith(delay, 1);
  await s.tap('Remove Delay');
  expect(s.all.onRemove).toHaveBeenCalledWith(delay);
});

test('trouble is explained and can be tried again', async () => {
  const s = await show({ effects: [reverb], news: { 1016: { part: 1016, state: 'trouble', name: 'Reverb', message: 'Reverb stopped working.' } } });
  await s.tap('Restart the plugin');
  expect(engine.restartPlugin).toHaveBeenCalledWith(1016);
});
