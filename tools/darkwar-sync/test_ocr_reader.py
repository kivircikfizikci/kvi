import unittest

from ocr_reader import OcrAccumulator, OcrToken, build_game_data, parse_member_tokens, parse_ranking_tokens


def token(text, left, top, right, bottom, confidence=0.99):
    return OcrToken(text, confidence, left, top, right, bottom)


class OcrReaderTests(unittest.TestCase):
    def test_state_ranking_parses_tag_name_and_large_value(self):
        rows = parse_ranking_tokens([
            token("[5RP]Let It B3", 210, 110, 330, 136),
            token("593,158,376", 570, 112, 670, 136),
            token("65", 105, 780, 135, 805),
            token("[ASM]my account", 210, 780, 360, 805),
            token("141,763,016", 565, 780, 670, 805),
        ], (784, 842), "state_player_power")
        self.assertEqual(rows, [{
            "name": "Let It B3", "tag": "5RP", "value": 593_158_376,
            "confidence": 0.99, "screenY": 124.0,
        }])

    def test_member_card_splits_level_and_power(self):
        rows = parse_member_tokens([
            token("R3", 120, 420, 150, 447),
            token("kivircikfizikci", 275, 470, 380, 489),
            token("A29141.76M", 260, 490, 360, 509),
            token("Online", 260, 510, 310, 528),
        ], (800, 842))
        self.assertEqual(rows[0]["name"], "kivircikfizikci")
        self.assertEqual(rows[0]["level"], 29)
        self.assertEqual(rows[0]["power"], 141_760_000)
        self.assertEqual(rows[0]["allianceRank"], "R3")

    def test_accumulator_deduplicates_overlapping_frames(self):
        accumulator = OcrAccumulator("state_player_power")
        row = {"name": "RockLets", "tag": "ASM", "value": 309_210_264, "confidence": 0.95}
        accumulator.add([row, {**row, "confidence": 0.99}])
        self.assertEqual(len(accumulator.rows()), 1)
        self.assertEqual(accumulator.rows()[0]["rank"], 1)
        self.assertEqual(accumulator.rows()[0]["confidence"], 0.99)

    def test_accumulator_replaces_same_identity_instead_of_appending_changed_ocr_value(self):
        accumulator = OcrAccumulator("state_player_power")
        accumulator.add([
            {"name": "RockLets", "tag": "ASM", "value": 309_210_264, "confidence": 0.91},
            {"name": "RockLets", "tag": "ASM", "value": 309_212_454, "confidence": 0.98},
        ])
        self.assertEqual(len(accumulator.rows()), 1)
        self.assertEqual(accumulator.rows()[0]["value"], 309_212_454)

    def test_category_limits_are_enforced(self):
        alliance = OcrAccumulator("alliance_power")
        alliance.add([{"name": f"Member {index}", "value": 1_000_000 - index, "confidence": 0.99} for index in range(120)])
        state = OcrAccumulator("state_player_power")
        state.add([{"name": f"Player {index}", "value": 2_000_000 - index, "confidence": 0.99} for index in range(170)])
        self.assertEqual(len(alliance.rows()), 100)
        self.assertEqual(len(state.rows()), 150)

    def test_game_data_matches_site_import_shape(self):
        result = build_game_data({
            "alliance_members": [{"name": "RockLets", "power": 309_210_264, "level": 30, "allianceRank": "R4"}],
            "alliance_power": [{"name": "RockLets", "value": 309_212_454, "rank": 1}],
            "alliance_kills": [{"name": "RockLets", "value": 7_252_198, "rank": 1}],
            "state_player_power": [{"name": "RockLets", "tag": "ASM", "value": 309_210_264, "rank": 1}],
            "state_player_kills": [{"name": "RockLets", "tag": "ASM", "value": 7_252_198, "rank": 1}],
            "state_player_level": [{"name": "RockLets", "tag": "ASM", "value": 30, "rank": 1}],
            "state_alliance_power": [{"name": "ASYLUM", "tag": "ASM", "value": 11_390_630_845, "rank": 1}],
            "state_alliance_kills": [{"name": "ASYLUM", "tag": "ASM", "value": 52_000_000, "rank": 1}],
        })
        self.assertEqual(result["players"][0]["totalKills"], 7_252_198)
        self.assertEqual(result["players"][0]["allianceRank"], "R4")
        self.assertEqual(result["stateSnapshot"]["playerRanking"][0]["allianceTag"], "ASM")
        self.assertTrue(result["stateSnapshot"]["playerRanking"][0]["uid"].startswith("ocr:player:"))
        self.assertEqual(result["stateSnapshot"]["playerRanking"][0]["level"], 30)
        self.assertEqual(result["stateSnapshot"]["playerRanking"][0]["watchtowerLevel"], 30)
        self.assertEqual(result["stateAllianceKillRanking"][0]["totalKills"], 52_000_000)
        self.assertEqual(result["captureSummary"]["stateAlliances"], 1)


if __name__ == "__main__":
    unittest.main()
