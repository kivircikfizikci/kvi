import unittest

from darkwar_sync import classify_response_payload, is_state_player_power_ranking


class RankingClassificationTests(unittest.TestCase):
    def test_accepts_state_cp_with_hq_level(self):
        rows = [
            {"uid": "1", "name": "Alpha", "rank": 1, "power": 220_000_000, "lv": 30},
            {"uid": "2", "name": "Bravo", "rank": 2, "power": 180_000_000, "lv": 29},
        ]
        responses = {}
        classify_response_payload(responses, {"serverRanking": rows})
        self.assertTrue(is_state_player_power_ranking(rows))
        self.assertEqual(responses["server.rank:4"]["serverRanking"], rows)

    def test_rejects_other_power_ranking_without_hq_level(self):
        correct = {"serverRanking": [
            {"uid": "1", "name": "Alpha", "rank": 1, "power": 220_000_000, "lv": 30},
        ]}
        unrelated = {"serverRanking": [
            {"uid": "1", "name": "Alpha", "rank": 1, "power": 48_000_000},
        ]}
        responses = {}
        classify_response_payload(responses, correct)
        classify_response_payload(responses, unrelated)
        self.assertFalse(is_state_player_power_ranking(unrelated["serverRanking"]))
        self.assertIs(responses["server.rank:4"], correct)


if __name__ == "__main__":
    unittest.main()
