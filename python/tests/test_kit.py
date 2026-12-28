"""Checks for the game, the programs and run_game.py.

Run from the kit's folder: python3 -m unittest discover -s tests
"""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle as lab  # noqa: E402
import run_game  # noqa: E402

WALK = run_game.load_program(ROOT / "solutions" / "walk.py")
BABY_GIANT = run_game.load_program(ROOT / "solutions" / "baby_giant.py")
STARTER = run_game.load_program(ROOT / "starters" / "recover.py")
UNKNOWN = "deadbeefdeadbeef"


def game_with(exercise, k):
    """A game with this secret k. Every label is a different number."""
    count = iter(range(10**6))
    return lab.Game(exercise, lambda size: (k - 1 if size == 4 else next(count)).to_bytes(size, "big"))


def play(program, exercise, k):
    """Play one game in this process. Return the result and the number of additions."""
    game = game_with(exercise, k)
    return run_game.play(program(), exercise, game), game.additions


def program(source):
    """Start a small test program the way run_game.py does, with the page's helpers in scope."""
    return run_game.load_source(source, "<test>")()


class GameTests(unittest.TestCase):
    def test_replays_the_games_of_the_page(self):
        games = json.loads((ROOT / "fixtures" / "games.json").read_text(encoding="utf-8"))["games"]
        self.assertGreater(len(games), 30)
        for recorded in games:
            with self.subTest(recorded["name"]):
                draws = [bytes.fromhex(draw) for draw in recorded["draws"]]
                used = []

                def draw(size):
                    used.append(draws[len(used)])
                    self.assertEqual(len(used[-1]), size)
                    return used[-1]

                game = lab.Game(recorded["exercise"], draw)
                for step in recorded["steps"]:
                    call = {"info": game.info, "add": game.add, "answer": game.check}[step["call"]]
                    if "error" in step:
                        with self.assertRaises(Exception) as caught:
                            call(step["argument"])
                        self.assertEqual(str(caught.exception), step["error"])
                        continue
                    reply = call(step["argument"])
                    if step["call"] == "answer":
                        title, detail = game.explain(reply)
                        reply = {"won": reply, "title": title, "detail": detail, "additions": game.additions}
                        self.assertEqual(game.secret, recorded["secret"])
                    self.assertEqual(reply, step["reply"])
                self.assertEqual(used, draws)

    def test_each_generator_lies_on_its_curve_and_has_the_stated_prime_order(self):
        for curve in (lab.SMALL_CURVE, lab.MEDIUM_CURVE):
            x, y = curve["G"]
            self.assertEqual((y * y - x**3 - curve["a"] * x - curve["b"]) % curve["p"], 0)
            order = curve["order"]
            self.assertTrue(all(order % factor for factor in range(2, 255)))
            self.assertIsNone(lab.multiply(curve, order, curve["G"]))

    def test_every_game_has_a_new_secret_and_new_labels(self):
        games = [lab.new_game("medium") for _ in range(8)]
        self.assertGreater(len({game.secret for game in games}), 1)
        self.assertEqual(len({game.info(None)["G"] for game in games}), 8)

    def test_the_scalar_is_drawn_by_rejection(self):
        draws = [b"\xff\xff\xff\xff", bytes([0, 0, 0, 5])]
        self.assertEqual(lab.draw_scalar(599, lambda size: draws.pop(0)), 6)
        self.assertEqual(draws, [])
        self.assertEqual(lab.draw_scalar(599, lambda size: bytes(4)), 1)
        self.assertEqual(lab.draw_scalar(599, lambda size: (597).to_bytes(4, "big")), 598)

    def test_only_k_itself_wins(self):
        for answer in range(1, 599):
            self.assertEqual(game_with("small", 77).check(answer), answer == 77)

    def test_a_whole_float_counts_and_other_answers_are_refused(self):
        self.assertTrue(game_with("small", 77).check(77.0))  # on the page 77.0 arrives as 77
        for bad in (0, -1, 599, 0.0, 77.5, True, "77", b"M", [77], None, float("inf"), float("nan")):
            with self.assertRaisesRegex(TypeError, "^Return k as an integer from 1 to 598.$"):
                game_with("small", 77).check(bad)

    def test_a_game_stops_after_1024_calls(self):
        game = game_with("small", 77)
        for _ in range(1024):
            game.info(None)
        with self.assertRaisesRegex(RuntimeError, "at most 1024 calls"):
            game.info(None)

    def test_unknown_exercise(self):
        with self.assertRaisesRegex(ValueError, "small, medium or starved"):
            lab.new_game("large")


class ProgramTests(unittest.TestCase):
    """The worked programs meet the numbers that the page and the worksheet state."""

    def test_the_walk_finds_every_k_in_the_small_group(self):
        for k in range(1, 599):
            self.assertEqual(play(WALK, "small", k), (True, k - 1))

    def test_the_walk_covers_exactly_k_up_to_601_in_the_medium_group(self):
        self.assertEqual(play(WALK, "medium", 601), (True, 600))
        for k in (602, 64620):
            self.assertEqual(play(WALK, "medium", k), (False, 600))

    def test_baby_step_giant_step_finds_k_everywhere_with_at_most_521_additions(self):
        for k in (1, 2, 254, 255, 256, 510, 511, 12345, 64514, 64515, 64516, 64619, 64620):
            won, additions = play(BABY_GIANT, "medium", k)
            self.assertTrue(won, k)
            self.assertLessEqual(additions, 521)
        self.assertEqual(play(BABY_GIANT, "medium", 64620), (True, 521))
        for k in (1, 25, 26, 598):
            self.assertTrue(play(BABY_GIANT, "small", k)[0], k)

    def test_with_64_additions_it_covers_exactly_k_up_to_736(self):
        for k in range(1, 737):
            self.assertTrue(play(BABY_GIANT, "starved", k)[0], k)
        for k in (737, 738, 752, 753, 1000, 64619, 64620):
            self.assertEqual(play(BABY_GIANT, "starved", k), (False, 64))

    def test_the_starter_runs_and_finds_only_1_and_2(self):
        for exercise in lab.EXERCISES:
            for k in (1, 2, 3, 598):
                self.assertEqual(play(STARTER, exercise, k), (k < 3, 1))

    def test_the_programs_fit_a_narrow_screen(self):
        for name in ("starters/recover.py", "solutions/walk.py", "solutions/baby_giant.py"):
            for line in (ROOT / name).read_text(encoding="utf-8").splitlines():
                self.assertLessEqual(len(line), 41, f"{name}: {line}")


class RuleTests(unittest.TestCase):
    """run_game.py keeps the rules of the page."""

    def test_program_sees_only_info_and_add(self):
        oracle, _, _ = run_game.open_oracle(game_with("small", 77))
        self.assertEqual(dir(oracle), ["add", "info"])
        for name in ("secret", "check", "explain", "curve", "_point_of", "_target"):
            with self.assertRaisesRegex(AttributeError, "no method"):
                getattr(oracle, name)
        with self.assertRaisesRegex(AttributeError, "read-only"):
            oracle.budget = 10**6

    def test_first_broken_rule_ends_the_game_even_when_caught(self):
        for call, text in (
            ("oracle.info(1)", r"Call info\(None\)"),
            ("oracle.info()", r"Call info\(None\)"),
            ("oracle.add([G, G])", "add expects"),
            ("oracle.add({'a': G, 'b': 'x'})", "Pass labels this game has given you"),
            ("[oracle.add({'a': G, 'b': G}) for _ in range(65)]", "at most 64 additions"),
        ):
            caught = program(
                "def recover(oracle) -> int:\n    G = oracle.info(None)['G']\n"
                f"    try:\n        {call}\n    except Exception:\n        pass\n    return 77\n"
            )
            with self.subTest(call), self.assertRaisesRegex(Exception, text):
                run_game.play(caught, "starved", game_with("starved", 77))

    def test_an_exception_of_the_program_ends_the_game_only_when_it_is_not_caught(self):
        source = "def recover(oracle) -> int:\n    try:\n        return {{}}['k']\n    except {}:\n        return 77\n"
        self.assertTrue(run_game.play(program(source.format("KeyError")), "small", game_with("small", 77)))
        with self.assertRaises(KeyError):
            run_game.play(program(source.format("ValueError")), "small", game_with("small", 77))

    def test_answers_are_judged_as_the_page_sends_them(self):
        for answer, text in (("'77'", "Return k"), ("True", "Return k"), ("0", "Return k"), ("2**60", "too large to send"), ("None", "End it with return k")):
            with self.subTest(answer), self.assertRaisesRegex(Exception, text):
                run_game.play(program(f"def recover(oracle) -> int:\n    return {answer}\n"), "small")
        self.assertTrue(run_game.play(program("def recover(oracle):\n    return 77.0\n"), "small", game_with("small", 77)))

    def test_async_programs_must_await_every_call(self):
        source = "async def recover(oracle) -> int:\n    game = await oracle.info(None)\n    {}oracle.add({{'a': game['G'], 'b': game['G']}})\n    return 77\n"
        self.assertTrue(run_game.play(program(source.format("await ")), "small", game_with("small", 77)))
        with self.assertRaisesRegex(RuntimeError, "Await every oracle call before returning your result."):
            run_game.play(program(source.format("")), "small", game_with("small", 77))

    def test_the_page_entry_point_order_decides_which_function_runs(self):
        helper = "def {}(x):\n    return x * 2\n\ndef recover(oracle) -> int:\n    return 77\n"
        self.assertEqual(program(helper.format("forge")).__name__, "forge")
        self.assertEqual(program(helper.format("predict")).__name__, "recover")

    def test_run_game_command(self):
        def run(*arguments):
            return subprocess.run([sys.executable, "-B", "run_game.py", *arguments], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=120)

        result = run("solutions/baby_giant.py", "--exercise", "medium", "--trials", "3")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("64,621 points, 600 additions: 3 wins in 3 games", result.stdout)
        self.assertEqual(result.stdout.count("You returned the secret k = "), 3)
        with tempfile.TemporaryDirectory() as folder:
            wrong = Path(folder) / "wrong.py"
            wrong.write_text("def recover(oracle) -> int:\n    return 599\n", encoding="utf-8")
            result = run(str(wrong), "--trials", "3")
        self.assertEqual(result.returncode, 1)
        self.assertIn("game 1 stopped: TypeError: Return k as an integer from 1 to 598.", result.stdout)
        self.assertNotIn("success rate", result.stdout)
        for trials in ("0", "1001"):
            self.assertEqual(run("starters/recover.py", "--trials", trials).returncode, 2)


if __name__ == "__main__":
    unittest.main()
