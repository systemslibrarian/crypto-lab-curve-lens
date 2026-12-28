"""The Curve Lens Challenge game, for practice on your own computer.

This is the same game as on the page: the same three exercises, the same curves,
the same way of drawing k and the labels, and the same rules and messages. It is
written again in plain Python from the lab's TypeScript game. Both must reproduce
fixtures/games.json.

The curves are far too small for real use. Do not protect anything with them.
"""

from __future__ import annotations

import secrets

MAX_CALLS = 1024  # calls to info and add in one game, as on the page

# Each curve is y^2 = x^3 + a*x + b over the whole numbers mod p. G has prime order.
SMALL_CURVE = {"p": 601, "a": 3, "b": 2, "G": (0, 222), "order": 599}
MEDIUM_CURVE = {"p": 65029, "a": 2, "b": 5, "G": (0, 19672), "order": 64621}

EXERCISES = {
    "small": {"curve": SMALL_CURVE, "budget": 600, "title": "599 points, 600 additions"},
    "medium": {"curve": MEDIUM_CURVE, "budget": 600, "title": "64,621 points, 600 additions"},
    "starved": {"curve": MEDIUM_CURVE, "budget": 64, "title": "Control: only 64 additions"},
}


def add_points(curve, left, right):
    """The sum of two points. None is the point at infinity, O."""
    if left is None:
        return right
    if right is None:
        return left
    p = curve["p"]
    x1, y1 = left
    x2, y2 = right
    if x1 == x2 and (y1 + y2) % p == 0:
        return None
    if left == right:  # the tangent
        slope = (3 * x1 * x1 + curve["a"]) * pow(2 * y1, -1, p) % p
    else:  # the line through both points
        slope = (y2 - y1) * pow(x2 - x1, -1, p) % p
    x3 = (slope * slope - x1 - x2) % p
    return x3, (slope * (x1 - x3) - y1) % p


def multiply(curve, k, point):
    """k*point, by doubling and adding."""
    total = None
    while k > 0:
        if k & 1:
            total = add_points(curve, total, point)
        point = add_points(curve, point, point)
        k >>= 1
    return total


def draw_scalar(order, random_bytes):
    """A whole number from 1 to order - 1. Each one is equally likely."""
    span = order - 1
    limit = 2**32 // span * span
    while True:
        value = int.from_bytes(random_bytes(4), "big")
        if value < limit:  # otherwise small numbers would come up a little more often
            return 1 + value % span


class Game:
    """One game with its own secret k. Make a new Game for every trial."""

    def __init__(self, exercise, random_bytes=secrets.token_bytes):
        if exercise not in EXERCISES:
            raise ValueError("Unknown exercise. Use small, medium or starved.")
        self.curve = EXERCISES[exercise]["curve"]
        self.order = self.curve["order"]
        self.budget = EXERCISES[exercise]["budget"]
        self.additions = 0
        self._random_bytes = random_bytes
        self._label_of = {}
        self._point_of = {}
        self._calls = 0
        self._closed = False
        self._failure = None
        self.secret = draw_scalar(self.order, random_bytes)
        self._target = multiply(self.curve, self.secret, self.curve["G"])
        self._G = self._label(self.curve["G"])
        self._Q = self._label(self._target)

    # --- the two calls that your program can make ---

    def info(self, argument):
        """info(None) returns {"order": ..., "budget": ..., "G": ..., "Q": ...}. It is free."""
        self._check_open()
        self._count_call()
        if argument is not None:
            self._fail(TypeError("Call info(None)."))
        return {"order": self.order, "budget": self.budget, "G": self._G, "Q": self._Q}

    def add(self, argument):
        """add({"a": label, "b": label}) returns the label of the sum. It costs one addition."""
        self._check_open()
        self._count_call()
        if not isinstance(argument, dict):
            self._fail(TypeError('add expects {"a": label, "b": label}.'))
        left = self._known(argument.get("a"))
        right = self._known(argument.get("b"))
        if self.additions >= self.budget:
            self._fail(ValueError(f"This game allows at most {self.budget} additions."))
        self.additions += 1
        return self._label(add_points(self.curve, left, right))

    # --- the judge ---

    def check(self, answer):
        """True for a win: k·G must be Q. The game is over after this."""
        self._check_open()
        number = isinstance(answer, (int, float)) and not isinstance(answer, bool)
        if not number or answer != answer or not 1 <= answer < self.order or answer != int(answer):
            self._fail(TypeError(f"Return k as an integer from 1 to {self.order - 1}."))
        self._closed = True
        return multiply(self.curve, int(answer), self.curve["G"]) == self._target

    def explain(self, won):
        """The result of a finished game, in the page's words."""
        if won:
            return "Discrete log recovered: k·G = Q", f"You returned the secret k = {self.secret}."
        return "Not the discrete log", f"Your k·G is not Q. The secret was k = {self.secret}."

    # --- the rules ---

    def _label(self, point):
        """The label of this point: 16 random hex digits, drawn once for each point."""
        while point not in self._label_of:
            label = self._random_bytes(8).hex()
            if label not in self._point_of:  # a label that is taken is drawn again
                self._label_of[point] = label
                self._point_of[label] = point
        return self._label_of[point]

    def _known(self, label):
        if not isinstance(label, str) or label not in self._point_of:
            self._fail(TypeError("Pass labels this game has given you."))
        return self._point_of[label]

    def _count_call(self):
        self._calls += 1
        if self._calls > MAX_CALLS:
            self._fail(RuntimeError(f"A game allows at most {MAX_CALLS} calls."))

    def _check_open(self):
        if self._failure:  # the first broken rule ends the game, even when a program catches it
            raise self._failure
        if self._closed:
            raise RuntimeError("This game is already closed.")

    def _fail(self, error):
        self._failure = error
        raise error


def new_game(exercise):
    """A fresh game with a new random secret."""
    return Game(exercise)
