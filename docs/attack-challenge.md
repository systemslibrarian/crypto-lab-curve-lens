# Challenge: find k from Q = k·G

Worksheet for instructors and students. The Challenge is the last section of
the [live page](https://systemslibrarian.github.io/crypto-lab-curve-lens/#challenge).
Students write a Python program in the browser. It runs in the shared Crypto Lab
student runner (`crypto-lab-hidden-bit`), pinned at a reviewed commit. The page
loads Python from this site, and only after the first Run.

- Kind: Recover. Level: Intermediate.
- The same games also run at home, with the
  [Python kit](https://systemslibrarian.github.io/crypto-lab-curve-lens/curve-lens-python-kit.zip).
  It needs Python 3.9 or newer and nothing else. Its source is in `python/`.

## The game

This is the discrete-log search in the generic group model (Shoup, 1997).

1. Each game draws k uniformly from 1 to n − 1 with `crypto.getRandomValues`
   and publishes Q = k·G.
2. The program never sees coordinates. Every point is a random 16-hex-digit
   label, and equal points always get equal labels.
3. The program is a function `recover(oracle) -> int`.
   - `oracle.info(None)` is free. It returns a dict with `"order"`, `"budget"`,
     `"G"` and `"Q"`.
   - `oracle.add({"a": label, "b": label})` returns the label of the sum. It
     spends 1 of the budget. No other operation exists.
4. **It wins by returning k**, a whole number from 1 to n − 1. The checker
   computes k·G with the lab's own arithmetic and compares it with Q.
5. The first broken rule stops the batch, even when the program catches the
   error: an addition past the budget, a label that this game did not give, an
   answer outside 1 to n − 1, more than 1,024 calls in one game, or a game that
   takes more than 4 seconds.
6. An exception that the program's own code raises, such as a `KeyError`, stops
   the batch only when the program does not catch it.

| Exercise (as the page names it) | Curve                       | Order n | Budget |
| ------------------------------- | --------------------------- | ------- | ------ |
| 599 points, 600 additions       | y² = x³ + 3x + 2 mod 601    | 599     | 600    |
| 64,621 points, 600 additions    | y² = x³ + 2x + 5 mod 65029  | 64,621  | 600    |
| Control: only 64 additions      | the same 64,621-point curve | 64,621  | 64     |

Both orders are prime. The tests check that each generator lies on its curve
and that n·G = O.

A batch has 10 to 200 games. The default is 20. **Step one** plays a single game.

## Suggested steps

1. Walk the multiples of G in Panel 3, Break the Discrete Log. Then write the
   same walk as a Python program.
2. Predict its success rate on the 599-point group and on the 64,621-point
   group. Then run both.
3. Write baby-step giant-step. Predict the largest number of additions it needs.
4. Run it on the control, with only 64 additions. Compare the result with the
   q²/n bound.

## Predictions, worked out before the code

| Program                        | Exercise      | Predicted success                          |
| ------------------------------ | ------------- | ------------------------------------------ |
| Walk G, 2G, 3G, …              | 599 points    | 1 (k ≤ 598 needs at most 597 additions)    |
| Same                           | 64,621 points | 601/64,620 ≈ 0.93% (covers k ≤ 601)        |
| Baby-step giant-step, m = 255  | 64,621 points | 1 (at most 521 additions)                  |
| Same program, shrunk to m = 16 | Control       | 736/64,620 ≈ 1.1% (covers exactly k ≤ 736) |
| Starter, not changed           | 599 points    | 2/598 ≈ 0.33% (tests only k = 1 and k = 2) |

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

`tests/worked-programs.test.ts` plays the Python programs of the page against the
page's own game. They meet each coverage boundary exactly, for example k = 736
found and k = 737 not.

`tests/python-kit.test.ts` checks that the kit has the same programs, curves,
budgets and helpers as the page. It replays recorded games
(`python/fixtures/games.json`) with the page's game, and it runs the kit's own
tests, which replay the same games with `python/oracle.py`. These two files need
`python3`. Without it they fail; they are never skipped.

`src/student-challenge.test.ts` checks the panel: Python only, the standard name,
a success rate that is explained as finding k, a quick reference that says the
answer is a number, and links with the old names.

`e2e/student-challenge.spec.ts` runs real Python in a browser: the worked
programs, the refusals, each rule that stops a batch, exceptions that a program
catches itself, an endless loop, the share link and the phone width.

`npm run test:student-mutations` applies 32 mutations to the game, the panel,
the worked programs and the kit. Each must be caught by its named owning
assertion. The evidence is in `docs/evidence/student-challenge-mutations.json`
and in each CI run's artifact.
