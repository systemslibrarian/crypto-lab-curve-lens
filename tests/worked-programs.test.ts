import { describe, expect, it } from 'vitest';
import type { DlogMode, DlogPlatform } from '../src/dlog-challenge';
import { playPython } from './python-program';

/** The first 4-byte draw gives this k. Every label gets the next number as its bytes. */
function withScalar(k: number): DlogPlatform {
  let next = 0;
  return {
    randomBytes: (length) => {
      const value = length === 4 ? k - 1 : (next += 1);
      const out = new Uint8Array(length);
      new DataView(out.buffer).setUint32(length - 4, value);
      return out;
    },
  };
}

const WALK = 'solutions/walk.py';
const BABY_GIANT = 'solutions/baby_giant.py';
const STARTER = 'starters/recover.py';

async function play(mode: DlogMode, file: string, k: number): Promise<boolean> {
  const outcome = await playPython(mode, file, withScalar(k));
  expect((outcome.record as Record<string, number>).k).toBe(k);
  return outcome.won;
}
async function additions(mode: DlogMode, file: string, k: number): Promise<number> {
  const outcome = await playPython(mode, file, withScalar(k));
  return (outcome.record as Record<string, number>).additions;
}

// The Python programs that the page shows, played against the page's own game.
describe('worked programs', () => {
  it('brute force finds every k in the 599-point group, including the largest', async () => {
    for (const k of [1, 2, 300, 597, 598])
      expect(await play('small', WALK, k), `k = ${k}`).toBe(true);
  });
  it('brute force covers exactly k ≤ 601 in the 64,621-point group', async () => {
    expect(await play('medium', WALK, 601)).toBe(true);
    expect(await play('medium', WALK, 602)).toBe(false);
  });
  it('baby-step giant-step finds every k in the 64,621-point group', async () => {
    for (const k of [1, 255, 256, 12345, 64619, 64620])
      expect(await play('medium', BABY_GIANT, k), `k = ${k}`).toBe(true);
  });
  it('with 64 additions it covers exactly k ≤ 736', async () => {
    expect(await play('starved', BABY_GIANT, 736)).toBe(true);
    expect(await play('starved', BABY_GIANT, 737)).toBe(false);
  });
  it('need at most as many additions as the page says', async () => {
    expect(await additions('small', WALK, 598)).toBe(597);
    expect(await additions('medium', WALK, 64620)).toBe(600);
    expect(await additions('medium', BABY_GIANT, 64620)).toBe(521);
    expect(await additions('starved', BABY_GIANT, 64620)).toBe(64);
  });
  it('the starter runs in every exercise and finds only k = 1 and k = 2', async () => {
    for (const mode of ['small', 'medium', 'starved'] as const) {
      expect(await play(mode, STARTER, 1), mode).toBe(true);
      expect(await play(mode, STARTER, 2), mode).toBe(true);
      expect(await play(mode, STARTER, 3), mode).toBe(false);
    }
  });
});
