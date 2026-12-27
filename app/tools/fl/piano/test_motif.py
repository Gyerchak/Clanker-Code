"""Small in-memory implementation of the FL API calls used by this script."""
from pathlib import Path
import runpy
import sys
import types
import unittest


class Note:
    def __init__(self, time=0, number=62, selected=False, muted=False, slide=False):
        self.time, self.number, self.length = time, number, 96
        self.velocity, self.selected = .8, selected
        self.muted, self.slide = muted, slide


class Score:
    PPQ, tsnum, tsden = 96, 4, 4
    timeline = (0, -1)

    def __init__(self):
        self.notes = []

    noteCount = property(lambda self: len(self.notes))

    def getNote(self, index):
        return self.notes[index]

    def getTimelineSelection(self):
        return self.timeline

    def addNote(self, note):
        self.notes.append(note)


class Dialog(dict):
    def __init__(self, title, description):
        super().__init__()

    def addInputCombo(self, name, items, default):
        assert 0 <= default < len(items)
        self[name] = default

    def addInputKnobInt(self, name, default, low, high):
        assert low <= default <= high
        self[name] = default

    def getInputValue(self, key):
        return self[key]


api = types.ModuleType("flpianoroll")
api.Note, api.ScriptDialog = Note, Dialog
sys.modules["flpianoroll"] = api
script = runpy.run_path(str(Path(__file__).with_name("Clanker-Code - Motif.pyscript")))


def run(score, **settings):
    api.score = score
    form = script["createDialog"]()
    assert settings.keys() <= form.keys()
    form.update(settings)
    script["apply"](form)
    return [(n.time, n.number, n.length, n.velocity) for n in score.notes]


class Motif(unittest.TestCase):
    def test_themes(self):
        versions = set()
        for theme in range(5):
            song = run(Score(), Theme=theme, Density=100)
            self.assertEqual(song, run(Score(), Theme=theme, Density=100))
            versions.add(tuple(song))
            self.assertEqual({time//384 for time, *_ in song}, set(range(4)))
            self.assertEqual(song[-1][1], 62)
            self.assertTrue(all(a[0]+a[2] <= b[0] for a, b in zip(song, song[1:])))
            for shift in (-24, 24):
                for time, pitch, length, velocity in run(Score(), Theme=theme, Bars=16,
                        Swing=33, Dynamics=100, Transpose=shift, Density=100):
                    self.assertTrue(0 <= time < time+length <= 16*384)
                    self.assertTrue(0 <= pitch <= 127 and 0 <= velocity <= 1)
        self.assertEqual(len(versions), 5)

    def test_append_and_timeline(self):
        score = Score()
        score.tsnum, score.tsden = 6, 8
        score.notes.append(Note(60))
        song = run(score)
        self.assertEqual(song[0], (60, 62, 96, .8))
        self.assertEqual(song[1][0], 288)
        score = Score()
        score.timeline = (35, 205)
        score.notes.append(Note(35))
        new = run(score, Density=100)[1:]
        self.assertTrue(new)
        self.assertTrue(all(35 <= t < t+d <= 205 for t, _, d, _ in new))
        self.assertFalse(any(t < 131 and p == 62 for t, p, *_ in new))

    def test_controls(self):
        base = run(Score(), Theme=2, Density=100, Swing=0)
        modified = run(Score(), Theme=2, Density=100, Swing=25, Transpose=3)
        self.assertEqual(modified[2][0]-base[2][0], 12)
        self.assertEqual(modified[2][1]-base[2][1], 3)
        self.assertEqual(len(run(Score(), Density=0)), 8)
        self.assertNotEqual(base, run(Score(), Theme=2, Density=100, Swing=0, Seed=12))

    def test_selected_only(self):
        score = Score()
        score.notes = [Note(), Note(selected=True, muted=True), Note(selected=True, slide=True)]
        before = [vars(n).copy() for n in score.notes]
        run(score, Action=1)
        self.assertEqual(before, [vars(n) for n in score.notes])
        score.notes.extend([Note(48, 69, True), Note(48, 72, True)])
        run(score, Action=1, Swing=33)
        self.assertEqual(before, [vars(n) for n in score.notes[:3]])
        self.assertEqual(score.notes[3].time, score.notes[4].time)
        for note in score.notes[3:]:
            self.assertGreater(note.time, 48)
            self.assertEqual(note.time+note.length, 144)
            self.assertNotEqual(note.velocity, .8)
            self.assertTrue(note.selected)


if __name__ == "__main__":
    unittest.main()
