import { makeReturnWatcher } from '../src/focus';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');

describe('where VoiceOver lands', () => {
  it('coming back from another app counts, Control Center and notifications do not', () => {
    let n = 0;
    const watch = makeReturnWatcher(() => (n += 1));
    ['inactive', 'active'].forEach(watch); // Control Center
    expect(n).toBe(0);
    ['inactive', 'background', 'inactive', 'active'].forEach(watch);
    expect(n).toBe(1);
    ['active', 'inactive', 'active'].forEach(watch);
    expect(n).toBe(1);
  });

  it('focus goes to Play and to the tab heading, and is noted before a change', () => {
    const app = fs.readFileSync('App.tsx', 'utf8');
    expect(app).toContain('makeReturnWatcher(() => focusSoon(playRef))');
    expect(app).toContain('ref={playRef}');
    expect(app).toContain('ref={tabHeadingRef}');
    const controls = fs.readFileSync('src/controls.tsx', 'utf8');
    expect(controls.indexOf('engine.rememberFocus()')).toBeLessThan(controls.indexOf('engine.refreshAccessibility('));
  });

  it('the native side has the same functions', () => {
    const mod = fs.readFileSync('modules/midibed-engine/ios/MidiBedEngineModule.swift', 'utf8');
    expect(mod).toContain('Function("rememberFocus")');
    expect(mod).toContain('Function("refreshAccessibility") { (quiet: Bool) in');
  });
});
