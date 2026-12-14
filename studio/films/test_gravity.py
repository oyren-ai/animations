"""Replay the two Python simulations with the seeds used for the review cuts."""

from importlib import import_module
from unittest import TestCase


def counts(teams):
    return tuple(teams.count(k) for k in range(3))


class GravityFilms(TestCase):
    def test_prism(self):
        motion = import_module("studio.films.prism-gravity.motion")
        frames, changes, _, finish = motion.simulate(70)
        self.assertEqual(len(changes), 72)
        self.assertEqual(counts(frames[0][1]), (4, 4, 4))
        self.assertEqual(counts(frames[366][1]), (1, 1, 10))
        step = round(finish / motion.STEP)
        self.assertEqual(step, 830)
        self.assertGreater(len(set(frames[step][1])), 1)
        self.assertTrue(
            all(counts(team) == (0, 12, 0) for _, team in frames[step + 1 :])
        )
        for _, team in frames:
            self.assertEqual(sum(counts(team)), 12)

    def test_ink(self):
        physics = import_module("studio.films.ink-reversal.physics")
        history, hits, finish = physics.simulate(23)
        self.assertEqual((len(history), finish), (955, 846))
        teams = [[team for _, team, _ in state] for state in history]
        self.assertEqual(counts(teams[0]), (6, 6, 6))
        self.assertEqual(counts(teams[round(physics.FLIP * physics.FPS)]), (2, 8, 8))
        self.assertGreater(len(set(teams[finish - 1])), 1)
        self.assertTrue(all(counts(row) == (0, 0, 18) for row in teams[finish:]))
        for row in teams:
            self.assertEqual(sum(counts(row)), 18)
        self.assertTrue(
            any(t > physics.FLIP and winner >= 0 for t, _, winner, _ in hits)
        )
