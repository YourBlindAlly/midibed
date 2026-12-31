/** Side by side (the always-there controls on the left, the settings on the right) once the window is this wide. */
export const WIDE_FROM = 900;

/**
 * How to lay the screen out in a window of this size: an iPad on its side gets two columns; an iPad upright, a phone,
 * and an iPad sharing its screen with another app get one.
 */
export function layoutFor(width: number, height: number): { wide: boolean; side: number; mandala: number } {
  const wide = width >= WIDE_FROM && width > height;
  const side = wide ? Math.round(Math.min(420, Math.max(340, width * 0.34))) : 0;
  // On its side, only as big as the space under the controls, so it is never cut off.
  const mandala = wide ? Math.round(Math.max(180, Math.min(side - 60, height - 550))) : Math.round(Math.min(300, width - 96));
  return { wide, side, mandala };
}
