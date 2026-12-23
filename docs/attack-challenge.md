# Attack Challenge: find k from Q = k·G

Worksheet for instructors and students. The challenge is the **Attack Challenge**
section at the end of the live page. It runs in the shared Crypto Lab student
runner (`crypto-lab-hidden-bit`), pinned at a reviewed commit.

## The game

This is the discrete-log search in the generic group model (Shoup, 1997).

1. Each game draws k uniformly from 1 to n − 1 with `crypto.getRandomValues`
   and publishes Q = k·G.
2. The program never sees coordinates. Every point is a random 16-hex-digit
   label, and equal points always get equal labels.
3. `info(null)` is free. The only operation is `add({ a, b })`, which spends
   1 of the budget.
4. **It wins by returning k**, a whole number from 1 to n − 1. The checker
   computes k·G with the lab's own arithmetic and compares it with Q.
5. The first error stops the batch: an addition past the budget, a label that
   this game did not give, an answer outside 1 to n − 1, an exception, more
   than 1,024 calls in one game, or a game that takes more than 2 seconds.

| Exercise (as the page names it) | Curve                       | Order n | Budget |
| ------------------------------- | --------------------------- | ------- | ------ |
| 599 points, 600 additions       | y² = x³ + 3x + 2 mod 601    | 599     | 600    |
| 64,621 points, 600 additions    | y² = x³ + 2x + 5 mod 65029  | 64,621  | 600    |
| Control: only 64 additions      | the same 64,621-point curve | 64,621  | 64     |

Both orders are prime. The tests check that each generator lies on its curve
and that n·G = O.

## Predictions, worked out before the code

| Program                        | Exercise      | Predicted success                          |
| ------------------------------ | ------------- | ------------------------------------------ |
| Walk G, 2G, 3G, …              | 599 points    | 1 (k ≤ 598 needs at most 597 additions)    |
| Same                           | 64,621 points | 601/64,620 ≈ 0.93% (covers k ≤ 601)        |
| Baby-step giant-step, m = 255  | 64,621 points | 1 (at most 521 additions)                  |
| Same program, shrunk to m = 16 | Control       | 736/64,620 ≈ 1.1% (covers exactly k ≤ 736) |

In the generic group model no program that makes q additions succeeds with
probability much above q²/n (Shoup, 1997): about 6% for q = 64. That is the
reason a curve with about 2^256 points offers only about 128-bit security.

## How the checker is tested

`src/dlog-challenge.test.ts` covers the following:

- **The groups.** Both are sound, each exercise publishes its own order and
  budget, and k is sampled uniformly by rejection.
- **The randomness.** k and the labels come from `crypto.getRandomValues` and
  change in every game.
- **The challenge.** Q is k·G and only k is accepted.
- **The labels.** They are consistent, different points get different labels
  (a label already taken is drawn again), and repeated addition of G reaches Q
  at k.
- **The rules.** The budget is enforced and its failure is sticky. Unknown
  labels, malformed calls and answers outside 1 to n − 1 are refused with exact
  messages. No answer is scored while a query is outstanding. The game closes
  after the answer and when the page disposes of it.
- **The outcome.** A win and a loss have their own title, detail, transcript
  and record.
- **The worked programs.** They meet each coverage boundary exactly, for
  example k = 736 found and k = 737 not.

`src/student-challenge.test.ts` checks that the panel explains the success rate
as finding k (the shared runner's own sentence speaks of messages and tags).

`npm run test:student-mutations` applies 20 mutations to the challenger and the
panel. Each must be caught by its named owning assertion. The evidence is in
`docs/evidence/student-challenge-mutations.json` and in each CI run's artifact.
