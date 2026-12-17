import unittest
import numpy as np
from app.analyzer import MusicAnalyzer, representative_start


class SignalTest(unittest.TestCase):
    def test_onsets_need_contrast(self):
        beats = np.arange(5, 100, 10)
        envelope = np.ones(100)
        self.assertEqual(MusicAnalyzer._beat_strength(envelope, beats), 0)
        envelope[beats] = 4
        moderate = MusicAnalyzer._beat_strength(envelope, beats)
        envelope[beats] = 20
        strong = MusicAnalyzer._beat_strength(envelope, beats)
        self.assertTrue(0 < moderate < strong < 1)

    def test_long_intro_does_not_dominate(self):
        sr = 100
        audio = np.concatenate([np.zeros(30 * sr), np.tile(np.arange(sr), 120)])
        self.assertGreater(representative_start(audio, sr), 0)
        self.assertEqual(representative_start(audio[:sr * 45], sr), 0)
