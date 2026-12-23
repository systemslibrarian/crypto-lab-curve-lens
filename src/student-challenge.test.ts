// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { placeDlogChallenge, SUCCESS_EXPLANATION } from './student-challenge';

describe('student challenge panel', () => {
  it('explains the success rate as finding k, also after a change of exercise', async () => {
    document.body.innerHTML = '<div id="app"><main></main></div>';
    placeDlogChallenge(document.querySelector<HTMLElement>('#app')!);
    const text = () => document.querySelector('#student-stat-explanation')?.textContent;
    // The shared panel writes its own sentence after onMount; the observer replaces it
    // in a microtask, before the browser draws the panel.
    await Promise.resolve();
    expect(text()).toBe(SUCCESS_EXPLANATION);
    const select = document.querySelector<HTMLSelectElement>('#student-exercise')!;
    for (const id of ['dlog-medium', 'dlog-starved', 'dlog-small']) {
      select.value = id;
      select.dispatchEvent(new Event('change'));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(text(), id).toBe(SUCCESS_EXPLANATION);
      expect(text(), id).not.toMatch(/tag|verifier|unforgeable/);
    }
  });
});
