import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { auditControlNames, formatControlNameFailures } from './control-names';

/** The programs as the kit and the page ship them. */
const kitFile = (name: string): string =>
  readFileSync(new URL(`../python/${name}`, import.meta.url), 'utf8');
const WALK = kitFile('solutions/walk.py');
const STARTER = kitFile('starters/recover.py');

const NARROW = { width: 390, height: 844 };
/** The first run loads Python from this site, which can take a while on a busy machine. */
const FIRST_RUN = { timeout: 120_000 };
async function boot(page: Page, theme: 'dark'): Promise<void> {
  expect(theme).toBe('dark');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('.');
  await expect(page.locator('#challenge')).toBeVisible();
}
async function scan(page: Page, state: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(
    results.violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target.join(' ')).slice(0, 5),
    })),
    state,
  ).toEqual([]);
  expect(
    formatControlNameFailures(await auditControlNames(page)),
    `${state}: controls named only by placeholder/title`,
  ).toEqual([]);
}

/** The student Challenge, driven the way a student drives it. */
async function select(page: Page, id: string): Promise<void> {
  await page.locator('#student-exercise').selectOption(id);
}
async function loadWorked(page: Page): Promise<void> {
  const disclosure = page.locator('#student-worked');
  if ((await disclosure.getAttribute('open')) === null) await disclosure.locator('summary').click();
  await page.locator('#student-load-worked').click();
}
async function runBatch(page: Page, trials: number): Promise<number> {
  await page.locator('#student-trials').fill(String(trials));
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', {
    timeout: 180_000,
  });
  await expect(page.locator('#student-completed')).toHaveText(String(trials));
  return Number(await page.locator('#student-wins').textContent());
}

/** Requests for the Python runtime. There must be none before the first Run. */
function pythonRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (/\/pyodide\/|\/runtime-/.test(request.url())) urls.push(request.url());
  });
  return urls;
}
// The body can overflow while the root does not, so both are measured.
const sidewaysScroll = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) -
      document.documentElement.clientWidth,
  );

test.describe('student Challenge', () => {
  test.setTimeout(300_000);

  test('worked programs reach their predictions; the control holds', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await boot(page, 'dark');
    await select(page, 'dlog-small');
    await loadWorked(page);
    await expect(page.locator('#student-reference-values')).toContainText('Success rate 1:');
    expect(await runBatch(page, 10)).toBe(10);
    const download = page.waitForEvent('download');
    await page.locator('#student-export').click();
    const path = await (await download).path();
    if (!path) throw new Error('Export did not create a local download.');
    const report = JSON.parse(await readFile(path, 'utf8'));
    expect(report.counts).toMatchObject({ completed: 10, errors: 0 });
    expect(report.lastGame.record).toMatchObject({ construction: 'small', budget: 600 });
    // On the larger group the same walk covers only 601 of 64,620 secrets: 5 or more wins in
    // 20 games would happen about once in a million runs.
    await select(page, 'dlog-medium');
    await page.locator('#student-code').fill(WALK);
    expect(await runBatch(page, 20)).toBeLessThanOrEqual(4);
    // The control covers 736 of 64,620 secrets: 7 or more wins in 50 games are as unlikely.
    await select(page, 'dlog-starved');
    await loadWorked(page);
    await expect(page.locator('#student-reference-values')).toContainText('736/64,620 ≈ 1.1%');
    expect(await runBatch(page, 50)).toBeLessThanOrEqual(6);
    await expect(page.locator('#student-trace')).toContainText('of 64 additions used');
    await select(page, 'dlog-medium');
    await loadWorked(page);
    expect(await runBatch(page, 10)).toBe(10);
    // A re-render of the page above must not lose the workspace or its results.
    // #ecdh-generate re-renders #app with innerHTML; it can sit in a collapsed view, so click it directly.
    await page.evaluate(() =>
      (document.querySelector('#ecdh-generate') as HTMLButtonElement).click(),
    );
    await expect(page.locator('main #challenge')).toHaveCount(1);
    await expect(page.locator('#student-completed')).toHaveText('10');
    // The success rate is explained as finding k, not with the shared panel's message and tag.
    await expect(page.locator('#student-stat-explanation')).toHaveText(
      /^Success rate is wins \/ completed games: the share of games in which your program returned the secret k\./,
    );
    await expect(page.locator('#student-stat-explanation')).not.toContainText('tag');
    await expect(page.locator('#student-trial')).toContainText('You returned the secret k = ');
    await expect(page.locator('#student-trace')).toContainText('of 600 additions used');
    expect(errors).toEqual([]);
  });

  test('invalid calls and answers abort the batch, with the words the student sees', async ({
    page,
  }) => {
    await boot(page, 'dark');
    const one = (body: string): string => `def recover(oracle) -> int:\n    ${body}\n`;
    const caught = (setup: string, call: string): string =>
      `def recover(oracle) -> int:\n${setup}    try:\n        ${call}\n    except Exception:\n        pass\n    return 1\n`;
    const G = "    G = oracle.info(None)['G']\n";
    const cases: [string, string, string][] = [
      [
        'dlog-small',
        'def recover(oracle) -> int:\n    oracle.info(None)\n    return 0\n',
        'Return k as an integer from 1 to 598.',
      ],
      ['dlog-small', one('return 599'), 'Return k as an integer from 1 to 598.'],
      ['dlog-small', one('return 2.5'), 'Return k as an integer from 1 to 598.'],
      ['dlog-small', one('return True'), 'Return k as an integer from 1 to 598.'],
      ['dlog-small', one('return bytes([1])'), 'Return k as an integer from 1 to 598.'],
      ['dlog-medium', one("return 'k'"), 'Return k as an integer from 1 to 64620.'],
      ['dlog-small', one('oracle.info(None)'), 'without returning anything'],
      [
        'dlog-small',
        "def recover(oracle) -> int:\n    oracle.add({'a': 'deadbeefdeadbeef', 'b': 'x'})\n    return 1\n",
        'Pass labels this game has given you.',
      ],
      // A caught error still ends the game.
      ['dlog-small', caught('', 'oracle.info(1)'), 'Call info(None).'],
      ['dlog-small', caught(G, 'oracle.add([G, G])'), 'add expects {"a": label, "b": label}.'],
      [
        'dlog-starved',
        caught(G, "while True: oracle.add({'a': G, 'b': G})"),
        'This game allows at most 64 additions.',
      ],
      [
        'dlog-small',
        "async def recover(oracle) -> int:\n    G = (await oracle.info(None))['G']\n    oracle.add({'a': G, 'b': G})\n    return 1\n",
        'Await every oracle call before returning your result.',
      ],
    ];
    for (const [exercise, code, words] of cases) {
      await select(page, exercise);
      await page.locator('#student-code').fill(code);
      await page.locator('#student-run').click();
      await expect(page.locator('#student-state')).toHaveAttribute(
        'data-state',
        'error',
        FIRST_RUN,
      );
      await expect(page.locator('#student-state'), code).toContainText(words);
      await expect(page.locator('#student-completed')).toHaveText('0');
      await expect(page.locator('#student-errors')).toHaveText('1');
      await expect(page.locator('#student-export')).toBeDisabled();
    }
  });

  test('each listed rule stops the batch even when caught; an exception that the program catches does not', async ({
    page,
  }) => {
    await boot(page, 'dark');
    const state = page.locator('#student-state');
    /** Every program catches its error. So only the game itself can stop the batch. */
    const caught = (call: string): string =>
      `def recover(oracle) -> int:\n    G = oracle.info(None)['G']\n    try:\n        ${call}\n    except Exception:\n        pass\n    return 1\n`;
    const proofs: Record<string, [string, string]> = {
      'an addition past the budget': [
        caught("while True: oracle.add({'a': G, 'b': G})"),
        'This game allows at most 64 additions.',
      ],
      'a label that this game did not give you': [
        caught("oracle.add({'a': G, 'b': 'x'})"),
        'Pass labels this game has given you.',
      ],
      'an answer outside 1 to order − 1': [
        caught('return 64621'),
        'Return k as an integer from 1 to 64620.',
      ],
      'more than 1,024 calls in one game': [
        caught('while True: oracle.info(None)'),
        'invalid oracle request',
      ],
      'a game that takes more than 4 seconds': [
        caught('while True: pass'),
        'exceeded its 4000 ms time limit',
      ],
    };
    /** The rules that a text lists as fatal even when the program catches the error. */
    const fatal = (text: string): string[] =>
      /even when (?:your|the) program catches (?:it|the error): ([^.]*)\./
        .exec(text.replace(/\s+/g, ' '))?.[1]
        .split(/, (?:or )?/) ?? [];
    const rules = await page.locator('#challenge').innerText();
    expect(fatal(rules)).toEqual(Object.keys(proofs));
    for (const file of ['docs/attack-challenge.md', 'README.md']) {
      const listed = fatal(kitFile(`../${file}`));
      expect(listed, file).toHaveLength(Object.keys(proofs).length);
      expect(listed.join(), file).not.toContain('exception');
    }
    await select(page, 'dlog-starved');
    for (const [rule, [code, words]] of Object.entries(proofs)) {
      await page.locator('#student-code').fill(code);
      await page.locator('#student-run').click();
      await expect(state, rule).toHaveAttribute('data-state', 'error', FIRST_RUN);
      await expect(state, rule).toContainText(words);
      await expect(page.locator('#student-completed'), rule).toHaveText('0');
    }

    // Baby-step giant-step may look up a label with try and except KeyError.
    expect(rules).toContain('stops the batch only when your program does not catch it');
    const lookup = kitFile('solutions/baby_giant.py').replace(
      '    while R not in baby:\n',
      '    while True:\n        try:\n            return i * m - baby[R]\n        except KeyError:\n            pass\n',
    );
    expect(lookup).toContain('except KeyError');
    await select(page, 'dlog-medium');
    await page.locator('#student-code').fill(lookup);
    expect(await runBatch(page, 10)).toBe(10);
    await expect(page.locator('#student-errors')).toHaveText('0');
    await page.locator('#student-code').fill('def recover(oracle) -> int:\n    return {}["k"]\n');
    await page.locator('#student-run').click();
    await expect(state).toHaveAttribute('data-state', 'error', FIRST_RUN);
    await expect(state).toContainText("Line 2: KeyError: 'k'");
  });

  for (const width of [1280, NARROW.width]) {
    test(`exercise names and worked programs fit without cuts or wraps at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await boot(page, 'dark');
      const room = await page.locator('#student-exercise').evaluate((element) => {
        const select = element as HTMLSelectElement;
        const style = getComputedStyle(select);
        const context = document.createElement('canvas').getContext('2d')!;
        context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        // Chromium draws the menu arrow inside the right padding of the closed menu.
        const inner =
          select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return [...select.options].map((option) => ({
          text: option.text,
          width: context.measureText(option.text).width,
          inner,
        }));
      });
      for (const option of room)
        expect(option.width, option.text).toBeLessThanOrEqual(option.inner);
      // Open the panels first: a closed <details> has no width to measure.
      for (const summary of await page.locator('#challenge details > summary').all())
        if (await summary.isVisible()) await summary.click();
      for (const id of ['dlog-small', 'dlog-medium']) {
        await select(page, id);
        await expect(page.locator('#student-worked-code')).toBeVisible();
        const lines = await page.locator('#student-worked-code').evaluate((code) => {
          const pre = code.parentElement!;
          const style = getComputedStyle(pre);
          const context = document.createElement('canvas').getContext('2d')!;
          context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const inner =
            pre.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          return (code.textContent ?? '')
            .split('\n')
            .map((line) => ({ line, width: context.measureText(line).width, inner }));
        });
        expect(lines.length, id).toBeGreaterThan(5);
        for (const { line, width: drawn, inner } of lines) {
          expect(drawn, `${id}: ${line}`).toBeLessThanOrEqual(inner);
        }
      }
      // The starter fits the editor without wrapped lines, and the page never scrolls sideways.
      const starter = await page.locator('#student-code').evaluate((element) => {
        const area = element as HTMLTextAreaElement;
        const style = getComputedStyle(area);
        const context = document.createElement('canvas').getContext('2d')!;
        context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const widths = area.value.split('\n').map((line) => context.measureText(line).width);
        const inner =
          area.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return { value: area.value, widest: Math.max(...widths), inner };
      });
      expect(starter.value).toBe(STARTER);
      expect(starter.widest).toBeLessThanOrEqual(starter.inner);
      await expect(page.locator('#student-worked-code')).toBeVisible();
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    });
  }

  for (const viewport of [{ width: 1280, height: 900 }, NARROW]) {
    test(`challenge states pass the lab's accessibility gate at ${viewport.width}px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await boot(page, 'dark');
      await page.locator('#challenge').scrollIntoViewIfNeeded();
      // The page's own control styles must not break the runner's layout.
      const label = await page.locator('#student-code-label').boundingBox();
      const reset = await page.locator('#student-reset').boundingBox();
      if (!label || !reset) throw new Error('code label or reset button not rendered');
      expect(label.width).toBeGreaterThan(150);
      const overlap =
        label.x < reset.x + reset.width &&
        reset.x < label.x + label.width &&
        label.y < reset.y + reset.height &&
        reset.y < label.y + label.height;
      expect(overlap, 'Restore starter overlaps the code label').toBe(false);
      await scan(page, 'challenge ready');
      await select(page, 'dlog-small');
      await loadWorked(page);
      await page.locator('#student-step').click();
      await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'step', FIRST_RUN);
      await scan(page, 'worked attack, one committed game');
      await page
        .locator('#student-code')
        .fill('def recover(oracle) -> int:\n    oracle.info(1)\n    return 1\n');
      await page.locator('#student-run').click();
      await expect(page.locator('#student-state')).toHaveAttribute(
        'data-state',
        'error',
        FIRST_RUN,
      );
      await scan(page, 'oracle error');
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    });
  }

  test('worked programs win and lose at exactly the predicted secrets', async ({ page }) => {
    // Only for this test: the page's 4-byte draw, which gives k, returns a chosen value.
    await page.addInitScript(() => {
      const original = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = ((bytes: Uint8Array<ArrayBuffer>) => {
        const k = (window as unknown as { chosenSecret?: number }).chosenSecret;
        if (k === undefined || bytes.length !== 4) return original(bytes);
        new DataView(bytes.buffer).setUint32(0, k - 1);
        return bytes;
      }) as typeof crypto.getRandomValues;
    });
    await boot(page, 'dark');
    const cases: [string, number, boolean, string][] = [
      ['dlog-small', 1, true, '0 of 600'],
      ['dlog-small', 598, true, '597 of 600'],
      ['dlog-medium', 64620, true, '521 of 600'],
      ['dlog-starved', 736, true, '64 of 64'],
      ['dlog-starved', 737, false, '64 of 64'],
    ];
    for (const [exercise, k, won, used] of cases) {
      await select(page, exercise);
      await loadWorked(page);
      await page.evaluate((secret) => {
        (window as unknown as { chosenSecret?: number }).chosenSecret = secret;
      }, k);
      await page.locator('#student-step').click();
      const state = page.locator('#student-state');
      await expect(state).toHaveAttribute('data-state', 'step', FIRST_RUN);
      await expect(page.locator('#student-wins'), `${exercise}, k = ${k}`).toHaveText(
        won ? '1' : '0',
      );
      await expect(page.locator('#student-trial')).toContainText(
        won ? `You returned the secret k = ${k}.` : `The secret was k = ${k}.`,
      );
      await expect(page.locator('#student-trace')).toContainText(`${used} additions used`);
    }
  });

  test('a page change during a run does not stop the batch', async ({ page }) => {
    await boot(page, 'dark');
    await loadWorked(page);
    await page.locator('#student-trials').fill('100');
    await page.locator('#student-run').click();
    await expect(page.locator('#student-completed')).not.toHaveText('0', FIRST_RUN);
    await page.evaluate(() =>
      (document.querySelector('#ecdh-generate') as HTMLButtonElement).click(),
    );
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', {
      timeout: 120_000,
    });
    await expect(page.locator('#student-wins')).toHaveText('100');
  });

  test('has the standard name, order, links and kit, and loads Python only on Run', async ({
    page,
  }) => {
    const requests = pythonRequests(page);
    await boot(page, 'dark');
    const panel = page.locator('#challenge');
    await expect(panel.locator('h2')).toHaveText('Challenge');
    await expect(panel.locator('.challenge-kind')).toHaveText('Recover');
    await expect(panel.locator('.challenge-level')).toHaveText('Intermediate');
    await expect(panel).toHaveAttribute('data-language', 'python');
    await expect(panel).toHaveAttribute('data-runner-release', '2026.12.10.1');
    await expect(panel).toHaveAttribute('data-pyodide-version', '314.0.8');
    await expect(page.locator('input[name="student-language"]')).toHaveCount(0);
    await expect(page.locator('#student-code')).toHaveValue(STARTER);
    expect(await panel.innerText()).not.toMatch(/JavaScript|async function/);
    expect(
      await page
        .locator('[data-challenge-part]')
        .evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.challengePart)),
    ).toEqual([
      'title',
      'goal',
      'intro',
      'reference',
      'editor',
      'execution',
      'results',
      'solution',
      'share',
      'kit',
    ]);
    expect(await page.locator('main > section').last().getAttribute('id')).toBe('challenge');

    const callout = page.locator('.cl-hero + .challenge-callout a');
    await expect(callout).toHaveText(
      '🎯 Challenge — write your own attack in Python and measure it →',
    );
    await expect(callout).toHaveAttribute('href', '#challenge');
    await expect(page.locator('.exhibit-strip-item').last()).toHaveAttribute('href', '#challenge');
    await callout.click();
    await expect(panel).toBeInViewport();

    for (const old of ['#attack-challenge', '#student-adversary']) {
      await page.goto('about:blank');
      await page.goto(`./?k=7${old}`);
      await expect(panel).toBeInViewport();
      const url = new URL(page.url());
      expect(url.search + url.hash, old).toBe('?k=7#challenge');
      await page.evaluate((hash) => {
        scrollTo(0, 0);
        location.hash = hash;
      }, old);
      await expect(page).toHaveURL(/#challenge$/);
      await expect(panel).toBeInViewport();
    }

    const link = await page.locator('#student-python-kit a').getAttribute('href');
    expect(link).toBe('curve-lens-python-kit.zip');
    const kit = await page.request.get(`./${link}`);
    expect(kit.status()).toBe(200);
    expect((await kit.body()).subarray(0, 2).toString()).toBe('PK');

    expect(requests).toEqual([]);
    await page.locator('#student-step').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'step', FIRST_RUN);
    expect(requests.filter((url) => url.includes('/pyodide/')).length).toBeGreaterThan(0);
    const origin = new URL(page.url()).origin;
    expect(requests.filter((url) => new URL(url).origin !== origin)).toEqual([]);
  });

  test('a change retires the result, and a second click does not start a second batch', async ({
    page,
  }) => {
    await boot(page, 'dark');
    const state = page.locator('#student-state');
    await runBatch(page, 10);
    const first = (await state.getAttribute('data-run-id'))!;
    for (const id of ['student-code', 'student-trials', 'student-prediction'])
      await page.locator(`#${id}`).dispatchEvent('input');
    await page.locator('#student-exercise').dispatchEvent('change');
    await expect(state).toHaveAttribute('data-state', 'complete');
    await expect(state).toHaveAttribute('data-run-id', first);
    await page.locator('#student-trials').fill('11');
    await expect(state).toHaveAttribute('data-state', 'retired');
    await expect(state).toContainText('Run again');
    await page.locator('#student-trials').fill('10');
    await page.locator('#student-run').click();
    await page.locator('#student-run').dispatchEvent('click');
    await expect(state).toHaveAttribute('data-state', 'complete', { timeout: 120_000 });
    expect(await state.getAttribute('data-run-id')).not.toBe(first);
    await expect(page.locator('#student-batches-attempted')).toHaveText('2');
    await page.locator('#student-code').fill(WALK);
    await expect(state).toHaveAttribute('data-state', 'retired');
  });

  test('errors and an endless loop name their cause, and the next run works', async ({ page }) => {
    await boot(page, 'dark');
    const state = page.locator('#student-state');
    for (const [code, message] of [
      [
        'def recover(oracle) -> int:\n    raise ValueError("test failure")\n',
        'Line 2: ValueError: test failure',
      ],
      [
        'def recover(oracle) -> int:\n    while True:\n        pass\n',
        'exceeded its 4000 ms time limit',
      ],
      [
        'def recover(oracle) -> int:\n    while True:\n        oracle.info(None)\n',
        'invalid oracle request',
      ],
    ]) {
      await page.locator('#student-code').fill(code);
      await page.locator('#student-step').click();
      await expect(state).toHaveAttribute('data-state', 'error', FIRST_RUN);
      await expect(state).toContainText(message);
      await expect(page.locator('#student-completed')).toHaveText('0');
    }
    await page.locator('#student-code').fill(STARTER);
    await page.locator('#student-step').click();
    await expect(state).toHaveAttribute('data-state', 'step', FIRST_RUN);
    await expect(page.locator('#student-completed')).toHaveText('1');
  });

  test('without the Python files the panel offers the kit, and a later run works', async ({
    page,
  }) => {
    await page.route('**/pyodide/pyodide.asm.wasm', (route) => route.abort());
    await boot(page, 'dark');
    const state = page.locator('#student-state');
    await page.locator('#student-step').click();
    await expect(state).toHaveAttribute('data-state', 'error', FIRST_RUN);
    await expect(state).toContainText(/Python could not be loaded|Python could not start/);
    await expect(page.locator('#student-python-fallback a')).toHaveAttribute(
      'href',
      'curve-lens-python-kit.zip',
    );
    await page.unroute('**/pyodide/pyodide.asm.wasm');
    await page.locator('#student-step').click();
    await expect(state).toHaveAttribute('data-state', 'step', FIRST_RUN);
  });

  test('a share link brings the program and the exercise, and runs nothing', async ({
    page,
    context,
  }) => {
    const source = 'def recover(oracle) -> int:\n    raise RuntimeError("must not run")\n';
    await boot(page, 'dark');
    await select(page, 'dlog-medium');
    await page.locator('#student-code').fill(source);
    await page.locator('#student-share').click();
    const shared = await page.locator('#student-share-link').inputValue();
    expect(shared).toContain('#share=');
    const other = await context.newPage();
    const requests = pythonRequests(other);
    await other.goto(shared);
    await expect(other.locator('#student-code')).toHaveValue(source);
    await expect(other.locator('#student-exercise')).toHaveValue('dlog-medium');
    await expect(other.locator('#student-state')).toHaveAttribute('data-state', 'ready');
    expect(requests).toEqual([]);

    await page.locator('#student-code').fill(`# ${'x'.repeat(9_000)}\n${source}`);
    await page.locator('#student-share').click();
    await expect(page.locator('#student-share-status')).toContainText('too long to share');
    await expect(page.locator('#student-share-status')).toContainText('limit is 8,000');
    await expect(page.locator('#student-share-link')).toHaveValue('');
  });
});
