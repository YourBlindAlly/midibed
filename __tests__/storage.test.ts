const mockStore: Record<string, string> = {};
let mockReadFails = false;
let mockWriteFails = false;
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (k: string) => {
      if (mockReadFails) throw new Error('read');
      return k in mockStore ? mockStore[k] : null;
    },
    setItem: async (k: string, v: string) => {
      if (mockWriteFails) throw new Error('write');
      mockStore[k] = v;
    },
  },
}));

import { defaultState, renameJourney } from '../src/config';
import { loadState, saveState } from '../src/storage';

const KEY = 'midibed.state.v1';

describe('settings are never lost when they fail to load', () => {
  beforeEach(() => {
    Object.keys(mockStore).forEach((k) => delete mockStore[k]);
    mockReadFails = false;
    mockWriteFails = false;
  });

  it('a normal save and load', async () => {
    expect((await loadState()).status).toBe('ok');
    await saveState(renameJourney(defaultState, 'My set'));
    const r = await loadState();
    expect(r.status).toBe('ok');
    expect(r.state.journeyName).toBe('My set');
  });

  it('settings that will not load are kept, and the last good ones come back', async () => {
    await loadState();
    await saveState(renameJourney(defaultState, 'My set'));
    await loadState(); // a good start: the copy is made
    mockStore[KEY] = '{"broken';
    const r = await loadState();
    expect(r.status).toBe('previous');
    expect(r.state.journeyName).toBe('My set');
    await saveState(r.state);
    expect(mockStore['midibed.state.unreadable']).toBe('{"broken');
  });

  it('with no good copy the starting settings are used and the broken ones are kept', async () => {
    for (const bad of ['{"broken', 'null', '[1]']) {
      mockStore[KEY] = bad;
      const r = await loadState();
      expect(r.status).toBe('failed');
      expect(r.unreadable).toBe(bad);
      await saveState(r.state);
      expect(mockStore['midibed.state.unreadable']).toBe(bad);
    }
  });

  it('if storage cannot be read, or the old settings cannot be kept, nothing is saved over them', async () => {
    mockStore[KEY] = JSON.stringify(renameJourney(defaultState, 'My set'));
    mockReadFails = true;
    expect((await loadState()).status).toBe('locked');
    await saveState(defaultState);
    expect(JSON.parse(mockStore[KEY]).journeyName).toBe('My set');
    mockReadFails = false;
    mockStore[KEY] = 'bad';
    mockWriteFails = true;
    expect((await loadState()).status).toBe('locked');
    mockWriteFails = false;
    await saveState(defaultState);
    expect(mockStore[KEY]).toBe('bad');
    // opening it again puts saving back
    mockStore[KEY] = JSON.stringify(defaultState);
    expect((await loadState()).status).toBe('ok');
    await saveState(renameJourney(defaultState, 'After'));
    expect(JSON.parse(mockStore[KEY]).journeyName).toBe('After');
  });
});
