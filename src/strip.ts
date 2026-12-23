/**
 * The exhibit strip under the hero: a jump menu to the five panels and the Challenge.
 * The page re-renders #app with innerHTML, so nothing here keeps a reference to a link
 * or a panel; both are looked up again each time the mark is set.
 */
const EXHIBITS: ReadonlyArray<{ id: string; title: string }> = [
  { id: 'exhibit-1', title: 'Curve Explorer' },
  { id: 'exhibit-2', title: 'Scalar Multiplication' },
  { id: 'exhibit-3', title: 'Break the Discrete Log' },
  { id: 'exhibit-4', title: 'Curve Comparison' },
  { id: 'exhibit-5', title: 'ECDH Live Demo' },
  { id: 'attack-challenge', title: 'Challenge' },
];

export function exhibitStripMarkup(): string {
  return `
    <nav class="exhibit-strip" aria-label="Exhibits">
      <ol role="list">
        ${EXHIBITS.map(
          ({ id, title }, index) =>
            `<li><a class="exhibit-strip-item" href="#${id}"><span class="exhibit-strip-num" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span> ${title}</a></li>`,
        ).join('')}
      </ol>
    </nav>
  `;
}

/**
 * Underline the exhibit being read: the last one whose top has passed just under the
 * sticky top bar, where a strip link lands it (scroll-margin-top is 5rem).
 */
export function markCurrentExhibit(): void {
  let current = '';
  for (const { id } of EXHIBITS) {
    const panel = document.getElementById(id);
    if (panel && panel.getBoundingClientRect().top <= 96) current = `#${id}`;
  }
  document.querySelectorAll<HTMLAnchorElement>('.exhibit-strip-item').forEach((link) => {
    if (link.getAttribute('href') === current) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
}

/** Keep the mark on the exhibit being read while the page scrolls. */
export function trackExhibitStrip(): void {
  let frame = 0;
  window.addEventListener(
    'scroll',
    () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        markCurrentExhibit();
      });
    },
    { passive: true },
  );
}
