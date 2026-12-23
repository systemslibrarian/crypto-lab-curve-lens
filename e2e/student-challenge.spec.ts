import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { auditControlNames, formatControlNameFailures } from './control-names';

const NARROW = { width: 390, height: 844 };
async function boot(page: Page, theme: 'dark'): Promise<void> {
  expect(theme).toBe('dark');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('.');
  await expect(page.locator('#attack-challenge')).toBeVisible();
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

/** The student Attack Challenge, driven the way a student drives it. */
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

test.describe('student attack challenge', () => {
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
    await select(page, 'dlog-medium');
    await loadWorked(page);
    expect(await runBatch(page, 10)).toBe(10);
    // A re-render of the page above must not lose the workspace or its results.
    // #ecdh-generate re-renders #app with innerHTML; it can sit in a collapsed view, so click it directly.
    await page.evaluate(() =>
      (document.querySelector('#ecdh-generate') as HTMLButtonElement).click(),
    );
    await expect(page.locator('main #attack-challenge')).toHaveCount(1);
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
    const cases: [string, string, string][] = [
      [
        'dlog-small',
        'async function attack(oracle) { await oracle.info(null); return 0; }',
        'Return k as an integer from 1 to 598.',
      ],
      [
        'dlog-small',
        'async function attack(oracle) { return 2.5; }',
        'Return k as an integer from 1 to 598.',
      ],
      [
        'dlog-medium',
        "async function attack(oracle) { return 'k'; }",
        'Return k as an integer from 1 to 64620.',
      ],
      [
        'dlog-small',
        "async function attack(oracle) { await oracle.add({ a: 'deadbeefdeadbeef', b: 'x' }); return 1; }",
        'Pass labels this game has given you.',
      ],
      [
        'dlog-small',
        'async function attack(oracle) { try { await oracle.info(1); } catch {} return 1; }',
        'Call info(null).',
      ],
      [
        'dlog-starved',
        'async function attack(oracle) { const { G } = await oracle.info(null); try { for (;;) await oracle.add({ a: G, b: G }); } catch {} return 1; }',
        'This game allows at most 64 additions.',
      ],
      [
        'dlog-small',
        'async function attack(oracle) { const { G } = await oracle.info(null); oracle.add({ a: G, b: G }); return 1; }',
        'Await every oracle call before returning your result.',
      ],
    ];
    for (const [exercise, code, words] of cases) {
      await select(page, exercise);
      await page.locator('#student-code').fill(code);
      await page.locator('#student-run').click();
      await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error');
      await expect(page.locator('#student-state'), code).toContainText(words);
      await expect(page.locator('#student-completed')).toHaveText('0');
      await expect(page.locator('#student-errors')).toHaveText('1');
      await expect(page.locator('#student-export')).toBeDisabled();
    }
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
      for (const id of ['dlog-small', 'dlog-medium']) {
        await select(page, id);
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
        for (const { line, width: drawn, inner } of lines) {
          expect(drawn, `${id}: ${line}`).toBeLessThanOrEqual(inner);
        }
      }
    });
  }

  for (const viewport of [{ width: 1280, height: 900 }, NARROW]) {
    test(`challenge states pass the lab's accessibility gate at ${viewport.width}px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await boot(page, 'dark');
      await page.locator('#attack-challenge').scrollIntoViewIfNeeded();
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
      await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'step', {
        timeout: 60_000,
      });
      await scan(page, 'worked attack, one committed game');
      await page
        .locator('#student-code')
        .fill('async function attack(oracle) { await oracle.info(1); return 1; }');
      await page.locator('#student-run').click();
      await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error');
      await scan(page, 'oracle error');
    });
  }
});
