import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GROUPS, MODES } from '../src/dlog-challenge';
import { dlogExercises } from '../src/student-challenge';
import { recordGames, type RecordedGame } from './games-fixture';
import { kitFile } from './python-program';

const kit = fileURLToPath(new URL('../python/', import.meta.url));

describe('take-home Python kit', () => {
  it('ships the same helper functions that the page puts in scope', () => {
    expect(kitFile('labkit/helpers.py')).toBe(
      readFileSync(
        new URL('../node_modules/crypto-lab-hidden-bit/python/labkit/helpers.py', import.meta.url),
        'utf8',
      ),
    );
  });

  it('has the starter and the worked programs that the page shows for each exercise', () => {
    for (const exercise of dlogExercises)
      expect(exercise.python?.starter, exercise.id).toBe(kitFile('starters/recover.py'));
    expect(dlogExercises.map(({ id, worked }) => [id, worked?.pythonSource])).toEqual([
      ['dlog-small', kitFile('solutions/walk.py')],
      ['dlog-medium', kitFile('solutions/baby_giant.py')],
      ['dlog-starved', kitFile('solutions/baby_giant.py')],
    ]);
  });

  it('names the three exercises as the page does, with the same curves and budgets', () => {
    const python = spawnSync(
      'python3',
      ['-B', '-c', 'import json, oracle; print(json.dumps(oracle.EXERCISES))'],
      { cwd: kit, encoding: 'utf8' },
    );
    expect(python.status, python.stderr).toBe(0);
    const expected = MODES.map((mode, i) => {
      const { curve, generator, order, budget } = GROUPS[mode];
      const { p, a, b } = curve;
      const G = [generator.x, generator.y];
      return [mode, { curve: { p, a, b, G, order }, budget, title: dlogExercises[i].label }];
    });
    expect(JSON.parse(python.stdout)).toEqual(Object.fromEntries(expected));
  });

  // The kit's own tests replay the same file with oracle.py. After a wanted change of the game:
  // UPDATE_KIT_FIXTURE=1 npx vitest run tests/python-kit.test.ts && npm run format
  it('replays the games that the page plays: same labels, replies, errors and results', async () => {
    const games = await recordGames();
    const file = new URL('../python/fixtures/games.json', import.meta.url);
    if (process.env.UPDATE_KIT_FIXTURE)
      writeFileSync(file, `${JSON.stringify({ games }, null, 2)}\n`);
    const recorded = JSON.parse(readFileSync(file, 'utf8')) as { games: RecordedGame[] };
    expect(recorded.games.map((game) => game.name)).toEqual(games.map((game) => game.name));
    games.forEach((game, i) => expect(recorded.games[i], game.name).toEqual(game));
  });

  it('passes its own tests (python3 -m unittest)', () => {
    // The report goes to a file, not to a pipe: one test leaves a sleeping process behind on
    // purpose, and a pipe would stay open until that process ends.
    const folder = mkdtempSync(join(tmpdir(), 'curve-lens-kit-'));
    const reportFile = join(folder, 'report.txt');
    const report = openSync(reportFile, 'w');
    try {
      const run = spawnSync('python3', ['-B', '-m', 'unittest', 'discover', '-s', 'tests'], {
        cwd: kit,
        stdio: ['ignore', 'ignore', report],
        timeout: 240_000,
      });
      const text = readFileSync(reportFile, 'utf8').trim();
      const end = text.split('\n').slice(-3).join(' ');
      // Without python3 this test fails. It is never skipped.
      expect(run.error).toBeUndefined();
      const failed = text.match(/^(FAIL|ERROR): .*$/gm) ?? [];
      expect(run.status, `${failed.join('; ')}\n${text.slice(-4000)}`).toBe(0);
      expect(Number(/Ran (\d+) tests/.exec(text)?.[1]), end).toBeGreaterThanOrEqual(27);
      expect(end).not.toContain('skipped');
    } finally {
      closeSync(report);
      rmSync(folder, { recursive: true, force: true });
    }
  }, 300_000);
});
