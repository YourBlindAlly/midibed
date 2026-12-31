import React from 'react';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const renderer = require('react-test-renderer');
const { act } = renderer;

const calls: string[] = [];
jest.mock('../src/engine', () => ({
  engine: { rememberFocus: () => calls.push('note'), refreshAccessibility: (quiet: boolean) => calls.push(quiet ? 'quiet' : 'keep') },
}));
import { Section, SectionUiContext, afterRedraw } from '../src/controls';
import { Text } from 'react-native';
import { expandAll } from '../src/sectionui';

test('closing a section notes the place first, and looks after VoiceOver again once the screen has redrawn', async () => {
  jest.useFakeTimers();
  let tree: any;
  const toggle = jest.fn(() => calls.push('change'));
  await act(async () => {
    tree = renderer.create(
      <SectionUiContext.Provider value={{ ui: expandAll, toggle }}>
        <Section title="Effects"><Text>inside</Text></Section>
      </SectionUiContext.Provider>,
    );
  });
  const head = tree.root.findAll((n: any) => n.props.testID === 'section:Effects' && n.props.onPress)[0];
  act(() => head.props.onPress());
  expect(calls).toEqual(['note', 'change']);
  jest.advanceTimersByTime(300);
  expect(calls).toEqual(['note', 'change', 'keep']);
  afterRedraw(); // a big page took longer to redraw
  jest.advanceTimersByTime(200);
  expect(calls).toEqual(['note', 'change', 'keep', 'keep']);
  jest.advanceTimersByTime(2000);
  afterRedraw(); // much later: nothing to do with it
  jest.advanceTimersByTime(500);
  expect(calls).toHaveLength(4);
  jest.useRealTimers();
});
