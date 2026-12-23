import { describe, expect, it, vi } from 'vitest';
import { enumeratePoints } from './curve';
import {
  createDlogChallenge,
  GROUPS,
  groupIsSound,
  sampleScalar,
  type DlogMode,
  type DlogPlatform,
} from './dlog-challenge';
import { BRUTE_FORCE_ATTACK, BSGS_ATTACK } from './student-challenge';

function seeded(seed: number): DlogPlatform {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) & 0xff;
  };
  return { randomBytes: (n) => Uint8Array.from({ length: n }, next) };
}

/** First chunk: the 4-byte scalar draw; every later request gets fresh seeded bytes. */
function withScalar(k: number, seed = 1): DlogPlatform {
  const rest = seeded(seed);
  let first = true;
  return {
    randomBytes: (n) => {
      if (first && n === 4) {
        first = false;
        return Uint8Array.of(0, 0, ((k - 1) >> 8) & 0xff, (k - 1) & 0xff);
      }
      return rest.randomBytes(n);
    },
  };
}

const compile = (src: string) =>
  new Function(`${src}\nreturn attack;`)() as (o: unknown) => Promise<number>;

async function play(mode: DlogMode, src: string, platform: DlogPlatform): Promise<boolean> {
  const game = await createDlogChallenge(mode, platform);
  return (await game.finish(game.parseResult(await compile(src)(game.oracles)))).won;
}

describe('discrete-log challenger', () => {
  it('uses generators of the stated prime order on their curves', () => {
    for (const mode of ['small', 'medium'] as const) expect(groupIsSound(GROUPS[mode])).toBe(true);
    expect(enumeratePoints(GROUPS.small.curve).length + 1).toBe(599);
  });

  it('samples k uniformly in [1, n − 1] by rejection', () => {
    const script = [
      [0xff, 0xff, 0xff, 0xff],
      [0, 0, 0, 5],
    ];
    const platform = { randomBytes: () => Uint8Array.from(script.shift()!) };
    expect(sampleScalar(599, platform)).toBe(6);
  });

  it('publishes Q = k·G as a label and accepts exactly k', async () => {
    const game = await createDlogChallenge('small', withScalar(77));
    const { G, Q, order, budget } = (await game.oracles.info(null)) as Record<
      string,
      string | number
    >;
    expect([order, budget]).toEqual([599, 600]);
    expect(G).toMatch(/^[0-9a-f]{16}$/);
    expect(Q).not.toBe(G);
    expect((await game.finish(77)).won).toBe(true);
    const g2 = await createDlogChallenge('small', withScalar(77));
    expect((await g2.finish(78)).won).toBe(false);
  });

  it('publishes the order and the budget of every exercise', async () => {
    const published: Record<DlogMode, [number, number]> = {
      small: [599, 600],
      medium: [64621, 600],
      starved: [64621, 64],
    };
    for (const [mode, expected] of Object.entries(published) as [DlogMode, [number, number]][]) {
      const game = await createDlogChallenge(mode, seeded(8));
      const { order, budget } = (await game.oracles.info(null)) as Record<string, number>;
      expect([order, budget], mode).toEqual(expected);
      expect([GROUPS[mode].order, GROUPS[mode].budget], mode).toEqual(expected);
    }
    expect(GROUPS.starved.curve).toBe(GROUPS.medium.curve);
    expect(GROUPS.starved.generator).toBe(GROUPS.medium.generator);
  });

  it('draws k and the labels from crypto.getRandomValues, fresh in every game', async () => {
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');
    const secrets = new Set<number>();
    const generators = new Set<string>();
    try {
      for (let i = 0; i < 8; i += 1) {
        const game = await createDlogChallenge('medium');
        const { G } = (await game.oracles.info(null)) as Record<string, string>;
        generators.add(G);
        const outcome = await game.finish(1);
        secrets.add((outcome.record as Record<string, number>).k);
      }
      // 8 games: 1 draw for k (4 bytes, rarely more) and 2 labels (8 bytes each) per game.
      expect(spy.mock.calls.length).toBeGreaterThanOrEqual(24);
    } finally {
      spy.mockRestore();
    }
    expect(generators.size).toBe(8);
    expect(secrets.size).toBeGreaterThan(1);
  });

  it('gives different points different labels, and draws again when a label is taken', async () => {
    const bytes = [Uint8Array.of(0, 0, 0, 4), new Uint8Array(8).fill(0xaa)];
    bytes.push(new Uint8Array(8).fill(0xaa), new Uint8Array(8).fill(0xbb));
    const rest = seeded(9);
    const platform: DlogPlatform = { randomBytes: (n) => bytes.shift() ?? rest.randomBytes(n) };
    const game = await createDlogChallenge('small', platform);
    const { G, Q } = (await game.oracles.info(null)) as Record<string, string>;
    expect(G).toBe('aaaaaaaaaaaaaaaa');
    expect(Q).toBe('bbbbbbbbbbbbbbbb');
    expect((await game.finish(5)).won).toBe(true);
  });

  it('adds through labels: equal points get equal labels, and G + G + … reaches Q at k', async () => {
    const game = await createDlogChallenge('small', withScalar(5));
    const { G, Q } = (await game.oracles.info(null)) as Record<string, string>;
    let P = G;
    for (let i = 2; i <= 5; i += 1) P = (await game.oracles.add({ a: P, b: G })) as string;
    expect(P).toBe(Q);
    const twoG = await game.oracles.add({ a: G, b: G });
    const twoGagain = await game.oracles.add({ a: G, b: G });
    expect(twoG).toBe(twoGagain);
  });

  it('enforces the addition budget, and the failure is fatal', async () => {
    const game = await createDlogChallenge('starved', seeded(3));
    const { G } = (await game.oracles.info(null)) as Record<string, string>;
    for (let i = 0; i < 64; i += 1) await game.oracles.add({ a: G, b: G });
    await expect(game.oracles.add({ a: G, b: G })).rejects.toThrow(
      'This game allows at most 64 additions.',
    );
    await expect(game.oracles.info(null)).rejects.toThrow('This game allows at most 64 additions.');
  });

  it('refuses unknown labels and malformed calls with exact messages', async () => {
    const cases: [string, unknown, string][] = [
      [
        'add',
        { a: 'deadbeefdeadbeef', b: 'deadbeefdeadbeef' },
        'Pass labels this game has given you.',
      ],
      ['add', ['x', 'y'], 'add expects { a, b }.'],
      ['add', null, 'add expects { a, b }.'],
      ['add', 'deadbeefdeadbeef', 'add expects { a, b }.'],
      ['add', { a: 'deadbeefdeadbeef' }, 'Pass labels this game has given you.'],
      ['info', 1, 'Call info(null).'],
      ['info', {}, 'Call info(null).'],
    ];
    for (const [oracle, arg, message] of cases) {
      const g = await createDlogChallenge('small', seeded(4));
      await expect(
        (g.oracles as Record<string, (x: unknown) => Promise<unknown>>)[oracle](arg),
      ).rejects.toThrow(message);
    }
    for (const bad of [0, -1, 599, 600, 1.5, 2 ** 53, Infinity, NaN, '7', [7], null]) {
      const g = await createDlogChallenge('small', seeded(5));
      expect(() => g.parseResult(bad)).toThrow('Return k as an integer from 1 to 598.');
    }
  });

  it('rejects a result while a query is outstanding, and closes after finish', async () => {
    const game = await createDlogChallenge('small', seeded(6));
    const { G } = (await game.oracles.info(null)) as Record<string, string>;
    const inflight = game.oracles.add({ a: G, b: G });
    expect(() => game.finish(1)).toThrow('Await every oracle query before returning an answer.');
    await expect(inflight).rejects.toThrow('Await every oracle query before returning an answer.');
    const g2 = await createDlogChallenge('small', seeded(7));
    await g2.finish(1);
    await expect(g2.oracles.info(null)).rejects.toThrow('This game is already closed.');
  });
});

describe('game outcome', () => {
  it('closes the game when the page disposes of it', async () => {
    const game = await createDlogChallenge('small', seeded(10));
    game.dispose?.();
    await expect(game.oracles.info(null)).rejects.toThrow('This game is already closed.');
  });

  it('reports a win and a loss with their own title, detail, transcript and record', async () => {
    const game = await createDlogChallenge('small', withScalar(77));
    const { G } = (await game.oracles.info(null)) as Record<string, string>;
    for (let i = 0; i < 3; i += 1) await game.oracles.add({ a: G, b: G });
    const won = await game.finish(77);
    expect(won.won).toBe(true);
    expect(won.title).toBe('Discrete log recovered: k·G = Q');
    expect(won.detail).toBe('You returned the secret k = 77.');
    expect(won.queries).toEqual([
      {
        method: 'add, all calls of this game',
        input: '3 of 600 additions used',
        output: 'one label for each addition',
      },
    ]);
    expect(won.record).toEqual({
      construction: 'small',
      order: 599,
      budget: 600,
      additions: 3,
      k: 77,
    });
    const lost = await (await createDlogChallenge('starved', withScalar(77))).finish(78);
    expect(lost.won).toBe(false);
    expect(lost.title).toBe('Not the discrete log');
    expect(lost.detail).toBe('Your k·G is not Q. The secret was k = 77.');
    expect(lost.queries[0]?.input).toBe('0 of 64 additions used');
    expect(lost.record).toMatchObject({ construction: 'starved', additions: 0, k: 77 });
  });
});

describe('worked programs', () => {
  it('brute force finds every k in the 599-point group, including the largest', async () => {
    for (const k of [1, 2, 300, 597, 598])
      expect(await play('small', BRUTE_FORCE_ATTACK, withScalar(k))).toBe(true);
  });
  it('brute force covers exactly k ≤ 601 in the 64,621-point group', async () => {
    expect(await play('medium', BRUTE_FORCE_ATTACK, withScalar(601))).toBe(true);
    expect(await play('medium', BRUTE_FORCE_ATTACK, withScalar(602))).toBe(false);
  });
  it('baby-step giant-step finds every k in the 64,621-point group', async () => {
    for (const k of [1, 255, 256, 12345, 64619, 64620]) {
      expect(await play('medium', BSGS_ATTACK, withScalar(k)), `k = ${k}`).toBe(true);
    }
  });
  it('with 64 additions it covers exactly k ≤ 736', async () => {
    expect(await play('starved', BSGS_ATTACK, withScalar(736))).toBe(true);
    expect(await play('starved', BSGS_ATTACK, withScalar(737))).toBe(false);
  });
});
