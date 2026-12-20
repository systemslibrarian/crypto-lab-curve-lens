import {
  COMPARISON_ANALOGS,
  SMALL_FIELD_CURVE,
  addPoints,
  chordSlope,
  enumeratePoints,
  explainScalarMultiply,
  formatPoint,
  groupOrder,
  mod,
  multiplesOfPoint,
  pointOrder,
  pointsEqual,
  scalarMultiply,
  solveDiscreteLog,
  type FinitePoint,
  type Point,
} from './curve';
import {
  AVAILABLE_CURVE_IDS,
  availableCurves,
  defaultScalarForCurve,
  generateEcdhDemo,
  multiplyGenerator,
  normalizeScalarLabel,
  runVerificationSuite,
  type EcdhTranscript,
  type RealCurveId,
} from './realcurve';
import { renderCurvePlot, renderRealPlane } from './visualizer';
import { curveSeedProvenance, primeSeedProvenance, nistSeedProvenance } from './sleeve';
import { placeDlogChallenge } from './student-challenge';
import { curveStatusNoticeMarkup } from './curve-status-notice';

type ScalarMode = 'small' | 'real';
type FieldView = 'reals' | 'field';

let curveStatusDismissed = false;
type Theme = 'light' | 'dark';

interface AppState {
  theme: Theme;
  /** Panel 1 sub-view: the smooth curve over ℝ (intuition) or the grid over 𝔽ₚ. */
  fieldView: FieldView;
  /** X positions of P and Q on the real-plane teaching curve (upper branch). */
  realPx: number;
  realQx: number;
  selectedPoints: FinitePoint[];
  additionResult: Point;
  scalarMode: ScalarMode;
  smallScalar: number;
  realCurve: RealCurveId;
  realScalar: string;
  ecdhCurve: RealCurveId;
  ecdhTranscript: EcdhTranscript;
  /** Toy ECDH private scalars for the two-lane visual (small, so they fit the grid). */
  toyAlice: number;
  toyBob: number;
  /** Transient: a point to move keyboard focus to after the next render. */
  focusPoint: Point;
  /** Discrete-log challenge: the public target Q = k·G. The k is not retained. */
  ecdlpTarget: Point;
  /** How many multiples of the walk are currently revealed (0 = not started). */
  ecdlpRevealed: number;
  ecdlpSolved: boolean;
  /**
   * What the brute-force search actually returned — never the secret the page
   * already knew. null means the search has not run, or ran and found nothing.
   */
  ecdlpRecovered: number | null;
  /** Point additions the search performed before it stopped. */
  ecdlpSteps: number;
}

const explorerPoints = enumeratePoints(SMALL_FIELD_CURVE);
const explorerGroupOrder = groupOrder(SMALL_FIELD_CURVE);
const explorerGenerator = SMALL_FIELD_CURVE.generator as FinitePoint;
const explorerGeneratorOrder = pointOrder(SMALL_FIELD_CURVE, explorerGenerator);
const verificationSuite = runVerificationSuite();
/**
 * pi and e do not change, so derive the seeds once at module load rather than on every
 * render — render() runs on every click, and this walks a few hundred 1200-bit divisions.
 */
const primeSeed = primeSeedProvenance();
const curveSeed = curveSeedProvenance();
const nistSeed = nistSeedProvenance();

/** A timer handle for the animated discrete-log walk, so it can be cancelled. */
let ecdlpTimer: ReturnType<typeof setInterval> | null = null;

/**
 * The URL is only mirrored once the user interacts, so a first visit stays clean
 * (and any params from a shared link are preserved untouched until then).
 */
let urlSyncEnabled = false;

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Pick a fresh secret scalar k in [1, generator order − 1] and return ONLY the
 * public point Q = k·G. The scalar goes out of scope here on purpose: the panel
 * can then report nothing but what the brute-force search recovers, so the
 * "Solved" card is a result and not a replay of a number the page kept.
 */
function freshDiscreteLogChallenge(): Point {
  const order = explorerGeneratorOrder;
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  // Keep k in [1, order-1] so the public point Q is always a finite point on the grid.
  const secret = (buffer[0] % (order - 1)) + 1;
  return scalarMultiply(SMALL_FIELD_CURVE, secret, explorerGenerator);
}

/**
 * Pick two distinct small private scalars a, b for the toy ECDH lane such that A,
 * B and the shared point are all finite points on the demo curve (never O) and A
 * ≠ B, so the two lanes and their meeting point are all legible on the grid.
 */
function freshToySecrets(): [number, number] {
  const g = SMALL_FIELD_CURVE.generator as FinitePoint;
  const order = explorerGeneratorOrder;
  const pick = (): number => {
    const buffer = new Uint32Array(1);
    crypto.getRandomValues(buffer);
    return (buffer[0] % (order - 3)) + 2; // in [2, order-2]
  };
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const a = pick();
    const b = pick();
    if (a === b) {
      continue;
    }
    const A = scalarMultiply(SMALL_FIELD_CURVE, a, g);
    const B = scalarMultiply(SMALL_FIELD_CURVE, b, g);
    const shared = scalarMultiply(SMALL_FIELD_CURVE, a, B);
    if (A !== null && B !== null && shared !== null && !pointsEqual(A, B)) {
      return [a, b];
    }
  }
  return [3, 5];
}

/**
 * The shared Crypto Lab top bar owns the only *visible* theme toggle (this
 * lab's own #theme-toggle is display:none'd by the header CSS) and it writes
 * `data-theme` on <html> directly. So the document — not this module's state —
 * is the authority on the current theme; read it first and fall back to
 * storage only when the attribute is missing.
 */
function detectTheme(): Theme {
  const attribute = document.documentElement.getAttribute('data-theme');
  if (attribute === 'light' || attribute === 'dark') {
    return attribute;
  }

  const stored = window.localStorage.getItem('theme');
  if (stored === 'light' || stored === 'dark') {
    return stored;
  }

  return 'dark';
}

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  window.localStorage.setItem('theme', theme);
}

/**
 * Adopt whatever theme the document is currently in before re-applying it.
 * Without this, every render() overwrote `data-theme` (and localStorage) with a
 * stale `state.theme`, so a user who pressed the top bar's toggle was snapped
 * back to the old theme by their very next interaction with the page — and
 * since this lab's in-page toggle is hidden, the visible control was dead.
 */
function syncThemeFromDocument(state: AppState): void {
  state.theme = detectTheme();
  applyTheme(state.theme);
}

/**
 * The registry decides which curves exist; this module must not keep a second list that can
 * drift from it. A curve withheld for failing its published vector is absent from both the
 * selectors and the URL whitelist for free.
 */
const REAL_CURVE_IDS: RealCurveId[] = AVAILABLE_CURVE_IDS;

function parsePointParam(value: string | null): FinitePoint[] {
  if (!value) {
    return [];
  }

  const parsed: FinitePoint[] = [];
  for (const pair of value.split('_').slice(0, 2)) {
    const [xs, ys] = pair.split('.');
    const x = Number(xs);
    const y = Number(ys);
    if (
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      explorerPoints.some((point) => point.x === x && point.y === y)
    ) {
      parsed.push({ x, y });
    }
  }
  return parsed;
}

/** Restore deterministic view state from the query string (validated against the actual curve). */
function applyUrlState(state: AppState): void {
  const params = new URLSearchParams(window.location.search);

  const selected = parsePointParam(params.get('add'));
  if (selected.length > 0) {
    state.selectedPoints = selected;
    if (selected.length === 2) {
      state.additionResult = addPoints(SMALL_FIELD_CURVE, selected[0], selected[1]);
    }
  }

  const scalar = Number(params.get('k'));
  if (Number.isInteger(scalar) && scalar >= 1 && scalar <= 20) {
    state.smallScalar = scalar;
  }

  const mode = params.get('mode');
  if (mode === 'small' || mode === 'real') {
    state.scalarMode = mode;
  }

  const realCurve = params.get('rc');
  if (realCurve && REAL_CURVE_IDS.includes(realCurve as RealCurveId)) {
    state.realCurve = realCurve as RealCurveId;
    state.realScalar = defaultScalarForCurve(state.realCurve);
  }

  const realScalar = params.get('rs');
  if (realScalar) {
    state.realScalar = realScalar;
  }

  const ecdhCurve = params.get('ec');
  if (ecdhCurve && REAL_CURVE_IDS.includes(ecdhCurve as RealCurveId)) {
    state.ecdhCurve = ecdhCurve as RealCurveId;
    state.ecdhTranscript = generateEcdhDemo(state.ecdhCurve);
  }
}

/** Mirror the current view into the URL (without a navigation) so it can be shared. */
function syncUrl(state: AppState): void {
  const params = new URLSearchParams();
  if (state.selectedPoints.length > 0) {
    params.set('add', state.selectedPoints.map((point) => `${point.x}.${point.y}`).join('_'));
  }
  params.set('k', String(state.smallScalar));
  params.set('mode', state.scalarMode);
  params.set('rc', state.realCurve);
  params.set('rs', state.realScalar);
  params.set('ec', state.ecdhCurve);

  const query = params.toString();
  const url = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
  window.history.replaceState(null, '', url);
}

function badgeLinks(): string {
  return `
    <a class="badge-link" href="https://systemslibrarian.github.io/crypto-lab-x3dh-wire/" target="_blank" rel="noreferrer">crypto-lab-x3dh-wire</a>
    <a class="badge-link" href="https://systemslibrarian.github.io/crypto-lab-ratchet-wire/" target="_blank" rel="noreferrer">crypto-lab-ratchet-wire</a>
    <a class="badge-link" href="https://systemslibrarian.github.io/crypto-lab-iron-letter/" target="_blank" rel="noreferrer">crypto-lab-iron-letter</a>
    <a class="badge-link" href="https://systemslibrarian.github.io/crypto-compare/" target="_blank" rel="noreferrer">crypto-compare · Elliptic Curves</a>
  `;
}

function primitiveChips(): string {
  return `
    <span class="primitive-chip">P-256</span>
    <span class="primitive-chip">Curve25519</span>
    <span class="primitive-chip">secp256k1</span>
    <span class="primitive-chip">brainpoolP256r1</span>
    <span class="primitive-chip">ECDH</span>
  `;
}

/**
 * Plain-language definitions for the vocabulary that shows up in the comparison
 * cards below, so a newcomer never stalls on an undefined term. Kept in a native
 * <details> so it is one control, keyboard-operable, and out of the way for pros.
 */
function glossaryMarkup(): string {
  const terms: Array<[string, string]> = [
    [
      'Curve vs algorithm',
      'A curve supplies the group and its public parameters. ECDH uses that group to agree on key material; ECDSA and Schnorr use it to sign messages. The curve name alone does not tell you which operation or byte format a protocol uses.',
    ],
    [
      'P-256 / secp256r1 vs secp256k1',
      'P-256 and secp256r1 name the same curve. Bitcoin uses the different curve secp256k1. Both have 256-bit prime fields, but their primes, coefficients, base points and subgroup orders differ. The r and k naming conventions describe parameter families, not a ranking of security. See <a href="https://www.secg.org/sec2-v2.pdf">SEC 2 v2.0, §2.1 and §2.4</a>.',
    ],
    [
      'X25519 vs Ed25519',
      '<a href="https://www.rfc-editor.org/rfc/rfc7748.html#section-5">X25519</a> is a Diffie-Hellman function using Curve25519. <a href="https://www.rfc-editor.org/rfc/rfc8032.html#section-5.1">Ed25519</a> is a signature scheme using the related twisted Edwards form. Their public keys are both 32 bytes, but encode different values and are not interchangeable by relabelling.',
    ],
    [
      'Generator / base point (G)',
      'A fixed, publicly agreed point on the curve. A public point Q = k·G is a secret whole-number multiple of G. Both parties in this ECDH demonstration start from the same G.',
    ],
    [
      'Subgroup order (n)',
      'How many distinct points you get by adding G to itself over and over before you cycle back to the start. Private scalars are chosen in [1, n−1]. A large n raises the cost of generic attacks; security also depends on the chosen curve and other assumptions.',
    ],
    [
      'Cofactor (h)',
      'The full curve has h × n points; the cofactor h is the leftover factor outside the prime-order subgroup you actually use. h = 1 for P-256, secp256k1 and brainpoolP256r1; h = 8 for Curve25519. X25519 clamps private scalars, so small-order peer inputs yield an all-zero raw result rather than leaking scalar bits. Protocols may reject that result.',
    ],
    [
      'Weierstrass vs Montgomery',
      'Two equation shapes for the same idea. Short Weierstrass (y² = x³ + ax + b) is the classic form used by P-256, secp256k1 and brainpoolP256r1. Montgomery (By² = x³ + Ax² + x) is an alternate shape — Curve25519 uses it because it enables a very fast, constant-time "ladder".',
    ],
    [
      'u-coordinate',
      'X25519 transmits only the x-value (called u) of a point, not the full (x, y) pair. It is all you need for Diffie-Hellman, so keys and shared secrets are just 32 bytes.',
    ],
    [
      'SafeCurves rating',
      'An independent checklist (safecurves.cr.yp.to) of properties that make a curve hard to implement incorrectly. Curve25519 passes; P-256, secp256k1 and brainpoolP256r1 do not meet every criterion, though they remain widely deployed.',
    ],
  ];
  return `
    <details class="glossary">
      <summary>New to these terms? Open the plain-language glossary</summary>
      <dl class="glossary-list">
        ${terms.map(([term, def]) => `<div><dt>${term}</dt><dd>${def}</dd></div>`).join('')}
      </dl>
    </details>
  `;
}

/**
 * The reason brainpoolP256r1 is in this lab at all.
 *
 * Three of the four curves here were generated pseudo-randomly from a 160-bit seed, and for
 * all of them the curve verifiably falls out of the seed. The question this note asks is the
 * one level up that the verification does not answer: who chose the seed, and can you check
 * THAT? The rows below recompute brainpool's two seeds from pi and e in the browser, so the
 * answer is on screen as arithmetic rather than as a paragraph asking to be believed.
 *
 * Honesty constraint: this is evidence about how curves were chosen. It is not evidence that
 * P-256 is backdoored, and the copy must not imply that it is.
 */
function seedRow(
  label: string,
  source: string,
  derived: string,
  published: string,
  matches: boolean,
): string {
  return `
    <div class="seed-row">
      <dt>${label}</dt>
      <dd>
        <p class="muted">Recomputed here from ${source}:</p>
        <p class="code-block">${derived}</p>
        <p class="muted">Published in RFC 5639 Appendix A:</p>
        <p class="code-block">${published}</p>
        <p class="seed-verdict ${matches ? 'is-pass' : 'is-fail'}">
          ${matches ? '✓ Match — the seed is the constant, not a choice' : '✗ Mismatch — derivation failed'}
        </p>
      </dd>
    </div>
  `;
}

function provenanceMarkup(): string {
  return `
    <details class="glossary provenance-note" id="curve-provenance">
      <summary>Where did this curve come from? Open the seed provenance</summary>
      <p class="muted">
        A curve's coefficients have to come from somewhere. P-256 and brainpoolP256r1 were both
        generated from a published 160-bit <strong>seed</strong>, and for both of them anyone can
        re-run the generation rule and confirm the curve really does fall out of that seed. That
        much is equally checkable either way.
      </p>
      <p class="muted">
        The difference is one level up: <strong>where the seed itself came from</strong>. If you
        could quietly search through seeds until one produced a curve with a weakness only you
        knew about, publishing the seed afterwards would prove nothing. So the question is whether
        the seed was something anyone could have chosen freely.
      </p>
      <dl class="glossary-list seed-list">
        ${seedRow(
          'brainpoolP256r1 — seed for the prime p',
          'the binary expansion of π (Machin’s formula, exact integer arithmetic)',
          primeSeed.derived,
          primeSeed.published,
          primeSeed.matches,
        )}
        ${seedRow(
          'brainpoolP256r1 — seed for the coefficients A, B and G',
          'the binary expansion of e (the exponential series, exact integer arithmetic)',
          curveSeed.derived,
          curveSeed.published,
          curveSeed.matches,
        )}
        <div class="seed-row">
          <dt>NIST P-256 — seed</dt>
          <dd>
            <p class="muted">Recomputed here: lrand48 initialized at 1997-08-16 01:52:34 UTC,
              candidate 1,842 (20 bytes per candidate):</p>
            <p class="code-block" data-testid="p256-derived-seed">${nistSeed.derived}</p>
            <p class="muted">Published in FIPS 186-4 D.1.2.3 and SEC 2 v2.0 §2.4.2:</p>
            <p class="code-block">${nistSeed.published}</p>
            <p class="seed-verdict ${nistSeed.matches ? 'is-pass' : 'is-fail'}">
              ${nistSeed.matches ? '✓ Match — the recovered recipe reproduces the seed' : '✗ Mismatch — reconstruction failed'}
            </p>
          </dd>
        </div>
      </dl>
      <p class="muted">
        <a href="https://www.anthropic.com/research/ecdsa-curve-origins" target="_blank" rel="noreferrer">Anthropic's
        16 October 2026 disclosure</a> supplies the recovered P-256 recipe. This is a reproducible
        <em>provenance</em> result, not a cryptographic break. Why some viable candidates were skipped
        and how P-256's base point was selected remain unexplained. Recovering the seed does not reveal a private key.
        The brainpool rows instead derive their seeds from π and e under RFC 5639.
        The weak historical RNG here generates public parameters, not private keys; do not use it for secrets.
      </p>
      <p class="crosslink-note">
        The same question asked of a different primitive:
        <a href="https://systemslibrarian.github.io/crypto-lab-sleeve-check/" target="_blank" rel="noreferrer">crypto-lab-sleeve-check</a>
        takes GOST's Kuznyechik S-box — published as a bare 256-byte table — and shows it falls out
        of four small constants and field arithmetic.
      </p>
    </details>
  `;
}

function comparisonCards(): string {
  return availableCurves()
    .map(
      (curve) => `
        <article class="comparison-card" data-mini-curve="${curve.id}">
          <div class="comparison-head">
            <div>
              <p class="eyebrow">${curve.standards}</p>
              <h3>${curve.label}</h3>
            </div>
            <a class="status-pill" href="#curve-policy-status">December 2026 status</a>
          </div>
          <svg class="mini-plot" id="mini-${curve.id}" role="img"
               aria-label="Small-field analog plot of ${curve.label}, illustrating its equation family."></svg>
          <dl>
            <div>
              <dt>Equation</dt>
              <dd>${curve.equation}</dd>
            </div>
            <div>
              <dt>Prime / Field</dt>
              <dd>${curve.prime}</dd>
            </div>
            <div>
              <dt>Subgroup order</dt>
              <dd>${curve.subgroupOrder}</dd>
            </div>
            <div>
              <dt>Cofactor</dt>
              <dd>${curve.cofactor}</dd>
            </div>
            <div>
              <dt>Generator</dt>
              <dd>${curve.generator}</dd>
            </div>
            <div>
              <dt>SafeCurves</dt>
              <dd>${curve.safeCurves} This design-criteria checklist is not a current security guarantee or policy verdict.</dd>
            </div>
            <div>
              <dt>Primary uses</dt>
              <dd>${curve.useCases}</dd>
            </div>
            <div>
              <dt>Post-quantum status</dt>
              <dd>Not post-quantum: Shor's algorithm applies on a sufficiently large fault-tolerant quantum computer. Quantum computers exist today. Fault tolerance controls errors. Q-Day would also require enough capacity and speed to compromise real keys on these curves. No public demonstration has reached that point.</dd>
            </div>
          </dl>
        </article>
      `,
    )
    .join('');
}

function curvePolicyStatusMarkup(): string {
  return `
    <section id="curve-policy-status" aria-labelledby="curve-policy-heading">
      <h3 id="curve-policy-heading">Separate curve status facts · 12 December 2026</h3>
      <p>Each column records an <strong>OFFICIAL ACTION</strong> within its own scope. An inventory flag or browser policy is not a published break. The EF explicitly warns about BN254 but does not publish an attack. <strong>NOT NAMED</strong> is not a security guarantee.</p>
      <div class="curve-status-scroll" role="region" aria-label="Curve policy comparison" tabindex="0">
        <table class="curve-status-table">
          <caption>Policy and advisory status for the production curves displayed in this lab</caption>
          <thead><tr><th scope="col">Curve</th><th scope="col">NSA inventory</th><th scope="col">Chrome CA keys</th><th scope="col">EF warning</th></tr></thead>
          <tbody>${availableCurves()
            .map(
              (curve) =>
                `<tr data-status-curve="${curve.id}"><th scope="row">${curve.label}</th><td>Flagged — not P-384 or P-521</td><td>${curve.id === 'p256' ? 'P-256 CA distrust from 2027-03-15 in chains to a Chrome Root Store root' : 'n/a — not the P-256 CA-key rule'}</td><td>NOT NAMED — EF names BN254</td></tr>`,
            )
            .join('')}</tbody>
        </table>
      </div>
      <p class="panel-note">NSA's P-384/P-521 exceptions concern its ECDH/ECDSA inventory wording; none of the displayed production curves is exempt. Chrome's rule checks all CA keys, including intermediates, but does not block a P-256 leaf key or a locally trusted private PKI. The real-number drawings and tiny finite-field teaching curves are not deployed systems and have no production policy status. P-384 remains a follow-up for this lab.</p>
      <p class="panel-note">Sources: <a href="https://media.defense.gov/2026/Dec/01/2004039413/-1/-1/0/CSA_Immediate_Actions_Push_Toward_PQC.PDF">NSA advisory §1</a> · <a href="https://groups.google.com/a/ccadb.org/g/public/c/E4M_IG6VT_o">Chrome Root Program</a> · <a href="https://blog.ethereum.org/2026/12/06/bn254-security-warning">EF warning</a>. The shared <a href="https://github.com/systemslibrarian/crypto-lab/blob/main/docs/curve-status-2026-12.md">Curve status notice</a> records source-access details and the separate REPORTED and NOT NAMED categories.</p>
    </section>
  `;
}

function verificationMarkup(): string {
  return verificationSuite
    .map(
      (result) => `
        <li class="verification-item ${result.passed ? 'is-pass' : 'is-fail'}">
          <div role="status" aria-label="${result.title}: ${result.passed ? 'passed' : 'failed'}">
            <strong>${result.passed ? '✓' : '✗'} ${result.title}</strong>
            <span>${result.detail}</span>
            ${
              result.computed
                ? `<p class="muted point-part-label">${result.computed.label}:</p>
                   <p class="code-block verification-value" id="${result.computed.id}">${result.computed.value}</p>`
                : ''
            }
          </div>
        </li>
      `,
    )
    .join('');
}

function selectedPointLabel(point: Point): string {
  return point === null ? 'O' : formatPoint(point);
}

/** Live, step-by-step arithmetic for adding the two currently selected points. */
function explorerArithmetic(p: FinitePoint, q: FinitePoint): string {
  const { p: prime, a } = SMALL_FIELD_CURVE;
  const slope = chordSlope(SMALL_FIELD_CURVE, p, q);

  if (slope === null) {
    return `
      <p class="muted">P and Q share an x-coordinate with y-values summing to ${prime}, so the line through them is vertical and meets the curve only at O.</p>
      <p class="code-block">P + Q = O (point at infinity)</p>
    `;
  }

  const isDouble = p.x === q.x && p.y === q.y;
  const x3 = mod(slope * slope - p.x - q.x, prime);
  const y3 = mod(slope * (p.x - x3) - p.y, prime);
  const slopeFormula = isDouble
    ? `λ = (3·${p.x}² + ${a}) · (2·${p.y})⁻¹`
    : `λ = (${q.y} − ${p.y}) · (${q.x} − ${p.x})⁻¹`;

  return `
    <p class="code-block">${slopeFormula} = ${slope} (mod ${prime})</p>
    <p class="code-block">x₃ = λ² − ${p.x} − ${q.x} = ${x3} (mod ${prime})</p>
    <p class="code-block">y₃ = λ·(${p.x} − ${x3}) − ${p.y} = ${y3} (mod ${prime})</p>
  `;
}

// Escapes every character that can end an attribute value or open a tag, so a
// value rendered into markup cannot add attributes or elements of its own. `&`
// must come first, or the later replacements' own ampersands get re-escaped.
// `>` and `'` are not what stops the attack at a `value="..."` sink -- `"` is --
// but they are here so this helper is also correct for a single-quoted attribute
// and for a value that reaches a text position.
function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** The same escaping for a text position, where the quotes are harmless but cost nothing. */
function escapeText(value: string): string {
  return escapeAttr(value);
}

/** A monospace value with a one-click copy button. */
function copyable(value: string, label: string): string {
  return `
    <div class="copy-row">
      <p class="code-block">${value}</p>
      <button class="copy-btn" type="button" data-copy="${escapeAttr(value)}" aria-label="Copy ${escapeAttr(label)}">Copy</button>
    </div>
  `;
}

function plotLegend(): string {
  return `
    <ul class="plot-legend" aria-label="Plot legend">
      <li><span class="legend-dot is-generator"></span>Generator G</li>
      <li><span class="legend-dot is-selected"></span>Selected P, Q</li>
      <li><span class="legend-dot is-third"></span>Third intersection −(P+Q)</li>
      <li><span class="legend-dot is-result"></span>Sum P+Q</li>
    </ul>
  `;
}

/** Both sliders trace the upper branch over this interval of positive radicands. */
const REAL_X_MIN = -2.1;
const REAL_X_MAX = 4;

function realPlaneMarkup(state: AppState): string {
  return `
    <div>
      <svg id="real-plane-plot" class="plot" role="group"
           aria-label="Elliptic curve over the real numbers, showing the chord-and-tangent construction of P + Q."></svg>
      <div class="real-plane-controls">
        <label>
          <span>Move P along the curve (x = <span id="real-px-value">${state.realPx.toFixed(1)}</span>)</span>
          <input id="real-px" type="range" min="${REAL_X_MIN}" max="${REAL_X_MAX}" step="0.1" value="${state.realPx}" aria-label="Position of point P along the real curve" />
        </label>
        <label>
          <span>Move Q along the curve (x = <span id="real-qx-value">${state.realQx.toFixed(1)}</span>)</span>
          <input id="real-qx" type="range" min="${REAL_X_MIN}" max="${REAL_X_MAX}" step="0.1" value="${state.realQx}" aria-label="Position of point Q along the real curve" />
        </label>
      </div>
    </div>
    <div class="stacked-cards">
      <article class="result-card">
        <p class="result-kicker">Group law over ℝ</p>
        <p class="muted">This is the same curve family <em>y² = x³ + ax + b</em>, but drawn over the ordinary real numbers so it is a smooth line. Choose two different points to draw their <strong>chord</strong>. Set P and Q to the same point to draw the <strong>tangent</strong> there. The point of tangency counts twice. In either construction, reflect the third intersection across the x-axis to find <strong>P+Q</strong>. When P = Q, the sum is <strong>2P</strong>.</p>
      </article>
      <article class="result-card">
        <p class="result-kicker">Next: same algebra, mod 17</p>
        <p class="muted">Switch to <strong>Finite field 𝔽₁₇</strong> above. Nothing about the rule changes — you still draw the line through P and Q and reflect the third hit — but every coordinate is now reduced modulo a prime. The smooth curve becomes a scatter of dots, and the straight line <em>wraps</em> around the grid, re-entering the opposite edge. It still passes through all three points; it just looks broken until you follow it across the wrap.</p>
      </article>
    </div>
  `;
}

// The old text said 2^256 additions is "more than the number of atoms in the observable
// universe". 2^256 = 1.16 × 10^77; the atom count is usually put at 10^80, and even the low
// end of the published range is 10^78. The comparison was wrong by roughly a thousandfold,
// in the direction that flatters the number — and the test covering this note checked only
// that it was consistent with ITSELF, so an external fact was never in scope.
const ECDLP_SCALE_NOTE = `<p class="muted">On P-256 the same brute force needs about 2<sup>256</sup> ≈ 10<sup>77</sup> additions — within a few orders of magnitude of the number of atoms in the observable universe (usually put near 10<sup>80</sup>). Pollard's rho uses about √n ≈ 2<sup>128</sup> group operations. That is roughly 128 bits against generic attacks, which do not use the arithmetic inside the coordinates.</p>
<p class="muted"><strong>Research note.</strong> <a href="https://opencryptology.org/2026/3020">Liu, Zhang and Ren, ePrint 2026/3020</a> (23 November 2026, preprint) report a conditional classical algorithm with subexponential asymptotic running time for prime-order elliptic curves over prime fields. The result depends on an earlier Boolean tensor contraction construction. <strong>That bound has since been corrected.</strong> <a href="https://eprint.iacr.org/2026/3145">Saroha, ePrint 2026/3145</a> reports that at the stated parameters the algorithm is slower than exhaustive search below 2^2^2^524279, and supplies a parameter fix. Read 2026/3020 as superseded on its own numbers, not as a standing subexponential result.</p><p class="muted">In December 2026 Kaiyi Zhang (Tsinghua) posted <a href="https://hexagonmath.org/2612.02490v1">Hexagon 2612.02490v1</a>, claiming L_q[1/2, √12] for the elliptic-curve discrete logarithm problem. Two things about it are worth separating. What is machine-checked in Lean 4 is only that SOME constant c exists with L_q[1/2, c]; the paper states that the explicit √12 has no end-to-end formal verification. And the author’s own estimate at 256 bits is about 2¹⁵¹ operations against Pollard rho at 2¹²⁸, so it does not beat the generic attack at deployed sizes. The preprint states that it is primarily AI-generated, that no part had been both checked and understood by a human at that version, and it is not peer reviewed. No curve on this page changes status because of it. The lab shows the toy search and the generic comparison.</p>`;

/**
 * Report the search's OWN answer, then re-derive k·G and compare it to the
 * published Q. The page knows the secret, but nothing here is read from it:
 * if the group law were wrong, the walk would miss and this card would say so
 * instead of printing a number it already had.
 */
function ecdlpSolvedMarkup(state: AppState): string {
  const recovered = state.ecdlpRecovered;
  if (recovered === null) {
    return `
      <p>No k found: the walk covered all ${state.ecdlpSteps} multiples of G without hitting Q.</p>
      <p class="muted">On this curve every point in ⟨G⟩ has a discrete log, so an exhausted search means Q is not in the subgroup — or the arithmetic is broken.</p>
    `;
  }

  const check = scalarMultiply(SMALL_FIELD_CURVE, recovered, explorerGenerator);
  const verified = pointsEqual(check, state.ecdlpTarget);
  return `
    <p>Solved: <strong>k = ${recovered}</strong> after ${state.ecdlpSteps} point additions.</p>
    <p class="muted">Check, recomputed from the recovered scalar: ${recovered} · G = ${selectedPointLabel(check)} ${
      verified
        ? `= Q ✓`
        : `≠ Q = ${selectedPointLabel(state.ecdlpTarget)} ✗ — the search returned a scalar that does not reproduce the challenge point.`
    }</p>
  `;
}

function ecdlpPanelMarkup(state: AppState): string {
  const maxScalar = explorerGeneratorOrder - 1;
  return `
    <div class="panel-grid split-grid explorer-grid">
      <div>
        <svg id="ecdlp-plot" class="plot" role="group"
             aria-label="Elliptic curve point grid showing the multiples of the generator that the discrete-log search walks through."></svg>
      </div>
      <div class="stacked-cards">
        <article class="result-card">
          <p class="result-kicker">Public challenge</p>
          <p>A secret scalar <strong>k</strong> was chosen at random in [1, ${maxScalar}]. Only its public point is shown:</p>
          <p class="point-result">Q = k · G = ${selectedPointLabel(state.ecdlpTarget)}</p>
          <p class="muted">Recovering k from Q is the elliptic-curve discrete logarithm problem (ECDLP).</p>
        </article>
        <article class="result-card" id="ecdlp-status" aria-live="polite">
          <p class="result-kicker">Brute-force search</p>
          ${
            state.ecdlpSolved
              ? ecdlpSolvedMarkup(state)
              : '<p>Press “Solve” to walk G, 2·G, 3·G, … until the public point appears.</p>'
          }
          ${ECDLP_SCALE_NOTE}
        </article>
        <div class="button-row">
          <button class="primary-button" type="button" id="ecdlp-solve">Solve by brute force</button>
          <button class="ghost-button" type="button" id="ecdlp-new">New secret</button>
        </div>
      </div>
    </div>
  `;
}

/**
 * Turn the raw 130-char (uncompressed) or 64-char (X25519) hex into a labelled,
 * segmented view so a newcomer sees it is an (x, y) point, not an opaque blob.
 * Uncompressed short-Weierstrass points are '04' ++ x(64 hex) ++ y(64 hex).
 */
function realPointBreakdown(curveId: RealCurveId, hex: string): string {
  if (curveId !== 'curve25519' && hex.startsWith('04') && hex.length === 130) {
    const x = hex.slice(2, 66);
    const y = hex.slice(66);
    return `
      <p class="muted point-part-label">Public point (x, y) — the ‘04’ prefix marks it uncompressed:</p>
      <p class="point-part"><span class="point-part-tag">x</span> ${x}</p>
      <p class="point-part"><span class="point-part-tag">y</span> ${y}</p>
      ${copyable(hex, 'full public point')}
    `;
  }
  // X25519 sends only the 32-byte u-coordinate.
  return `
    <p class="muted point-part-label">Public value — for X25519 this is the 32-byte u-coordinate:</p>
    ${copyable(hex, 'public value')}
  `;
}

/** A collapsed bridge from the legible toy trace beside it to the real result. */
function toyToRealNote(smallScalar: number): string {
  return `
    <details class="toy-real-note">
      <summary>What changed from the toy curve?</summary>
      <p class="muted">The toy trace uses double-and-add on ${smallScalar.toString(2).length} scalar bits. X25519 uses a Montgomery ladder; noble short-Weierstrass curves use optimized windowed multiplication. These compute related group operations with different algorithms and output encodings. The public parameter size below is not a measured operation count. Algorithmic regularity does not prove constant-time behavior in JavaScript BigInt, JIT or GC.</p>
    </details>
  `;
}

function scalarPanelMarkup(state: AppState): string {
  const smallResult = scalarMultiply(
    SMALL_FIELD_CURVE,
    state.smallScalar,
    SMALL_FIELD_CURVE.generator,
  );
  const smallSteps = explainScalarMultiply(
    SMALL_FIELD_CURVE,
    state.smallScalar,
    SMALL_FIELD_CURVE.generator,
  );
  let realResultMarkup: string;

  try {
    const result = multiplyGenerator(state.realCurve, state.realScalar);
    realResultMarkup = `
      <div class="result-card">
        <p class="result-kicker">Real curve result</p>
        ${realPointBreakdown(state.realCurve, result.resultHex)}
        <p class="muted">Scalar: ${normalizeScalarLabel(state.realCurve, state.realScalar)}</p>
        <p class="muted" id="real-scalar-steps">Scalar bit length: ${result.scalarBits}. Public parameter size: ${result.parameterBits} bits. Algorithm: ${result.algorithm}. ${result.explanation}</p>
        ${toyToRealNote(state.smallScalar)}
      </div>
    `;
  } catch (error) {
    realResultMarkup = `
      <div class="result-card is-error">
        <p class="result-kicker">Real curve result</p>
        <p>${escapeText((error as Error).message)}</p>
      </div>
    `;
  }

  return `
    <div class="panel-grid split-grid">
      <div>
        <div class="mode-toggle">
          <button class="segment ${state.scalarMode === 'small' ? 'is-active' : ''}" data-scalar-mode="small" aria-pressed="${state.scalarMode === 'small'}">Small field</button>
          <button class="segment ${state.scalarMode === 'real' ? 'is-active' : ''}" data-scalar-mode="real" aria-pressed="${state.scalarMode === 'real'}">Real curve</button>
        </div>

        <div class="mode-body ${state.scalarMode === 'small' ? 'is-active' : ''}" id="small-scalar-mode">
          <label>
            <span>Small-field scalar k (1-20)</span>
            <input id="small-scalar-input" type="number" min="1" max="20" value="${state.smallScalar}" />
          </label>
          <div class="result-card">
            <p class="result-kicker">${state.smallScalar} · G</p>
            <p class="point-result">${selectedPointLabel(smallResult)}</p>
            <p class="muted">Generator order on the demo curve: ${explorerGeneratorOrder}. Larger scalars wrap modulo the subgroup order.</p>
          </div>
        </div>

        <div class="mode-body ${state.scalarMode === 'real' ? 'is-active' : ''}" id="real-scalar-mode">
          <label>
            <span>Curve</span>
            <select id="real-curve-select">
              ${availableCurves()
                .map(
                  (curve) =>
                    `<option value="${curve.id}" ${curve.id === state.realCurve ? 'selected' : ''}>${curve.label}</option>`,
                )
                .join('')}
            </select>
          </label>
          <label>
            <span>Scalar</span>
            <input id="real-scalar-input" value="${escapeAttr(state.realScalar)}" spellcheck="false" />
          </label>
          <p class="muted">Use decimal for P-256, secp256k1 and brainpoolP256r1, or 32-byte hex for Curve25519/X25519.</p>
          ${realResultMarkup}
        </div>
      </div>

      <div>
        <h3 class="subheading">Double-and-add trace</h3>
        <ol class="step-list">
          ${smallSteps
            .map(
              (step, index) => `
                <li>
                  <span class="step-index">${index + 1}</span>
                  <div>
                    <strong>${step.type === 'double' ? 'Double' : 'Add'}</strong>
                    <p>${step.description}</p>
                    <p class="muted">Before: ${selectedPointLabel(step.accumulatorBefore)} | After: ${selectedPointLabel(step.accumulatorAfter)}</p>
                  </div>
                </li>
              `,
            )
            .join('')}
        </ol>
      </div>
    </div>
  `;
}

/**
 * The whole magic of ECDH shown on the toy curve: Alice's a·B and Bob's b·A are
 * literally the same point-addition operation done in two orders, so they land on
 * one shared dot. All arithmetic is exact finite-field math on the demo curve —
 * this is a true miniature of the real exchange, not a mock-up. Colour codes each
 * factor to its owner so a·(bG) = b·(aG) = (ab)G reads at a glance.
 */
function toyEcdhMarkup(state: AppState): string {
  const g = SMALL_FIELD_CURVE.generator as FinitePoint;
  const a = state.toyAlice;
  const b = state.toyBob;
  const A = scalarMultiply(SMALL_FIELD_CURVE, a, g) as FinitePoint;
  const B = scalarMultiply(SMALL_FIELD_CURVE, b, g) as FinitePoint;
  const aB = scalarMultiply(SMALL_FIELD_CURVE, a, B);
  const bA = scalarMultiply(SMALL_FIELD_CURVE, b, A);
  const shared = aB; // equal to bA by commutativity
  const match = pointsEqual(aB, bA);

  return `
    <div class="panel-grid split-grid explorer-grid toy-ecdh">
      <div>
        <svg id="toy-ecdh-plot" class="plot" role="group"
             aria-label="Toy ECDH point grid plotting the generator, Alice's and Bob's public points, and the shared secret."></svg>
        <ul class="plot-legend" aria-label="Toy ECDH legend">
          <li><span class="legend-dot is-generator"></span>Generator G</li>
          <li><span class="legend-dot legend-alice"></span>Alice public A = a·G</li>
          <li><span class="legend-dot legend-bob"></span>Bob public B = b·G</li>
          <li><span class="legend-dot is-result"></span>Shared secret a·B = b·A</li>
        </ul>
      </div>
      <div class="stacked-cards">
        <article class="result-card">
          <p class="result-kicker">Why they match</p>
          <p class="toy-ecdh-eq">
            <span class="factor-alice">a</span>·(<span class="factor-bob">b</span>·G)
            = <span class="factor-bob">b</span>·(<span class="factor-alice">a</span>·G)
            = (<span class="factor-alice">a</span><span class="factor-bob">b</span>)·G
          </p>
          <p class="muted">Point addition is associative, so a·(b·G) and b·(a·G) are both (ab)·G — and ab = ba because <em>integer</em> multiplication commutes. That is why Alice multiplying Bob's public point by her secret lands on the exact same point as Bob multiplying Alice's public point by his. Neither ever sent their secret.</p>
        </article>
        <article class="result-card">
          <p class="result-kicker"><span class="factor-alice">Alice</span> (secret a = ${a})</p>
          <p class="muted">A = a·G = ${selectedPointLabel(A)} &nbsp;→&nbsp; a·B = ${selectedPointLabel(aB)}</p>
          <p class="result-kicker"><span class="factor-bob">Bob</span> (secret b = ${b})</p>
          <p class="muted">B = b·G = ${selectedPointLabel(B)} &nbsp;→&nbsp; b·A = ${selectedPointLabel(bA)}</p>
          <p class="point-result" aria-live="polite">${
            match ? `✓ Both reach ${selectedPointLabel(shared)}` : '✗ mismatch'
          }</p>
          <button class="ghost-button" type="button" id="toy-ecdh-shuffle" aria-label="New secrets: pick new random toy secrets for Alice and Bob">New secrets</button>
        </article>
      </div>
    </div>
  `;
}

/**
 * Say where Z came from, because it differs by curve and the difference is the point.
 *
 * The card used to print the 65-byte uncompressed point `04||x||y` under the label "Shared
 * secret" for P-256 and secp256k1 — and then tell the reader "this raw value is run through
 * a KDF". Both cited specs say otherwise: SP 800-56A §5.7.1.2 and RFC 5903 §9 define Z as
 * the x-coordinate alone, 32 bytes, with no `04` prefix and no y. X25519's 32-byte output
 * (RFC 7748 §6.1) was already correct, so one selector produced two different meanings for
 * one label. Z is now the coordinate on all four curves and the encoded point is shown as
 * what it is.
 */
function sharedSecretProvenance(transcript: EcdhTranscript): string {
  if (transcript.curve === 'curve25519') {
    return 'X25519 outputs the 32-byte u-coordinate directly — there is no y to discard (RFC 7748 §6.1).';
  }
  return `Both parties landed on the same point a·B = b·A; Z is its x-coordinate alone — 32 bytes, without the <code>04</code> prefix or the y-coordinate (SP 800-56A §5.7.1.2, RFC 5903 §9). The full shared point was <span class="shared-point-hex" id="ecdh-shared-point">${transcript.aliceSharedPoint}</span>.`;
}

function ecdhPanelMarkup(state: AppState): string {
  const transcript = state.ecdhTranscript;
  const keysMatch = transcript.aliceShared === transcript.bobShared;

  return `
    <div class="panel-grid split-grid">
      <div>
        <label>
          <span>User-selected curve</span>
          <select id="ecdh-curve-select">
            ${availableCurves()
              .map(
                (curve) =>
                  `<option value="${curve.id}" ${curve.id === state.ecdhCurve ? 'selected' : ''}>${curve.label}</option>`,
              )
              .join('')}
          </select>
        </label>
        <button class="primary-button" id="ecdh-generate" aria-label="Generate fresh keypairs: ECDH, for Alice and Bob">Generate fresh keypairs</button>
        <p class="panel-note">Alice computes a · B, Bob computes b · A, and both land on the same shared point or u-coordinate.</p>
        <div class="result-card ${keysMatch ? '' : 'is-error'}" aria-live="polite" id="ecdh-shared-card">
          <p class="result-kicker">Raw ECDH output Z — not yet a symmetric key</p>
          ${copyable(transcript.aliceShared, 'raw ECDH output Z')}
          <p class="muted">Match: ${keysMatch ? '✓ Yes — both parties derived the same secret' : '✗ No'}</p>
          <p class="muted" id="ecdh-z-note">${sharedSecretProvenance(transcript)}</p>
          <p class="muted">In production Z is run through a KDF (HKDF) before use as a symmetric key. It is never used directly.</p>
        </div>
      </div>
      <div class="ecdh-columns">
        <p class="panel-note teaching-view-note" id="ecdh-teaching-note"><strong>Teaching view:</strong> the private scalars below are deliberately revealed so you can follow the arithmetic. A real implementation never displays, logs or transmits them.</p>
        <article class="actor-card">
          <h3>Alice</h3>
          <p><strong>Private scalar</strong></p>
          ${copyable(transcript.alicePrivate, "Alice's private scalar")}
          <p><strong>Public point / u-coordinate</strong></p>
          ${copyable(transcript.alicePublic, "Alice's public point")}
          <p><strong>a · B → Z</strong></p>
          ${copyable(transcript.aliceShared, "Alice's shared value")}
        </article>
        <article class="actor-card">
          <h3>Bob</h3>
          <p><strong>Private scalar</strong></p>
          ${copyable(transcript.bobPrivate, "Bob's private scalar")}
          <p><strong>Public point / u-coordinate</strong></p>
          ${copyable(transcript.bobPublic, "Bob's public point")}
          <p><strong>b · A → Z</strong></p>
          ${copyable(transcript.bobShared, "Bob's shared value")}
        </article>
      </div>
    </div>
    ${
      transcript.curve === 'curve25519'
        ? `<details class="result-card" id="ecdh-low-order-note">
            <summary>What if a peer sends a low-order X25519 value?</summary>
            <p class="muted">With a clamped scalar, the raw X25519 result for a small-order input is all zero, independent of private-scalar bits. The @noble/curves helper used by this demo rejects that result. A protocol cannot assume both parties contributed to a key just because an X25519 call completed; it may check and reject all zero, and bind both public keys into its KDF where identity binding matters. This panel generates valid public keys itself and does not accept arbitrary peer inputs. See <a href="https://www.rfc-editor.org/rfc/rfc7748.html#section-6.1" target="_blank" rel="noopener noreferrer">RFC 7748 §§6.1 and 7</a>.</p>
          </details>`
        : ''
    }
  `;
}

function buildAppMarkup(state: AppState): string {
  const selectionSummary = state.selectedPoints.length
    ? state.selectedPoints
        .map((point, index) => `P${index + 1} = ${formatPoint(point)}`)
        .join(' · ')
    : 'Click two visible points to add them.';

  const additionSummary =
    state.selectedPoints.length === 2
      ? `${formatPoint(state.selectedPoints[0])} + ${formatPoint(state.selectedPoints[1])} = ${selectedPointLabel(state.additionResult)}`
      : 'Select two points to see the sum in the elliptic-curve group.';

  return `
    <div class="app-shell">
      <header class="cl-hero">
        <div class="cl-hero-main">
          <h1 class="cl-hero-title">Curve Lens</h1>
          <p class="cl-hero-sub">Elliptic curves · group law · ECDH</p>
          <p class="cl-hero-desc">Explore the finite-field group law by adding points and running scalar multiplication on a toy curve, then agree on a shared secret with ECDH across real P-256, Curve25519, secp256k1, and brainpoolP256r1.</p>
          <div class="primitive-row" aria-label="Primitives used">${primitiveChips()}</div>
        </div>
        <aside class="cl-hero-why" aria-label="Why it matters">
          <span class="cl-hero-why-label">WHY IT MATTERS</span>
          <p class="cl-hero-why-text">Elliptic curves appear in web connections, messaging, and transaction signatures. These protocols rely on assumptions about the chosen curve and parameters. Follow the arithmetic here, and read the dated policy and advisory facts separately.</p>
        </aside>
        <button
          id="theme-toggle"
          class="theme-toggle-btn"
          aria-label="${state.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}"
        >${state.theme === 'dark' ? '🌙' : '☀️'}</button>
      </header>

      <main id="main-content">

      <aside id="curve-status-2026-12" class="curve-status-notice" aria-labelledby="curve-status-heading" ${curveStatusDismissed ? 'hidden' : ''}>
        <button type="button" class="ghost-button" id="dismiss-curve-status">Dismiss curve status notice</button>
        ${curveStatusNoticeMarkup}
      </aside>

      <nav class="badge-row" aria-label="Related demos">
        ${badgeLinks()}
      </nav>

      <section class="panel" aria-labelledby="panel1-heading">
        <div class="panel-header">
          <div>
            <p class="eyebrow">Panel 1</p>
            <h2 id="panel1-heading">Curve Explorer</h2>
          </div>
          <p class="panel-note">Start with geometry over real numbers, then switch to a distinct finite-field group. The addition formulas have analogous shapes; production curves use large finite fields rather than real coordinates.</p>
        </div>
        <div class="field-toggle" role="group" aria-label="Choose where the group law is drawn">
          <button class="segment ${state.fieldView === 'reals' ? 'is-active' : ''}" data-field-view="reals" aria-pressed="${state.fieldView === 'reals'}">Reals first (ℝ)</button>
          <button class="segment ${state.fieldView === 'field' ? 'is-active' : ''}" data-field-view="field" aria-pressed="${state.fieldView === 'field'}">Finite field 𝔽₁₇</button>
        </div>
        <div class="field-view ${state.fieldView === 'reals' ? 'is-active' : ''}" id="reals-view">
          <div class="panel-grid split-grid explorer-grid">
            ${realPlaneMarkup(state)}
          </div>
        </div>
        <div class="field-view ${state.fieldView === 'field' ? 'is-active' : ''}" id="field-view">
        <div class="panel-grid split-grid explorer-grid">
          <div>
            <!-- role="group", not role="img": the points inside are focusable
                 buttons with their own labels and must stay reachable. -->
            <svg id="curve-explorer-plot" class="plot" role="group"
                 aria-label="Interactive elliptic curve point grid over the field of 17. Use arrow keys to move between points and Enter to select."></svg>
            ${plotLegend()}
            <p class="muted plot-hint">Tip: press Tab to focus the grid, use the arrow keys to move between points, and Enter to select. The dashed line is <em>y ≡ λx + c</em> (mod 17) — the same straight line as over ℝ, wrapped around the grid so it still passes through P, Q, and −(P+Q).</p>
          </div>
          <div class="stacked-cards">
            <article class="result-card">
              <p class="result-kicker">Equation</p>
              <p class="point-result">${SMALL_FIELD_CURVE.subtitle}</p>
              <p class="muted">Group order: ${explorerGroupOrder}. Generator G = ${selectedPointLabel(SMALL_FIELD_CURVE.generator)} has order ${explorerGeneratorOrder}.</p>
            </article>
            <article class="result-card">
              <p class="result-kicker">The group law</p>
              <p class="muted">To add P + Q, draw the line through them; it meets the curve at a third point −(P+Q). Reflect that across the horizontal mid-line (y → p−y) to get the sum. Over a finite field the line wraps modulo p, so it leaves one edge of the grid and re-enters the opposite edge — the dashed segments are still one straight line, and they pass through P, Q, and −(P+Q) exactly.</p>
            </article>
            <article class="result-card">
              <p class="result-kicker">Selections</p>
              <p>${selectionSummary}</p>
              <p class="muted">${additionSummary}</p>
              <button class="ghost-button share-btn" type="button" id="share-link" aria-label="Copy shareable link: to this view">Copy shareable link</button>
            </article>
            <article class="result-card">
              <p class="result-kicker">Result</p>
              <p class="point-result" aria-live="polite">${selectedPointLabel(state.additionResult)}</p>
              ${
                state.selectedPoints.length === 2
                  ? explorerArithmetic(state.selectedPoints[0], state.selectedPoints[1])
                  : '<p class="muted">The highlighted dot is the exact sum in the finite field, not a floating-point approximation.</p>'
              }
            </article>
          </div>
        </div>
        </div>
      </section>

      <section class="panel" aria-labelledby="panel2-heading">
        <div class="panel-header">
          <div>
            <p class="eyebrow">Panel 2</p>
            <h2 id="panel2-heading">Scalar Multiplication</h2>
          </div>
          <p class="panel-note">The hard problem is reversing k · G back to k when the field size and scalar space are huge.</p>
        </div>
        ${scalarPanelMarkup(state)}
        <ul class="verification-list" aria-label="Curve parameter verification results">
          ${verificationMarkup()}
        </ul>
      </section>

      <section class="panel" aria-labelledby="panel3-heading">
        <div class="panel-header">
          <div>
            <p class="eyebrow">Panel 3</p>
            <h2 id="panel3-heading">Break the Discrete Log</h2>
          </div>
          <p class="panel-note">Scalar multiplication is easy; reversing it is not. Here you can actually brute-force k on the toy curve — then see why that brute force is hopeless at production scale.</p>
        </div>
        ${ecdlpPanelMarkup(state)}
      </section>

      <section class="panel" aria-labelledby="panel4-heading">
        <div class="panel-header">
          <div>
            <p class="eyebrow">Panel 4</p>
            <h2 id="panel4-heading">Curve Comparison</h2>
          </div>
          <p class="panel-note">These classical curves do not provide post-quantum protection. Quantum risk is separate from the policy and advisory facts below. The mini-plots are small-field analogs that preserve equation family, not production-field coordinates.</p>
        </div>
        <p><strong>Read the names separately:</strong> P-256 (secp256r1) and secp256k1 are different curves; ECDH, ECDSA and Schnorr are different uses of a curve. Bitcoin uses secp256k1 for both ECDSA and <a href="https://bips.dev/340/">BIP 340 Schnorr signatures</a>. A 256-bit field size is not 256 bits of security: <a href="https://www.secg.org/sec2-v2.pdf">SEC 2 Table 1</a> assigns both curves an approximate 128-bit classical strength. That comparison assumes the relevant mathematical problems remain hard.</p>
        ${glossaryMarkup()}
        ${provenanceMarkup()}
        ${curvePolicyStatusMarkup()}
        <div class="comparison-grid">
          ${comparisonCards()}
        </div>
      </section>

      <section class="panel" aria-labelledby="panel5-heading">
        <div class="panel-header">
          <div>
            <p class="eyebrow">Panel 5</p>
            <h2 id="panel5-heading">ECDH Live Demo</h2>
          </div>
          <p class="panel-note">This shared-value calculation underlies classical X25519 and P-256 key agreement. Hybrid protocols also combine it with a post-quantum KEM.</p>
        </div>
        <h3 class="subheading">See it on the toy curve first</h3>
        <p class="panel-note">Before the hex, watch the whole trick on the small curve: Alice and Bob start from the public generator G, each multiply it by a private secret, swap the results, then multiply again — and land on the identical dot.</p>
        ${toyEcdhMarkup(state)}
        <h3 class="subheading">Now on a real curve</h3>
        ${ecdhPanelMarkup(state)}
        <p class="crosslink-note">See also <a href="https://systemslibrarian.github.io/crypto-lab-ratchet-wire/" target="_blank" rel="noreferrer">crypto-lab-ratchet-wire</a> and <a href="https://systemslibrarian.github.io/crypto-lab-x3dh-wire/" target="_blank" rel="noreferrer">crypto-lab-x3dh-wire</a>.</p>
      </section>

      <section class="curve-further-reading" aria-labelledby="curve-further-reading-heading">
        <h2 id="curve-further-reading-heading">Further reading</h2>
        <ul>
          <li><a href="https://www.secg.org/sec2-v2.pdf">SEC 2 v2.0</a> — primary definitions of secp256k1 and secp256r1, including their distinct domain parameters and classical strength estimates.</li>
          <li><a href="https://www.rfc-editor.org/rfc/rfc7748.html">RFC 7748</a> and <a href="https://www.rfc-editor.org/rfc/rfc8032.html">RFC 8032</a> — X25519 key agreement and Ed25519 signatures, with their own encodings.</li>
          <li><a href="https://ceoeconomy.com/article/elliptic-curve-cryptography-explained-ecdsa-bitcoin-quantum">CEO Economy: Elliptic curve cryptography explained</a> (10 December 2026) — secondary overview of the arithmetic, applications and recent reporting; the dated primary sources below establish the scope of official actions.</li>
          <li><a href="https://ashutoshkumars1ngh.medium.com/explaining-secp256k1-vs-p-256-secp256r1-7de00ce834a9">Ashutoshkumarsingh: Explaining secp256k1 vs P-256</a> (25 January 2026) — secondary comparison. Its deployment recommendations predate the December policy changes; use the primary specifications and dated notices for those decisions.</li>
          <li><a href="https://github.com/systemslibrarian/crypto-lab/blob/main/docs/curve-status-2026-12.md">Curve status · Dec 2026 — shared text and primary sources</a>. OFFICIAL ACTION, REPORTED, and NOT NAMED remain distinct; source-access details are recorded in the shared text.</li>
          <li><a href="https://groups.google.com/a/ccadb.org/g/public/c/E4M_IG6VT_o">Chrome Root Program: P-256 CA keys</a> — scope, timing, and the distinction between CA and leaf keys.</li>
          <li><a href="https://blog.ethereum.org/2026/12/06/bn254-security-warning">Ethereum Foundation: BN254 warning</a> — a separate advisory, not a finding about the curves demonstrated here.</li>
        </ul>
      </section>

      </main>

      <footer class="footer" role="contentinfo">
        <p class="related-demos">Related demos: <a href="https://systemslibrarian.github.io/crypto-lab-key-exchange/">key-exchange</a> · <a href="https://systemslibrarian.github.io/crypto-lab-curve448/">curve448</a> · <a href="https://systemslibrarian.github.io/crypto-lab-x3dh-wire/">x3dh-wire</a> · <a href="https://systemslibrarian.github.io/crypto-lab-ratchet-wire/">ratchet-wire</a> · <a href="https://systemslibrarian.github.io/crypto-lab-hybrid-wire/">hybrid-wire</a></p>
        <p>So whether you eat or drink or whatever you do, do it all for the glory of God. — 1 Corinthians 10:31</p>
      </footer>
    </div>
  `;
}

/** Redraw only the discrete-log plot and status card (used during the animated walk). */
function updateEcdlpView(root: HTMLElement, state: AppState): void {
  const walk = multiplesOfPoint(SMALL_FIELD_CURVE, explorerGenerator, state.ecdlpRevealed);
  const active = walk.length ? walk[walk.length - 1] : null;
  const trail = walk.slice(0, -1);

  const plot = root.querySelector<SVGSVGElement>('#ecdlp-plot');
  if (plot) {
    renderCurvePlot(plot, SMALL_FIELD_CURVE, {
      points: explorerPoints,
      generator: explorerGenerator,
      selected: [],
      result: state.ecdlpTarget,
      trail,
      active,
    });
  }

  const status = root.querySelector<HTMLElement>('#ecdlp-status');
  if (status) {
    if (state.ecdlpSolved) {
      status.innerHTML = `
        <p class="result-kicker">Brute-force search</p>
        ${ecdlpSolvedMarkup(state)}
        ${ECDLP_SCALE_NOTE}
      `;
    } else if (state.ecdlpRevealed > 0 && active) {
      status.innerHTML = `
        <p class="result-kicker">Brute-force search</p>
        <p>Trying <strong>k = ${state.ecdlpRevealed}</strong>: ${state.ecdlpRevealed} · G = ${selectedPointLabel(active)}</p>
        <p class="muted">Walking the subgroup one addition at a time…</p>
      `;
    }
  }
}

/** Animate the brute-force discrete-log search; jumps straight to the answer if reduced motion is set. */
function startEcdlpSolve(root: HTMLElement, state: AppState): void {
  if (ecdlpTimer !== null) {
    clearInterval(ecdlpTimer);
    ecdlpTimer = null;
  }

  const { k, steps } = solveDiscreteLog(SMALL_FIELD_CURVE, explorerGenerator, state.ecdlpTarget);
  state.ecdlpRecovered = k;
  state.ecdlpSteps = steps;

  if (prefersReducedMotion()) {
    state.ecdlpRevealed = steps;
    state.ecdlpSolved = true;
    updateEcdlpView(root, state);
    return;
  }

  state.ecdlpRevealed = 0;
  state.ecdlpSolved = false;
  ecdlpTimer = setInterval(() => {
    state.ecdlpRevealed += 1;
    if (state.ecdlpRevealed >= steps) {
      state.ecdlpRevealed = steps;
      state.ecdlpSolved = true;
      updateEcdlpView(root, state);
      if (ecdlpTimer !== null) {
        clearInterval(ecdlpTimer);
        ecdlpTimer = null;
      }
      return;
    }
    updateEcdlpView(root, state);
  }, 280);
}

/**
 * Capture the focused form field (by id) and its caret so a full re-render does
 * not interrupt typing — render() replaces innerHTML, which would otherwise drop
 * focus and reset the cursor after every keystroke.
 */
function captureFocus(): { id: string; start: number | null; end: number | null } | null {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !active.id) {
    return null;
  }
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    let start: number | null;
    let end: number | null;
    try {
      // Some input types (e.g. number) throw when reading selection; ignore those.
      start = active.selectionStart;
      end = active.selectionEnd;
    } catch {
      start = null;
      end = null;
    }
    return { id: active.id, start, end };
  }
  return { id: active.id, start: null, end: null };
}

function restoreFocus(
  root: HTMLElement,
  saved: { id: string; start: number | null; end: number | null } | null,
): void {
  if (!saved) {
    return;
  }
  const el = root.ownerDocument.getElementById(saved.id);
  if (!el) {
    return;
  }
  el.focus();
  if (
    saved.start !== null &&
    (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
  ) {
    try {
      el.setSelectionRange(saved.start, saved.end);
    } catch {
      // Selection is not supported on this element type; focus alone is enough.
    }
  }
}

function render(root: HTMLElement, state: AppState): void {
  const savedFocus = captureFocus();
  // Adopt the document's theme *before* building markup, so the toggle's own
  // label/glyph is rendered for the theme the page is actually in.
  syncThemeFromDocument(state);
  root.innerHTML = buildAppMarkup(state);
  placeDlogChallenge(root);

  root.querySelector<HTMLButtonElement>('#dismiss-curve-status')?.addEventListener('click', () => {
    curveStatusDismissed = true;
    root.querySelector<HTMLElement>('#curve-status-2026-12')!.hidden = true;
    const nextHeading = root.querySelector<HTMLElement>('#panel1-heading');
    if (nextHeading) {
      nextHeading.tabIndex = -1;
      nextHeading.focus();
    }
  });

  const explorerPlot = root.querySelector<SVGSVGElement>('#curve-explorer-plot');
  if (explorerPlot) {
    renderCurvePlot(explorerPlot, SMALL_FIELD_CURVE, {
      points: explorerPoints,
      generator: SMALL_FIELD_CURVE.generator,
      selected: state.selectedPoints,
      result: state.additionResult,
      geometry: true,
      focusKey: state.focusPoint,
      onSelect: (point, viaKeyboard) => {
        if (state.selectedPoints.length === 2) {
          state.selectedPoints = [point];
          state.additionResult = null;
        } else {
          state.selectedPoints = [...state.selectedPoints, point];
          if (state.selectedPoints.length === 2) {
            state.additionResult = addPoints(
              SMALL_FIELD_CURVE,
              state.selectedPoints[0],
              state.selectedPoints[1],
            );
          }
        }

        state.focusPoint = viaKeyboard ? point : null;
        render(root, state);
      },
    });
  }

  // focusPoint is consumed once per render so unrelated re-renders don't steal focus.
  state.focusPoint = null;

  const realPlanePlot = root.querySelector<SVGSVGElement>('#real-plane-plot');
  if (realPlanePlot) {
    const draw = () => renderRealPlane(realPlanePlot, { px: state.realPx, qx: state.realQx });
    draw();
    for (const [id, key] of [
      ['real-px', 'realPx'],
      ['real-qx', 'realQx'],
    ] as const) {
      const slider = root.querySelector<HTMLInputElement>(`#${id}`);
      const label = root.querySelector<HTMLElement>(`#${id}-value`);
      if (!slider || !label) continue;
      slider.addEventListener('input', () => {
        state[key] = slider.valueAsNumber;
        label.textContent = slider.valueAsNumber.toFixed(1);
        draw();
      });
    }
  }

  root.querySelectorAll<HTMLButtonElement>('[data-field-view]').forEach((button) => {
    button.addEventListener('click', () => {
      state.fieldView = button.dataset.fieldView as FieldView;
      render(root, state);
    });
  });

  (
    Object.entries(COMPARISON_ANALOGS) as Array<[RealCurveId, (typeof COMPARISON_ANALOGS)[string]]>
  ).forEach(([curveId, curve]) => {
    const svg = root.querySelector<SVGSVGElement>(`#mini-${curveId}`);
    if (!svg) {
      return;
    }

    renderCurvePlot(svg, curve, {
      points: enumeratePoints(curve),
      generator: null,
      selected: [],
      result: null,
      compact: true,
    });
  });

  updateEcdlpView(root, state);

  root.querySelector<HTMLButtonElement>('#ecdlp-solve')?.addEventListener('click', () => {
    startEcdlpSolve(root, state);
  });

  root.querySelector<HTMLButtonElement>('#ecdlp-new')?.addEventListener('click', () => {
    if (ecdlpTimer !== null) {
      clearInterval(ecdlpTimer);
      ecdlpTimer = null;
    }
    state.ecdlpTarget = freshDiscreteLogChallenge();
    state.ecdlpRevealed = 0;
    state.ecdlpSolved = false;
    state.ecdlpRecovered = null;
    state.ecdlpSteps = 0;
    render(root, state);
  });

  root.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((button) => {
    button.addEventListener('click', () => {
      const text = button.dataset.copy ?? '';
      const restore = button.textContent;
      void navigator.clipboard?.writeText(text).then(
        () => {
          button.textContent = 'Copied ✓';
          button.classList.add('is-copied');
          window.setTimeout(() => {
            button.textContent = restore;
            button.classList.remove('is-copied');
          }, 1200);
        },
        () => {
          button.textContent = 'Copy failed';
          window.setTimeout(() => {
            button.textContent = restore;
          }, 1200);
        },
      );
    });
  });

  root.querySelector<HTMLButtonElement>('#share-link')?.addEventListener('click', (event) => {
    syncUrl(state);
    const button = event.currentTarget as HTMLButtonElement;
    const restore = button.textContent;
    void navigator.clipboard?.writeText(window.location.href).then(
      () => {
        button.textContent = 'Link copied ✓';
        button.classList.add('is-copied');
        window.setTimeout(() => {
          button.textContent = restore;
          button.classList.remove('is-copied');
        }, 1400);
      },
      () => {
        button.textContent = 'Copy failed';
        window.setTimeout(() => {
          button.textContent = restore;
        }, 1400);
      },
    );
  });

  root.querySelector<HTMLButtonElement>('#theme-toggle')?.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    // Write to the document first: render() adopts the document's theme, so a
    // state-only flip would be read back as the old value and undone.
    applyTheme(state.theme);
    render(root, state);
  });

  if (urlSyncEnabled) {
    syncUrl(state);
  }

  root.querySelectorAll<HTMLButtonElement>('[data-scalar-mode]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextMode = button.dataset.scalarMode as ScalarMode;
      state.scalarMode = nextMode;
      render(root, state);
    });
  });

  root
    .querySelector<HTMLInputElement>('#small-scalar-input')
    ?.addEventListener('input', (event) => {
      const value = Number((event.currentTarget as HTMLInputElement).value);
      if (!Number.isNaN(value)) {
        state.smallScalar = Math.max(1, Math.min(20, Math.trunc(value)));
        render(root, state);
      }
    });

  root
    .querySelector<HTMLSelectElement>('#real-curve-select')
    ?.addEventListener('change', (event) => {
      state.realCurve = (event.currentTarget as HTMLSelectElement).value as RealCurveId;
      state.realScalar = defaultScalarForCurve(state.realCurve);
      render(root, state);
    });

  root.querySelector<HTMLInputElement>('#real-scalar-input')?.addEventListener('input', (event) => {
    state.realScalar = (event.currentTarget as HTMLInputElement).value;
    render(root, state);
  });

  root
    .querySelector<HTMLSelectElement>('#ecdh-curve-select')
    ?.addEventListener('change', (event) => {
      state.ecdhCurve = (event.currentTarget as HTMLSelectElement).value as RealCurveId;
      state.ecdhTranscript = generateEcdhDemo(state.ecdhCurve);
      render(root, state);
    });

  root.querySelector<HTMLButtonElement>('#ecdh-generate')?.addEventListener('click', () => {
    state.ecdhTranscript = generateEcdhDemo(state.ecdhCurve);
    render(root, state);
  });

  const toyPlot = root.querySelector<SVGSVGElement>('#toy-ecdh-plot');
  if (toyPlot) {
    const g = SMALL_FIELD_CURVE.generator as FinitePoint;
    const aPub = scalarMultiply(SMALL_FIELD_CURVE, state.toyAlice, g);
    const bPub = scalarMultiply(SMALL_FIELD_CURVE, state.toyBob, g);
    const shared = scalarMultiply(SMALL_FIELD_CURVE, state.toyAlice, bPub);
    renderCurvePlot(toyPlot, SMALL_FIELD_CURVE, {
      points: explorerPoints,
      generator: g,
      selected: [],
      result: shared,
      alice: aPub,
      bob: bPub,
    });
  }

  root.querySelector<HTMLButtonElement>('#toy-ecdh-shuffle')?.addEventListener('click', () => {
    const [a, b] = freshToySecrets();
    state.toyAlice = a;
    state.toyBob = b;
    render(root, state);
  });

  restoreFocus(root, savedFocus);
}

export function initApp(root: HTMLElement): void {
  const initialState: AppState = {
    theme: detectTheme(),
    fieldView: 'reals',
    realPx: -1,
    realQx: 2,
    selectedPoints: [],
    additionResult: null,
    scalarMode: 'small',
    smallScalar: 7,
    realCurve: 'p256',
    realScalar: defaultScalarForCurve('p256'),
    ecdhCurve: 'p256',
    ecdhTranscript: generateEcdhDemo('p256'),
    toyAlice: 3,
    toyBob: 5,
    focusPoint: null,
    ecdlpTarget: freshDiscreteLogChallenge(),
    ecdlpRevealed: 0,
    ecdlpSolved: false,
    ecdlpRecovered: null,
    ecdlpSteps: 0,
  };

  applyUrlState(initialState);
  // Keep the first render from touching the URL; enable mirroring for later interactions.
  urlSyncEnabled = false;
  render(root, initialState);
  urlSyncEnabled = true;
}
