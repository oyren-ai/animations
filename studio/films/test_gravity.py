"""Replay the two Python simulations with the seeds used for the review cuts."""

from importlib import import_module
from itertools import pairwise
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


class InkDrum(TestCase):
    seed = 200
    configuration = "CLASSIC"
    expected = (720, 612)
    bursts = 2
    conversions = 15
    tolerance = 0.5

    @classmethod
    def setUpClass(cls):
        cls.p = import_module("studio.films.ink-reversal.physics")
        cls.timing = import_module("studio.films.ink-reversal.timing")
        cls.drum = getattr(cls.p, cls.configuration)
        cls.history, cls.hits, cls.last = cls.p.simulate(cls.seed, cls.drum)
        cls.frames, cls.audio, cls.finish = cls.timing.edit(
            cls.history, cls.hits, cls.last
        )

    def test_new_match_and_end_hold(self):
        teams = [[k for _, k, _, _ in frame.state] for frame in self.frames]
        self.assertEqual(counts(teams[0]), (2, 2, 2))
        self.assertTrue(all(sum(counts(row)) == 6 for row in teams))
        self.assertEqual((len(self.frames), self.finish), self.expected)
        self.assertEqual(counts(teams[self.finish - 1]), (0, 1, 5))
        self.assertTrue(all(counts(row) == (0, 0, 6) for row in teams[self.finish :]))

    def test_physical_clearances_and_fall(self):
        p = self.p
        drum = self.drum
        self.assertLess(drum.speed * drum.rotor_speed, 0)
        self.assertTrue(any(k == -2 and v > 950 for _, _, k, v in self.hits))
        # The opening is a measurable free fall, with no horizontal forcing.
        # The four outer slots start clear of the moving paddle in both cuts.
        for j in (0, 2, 3, 5):
            initial, later = self.history[0][j], self.history[12][j]
            self.assertAlmostEqual((later[2] - initial[2]).imag, 12 * p.G * p.STEP)
            self.assertEqual(later[2].real, initial[2].real)
        # Check the drawn mechanism and every piece to subpixel precision.
        for frame in self.frames:
            normals = p.shell(frame.time, drum)
            axis = p.rotor(frame.time, drum)
            for i, (pos, *_) in enumerate(frame.state):
                along = max(-drum.arm, min(drum.arm, p.dot(pos, axis)))
                self.assertGreaterEqual(
                    abs(pos - axis * along), drum.size + p.BLADE - self.tolerance
                )
                for j in range(i):
                    self.assertGreaterEqual(
                        abs(pos - frame.state[j][0]), 2 * drum.size - self.tolerance
                    )
                for j, n in enumerate(normals):
                    h = p.dot(pos, n)
                    self.assertLessEqual(h + drum.size, drum.apothem + self.tolerance)
                    if j % 2 == 0:
                        near = n * max(drum.apothem - drum.vane, min(h, drum.apothem))
                        self.assertGreaterEqual(
                            abs(pos - near), drum.size + p.RAIL - self.tolerance
                        )

    def test_speed_ramps_preserve_conversions_and_contact_times(self):
        from math import ceil

        frames = self.frames
        self.assertEqual(
            sum(a.rate == 1 and b.rate > 1 for a, b in pairwise(frames)), self.bursts
        )
        self.assertEqual(max(f.rate for f in frames), 2.5)
        self.assertTrue(all(a.time < b.time for a, b in pairwise(frames)))
        self.assertEqual(len(self.audio), len(self.hits))
        self.assertEqual(sum(k >= 0 for _, _, k, _ in self.audio), self.conversions)
        for (sec, _, kind, _), (source, *_) in zip(self.audio, self.hits):
            index = ceil(sec * self.p.FPS)
            contact = source + self.p.LEAD * self.p.STEP
            self.assertLessEqual(frames[index - 1].time, contact + 1e-9)
            self.assertGreaterEqual(frames[index].time, contact - 1e-9)
            if kind >= 0:
                self.assertEqual(frames[index].rate, 1)


class ExtendedInkDrum(InkDrum):
    seed = 2186
    configuration = "XL"
    expected = (1547, 1439)
    bursts = 5
    conversions = 30
    tolerance = 0.9

    def test_only_hard_hits_switch_teams(self):
        self.assertGreater(self.drum.size, self.p.CLASSIC.size)
        for _, _, kind, speed in self.audio:
            if kind >= 0:
                self.assertGreaterEqual(speed, self.drum.change_speed)
        self.assertTrue(
            any(k == -3 and v < self.drum.change_speed for _, _, k, v in self.audio)
        )

        def tally(f):
            return counts([k for _, k, _, _ in self.frames[f].state])

        self.assertEqual(tally(750), (1, 4, 1))
        self.assertEqual(
            next(f for f in range(len(self.frames)) if min(tally(f)) == 0), 1272
        )
