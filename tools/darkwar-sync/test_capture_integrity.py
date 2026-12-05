import unittest
from pathlib import Path

from darkwar_sync import (
    merge_game_data_results,
    pktmon_start_command,
    tcp_sequence_gap_stats,
)


class CaptureIntegrityTests(unittest.TestCase):
    def test_contiguous_and_overlapping_segments_have_no_gaps(self):
        stats = tcp_sequence_gap_stats([
            (100, b"a" * 10),
            (105, b"b" * 10),
            (115, b"c" * 5),
        ])
        self.assertEqual(stats["count"], 0)
        self.assertEqual(stats["bytes"], 0)
        self.assertEqual(stats["largest"], 0)
        self.assertEqual(stats["segments"], 3)
        self.assertEqual(stats["payloadBytes"], 25)

    def test_reports_missing_tcp_ranges(self):
        stats = tcp_sequence_gap_stats([
            (100, b"a" * 10),
            (125, b"b" * 5),
            (140, b"c" * 10),
        ])
        self.assertEqual(stats["count"], 2)
        self.assertEqual(stats["bytes"], 25)
        self.assertEqual(stats["largest"], 15)

    def test_pktmon_defaults_to_nic_capture(self):
        command = pktmon_start_command(Path("capture.etl"))
        self.assertEqual(command[command.index("--comp") + 1], "nics")
        self.assertIn("--pkt-size", command)
        self.assertEqual(command[command.index("--pkt-size") + 1], "0")

    def test_merge_uses_best_full_duplex_capture_integrity(self):
        base = {
            "capturedAt": "2026-12-05T12:00:00+00:00",
            "players": [],
            "statePlayerKillRanking": [],
            "stateAllianceKillRanking": [],
        }
        pktmon = {
            **base,
            "captureSummary": {
                "tcpStreamGaps": {
                    "server": {"segments": 20, "bytes": 100},
                },
            },
        }
        windivert = {
            **base,
            "captureSummary": {
                "tcpStreamGaps": {
                    "server": {"segments": 20, "bytes": 0},
                },
            },
        }
        merged = merge_game_data_results([
            ("pktmon", pktmon),
            ("winDivert", windivert),
        ])
        self.assertEqual(merged["captureSummary"]["serverGapBytes"], 0)


if __name__ == "__main__":
    unittest.main()
