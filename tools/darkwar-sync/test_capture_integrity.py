import unittest
from pathlib import Path

from darkwar_sync import pktmon_start_command, tcp_sequence_gap_stats


class CaptureIntegrityTests(unittest.TestCase):
    def test_contiguous_and_overlapping_segments_have_no_gaps(self):
        stats = tcp_sequence_gap_stats([
            (100, b"a" * 10),
            (105, b"b" * 10),
            (115, b"c" * 5),
        ])
        self.assertEqual(stats, {"count": 0, "bytes": 0, "largest": 0})

    def test_reports_missing_tcp_ranges(self):
        stats = tcp_sequence_gap_stats([
            (100, b"a" * 10),
            (125, b"b" * 5),
            (140, b"c" * 10),
        ])
        self.assertEqual(stats, {"count": 2, "bytes": 25, "largest": 15})

    def test_pktmon_defaults_to_nic_capture(self):
        command = pktmon_start_command(Path("capture.etl"))
        self.assertEqual(command[command.index("--comp") + 1], "nics")
        self.assertIn("--pkt-size", command)
        self.assertEqual(command[command.index("--pkt-size") + 1], "0")


if __name__ == "__main__":
    unittest.main()
