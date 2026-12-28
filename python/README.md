# Curve Lens Python kit

This kit plays the same games as the Challenge on the page, on your own computer.
You need Python 3.9 or newer. There is nothing to install.

## Start here

1. Open `starters/recover.py` and read it. It asks for the facts of the game and makes one addition for you.
2. Run it. It tests only k = 1 and k = 2, so it loses almost every game.

   ```sh
   python3 run_game.py starters/recover.py --exercise small
   ```

3. Change the program until it wins. Then try it with `--exercise medium` and `--exercise starved`.

On Windows, type `py` instead of `python3`.

## The game

Your file defines `recover(oracle) -> int`. Every game draws a fresh secret `k`, a whole number
from 1 to order − 1, and computes the point `Q = k·G`. You never see coordinates. Each point has a
label: a random name of 16 hex digits. Equal points always have equal labels.

- `oracle.info(None)` returns `{"order": ..., "budget": ..., "G": ..., "Q": ...}`. The first two are
  numbers, the last two are labels. It is free.
- `oracle.add({"a": label, "b": label})` returns the label of the sum of two points. It costs 1 of
  the budget.
- Return `k` as a whole number.

You win a game when `k·G = Q`, that is, when you return the secret `k`.

| `--exercise` | Exercise on the page         | Curve                      | Order  | Budget        |
| ------------ | ---------------------------- | -------------------------- | ------ | ------------- |
| `small`      | 599 points, 600 additions    | y² = x³ + 3x + 2 mod 601   | 599    | 600 additions |
| `medium`     | 64,621 points, 600 additions | y² = x³ + 2x + 5 mod 65029 | 64,621 | 600 additions |
| `starved`    | Control: only 64 additions   | the same curve             | 64,621 | 64 additions  |

`run_game.py` prints your number of wins, the success rate with a 95% interval, and the largest
number of additions that a game used. Add `--trials 100` to play more games. The default is 20 and
the largest number is 1,000 (the page allows 200).

## The rules

The first broken rule ends the run with an error, even when your program catches the error. It is
not a win and not a loss. As on the page, these things break a rule:

- an addition past the budget;
- a label that this game did not give you;
- an answer that is not a whole number from 1 to order − 1;
- more than 1,024 calls in one game;
- more than 4 seconds in one game.

Two more rules, the same as on the page:

- If you write `async def recover(oracle)`, put `await` in front of every oracle call.
  A call without `await` ends the run with an error.
- Do not give a helper function the name `forge` or `adversary`. The page runs the first of
  `adversary`, `forge` and `recover` that your file defines, so it would run that helper instead.

## What is in the kit

- `starters/recover.py`: the program for you to finish. It is the same as the starter on the page.
- `solutions/`: `walk.py` and `baby_giant.py`, the worked programs from the page. Try the exercises
  yourself first.
- `oracle.py`: the game. It holds the curves, the secret, the labels, the budget and the check of
  your answer.
- `run_game.py`: plays the games and counts the wins. As on the page, your program gets only `info`
  and `add`, and the helpers `hex`, `xor`, `blocks`, `concat`, `equal`, `complement` and `fill` are
  in scope. You do not need them for this game.
- `labkit/`: the helper functions, and the code that runs your program in its own process. You do
  not need to read them.
- `tests/` and `fixtures/`: checks for the kit itself. Run them with
  `python3 -m unittest discover -s tests`. `fixtures/games.json` holds games that the page's own
  code played. The kit must give the same labels, replies, errors and results.

As on the page, your program runs in its own Python process. The secret and the points stay in the
other process.

This kit is small teaching code. Its curves are far too small to protect anything.
