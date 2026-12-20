import { p256 } from '@noble/curves/nist.js';
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { x25519 } from '@noble/curves/ed25519.js';
import type { ECDH } from '@noble/curves/abstract/weierstrass.js';
import {
  BRAINPOOL_GENERATOR,
  BRAINPOOL_PARAMS,
  BRAINPOOL_RFC7027_CHECK,
  brainpoolP256r1,
} from './brainpool';

export type RealCurveId = 'p256' | 'curve25519' | 'secp256k1' | 'brainpoolP256r1';

/** The short-Weierstrass curves, keyed so adding one is a registry entry and nothing else. */
type ShortWeierstrassId = Exclude<RealCurveId, 'curve25519'>;

export interface RealCurveMeta {
  id: RealCurveId;
  label: string;
  equation: string;
  prime: string;
  subgroupOrder: string;
  cofactor: string;
  generator: string;
  safeCurves: string;
  useCases: string;
  recommendedStatus: string;
  shorStatus: string;
  standards: string;
}

export interface ScalarMultiplyResult {
  curve: RealCurveId;
  scalarHex: string;
  resultHex: string;
  /**
   * Bit length of THIS scalar. The shipped defaults are 2 (P-256) and 7 (secp256k1), so this
   * is 2 and 3 — which is why it was wrong to label it "steps" beside a note reading "a real
   * curve runs the identical loop on ~256 bits". The two sentences sat in one card and
   * disagreed by two orders of magnitude at first paint.
   */
  scalarBits: number;
  /** Public field/order parameter size; not an instrumented operation count. */
  parameterBits: number;
  algorithm: string;
  explanation: string;
}

export interface EcdhTranscript {
  curve: RealCurveId;
  alicePrivate: string;
  bobPrivate: string;
  alicePublic: string;
  bobPublic: string;
  /**
   * The full group element both parties land on: the uncompressed point 04||x||y for the
   * short-Weierstrass curves, the u-coordinate for X25519 (which never has a y to send).
   */
  aliceSharedPoint: string;
  bobSharedPoint: string;
  /**
   * The ECDH shared secret Z, which is the x/u COORDINATE ONLY — 32 bytes on all four
   * curves. NIST SP 800-56A §5.7.1.2 and RFC 5903 §9 both define Z as the x-coordinate of
   * the shared point, not the encoded point; RFC 7748 §6.1 defines the X25519 output as the
   * u-coordinate. This is the value a KDF is fed. The panel used to print the 65-byte
   * encoded point under the label "Shared secret" and tell the reader that "this raw value"
   * goes through HKDF, which is 33 bytes more than any of those specs say.
   */
  aliceShared: string;
  bobShared: string;
}

export interface VerificationResult {
  passed: boolean;
  title: string;
  detail: string;
  /**
   * The value this check actually recomputed, when there is one worth showing. A check that
   * only renders a green tick asks to be believed; one that prints the point it derived can
   * be compared against the published document by anyone reading the page.
   */
  computed?: { label: string; value: string; id: string };
}

const P256_GENERATOR_UNCOMPRESSED =
  '04' +
  '6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296' +
  '4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5';

const SECP256K1_GENERATOR_UNCOMPRESSED =
  '04' +
  '79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798' +
  '483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8';

const RFC7748_ALICE_PRIVATE = '77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a';
const RFC7748_ALICE_PUBLIC = '8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a';
const RFC7748_BOB_PRIVATE = '5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb';
const RFC7748_BOB_PUBLIC = 'de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f';
const RFC7748_SHARED = '4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742';

export const REAL_CURVES: Record<RealCurveId, RealCurveMeta> = {
  p256: {
    id: 'p256',
    label: 'P-256',
    equation: 'y^2 = x^3 - 3x + b mod p',
    prime: '0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff',
    subgroupOrder: '0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551',
    cofactor: '1',
    generator:
      'Gx = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296, Gy = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5',
    safeCurves:
      'SafeCurves: does not satisfy all SafeCurves criteria. Source: safecurves.cr.yp.to.',
    useCases: 'TLS certificates, WebAuthn, government and enterprise ECDSA/ECDH deployments',
    recommendedStatus: 'Acceptable where interoperability requires it',
    shorStatus: 'Vulnerable to Shor on a sufficiently large, fault-tolerant quantum computer',
    standards: 'FIPS 186-5, SP 800-186',
  },
  curve25519: {
    id: 'curve25519',
    label: 'Curve25519',
    equation: 'y^2 = x^3 + 486662x^2 + x mod (2^255 - 19)',
    prime: '2^255 - 19',
    subgroupOrder: '2^252 + 27742317777372353535851937790883648493',
    cofactor: '8',
    generator: 'X25519 base u-coordinate = 9',
    safeCurves: 'SafeCurves: passes SafeCurves. Source: safecurves.cr.yp.to.',
    useCases: 'X25519 key agreement in TLS, Signal, WireGuard, MLS, Noise-based protocols',
    recommendedStatus: 'Recommended for new key agreement protocols',
    shorStatus: 'Vulnerable to Shor on a sufficiently large, fault-tolerant quantum computer',
    standards: 'RFC 7748',
  },
  secp256k1: {
    id: 'secp256k1',
    label: 'secp256k1',
    equation: 'y^2 = x^3 + 7 mod p',
    prime: '0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f',
    subgroupOrder: '0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141',
    cofactor: '1',
    generator:
      'Gx = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798, Gy = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8',
    safeCurves:
      'SafeCurves: does not satisfy all SafeCurves criteria. Source: safecurves.cr.yp.to.',
    useCases: 'Bitcoin, Ethereum, Schnorr and ECDSA signatures in cryptocurrency systems',
    recommendedStatus: 'Acceptable when the surrounding ecosystem requires it',
    shorStatus: 'Vulnerable to Shor on a sufficiently large, fault-tolerant quantum computer',
    standards: 'SEC 2 v2.0',
  },
  brainpoolP256r1: {
    id: 'brainpoolP256r1',
    label: 'brainpoolP256r1',
    equation: 'y^2 = x^3 + Ax + B mod p (A and B both seeded from e)',
    prime: `0x${BRAINPOOL_PARAMS.p}`,
    subgroupOrder: `0x${BRAINPOOL_PARAMS.n}`,
    cofactor: BRAINPOOL_PARAMS.cofactor,
    generator: `Gx = 0x${BRAINPOOL_GENERATOR.x}, Gy = 0x${BRAINPOOL_GENERATOR.y}`,
    safeCurves:
      'SafeCurves: does not satisfy all SafeCurves criteria. Source: safecurves.cr.yp.to.',
    useCases:
      'German BSI-aligned government and eID systems, some European smartcards and TLS deployments',
    recommendedStatus: 'Acceptable where a verifiably-seeded curve is required',
    shorStatus: 'Vulnerable to Shor on a sufficiently large, fault-tolerant quantum computer',
    standards: 'RFC 5639, RFC 7027',
  },
};

/**
 * The curves the page may offer. brainpoolP256r1 is present only if it reproduced its
 * RFC 7027 vector at load — see src/brainpool.ts. Panels iterate THIS, not the metadata
 * table, so a curve that failed its vector cannot appear in a selector or a comparison card.
 */
export const AVAILABLE_CURVE_IDS: RealCurveId[] = (
  ['p256', 'curve25519', 'secp256k1', 'brainpoolP256r1'] as RealCurveId[]
).filter((id) => id !== 'brainpoolP256r1' || brainpoolP256r1 !== null);

/** The metadata for the available curves, in display order. */
export function availableCurves(): RealCurveMeta[] {
  return AVAILABLE_CURVE_IDS.map((id) => REAL_CURVES[id]);
}

/**
 * The short-Weierstrass curves by id. The two-way `curveId === 'p256' ? p256 : secp256k1`
 * ternary this replaces silently treated every non-P-256 id as secp256k1, so a third entry
 * would have run on the wrong curve while looking entirely healthy.
 */
function shortWeierstrassCurve(curveId: ShortWeierstrassId): ECDH {
  const curve: ECDH | null =
    curveId === 'p256' ? p256 : curveId === 'secp256k1' ? secp256k1 : brainpoolP256r1;

  if (curve === null) {
    throw new Error(
      `${REAL_CURVES[curveId].label} failed its published test vector and is unavailable.`,
    );
  }

  return curve;
}

function stripHexPrefix(value: string): string {
  return value.startsWith('0x') || value.startsWith('0X') ? value.slice(2) : value;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = stripHexPrefix(hex).trim().toLowerCase();

  if (clean.length === 0 || clean.length % 2 !== 0 || !/^[0-9a-f]+$/u.test(clean)) {
    throw new Error('Hex input must contain an even number of hexadecimal characters.');
  }

  const bytes = new Uint8Array(clean.length / 2);
  for (let index = 0; index < clean.length; index += 2) {
    bytes[index / 2] = Number.parseInt(clean.slice(index, index + 2), 16);
  }

  return bytes;
}

function bytesToBigInt(bytes: Uint8Array): bigint {
  return bytes.reduce((accumulator, byte) => (accumulator << 8n) + BigInt(byte), 0n);
}

function bigIntToFixedBytes(value: bigint, length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  let remaining = value;

  for (let index = length - 1; index >= 0; index -= 1) {
    bytes[index] = Number(remaining & 0xffn);
    remaining >>= 8n;
  }

  return bytes;
}

function decimalToBigInt(value: string): bigint {
  return BigInt(value.trim());
}

function normalizeScalarForShortWeierstrass(
  curveId: ShortWeierstrassId,
  rawScalar: string,
): bigint {
  const curve = shortWeierstrassCurve(curveId);
  const scalar = /^0x/i.test(rawScalar.trim())
    ? BigInt(rawScalar.trim())
    : decimalToBigInt(rawScalar);

  if (scalar <= 0n || scalar >= curve.Point.Fn.ORDER) {
    throw new Error(`Scalar must be in [1, n-1] for ${REAL_CURVES[curveId].label}.`);
  }

  return scalar;
}

function normalizeScalarForCurve25519(rawScalar: string): Uint8Array {
  const clean = stripHexPrefix(rawScalar).trim();
  if (clean.length !== 64) {
    throw new Error('Curve25519 real mode expects a 32-byte scalar in hex.');
  }

  return hexToBytes(clean);
}

export function multiplyGenerator(curveId: RealCurveId, rawScalar: string): ScalarMultiplyResult {
  if (curveId === 'curve25519') {
    const scalarBytes = normalizeScalarForCurve25519(rawScalar);
    const publicKey = x25519.getPublicKey(scalarBytes);
    return {
      curve: curveId,
      scalarHex: bytesToHex(scalarBytes),
      resultHex: bytesToHex(publicKey),
      scalarBits: 255,
      parameterBits: 255,
      algorithm: 'X25519 Montgomery ladder',
      explanation:
        'X25519 specifies a 255-step Montgomery ladder. This is algorithm information, not an instrumented trace; JavaScript BigInt, JIT and GC prevent an end-to-end constant-time guarantee.',
    };
  }

  const scalar = normalizeScalarForShortWeierstrass(curveId, rawScalar);
  const curve = shortWeierstrassCurve(curveId);
  const point = curve.Point.BASE.multiply(scalar);
  const bits = curve.Point.Fn.ORDER.toString(2).length;
  return {
    curve: curveId,
    scalarHex: `0x${scalar.toString(16)}`,
    resultHex: point.toHex(false),
    scalarBits: scalar.toString(2).length,
    parameterBits: bits,
    algorithm: 'noble short-Weierstrass scalar multiplication',
    explanation: `${REAL_CURVES[curveId].label} scalar multiplication is computed over its exact prime field using @noble/curves. The ${bits}-bit subgroup order is parameter information, not a measured loop count. noble uses optimized windowed multiplication with constant-time intent, not the toy double-and-add trace. JavaScript BigInt, JIT and GC provide no end-to-end timing guarantee.`,
  };
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function randomScalarBytes(maxExclusive: bigint): Uint8Array {
  while (true) {
    const candidate = randomBytes(32);
    const value = bytesToBigInt(candidate);
    if (value > 0n && value < maxExclusive) {
      return candidate;
    }
  }
}

export function generateEcdhDemo(curveId: RealCurveId): EcdhTranscript {
  if (curveId === 'curve25519') {
    const alicePrivate = randomBytes(32);
    const bobPrivate = randomBytes(32);
    const alicePublic = x25519.getPublicKey(alicePrivate);
    const bobPublic = x25519.getPublicKey(bobPrivate);
    const aliceShared = x25519.getSharedSecret(alicePrivate, bobPublic);
    const bobShared = x25519.getSharedSecret(bobPrivate, alicePublic);

    // X25519's output IS the u-coordinate (RFC 7748 §6.1), so point and secret coincide.
    return {
      curve: curveId,
      alicePrivate: bytesToHex(alicePrivate),
      bobPrivate: bytesToHex(bobPrivate),
      alicePublic: bytesToHex(alicePublic),
      bobPublic: bytesToHex(bobPublic),
      aliceSharedPoint: bytesToHex(aliceShared),
      bobSharedPoint: bytesToHex(bobShared),
      aliceShared: bytesToHex(aliceShared),
      bobShared: bytesToHex(bobShared),
    };
  }

  const curve = shortWeierstrassCurve(curveId);
  const alicePrivate = randomScalarBytes(curve.Point.Fn.ORDER);
  const bobPrivate = randomScalarBytes(curve.Point.Fn.ORDER);
  const alicePublic = curve.getPublicKey(alicePrivate, false);
  const bobPublic = curve.getPublicKey(bobPrivate, false);
  const aliceScalar = bytesToBigInt(alicePrivate);
  const bobScalar = bytesToBigInt(bobPrivate);
  const aliceSharedPoint = curve.Point.fromBytes(bobPublic).multiply(aliceScalar);
  const bobSharedPoint = curve.Point.fromBytes(alicePublic).multiply(bobScalar);

  return {
    curve: curveId,
    alicePrivate: bytesToHex(alicePrivate),
    bobPrivate: bytesToHex(bobPrivate),
    alicePublic: bytesToHex(alicePublic),
    bobPublic: bytesToHex(bobPublic),
    aliceSharedPoint: aliceSharedPoint.toHex(false),
    bobSharedPoint: bobSharedPoint.toHex(false),
    aliceShared: sharedSecretZ(aliceSharedPoint),
    bobShared: sharedSecretZ(bobSharedPoint),
  };
}

/**
 * Z = the x-coordinate of the shared point, fixed-width big-endian (SP 800-56A §5.7.1.2,
 * RFC 5903 §9). Not the encoded point — that is 33 bytes of framing and y the KDF never sees.
 */
function sharedSecretZ(point: { toAffine(): { x: bigint } }): string {
  return bytesToHex(bigIntToFixedBytes(point.toAffine().x, 32));
}

export function defaultScalarForCurve(curveId: RealCurveId): string {
  if (curveId === 'curve25519') {
    return RFC7748_ALICE_PRIVATE;
  }

  if (curveId === 'secp256k1') {
    return '7';
  }

  return curveId === 'brainpoolP256r1' ? '5' : '2';
}

export function runVerificationSuite(): VerificationResult[] {
  const p256GeneratorMatches = p256.Point.BASE.toHex(false) === P256_GENERATOR_UNCOMPRESSED;
  const p256OrderMatches = p256.Point.BASE.multiply(p256.Point.Fn.ORDER - 1n)
    .add(p256.Point.BASE)
    .equals(p256.Point.ZERO);
  const secpGeneratorMatches =
    secp256k1.Point.BASE.toHex(false) === SECP256K1_GENERATOR_UNCOMPRESSED;
  const secpOrderMatches = secp256k1.Point.BASE.multiply(secp256k1.Point.Fn.ORDER - 1n)
    .add(secp256k1.Point.BASE)
    .equals(secp256k1.Point.ZERO);

  const alicePrivate = hexToBytes(RFC7748_ALICE_PRIVATE);
  const bobPrivate = hexToBytes(RFC7748_BOB_PRIVATE);
  const alicePublicMatches = bytesToHex(x25519.getPublicKey(alicePrivate)) === RFC7748_ALICE_PUBLIC;
  const bobPublicMatches = bytesToHex(x25519.getPublicKey(bobPrivate)) === RFC7748_BOB_PUBLIC;
  const aliceSharedMatches =
    bytesToHex(x25519.getSharedSecret(alicePrivate, hexToBytes(RFC7748_BOB_PUBLIC))) ===
    RFC7748_SHARED;
  const bobSharedMatches =
    bytesToHex(x25519.getSharedSecret(bobPrivate, hexToBytes(RFC7748_ALICE_PUBLIC))) ===
    RFC7748_SHARED;

  const brainpool = BRAINPOOL_RFC7027_CHECK;

  return [
    {
      passed: p256GeneratorMatches && p256OrderMatches,
      title: 'P-256 generator and order check',
      detail:
        'Verified against the P-256 base point and subgroup order n in NIST SP 800-186 §3.2.1.3.',
    },
    {
      passed: secpGeneratorMatches && secpOrderMatches,
      title: 'secp256k1 generator and order check',
      detail: 'Verified against SEC 2 v2.0 base point and subgroup order n.',
    },
    {
      passed: alicePublicMatches && bobPublicMatches && aliceSharedMatches && bobSharedMatches,
      title: 'Curve25519 RFC 7748 vector check',
      detail: 'Verified Alice and Bob public keys plus the shared secret from RFC 7748.',
    },
    {
      passed: brainpool.passed,
      title: 'brainpoolP256r1 RFC 7027 vector check',
      detail:
        'Rebuilt the curve from the RFC 5639 §3.4 parameters, then ran the RFC 7027 Appendix A.1 exchange in both directions. The shared point below was recomputed in your browser; compare it with x_Z as the RFC prints it.',
      computed: {
        label: 'Recomputed shared point x_Z',
        value: brainpool.computedX,
        id: 'brainpool-rfc7027-xz',
      },
    },
  ];
}

export function normalizeScalarLabel(curveId: RealCurveId, rawScalar: string): string {
  if (curveId === 'curve25519') {
    return bytesToHex(normalizeScalarForCurve25519(rawScalar));
  }

  const scalar = normalizeScalarForShortWeierstrass(curveId, rawScalar);
  return `0x${bytesToHex(bigIntToFixedBytes(scalar, 32))}`;
}
