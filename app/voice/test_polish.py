"""Polish cue checks with no voicebank, audio, or external process except Python."""
import json
from pathlib import Path
import subprocess
import sys
import unittest


class PolishCueTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = Path(__file__).parent.resolve()
        script = """
import sys
sys.path.insert(0, sys.argv[1])
from clanker_voice import polish_tokens, polish_word, reply, to_phrases
words = ['szczęść','przy','bóg','piasek','kąt','rękę','matematyka','do','wiatr']
reply({word: [polish_tokens(word), polish_word(word)] for word in words})
reply(to_phrases('Nad rzeką, przy domu?', 'pl'))
reply(to_phrases('Hi, hello!', 'en'))
reply(to_phrases('re\u0328ke\u0328.', 'pl'))
"""
        result = subprocess.run([sys.executable, "-B", "-c", script, str(source)], capture_output=True,
                                text=True, check=True, timeout=15)
        cls.words, cls.phrases, cls.english, cls.decomposed = [json.loads(row) for row in result.stdout.splitlines()]

    def test_sibilants_and_final_devoicing_preserve_short_attacks(self):
        phones, cues = self.words["szczęść"]
        self.assertEqual(phones, ["sz", "cz", "e", "N", "ś", "ć"])
        self.assertEqual([cue[0][0] for cue in cues], ["しゅ", "ちぇ", "ん", "しゅ", "ちゅ"])
        self.assertEqual([cue[1] for cue in cues], [False, True, False, False, False])
        self.assertEqual(self.words["przy"][0], ["p", "sz", "y"])
        self.assertEqual(self.words["bóg"][0], ["b", "u", "k"])
        self.assertFalse(self.words["bóg"][1][-1][1])

    def test_softening_and_nasality_do_not_add_spurious_stressed_vowels(self):
        self.assertEqual(self.words["piasek"][0], ["py", "a", "s", "e", "k"])
        self.assertEqual([cue[2] for cue in self.words["piasek"][1] if cue[1]], [True, False])
        self.assertEqual(self.words["kąt"][0], ["k", "o", "N", "t"])
        self.assertEqual(self.words["rękę"][0], ["r", "e", "N", "k", "e"])
        self.assertEqual(self.decomposed[0][0], self.words["rękę"][1])
        self.assertIn("びゃ", self.words["wiatr"][1][0][0])

    def test_phrase_boundaries_and_stress(self):
        self.assertEqual([ending for _, ending in self.phrases], [",", "?"])
        self.assertEqual([cue[2] for cue in self.words["matematyka"][1] if cue[1]], [False, False, True, False, False])
        self.assertFalse(any(cue[2] for cue in self.words["do"][1]))
        self.assertEqual(self.english, [[["hi"], ","], [["he", "ru", "ro"], "!"]])


if __name__ == "__main__":
    unittest.main()
