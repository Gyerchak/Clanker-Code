"""Offline acoustic checks. Use only generated PCM and a temporary CV bank."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
import wave
from pathlib import Path

import numpy as np
from delivery import gain, measure


class DeliveryTests(unittest.TestCase):
    def test_silence_and_short_input(self):
        self.assertIsNone(measure(np.zeros(16000), 0))
        self.assertIsNone(measure(np.ones(1000), 1))

    def test_rising_falling_and_pause(self):
        time = np.arange(16000) / 16000
        low = 0.2 * np.sin(2 * np.pi * 140 * time)
        high = 0.2 * np.sin(2 * np.pi * 190 * time)
        for start, end, pitch in [(low, high, "rising"), (high, low, "falling"), (low, low, "steady")]:
            result = measure(np.concatenate((start, np.zeros(8000), end)), 5)
            self.assertEqual(result["pauses"], 1)
            self.assertEqual(result["wpm"], 120)
            self.assertEqual(result["pitch"], pitch)
            self.assertAlmostEqual(result["level"], -17, delta=1)

    def test_level_change(self):
        time = np.arange(16000) / 16000
        tone = 0.2 * np.sin(2 * np.pi * 140 * time)
        self.assertEqual(measure(np.concatenate((tone, tone / 4)), 2)["levelChange"], "quieter ending")

    def test_peak_limiter(self):
        sample = np.array([-0.9, 0.2, 0.4])
        self.assertLessEqual(max(abs(gain(sample, 10))), 0.99001)
        self.assertFalse(gain(sample, 0).any())
        np.testing.assert_allclose(gain(sample, 0.5), sample / 2)

    def test_rvc_worker_forwards_settings_and_scales_final_output(self):
        # A local test double avoids deserializing third-party model weights.
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            backend = root / "rvc" / "infer"
            backend.mkdir(parents=True)
            (backend / "infer.py").write_text("""
import shutil
class VoiceConverter:
    def convert_audio(self, **kwargs):
        assert kwargs["pitch"] == 2
        assert kwargs["index_rate"] == 0.75
        assert kwargs["protect"] == 0.2
        assert kwargs["model_path"] == "test.pth"
        assert kwargs["index_path"] == "test.index"
        shutil.copyfile(kwargs["audio_input_path"], kwargs["audio_output_path"])
""", encoding="utf-8")
            with wave.open(str(root / "source.wav"), "wb") as w:
                w.setparams((1, 2, 24000, 0, "NONE", ""))
                w.writeframes(np.full(240, 16000, dtype=np.int16).tobytes())
            req = {"id": 1, "in": "source.wav", "out": "out.wav", "model": "test.pth", "index": "test.index",
                   "pitch": 2, "indexRate": 0.75, "protect": 0.2, "volume": 0.5}
            result = subprocess.run([sys.executable, "-B", str(Path(__file__).with_name("clanker_voice.py")), "rvc", "--applio", temp],
                                    input=json.dumps(req) + "\n", text=True, capture_output=True, check=True, timeout=30)
            self.assertTrue(json.loads(result.stdout.splitlines()[-1])["ok"], result.stdout)
            with wave.open(str(root / "out.wav"), "rb") as w:
                self.assertAlmostEqual(np.frombuffer(w.readframes(1), dtype=np.int16)[0], 8000, delta=2)

    @unittest.skipUnless(shutil.which("rubberband"), "rubberband is optional")
    def test_talking_and_singing_with_synthetic_bank(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            source = np.sin(np.arange(22050) * (2 * np.pi * 311 / 44100))
            with wave.open(str(root / "a.wav"), "wb") as w:
                w.setparams((1, 2, 44100, 0, "NONE", ""))
                w.writeframes((source * 10000).astype(np.int16).tobytes())
            (root / "oto.ini").write_text("a.wav=あ,0,50,0,0,0", encoding="cp932")
            requests = [
                {"id": i, "text": "a.", "style": style, "singer": str(root), "singingStyle": articulation,
                 "out": str(root / f"{i}.wav"), "volume": 0.5, "intensity": 1.0, "expressivity": 1.0}
                for i, (style, articulation) in enumerate([("talking", "natural"), ("singing", "brisk"), ("singing", "held")], 1)
            ]
            result = subprocess.run([sys.executable, "-B", str(Path(__file__).with_name("clanker_voice.py")), "utau"],
                                    input="".join(json.dumps(r) + "\n" for r in requests), text=True, capture_output=True,
                                    check=True, timeout=30)
            rows = [json.loads(row) for row in result.stdout.splitlines()][1:]
            self.assertEqual(len(rows), 3)
            self.assertTrue(all(row["ok"] for row in rows), rows)
            self.assertLess(rows[0]["seconds"], rows[1]["seconds"])
            self.assertLess(rows[1]["seconds"], rows[2]["seconds"])
            with wave.open(requests[0]["out"], "rb") as w:
                peak = np.max(np.abs(np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)))
                self.assertAlmostEqual(peak / 32767, 0.45, delta=0.001)


if __name__ == "__main__":
    unittest.main()
