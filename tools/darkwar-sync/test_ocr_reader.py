import unittest
from PIL import Image

from ocr_reader import CanonicalNameRegistry, OcrAccumulator, OcrToken, apply_member_sex, build_game_data, parse_alliance_info_tokens, parse_member_tokens, parse_ranking_tokens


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

    def test_member_card_reads_watchtower_without_power_or_rank(self):
        rows = parse_member_tokens([
            token("R3", 120, 420, 150, 447),
            token("kivircikfizikci", 275, 470, 380, 489),
            token("A29141.76M", 260, 490, 360, 509),
            token("Online", 260, 510, 310, 528),
        ], (800, 842))
        self.assertEqual(rows[0]["name"], "kivircikfizikci")
        self.assertEqual(rows[0]["level"], 29)
        self.assertNotIn("power", rows[0])
        self.assertNotIn("allianceRank", rows[0])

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

    def test_confusable_name_variants_share_one_locked_identity(self):
        registry = CanonicalNameRegistry()
        members = OcrAccumulator("alliance_members", registry=registry)
        members.add([{"name": "DanneO681", "power": 128_960_000, "confidence": 1.0}])
        power = OcrAccumulator("alliance_power", registry=registry)
        power.add([{"name": "Danne0681", "value": 128_960_000, "confidence": 0.96}])
        self.assertEqual(power.rows()[0]["name"], "DanneO681")
        self.assertEqual(registry.locked_names(), ["DanneO681"])

    def test_long_o_zero_runs_resolve_to_locked_canonical_name(self):
        registry = CanonicalNameRegistry(["MIKOOO000"])
        name, _key = registry.observe("MIK000OOO", 0.96)
        self.assertEqual(name, "MIKOOO000")

    def test_manual_correction_overrides_an_incorrect_locked_name(self):
        registry = CanonicalNameRegistry(["MIKO00000"])
        registry.correct("MIKO00000", "MIKOOO000")
        name, _key = registry.observe("MIK000OOO", 0.96)
        self.assertEqual(name, "MIKOOO000")
        self.assertEqual(registry.locked_names(), ["MIKOOO000"])

    def test_member_screen_does_not_assign_ranks(self):
        rows = parse_member_tokens([
            token("KassAndEffect304", 330, 145, 470, 168),
            token("A2683.9M", 355, 170, 445, 191),
            token("R4", 105, 345, 145, 375),
            token("DanneO681", 470, 430, 560, 451),
            token("A28128.96M", 470, 452, 565, 473),
        ], (832, 944))
        indexed = {row["name"]: row for row in rows}
        self.assertNotIn("allianceRank", indexed["KassAndEffect304"])
        self.assertNotIn("allianceRank", indexed["DanneO681"])

    def test_member_name_keeps_real_o_and_zero_runs(self):
        rows = parse_member_tokens([
            token("MIKOOO000", 270, 470, 380, 489),
            token("A29141.76M", 260, 490, 360, 509),
        ], (800, 842))
        self.assertEqual(rows[0]["name"], "MIKOOO000")

    def test_sex_icon_o_is_removed_only_when_icon_overlaps_name_box(self):
        image = Image.new("RGB", (300, 150), "white")
        for x in range(100, 111):
            for y in range(72, 78):
                image.putpixel((x, y), (60, 150, 240))
        rows = apply_member_sex(image, [{
            "name": "OMIKOOO000", "nameLeft": 100, "screenX": 150,
            "nameRight": 220, "screenY": 75,
        }])
        self.assertEqual(rows[0]["name"], "MIKOOO000")
        self.assertEqual(rows[0]["sex"], 1)

    def test_center_rally_notification_is_not_used_as_a_ranking_name(self):
        rows = parse_ranking_tokens([
            token("Supplar launched an alliance rally.", 250, 390, 600, 420),
            token("69,227", 680, 390, 760, 420),
        ], (800, 842), "state_player_kills")
        self.assertEqual(rows, [])

    def test_alliance_identity_parses_tag_and_name(self):
        rows = parse_alliance_info_tokens([
            token("<F4FO> FatalOutcomes", 250, 70, 500, 98, 0.99),
        ], (832, 944))
        self.assertEqual(rows[0]["tag"], "F4FO")
        self.assertEqual(rows[0]["name"], "FatalOutcomes")

    def test_category_limits_are_enforced(self):
        alliance = OcrAccumulator("alliance_power")
        alliance.add([{"name": f"Member {index}", "value": 1_000_000 - index, "confidence": 0.99} for index in range(120)])
        state = OcrAccumulator("state_player_power")
        state.add([{"name": f"Player {index}", "value": 2_000_000 - index, "confidence": 0.99} for index in range(170)])
        self.assertEqual(len(alliance.rows()), 100)
        self.assertEqual(len(state.rows()), 150)

    def test_game_data_matches_site_import_shape(self):
        result = build_game_data({
            "alliance_info": [{"name": "ASYLUM", "tag": "ASM", "confidence": 0.99}],
            "alliance_members": [{"name": "RockLets", "power": 309_210_264, "level": 30, "allianceRank": "R4"}],
            "alliance_power": [{"name": "RockLets", "value": 309_212_454, "rank": 1, "allianceRank": "R4"}],
            "alliance_kills": [{"name": "RockLets", "value": 7_252_198, "rank": 1}],
            "state_player_power": [{"name": "RockLets", "tag": "ASM", "value": 309_210_264, "rank": 1}],
            "state_player_kills": [{"name": "RockLets", "tag": "ASM", "value": 7_252_198, "rank": 1}],
            "state_player_level": [{"name": "RockLets", "tag": "ASM", "value": 30, "rank": 1}],
            "state_alliance_power": [{"name": "ASYLUM", "tag": "ASM", "value": 11_390_630_845, "rank": 1}],
            "state_alliance_kills": [{"name": "ASYLUM", "tag": "ASM", "value": 52_000_000, "rank": 1}],
        })
        self.assertEqual(result["players"][0]["totalKills"], 7_252_198)
        self.assertEqual(result["players"][0]["allianceRank"], "R4")
        self.assertEqual(result["players"][0]["allianceTag"], "ASM")
        self.assertEqual(result["players"][0]["allianceName"], "ASYLUM")
        self.assertEqual(result["stateSnapshot"]["playerRanking"][0]["allianceTag"], "ASM")
        self.assertEqual(result["stateSnapshot"]["playerRanking"][0]["uid"], "")
        self.assertEqual(result["stateSnapshot"]["playerRanking"][0]["level"], 30)
        self.assertEqual(result["stateSnapshot"]["playerRanking"][0]["watchtowerLevel"], 30)
        self.assertEqual(result["stateAllianceKillRanking"][0]["totalKills"], 52_000_000)
        self.assertEqual(result["captureSummary"]["stateAlliances"], 1)

    def test_game_data_joins_confusable_names_across_metrics(self):
        result = build_game_data({
            "alliance_members": [{"name": "DanneO681", "power": 128_960_000, "level": 28, "allianceRank": "R4", "confidence": 1.0}],
            "alliance_power": [{"name": "Danne0681", "value": 128_960_000, "rank": 1, "allianceRank": "R4", "confidence": 0.97}],
            "alliance_kills": [{"name": "Danne068l", "value": 2_500_000, "rank": 1, "confidence": 0.95}],
        })
        self.assertEqual(len(result["players"]), 1)
        self.assertEqual(result["players"][0]["name"], "DanneO681")
        self.assertEqual(result["players"][0]["totalKills"], 2_500_000)
        self.assertEqual(result["players"][0]["allianceRank"], "R4")

    def test_alliance_power_badge_rank_overrides_member_section_rank(self):
        result = build_game_data({
            "alliance_members": [{"name": "Player", "power": 10_000_000, "allianceRank": "R5", "confidence": 0.95}],
            "alliance_power": [{"name": "Player", "value": 10_000_000, "allianceRank": "R3", "confidence": 0.99}],
        })
        self.assertEqual(result["players"][0]["allianceRank"], "R3")

    def test_accumulator_rejects_rows_below_ninety_percent(self):
        accumulator = OcrAccumulator("state_player_power")
        accumulator.add([
            {"name": "Weak reading", "value": 10_000_000, "confidence": 0.899},
            {"name": "Accepted reading", "value": 20_000_000, "confidence": 0.90},
        ])
        self.assertEqual([row["name"] for row in accumulator.rows()], ["Accepted reading"])

    def test_second_scan_counts_as_verification_without_changing_confidence(self):
        registry = CanonicalNameRegistry()
        first = OcrAccumulator("state_player_power", registry=registry)
        first.add([{"name": "DanneO681", "value": 128_000_000, "confidence": 0.94}])
        second = OcrAccumulator("state_player_power", first.rows(), registry)
        second.add([{"name": "Danne0681", "value": 128_000_000, "confidence": 0.93}])
        self.assertEqual(len(second.rows()), 1)
        self.assertEqual(second.rows()[0]["observations"], 2)
        self.assertEqual(second.rows()[0]["name"], "DanneO681")


if __name__ == "__main__":
    unittest.main()
