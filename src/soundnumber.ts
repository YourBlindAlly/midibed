/**
 * One "sound number" for choosing a preset in another app, so the bank and program messages never have to be
 * thought about. How the numbers map depends on how the app counts (set once per app):
 *   0  program only (no banks):          number = program                       (0-127)
 *   1  bank MSB + program:               number = MSB x 128 + program          (0-16383)
 *   2  bank MSB, bank LSB + program:     number = (MSB x 128 + LSB) x 128 + program
 * Stepping the number by one moves to the next program, and past 127 on to the next bank, in order. Pure functions.
 */
import { Profile } from './profiles';

export type SoundMode = 0 | 1 | 2;

export const SOUND_MODE_NAMES = ['Program only, no banks', 'Bank MSB and program', 'Bank MSB, bank LSB and program'];

export type SoundParts = { program: number; sendBank: boolean; bankMSB: number; bankLSB: number };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number.isFinite(v) ? v : lo)));

export function clampMode(m: unknown): SoundMode {
  const n = Math.round(Number(m));
  return n === 1 ? 1 : n === 2 ? 2 : 0;
}

/** What an app does unless you changed it: its profile says, otherwise program only. */
export function defaultSoundMode(profile: Profile): SoundMode {
  if (profile.soundMode !== undefined) return clampMode(profile.soundMode);
  return profile.bankUsesLSB === false ? 1 : 0;
}

/** Your own choices, saved as JSON {appId: mode}. */
export function parseSoundModes(json: string): Record<string, SoundMode> {
  try {
    const raw = JSON.parse(json);
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, SoundMode> = {};
    for (const [id, v] of Object.entries(raw as Record<string, unknown>)) out[id] = clampMode(v);
    return out;
  } catch {
    return {};
  }
}

export function soundModeFor(json: string, profile: Profile): SoundMode {
  const mine = parseSoundModes(json)[profile.id];
  return mine === undefined ? defaultSoundMode(profile) : mine;
}

export function setSoundMode(json: string, appId: string, mode: SoundMode): string {
  return JSON.stringify({ ...parseSoundModes(json), [appId]: clampMode(mode) });
}

/** The largest sound number for a mode. */
export function soundNumberMax(mode: SoundMode): number {
  return mode === 0 ? 127 : mode === 1 ? 128 * 128 - 1 : 128 * 128 * 128 - 1;
}

/** The sound number of a slot's current program and bank. A bank that is not being sent counts as bank 0. */
export function toSoundNumber(mode: SoundMode, s: SoundParts): number {
  const program = clamp(s.program, 0, 127);
  if (mode === 0) return program;
  const msb = s.sendBank ? clamp(s.bankMSB, 0, 127) : 0;
  if (mode === 1) return msb * 128 + program;
  const lsb = s.sendBank ? clamp(s.bankLSB, 0, 127) : 0;
  return (msb * 128 + lsb) * 128 + program;
}

/** The program and bank to send for a sound number. Bank 0 with no program-only app still sends the bank. */
export function fromSoundNumber(mode: SoundMode, n: number): SoundParts {
  const v = clamp(n, 0, soundNumberMax(mode));
  if (mode === 0) return { program: v, sendBank: false, bankMSB: 0, bankLSB: 0 };
  const program = v % 128;
  if (mode === 1) return { program, sendBank: true, bankMSB: Math.floor(v / 128), bankLSB: 0 };
  const bank = Math.floor(v / 128);
  return { program, sendBank: true, bankMSB: Math.floor(bank / 128), bankLSB: bank % 128 };
}

/** Spoken: "sound 1234, bank 9, program 82" (or just "sound 12" when there are no banks). */
export function describeSoundNumber(mode: SoundMode, n: number): string {
  const p = fromSoundNumber(mode, n);
  if (mode === 0) return `sound ${p.program}`;
  const bank = mode === 2 ? `${p.bankMSB} and ${p.bankLSB}` : `${p.bankMSB}`;
  return `sound ${n}, bank ${bank}, program ${p.program}`;
}
