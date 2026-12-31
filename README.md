# crypto-lab-curve-lens

## What It Is

Elliptic-curve Diffie-Hellman (ECDH) is an asymmetric key-agreement protocol built on the elliptic-curve discrete logarithm problem (ECDLP): given a public point Q = k·G on a curve, the protocol relies on recovering the private scalar k being difficult for the chosen curve and parameters. Arithmetic correctness does not establish a curve's security or policy status. This demo implements exact finite-field point addition and scalar multiplication for a small teaching curve (y² = x³ + 2x + 2 mod 17 and analogs), plus production-size finite-field computations for P-256, Curve25519/X25519, secp256k1, and brainpoolP256r1 via @noble/curves. The security model is asymmetric: two parties exchange public values derived from private scalars and independently compute the same shared value without ever transmitting the secret. None of the four production curves shown are post-quantum secure; Shor's algorithm on a sufficiently large fault-tolerant quantum computer solves ECDLP in polynomial time.

Fault tolerance keeps errors in check during a calculation. A fault-tolerant quantum computer can still be too small or too slow for Q-Day, when it could compromise a deployed public-key system in a practical amount of time.

The lab is built to be read top to bottom by a first-time visitor: it opens with the group law drawn over the ordinary real numbers (a smooth chord-and-tangent picture), then uses analogous addition formulas in a distinct finite-field group. A plain-language glossary defines the vocabulary (generator, subgroup order, cofactor, Weierstrass vs Montgomery, u-coordinate) inline, and the ECDH payoff is first shown on the toy curve — Alice's a·B and Bob's b·A landing on one literal shared dot — before the production-size values.

brainpoolP256r1 (RFC 5639, RFC 7027) is here for a reason beyond being a fourth curve. Its domain parameters are not imported from a library — they are built in this repo from the RFC 5639 §3.4 integers and then validated, before the curve is offered anywhere in the UI, by recomputing the RFC 7027 Appendix A.1 ECDH exchange in both directions and requiring both coordinates of the shared point to match. A curve that fails that check is withheld from the selector rather than shown with a caveat. It also anchors the **seed provenance** note in Panel 4: brainpool's seeds are themselves derived from π and e (RFC 5639 Appendix A.1 and A.2), and the page recomputes both from those constants in your browser and compares them with the published values, next to P-256's seed, now reconstructed in the browser from the timestamp-initialized `lrand48` recipe disclosed by [Anthropic on 16 October 2026](https://www.anthropic.com/research/ecdsa-curve-origins). The recovered recipe reproduces the published value; it does not explain skipped viable candidates or the selection of P-256's base point. This is a provenance result, not a cryptographic break. The sibling nothing-up-my-sleeve exhibit, [crypto-lab-sleeve-check](https://systemslibrarian.github.io/crypto-lab-sleeve-check/), shows that GOST's Kuznyechik S-box, published as a bare table, falls out of four small constants and field arithmetic.

## Curve status · Dec 2026

Reviewed **31 December 2026**. These entries record policy and advisory status. They do not disclose an attack.

### OFFICIAL ACTION

- **U.S. joint statement · 30 December:** ODNI, ONCD, NSA, CISA and NIST list what to move to post-quantum cryptography first. **Mitigate immediately:** DSA, deprecated Diffie–Hellman groups (such as IKE groups 22, 23 and 24) and **pairing-based cryptography**. **Transition quickly:** prime-field elliptic curves other than **P-384 and P-521**, such as P-256 and Ed25519. The statement publishes no attack, cost, or security level, and does not mention RSA. [Joint statement](https://www.nist.gov/news-events/news/2026/12/usg-follow-joint-statement-post-quantum-cryptography)
- **NIST transition dates · 30 December:** These replace the dates in SP 800-131A and IR 8547. Elliptic curves smaller than 384 bits, including P-256 and Ed25519, are **deprecated now** and **disallowed after 2027**, except to verify signatures and recompute keys for information already protected. RSA, P-384 and P-521 are **deprecated after 2028**. NIST plans to disallow quantum-vulnerable public-key algorithms generally **after 2032**. The tables do not list X25519, secp256k1, pairings or hybrids by name. [NIST overview](https://csrc.nist.gov/projects/crypto-transitions) · [timelines](https://csrc.nist.gov/projects/crypto-transitions/timelines)
- **NSA · 2 December:** National Security Systems must accelerate their move to post-quantum cryptography. The advisory's inventory step flags elliptic curves other than **P-384 and P-521** for ECDH or ECDSA, and separately flags EdDSA and pairing-based cryptography. Those two exceptions apply to that inventory wording; they are not post-quantum protection. **RSA-3072 or P-384** are named as interim classical roots. [NSA press release][nsa] · [advisory, §§1–3][nsa-pdf]
- **Chrome · 3 December, clarified 11 December:** From **15 March 2027**, Chrome intends to reject chains to a **Chrome Root Store** root if **any CA key**, including an intermediate, uses **ECDSA P-256 (secp256r1)**. Affected sites will show a full-page certificate warning. Replacement chains must have no P-256 CA key; CNSA 1.0 compliance is preferred. **Leaf P-256 keys are encouraged to migrate but are not blocked by this rule. Locally trusted private PKIs are excluded.** Chrome recommends hybrid **X25519MLKEM768** and plans Merkle Tree Certificate support in early 2027. It identifies no specific finding behind this policy. [Chrome announcement][chrome] · [Root Program scope][chrome-scope]
- **Ethereum Foundation · 6 December:** “BN254 should now be treated as insecure, including against classical, non-quantum attackers.” The warning publishes no attack, cost, or security level. It states that Ethereum L1 and ordinary wallets are unaffected. [EF warning][ef]

### REPORTED

The **New York Times** reported on 7 December that an unnamed source described a weakness in a weaker form of elliptic-curve cryptography. The curve was not named. Neither AI lab has confirmed that detail. [Original report][nyt] · [NYT reporting republished by the Inquirer, 8 December][nyt-copy]

### NOT NAMED

**Anthropic and OpenAI's 5 December joint statement** says tests of unreleased models found weaknesses in some internet cryptography. It names no affected curve or algorithm. **secp256k1 and BLS12-381 are not named as affected curves in that statement or the EF warning.** The 30 December statement names neither, but its categories cover both: BLS12-381 is a pairing curve, and secp256k1 is a prime-field curve other than P-384 or P-521. “Not named” is not a security guarantee. [Joint statement][joint]

[nsa]: https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/
[nsa-pdf]: https://media.defense.gov/2026/Dec/01/2004039413/-1/-1/0/CSA_Immediate_Actions_Push_Toward_PQC.PDF
[chrome]: https://blog.google/security/keeping-https-connections-safe-in-chrome/
[chrome-scope]: https://groups.google.com/a/ccadb.org/g/public/c/E4M_IG6VT_o
[ef]: https://blog.ethereum.org/2026/12/06/bn254-security-warning
[nyt]: https://www.nytimes.com/2026/12/07/us/politics/nsa-encryption-ai.html
[nyt-copy]: https://www.inquirer.com/news/nation-world/ai-national-security-break-encryption-elliptic-curve-cryptography-anthropic-openai-china-20261208.html
[joint]: https://www.anthropic.com/news/joint-statement-cryptography

The comparison table separates NSA inventory status, Chrome CA policy, and the EF warning for every production curve displayed. P-384 is a follow-up and is not added to the selectors in this update.

## Challenge

Students write their own discrete-log search in Python, at the end of the page. The program runs in the browser, in the shared Crypto Lab student runner (`crypto-lab-hidden-bit`, pinned at a reviewed commit). Python itself is served from this site and loads only after the first Run.

Each game draws a fresh secret k with `crypto.getRandomValues` and publishes Q = k·G. The program `recover(oracle)` never sees coordinates: every point is a random label. `oracle.info(None)` is free, and every `oracle.add({"a": ..., "b": ...})` costs 1 of the budget (the generic group model). The program returns k, a whole number from 1 to order − 1, and wins when k·G = Q. The first broken rule stops the batch, even when the program catches the error: an addition past the budget, an unknown label, an answer outside the range, more than 1,024 calls, or a game longer than 4 seconds. An exception that the program's own code raises, such as a `KeyError`, stops the batch only when the program does not catch it.

- **599 points, 600 additions:** walking the multiples of G finds every k.
- **64,621 points, 600 additions:** the walk finds k only when k ≤ 601 (about 0.93%); baby-step giant-step finds every k with at most 521 additions.
- **Control: only 64 additions:** baby-step giant-step finds exactly k ≤ 736, about 1.1%, inside the q²/n bound (about 6%).

The same games also run at home: the page offers a Python kit (`curve-lens-python-kit.zip`, built from [python/](python/README.md)) that needs only Python 3.9 or newer.

The game, the predictions and the checker's 32 tested mutations are in [docs/attack-challenge.md](docs/attack-challenge.md).

## When to Use It

- **Ephemeral key agreement in TLS 1.3.** X25519 and P-256 are supported classical groups in [RFC 9846](https://www.rfc-editor.org/rfc/rfc9846); the handshake can provide forward secrecy when fresh ephemeral private keys are erased. Hybrid ML-KEM groups are specified separately in [RFC 10024](https://www.rfc-editor.org/rfc/rfc10024).
- **End-to-end encrypted messaging.** X25519 ECDH underlies the classical X3DH and Double Ratchet constructions. Signal has also introduced [PQXDH and the SPQR/Triple Ratchet](https://signal.org/blog/spqr/) for post-quantum establishment and ongoing ratcheting; this lab implements neither messaging protocol.
- **Hardware authenticator key generation.** FIDO2/WebAuthn uses P-256 (ES256) for credential key pairs because P-256 is supported in secure-element hardware and is FIPS-approved.
- **Blockchain transaction signing.** secp256k1 is used in Bitcoin and Ethereum for ECDSA signatures; choose it only when compatibility with those ecosystems is required — not for general-purpose key agreement.
- **Do not use ECDH** when post-quantum security is a requirement (NIST PQC standards such as ML-KEM / FIPS 203 should be preferred), or when the runtime cannot guarantee a cryptographically secure random number generator for private scalar generation.
- Do NOT treat this as production code — it is a browser teaching demo, not a hardened key-agreement library.

## Live Demo

**[systemslibrarian.github.io/crypto-lab-curve-lens](https://systemslibrarian.github.io/crypto-lab-curve-lens/)**

The demo has five interactive panels. Panel 1 (Curve Explorer) starts with a **Reals first (ℝ)** sub-view: slide P and Q along a smooth curve over the real numbers to draw a chord, or set them equal to draw the tangent for doubling. Reflect the third intersection across the x-axis to get P+Q. Switch to the **Finite field 𝔽₁₇** sub-view to plot every point on the small teaching curve, click any two to compute their exact finite-field sum, and see the same line y ≡ λx + c drawn _wrapped modulo p_ — re-entering the opposite grid edge so it genuinely passes through P, Q, and the third intersection −(P+Q) before the reflection. Panel 2 runs scalar multiplication in both toy and production modes, with a full double-and-add trace for the small field, real generator multiplication for P-256, Curve25519, secp256k1, and brainpoolP256r1, an (x, y)-segmented view of the public point, and a "what changed from the toy curve" note mapping the toy trace to the real one. Panel 3 lets you brute-force the elliptic-curve discrete logarithm on the toy curve — watch G, 2·G, 3·G, … walk the subgroup until the public point appears — then contrasts that with the ~2²⁵⁶ work the same sequential walk would take on P-256, and notes that the best known generic attack, Pollard's rho, needs only ~2¹²⁸ group operations — the generic attack scale for P-256. Panel 4 shows side-by-side comparison cards for the four production curves (field size, subgroup order, cofactor, SafeCurves design criteria, post-quantum status), plus separate NSA, Chrome, and EF status columns with an inline plain-language glossary for the jargon, plus a **"where did this curve come from?"** note that recomputes brainpoolP256r1's two seeds from π and e and compares them with P-256's seed, recomputed from the recovered timestamp (1997-08-16 01:52:34 UTC) and candidate number 1,842. That note is about provenance: recovering the seed does not reveal a private key. Panel 5 first shows ECDH on the toy curve as a two-lane diagram — Alice's a·B and Bob's b·A landing on the same highlighted dot, with the colour-coded identity a·(bG) = b·(aG) = (ab)·G — then runs a live real exchange: click "Generate fresh keypairs" to produce new random Alice and Bob key pairs on your chosen curve and verify that both arrive at the same shared value, with one-click copy on every key. The headline value is the raw ECDH output **Z** — the x-coordinate alone, 32 bytes on all four curves (SP 800-56A §5.7.1.2, RFC 5903 §9, RFC 7748 §6.1) — on P-256, secp256k1 and brainpoolP256r1 the panel also shows the full shared point. X25519 returns the 32-byte u-coordinate directly. That value is the input to a key derivation function. The private scalars are displayed deliberately and labelled as a teaching view.

**Research note for Panel 3.** [Liu, Zhang and Ren, ePrint 2026/3020](https://opencryptology.org/2026/3020) (23 November 2026, preprint) report a conditional classical algorithm with subexponential asymptotic running time for prime-order elliptic curves over prime fields. The result depends on an earlier Boolean tensor contraction construction. **That bound has since been corrected.** [Saroha, ePrint 2026/3145](https://eprint.iacr.org/2026/3145) reports that at the stated parameters the algorithm is slower than exhaustive search below 2^2^2^524279, and supplies a parameter fix. Read 2026/3020 as superseded on its own numbers, not as a standing subexponential result.

In December 2026 Kaiyi Zhang (Tsinghua) posted [Hexagon 2612.02490v1](https://hexagonmath.org/2612.02490v1), claiming L_q[1/2, √12] for the elliptic-curve discrete logarithm problem. What is machine-checked in Lean 4 is only that some constant c exists with L_q[1/2, c]; the paper states that the explicit √12 has no end-to-end formal verification. The author’s own estimate at 256 bits is about 2^151 operations against Pollard rho at 2^128, so it does not beat the generic attack at deployed sizes. The preprint states that it is primarily AI-generated, that no part had been both checked and understood by a human at that version, and it is not peer reviewed. No curve on this page changes status because of it.

[Elliptic Curve Discrete Logarithms in L[1/2] Time, Kaiyi Zhang, v1](https://hexagonmath.org/2612.02490v1) (15 December 2026) claims a classical asymptotic result. The author reports a formal result with an unspecified constant and gives a separate argument for an explicit bound without end-to-end formal verification. The preprint awaits human review and does not demonstrate practical key recovery on P-256 or secp256k1.

The explorer grid is fully keyboard-navigable (Tab to focus the grid, arrow keys to move between points, Enter to select), and the current view — selected points, scalar, and chosen curves — is encoded in the URL, so "Copy shareable link" reproduces exactly what you're looking at.

## What Can Go Wrong

- **Low-order peer input in X25519.** A small-order public input removes the other party's contribution: the clamped X25519 operation has an all-zero raw output, not a shared value that reveals bits of its private scalar. An implementation may reject this result, as the library used here does. Protocols must not assume contributory behavior; [RFC 7748 §§6.1 and 7](https://www.rfc-editor.org/rfc/rfc7748.html#section-7) permits an all-zero check and explains why a KDF may need to bind both public keys. Panel 5 exchanges self-generated valid public keys and does not accept an attacker-chosen input.
- **Reuse of ephemeral scalars.** Generate a fresh private scalar for each ephemeral exchange and erase it when the protocol allows. If a reused scalar is later exposed, recordings of exchanges that used it can expose their shared secrets. The protocol and the types of compromised keys determine which sessions are affected. See [NIST SP 800-56A Rev. 3 §5.6.3.3](https://doi.org/10.6028/NIST.SP.800-56Ar3) and [RFC 9846 Appendix F.1](https://www.rfc-editor.org/rfc/rfc9846#appendix-F.1).
- **Scalar generation from a weak RNG.** The security of the entire scheme depends on the private scalar being drawn from a cryptographically uniform distribution. A biased or predictable RNG (e.g., a seeded PRNG, `Math.random()`) reduces the effective key space and makes the scalar recoverable.
- **Timing side-channel in scalar multiplication.** A variable-time double-and-add loop leaks secret scalar bits through execution timing. @noble/curves aims for algorithmic constant-time behavior, but JavaScript BigInt, JIT and GC do not provide an end-to-end timing guarantee. The UI reports algorithm and public parameter size, not measured iterations. See the [noble-curves security documentation](https://github.com/paulmillr/noble-curves#security).
- **Conflating the shared point with a symmetric key.** The x-coordinate of the ECDH shared point is not uniformly distributed and must be passed through a KDF (e.g., HKDF) before use as an AES or ChaCha20 key. Using the raw coordinate directly is a protocol error present in numerous real-world implementations.

## Real-World Usage

- **TLS 1.3 (RFC 9846).** X25519 and P-256 provide classical ephemeral key shares; [RFC 10024](https://www.rfc-editor.org/rfc/rfc10024) defines hybrid ML-KEM key-agreement groups for TLS 1.3. Handshake authentication and correct key handling are also needed for the intended security properties.
- **Signal Protocol.** X25519 ECDH is part of the classical X3DH and Double Ratchet foundations. Signal's PQXDH and SPQR/Triple Ratchet add post-quantum components; this ECDH panel is only a primitive demonstration.
- **WireGuard.** Uses Curve25519 (X25519) as its sole key-exchange mechanism; the simplicity and speed of the curve are central to the protocol's design goals.
- **FIDO2 / WebAuthn (W3C + CTAP2).** P-256 (ES256) is the mandatory-to-implement credential algorithm for hardware security keys and platform authenticators, used in passkey authentication and hardware 2FA.
- **Bitcoin and Ethereum.** Both networks use secp256k1 for ECDSA transaction signatures. A Bitcoin pay-to-script-hash address encodes a script hash ([BIP 13](https://bips.dev/13/#specification)). An Ethereum contract address can be derived from a deployer address, a salt and the initialization code, as in [EIP-1014](https://eips.ethereum.org/EIPS/eip-1014#specification).

## How to Run Locally

```bash
git clone https://github.com/systemslibrarian/crypto-lab-curve-lens
cd crypto-lab-curve-lens
npm install
npm run dev
```

## Development

```bash
npm install      # install dependencies
npm run dev      # start the Vite dev server
npm test         # run the Vitest suite (arithmetic, real-curve vectors, DOM smoke tests, Python kit; needs python3)
npm run lint     # ESLint + Prettier check
npm run format   # apply Prettier
npm run build    # typecheck (tsc --noEmit) + production build
```

The finite-field arithmetic, the `@noble/curves` integration, and the rendered UI are all covered by tests. `runVerificationSuite()` additionally re-checks the P-256 and secp256k1 base points and subgroup orders, the RFC 7748 X25519 vectors, and the RFC 7027 Appendix A.1 brainpoolP256r1 exchange at runtime, surfacing the results — including the recomputed brainpool shared point, so it can be read against the RFC — in Panel 2. Spec KATs covered by the unit suite: RFC 7748 (X25519), RFC 7027 Appendix A.1 (brainpoolP256r1, both directions, plus two negative controls), RFC 5639 Appendix A.1/A.2 (all fourteen π- and e-derived seeds), the ANSI X9.62 / NIST SP 800-186 Appendix C.3.1–C.3.2 seed-to-curve derivation for P-256 (formerly FIPS 186-4 Appendix D.5–D.6), and the recovered P-256 RNG recipe against the published seed (with changed-timestamp and changed-candidate negative controls). The historical RNG is used only to reconstruct public parameters, never to generate private keys. `e2e/claims.spec.ts` additionally asserts that the brainpool shared point rendered on screen equals the RFC 7027 vector. CI (`.github/workflows/ci.yml`) runs lint, tests, and build on every push and pull request; deployment to GitHub Pages runs only after the same checks pass.

**Standards reviewed 15 November 2026:** [FIPS 186-4](https://csrc.nist.gov/pubs/fips/186-4/final) was withdrawn on 3 February 2024 (superseded by FIPS 186-5), and the NIST curve parameters now live in [SP 800-186](https://csrc.nist.gov/pubs/sp/800/186/final) (February 2023): P-256's domain parameters and seed are in §3.2.1.3, and the pseudorandom-curve generation and verification procedures are Appendix C.3.1 and C.3.2 (verification checks b²·c ≡ −27 mod p). FIPS 186-4 is cited here only historically — its Appendix D.1.2.3 printed the P-256 seed and D.5/D.6 held the same procedures; its Appendix D.3 is "Normal Bases" and has no D.3.3.

The page and the Further reading list below share `src/reading.json`. Run `npm run reading:write` in the application directory after editing it; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Curve domain parameters.** Lily Chen, Dustin Moody, Andrew Regenscheid, Angela Robinson, Karen Randall. Recommendations for Discrete Logarithm-based Cryptography: Elliptic Curve Domain Parameters. NIST SP 800-186, 2023. [doi:10.6028/nist.sp.800-186](https://doi.org/10.6028/nist.sp.800-186). The published curve-domain-parameter reference for comparison with the teaching models.
- **X25519 key-agreement function.** A. Langley, M. Hamburg, S. Turner. Elliptic Curves for Security. RFC 7748, RFC Editor, 2016. [doi:10.17487/RFC7748](https://doi.org/10.17487/RFC7748). Defines X25519 function and encoding requirements used by the Curve25519 key-agreement path. It is distinct from the short-Weierstrass arithmetic used by the other displayed curves.
- **Original Curve25519 design.** Daniel J. Bernstein. Curve25519: New Diffie-Hellman Speed Records. PKC 2006, LNCS 3958, pp. 207–228, 2006. [doi:10.1007/11745853_14](https://doi.org/10.1007/11745853_14). Bernstein’s original Curve25519 construction paper gives the design and implementation lineage for the X25519 path. RFC 7748 separately fixes the interoperable function and input/output rules.
- **Original elliptic-curve key-agreement proposal.** Victor S. Miller. Use of Elliptic Curves in Cryptography. CRYPTO ’85, LNCS 218, pp. 417–426, 1986. [doi:10.1007/3-540-39799-X_31](https://doi.org/10.1007/3-540-39799-X_31). Miller’s original elliptic-curve key-agreement proposal gives the construction lineage for exchanging curve points. It predates the specific curves and profiles compared here.
- **Brainpool domain parameters.** M. Lochter, J. Merkle. Elliptic Curve Cryptography (ECC) Brainpool Standard Curves and Curve Generation. RFC 5639, RFC Editor, 2010. [doi:10.17487/RFC5639](https://doi.org/10.17487/RFC5639). Specifies the Brainpool parameters, including the brainpoolP256r1 group displayed by this lab. NIST SP 800-186 covers a separate set of recommended curve parameters.
- **secp256k1 and secp256r1 definitions.** Cited by this lab for §2.1, §2.4 and Table 1. [SEC 2 v2.0](https://www.secg.org/sec2-v2.pdf). Primary definitions of secp256k1 and secp256r1, including their distinct domain parameters and classical strength estimates. P-256 is secp256r1, not secp256k1. Both use 256-bit prime fields, but their domain parameters differ; SEC 2 Table 1 gives each an approximate 128-bit classical strength under its assumptions. The r and k labels are parameter-family names, not a ranking of security.
- **X25519 and Ed25519.** Read beside RFC 7748, listed above. [RFC 8032](https://www.rfc-editor.org/rfc/rfc8032.html). X25519 key agreement and Ed25519 signatures, with their own encodings. X25519 agrees on key material; Ed25519 signs messages. Their 32-byte public keys encode different values despite the related curves.
- **Schnorr signatures on secp256k1.** Bitcoin Improvement Proposal. [BIP 340](https://bips.dev/340/). Bitcoin uses secp256k1 for Schnorr as well as ECDSA signatures; a curve and a signature scheme are separate choices.
- **Rho method for discrete logarithms.** John M. Pollard. Monte Carlo Methods for Index Computation (mod p). Mathematics of Computation 32(143), pp. 918–924, 1978. [doi:10.1090/s0025-5718-1978-0491431-9](https://doi.org/10.1090/s0025-5718-1978-0491431-9). Computes discrete logarithms modulo a prime in about √p operations without stored tables, the rho method that Panel 3 and the Challenge apply to curve groups as about √n additions; the paper also gives the kangaroo method for a logarithm known to lie in an interval.
- **Generic-group lower bound.** Victor Shoup. Lower Bounds for Discrete Logarithms and Related Problems. Advances in Cryptology – EUROCRYPT ’97, pp. 256–266, 1997. [doi:10.1007/3-540-69053-0_18](https://doi.org/10.1007/3-540-69053-0_18). The lower bound behind the Attack Challenge: a program that can only add opaque labels finds k after q additions with probability at most about q²/n, so the square-root cost of baby-step giant-step is also a lower bound for generic attacks.
- **Timing attacks on Diffie-Hellman implementations.** Paul C. Kocher. Timing Attacks on Implementations of Diffie-Hellman, RSA, DSS, and Other Systems. Advances in Cryptology — CRYPTO ’96, pp. 104–113, 1996. [doi:10.1007/3-540-68697-5_9](https://doi.org/10.1007/3-540-68697-5_9). Timing attacks on implementations of Diffie-Hellman, RSA and DSS; What Can Go Wrong describes the same kind of leak for a variable-time double-and-add loop, whose running time reveals bits of the secret scalar.
- **Survey of elliptic-curve discrete-log algorithms.** Steven D. Galbraith, Pierrick Gaudry. Recent progress on the elliptic curve discrete logarithm problem. Designs, Codes and Cryptography 78(1), pp. 51–72, 2015. [doi:10.1007/s10623-015-0146-7](https://doi.org/10.1007/s10623-015-0146-7). Reviews recent progress on the elliptic-curve discrete logarithm problem; background for weighing new attack claims, such as those in the Panel 3 research note, against the generic Pollard rho bound.
- **Overview article.** CEO Economy (10 December 2026). [CEO Economy: Elliptic curve cryptography explained](https://ceoeconomy.com/article/elliptic-curve-cryptography-explained-ecdsa-bitcoin-quantum). Secondary overview of the arithmetic, applications and recent reporting; the dated primary sources below establish the scope of official actions. Use the primary references for exact technical details.
- **Comparison article.** Ashutoshkumarsingh (25 January 2026). [Ashutoshkumarsingh: Explaining secp256k1 vs P-256](https://ashutoshkumars1ngh.medium.com/explaining-secp256k1-vs-p-256-secp256r1-7de00ce834a9). Secondary comparison. Its deployment recommendations predate the December policy changes; use the primary specifications and dated notices for those decisions.
- **Curve status notice.** Shared Crypto Lab notice, reviewed 31 December 2026. [Curve status · Dec 2026 — shared text and primary sources](https://github.com/systemslibrarian/crypto-lab/blob/main/docs/curve-status-2026-12.md). OFFICIAL ACTION, REPORTED, and NOT NAMED remain distinct; source-access details are recorded in the shared text. Its links remain available after dismissal of the notice.
- **Chrome policy on P-256 CA keys.** Chrome Root Program announcement. [Chrome Root Program: P-256 CA keys](https://groups.google.com/a/ccadb.org/g/public/c/E4M_IG6VT_o). Scope, timing, and the distinction between CA and leaf keys, including intermediates.
- **Ethereum Foundation advisory.** Published 6 December 2026. [Ethereum Foundation: BN254 warning](https://blog.ethereum.org/2026/12/06/bn254-security-warning). A separate advisory, not a finding about the curves demonstrated here.

<!-- END GENERATED FURTHER READING -->

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [Point Arithmetic](https://systemslibrarian.github.io/crypto-lab-ec-point-arithmetic/)
- [Key Exchange](https://systemslibrarian.github.io/crypto-lab-key-exchange/)
- [Curve448](https://systemslibrarian.github.io/crypto-lab-curve448/)
- [X3DH Wire](https://systemslibrarian.github.io/crypto-lab-x3dh-wire/)
- [Ratchet Wire](https://systemslibrarian.github.io/crypto-lab-ratchet-wire/)
- [Hybrid Wire](https://systemslibrarian.github.io/crypto-lab-hybrid-wire/)

<!-- END GENERATED RELATED DEMOS -->

---

_Part of the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite._

_"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31_
