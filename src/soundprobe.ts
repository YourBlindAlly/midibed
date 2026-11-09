/**
 * "Find out how this synth picks sounds": a short listening test. Each test sends two sound choices a moment apart,
 * with a note after each, and you say whether the sound changed. The answers settle how the app counts its sounds
 * (see soundnumber.ts): program only, bank MSB + program, or MSB + LSB + program. Pure data and logic only.
 */
import { SoundMode } from './soundnumber';

/** What to send: a program, and optionally a bank (-1 = leave that part out). */
export type ProbeMessage = { program: number; msb: number; lsb: number };

export type ProbeTest = {
  /** What it checks, said before the test. */
  about: string;
  a: ProbeMessage;
  b: ProbeMessage;
};

export const PROBE_TESTS: ProbeTest[] = [
  {
    about: 'Test 1 checks that the app changes sound at all when it is sent a Program Change. It sends program 3, then program 40.',
    a: { program: 3, msb: -1, lsb: -1 },
    b: { program: 40, msb: -1, lsb: -1 },
  },
  {
    about: 'Test 2 checks for banks selected with Bank Select MSB. It sends program 3, then program 3 again in bank 1.',
    a: { program: 3, msb: -1, lsb: -1 },
    b: { program: 3, msb: 1, lsb: -1 },
  },
  {
    about: 'Test 3 checks for banks selected with Bank Select LSB alone. It sends program 3, then program 3 again with LSB 1.',
    a: { program: 3, msb: -1, lsb: -1 },
    b: { program: 3, msb: -1, lsb: 1 },
  },
  {
    about: 'Test 4 checks whether the LSB also matters once a bank MSB is chosen. It sends bank 1, program 3, then bank 1 with LSB 1, program 3.',
    a: { program: 3, msb: 1, lsb: -1 },
    b: { program: 3, msb: 1, lsb: 1 },
  },
];

export type ProbeResult = { done: true; mode: SoundMode; summary: string } | { done: false; next: number };

/** After test `test` was answered (`changed` = the sound was different the second time), what happens next. */
export function probeNext(test: number, changed: boolean): ProbeResult {
  switch (test) {
    case 0:
      return changed
        ? { done: false, next: 1 }
        : {
            done: true,
            mode: 0,
            summary:
              'The sound did not change, so this app does not seem to answer Program Change on this channel. It may only take them through a host such as AUM, or it may need a MIDI setting switched on. The numbering is left as program only.',
          };
    case 1:
      return changed
        ? { done: false, next: 3 }
        : { done: false, next: 2 };
    case 2:
      return changed
        ? { done: true, mode: 2, summary: 'Bank Select LSB changes the sound, so the app counts banks with MSB and LSB. Numbering set to bank MSB, bank LSB and program.' }
        : { done: true, mode: 0, summary: 'Neither bank message changed the sound, so this app counts by program only. Numbering set to program only. (If it has more sounds than 128, it may choose them another way.)' };
    default:
      return changed
        ? { done: true, mode: 2, summary: 'Both the MSB and the LSB matter. Numbering set to bank MSB, bank LSB and program.' }
        : { done: true, mode: 1, summary: 'Bank Select MSB chooses the bank and the LSB does nothing. Numbering set to bank MSB and program.' };
  }
}
