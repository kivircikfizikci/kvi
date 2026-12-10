import tempfile
import unittest
from pathlib import Path

import darkwar_sync


class TransportDetectionTests(unittest.TestCase):
    def setUp(self):
        self._temporary = tempfile.TemporaryDirectory()
        self._original = darkwar_sync.GAME_LOG_DIRECTORY
        darkwar_sync.GAME_LOG_DIRECTORY = Path(self._temporary.name)

    def tearDown(self):
        darkwar_sync.GAME_LOG_DIRECTORY = self._original
        self._temporary.cleanup()

    def write_log(self, name: str, lines: list[str]):
        (Path(self._temporary.name) / name).write_text("\n".join(lines), encoding="utf-8")

    def test_detects_encrypted_websocket_line(self):
        self.write_log("2026-12-10-23-05-37_Log.txt", [
            "2026/12/10/23:05:39:867 [Log]    : [LUA][NET]insert proxy line - wss_1:8816, websocket: true",
            "2026/12/10/23:05:39:877 [Log]    : smart Connect line wss_1 ip wss://game-ds-ws-aws.omnilojoapps.com/game/716, Port 8816",
        ])
        transport = darkwar_sync.latest_game_transport()
        self.assertIsNotNone(transport)
        assert transport is not None
        self.assertIn("websocket: true", transport["proxy"])
        self.assertIn("wss://", transport["connect"])

    def test_warns_to_force_tcp_for_websocket(self):
        self.write_log("2026-12-10-23-24-53_Log.txt", [
            "insert proxy line - ws_1:8816, websocket: true",
            "smart Connect line ws_1 ip ws://game-ds-ws-aws.omnilojoapps.com/game/716, Port 8816",
        ])
        warning = darkwar_sync.transport_warning()
        self.assertIn("WebSocket", warning)
        self.assertIn("Force TCP line", warning)

    def test_raw_tcp_line_is_not_reported_as_websocket(self):
        self.write_log("2026-12-10-23-30-41_Log.txt", [
            "insert proxy line - aws:8816, websocket: false",
            "smart Connect line aws ip game-ds-aws-r1.omnilojoapps.com, Port 8816",
        ])
        warning = darkwar_sync.transport_warning()
        self.assertIn("game-ds-aws-r1.omnilojoapps.com", warning)
        self.assertNotIn("WebSocket", warning)

    def test_without_logs_suggests_starting_the_game(self):
        warning = darkwar_sync.transport_warning()
        self.assertIn("No game packets were captured", warning)


class HostsForceTests(unittest.TestCase):
    def test_enable_adds_entry_once(self):
        content = "127.0.0.1 localhost\r\n"
        updated = darkwar_sync.hosts_with_tcp_force(content, True)
        self.assertEqual(updated.count(darkwar_sync.TCP_FORCE_MARKER), 1)
        self.assertIn("127.0.0.1 localhost", updated)
        self.assertTrue(updated.endswith("\r\n"))
        self.assertEqual(darkwar_sync.hosts_with_tcp_force(updated, True), updated)

    def test_disable_removes_entry_and_legacy_entry(self):
        content = (
            "127.0.0.1 localhost\r\n"
            "127.0.0.1 game-ds-ws-aws.omnilojoapps.com # KVI-TEMP-WSS-BLOCK\r\n"
            "127.0.0.1 game-ds-ws-aws.omnilojoapps.com # KVI-DarkWar-TcpTransport\r\n"
        )
        updated = darkwar_sync.hosts_with_tcp_force(content, False)
        self.assertEqual(updated, "127.0.0.1 localhost\r\n")

    def test_enable_replaces_legacy_entry(self):
        content = "127.0.0.1 game-ds-ws-aws.omnilojoapps.com # KVI-TEMP-WSS-BLOCK\r\n"
        updated = darkwar_sync.hosts_with_tcp_force(content, True)
        self.assertNotIn("KVI-TEMP-WSS-BLOCK", updated)
        self.assertEqual(updated.count("game-ds-ws-aws.omnilojoapps.com"), 1)
        self.assertIn(darkwar_sync.TCP_FORCE_MARKER, updated)

