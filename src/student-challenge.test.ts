// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const panel = () => document.querySelector<HTMLElement>('main > #challenge')!;
const texts = (selector: string) =>
  Array.from(panel().querySelectorAll(selector), (element) => element.textContent ?? '');

let page: typeof import('./student-challenge');

describe('student challenge panel', () => {
  beforeEach(async () => {
    vi.resetModules();
    history.replaceState(null, '', '/');
    page = await import('./student-challenge');
    document.body.innerHTML = '<div id="app"><main></main></div>';
    page.placeDlogChallenge(document.querySelector<HTMLElement>('#app')!);
  });

  it('explains the success rate as finding k, also after a change of exercise', async () => {
    const text = () => document.querySelector('#student-stat-explanation')?.textContent;
    await Promise.resolve();
    expect(text()).toBe(page.SUCCESS_EXPLANATION);
    const select = document.querySelector<HTMLSelectElement>('#student-exercise')!;
    for (const id of ['dlog-medium', 'dlog-starved', 'dlog-small']) {
      select.value = id;
      select.dispatchEvent(new Event('change'));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(text(), id).toBe(page.SUCCESS_EXPLANATION);
      expect(text(), id).not.toMatch(/tag|verifier|unforgeable|bytes/);
    }
  });

  it('offers Python only, and names itself as every Challenge of the site does', () => {
    expect(texts('h2')).toEqual(['Challenge']);
    expect(texts('.challenge-kind')).toEqual(['Recover']);
    expect(texts('.challenge-level')).toEqual(['Intermediate']);
    // The shared panel keeps some parts hidden for labs that also offer JavaScript.
    const shown = panel().cloneNode(true) as HTMLElement;
    for (const part of shown.querySelectorAll('[hidden]')) part.remove();
    expect(shown.textContent).not.toMatch(/JavaScript|async function|oracle\.info\(null\)/);
    const code = document.querySelector<HTMLTextAreaElement>('#student-code')!;
    expect(code.value).toMatch(/^def recover\(oracle\) -> int:\n/);
    expect(document.querySelector('#student-worked-code')?.textContent).toMatch(
      /^def recover\(oracle\) -> int:\n/,
    );
  });

  it('says in the quick reference that this game returns a number', () => {
    const lines = texts('#student-python-reference li');
    expect(lines.filter((line) => line.includes('return 7'))).toHaveLength(1);
    expect(lines.filter((line) => line.includes('oracle.add({"a": G, "b": G})'))).toHaveLength(1);
    expect(lines.filter((line) => line.includes('seen[P] = 5'))).toHaveLength(1);
    expect(lines.join('\n')).not.toMatch(/recover returns bytes|oracle\.encrypt|byte format/);
  });

  it('opens the Challenge from links with its old names, and keeps the page state', () => {
    const scroll = vi.fn();
    panel().scrollIntoView = scroll;
    for (const old of ['#attack-challenge', '#student-adversary']) {
      history.replaceState(null, '', `/?k=7&mode=small${old}`);
      page.openChallengeFromOldLink();
      expect(location.search + location.hash, old).toBe('?k=7&mode=small#challenge');
    }
    expect(scroll).toHaveBeenCalledTimes(2);
    for (const other of ['', '#exhibit-3', '#share=abc']) {
      history.replaceState(null, '', `/${other}`);
      page.openChallengeFromOldLink();
      expect(location.hash, other).toBe(other);
    }
    expect(scroll).toHaveBeenCalledTimes(2);
  });

  it('scrolls to the Challenge again when late fonts have moved it, but not away from a visitor', async () => {
    const scroll = vi.fn();
    panel().scrollIntoView = scroll;
    const openAt = async (hash: string, meanwhile: () => void): Promise<number> => {
      scroll.mockClear();
      let fontsArrive = (): void => {};
      const ready = new Promise<void>((resolve) => (fontsArrive = resolve));
      Object.defineProperty(document, 'fonts', { configurable: true, value: { ready } });
      history.replaceState(null, '', `/${hash}`);
      const settled = page.settleChallengeLink();
      expect(scroll).not.toHaveBeenCalled();
      meanwhile();
      fontsArrive();
      await settled;
      return scroll.mock.calls.length;
    };
    try {
      expect(await openAt('#challenge', () => {})).toBe(1);
      expect(await openAt('#challenge', () => dispatchEvent(new Event('wheel')))).toBe(0);
      expect(await openAt('#challenge', () => history.replaceState(null, '', '/#exhibit-1'))).toBe(
        0,
      );
      expect(await openAt('#exhibit-3', () => {})).toBe(0);
    } finally {
      Reflect.deleteProperty(document, 'fonts');
    }
  });
});
