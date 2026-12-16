import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from unittest.mock import patch

import peers

A = "12D3KooWRiEqbykRZgkZiWYXmf8iiGi4aMFeovgRg88EgtFGoydh"
B = "12D3KooWHvn8rQpVovdhKEcwko1TBcnwC8mtkZEFyfKKNearZqXJ"
OWN = "12D3KooW9uPjmgKNasKiu6j8D4h5pRCLNwLDJxovaAccnz3iRFvS"


class ClassifyTests(unittest.TestCase):
    def test_closed_with_keep_alive_reason(self):
        line = (f'2026-12-16T20:00:00Z \x1b[32m INFO\x1b[0m snapchain::network::gossip: direct=true '
                f'Connection closed with peer: PeerId("{A}") due to: Some(KeepAliveTimeout)')
        self.assertEqual(peers.classify_line(line), (A, "log_closed", "keep-alive timeout"))

    def test_dial_denied_and_limit(self):
        denied = f'WARN Failed to dial peer: Some(PeerId("{A}")) due to: Denied {{ cause: ConnectionDenied }}'
        limit = f'WARN Failed to dial peer: Some(PeerId("{B}")) due to: Denied {{ cause: LimitReached }}'
        self.assertEqual(peers.classify_line(denied), (A, "dial_failed", "denied"))
        self.assertEqual(peers.classify_line(limit)[2], "connection limit")
        self.assertEqual(peers.classify_line(f"WARN Failed to dial peer: {B} due to: ConnectionLimit")[2],
                         "connection limit")

    def test_ignores_own_id_and_lines_without_peers(self):
        self.assertIsNone(peers.classify_line(f"INFO Connection established with peer: {OWN}", OWN))
        self.assertIsNone(peers.classify_line("INFO Local node is listening"))

    def test_established_direct(self):
        line = f"INFO total_peers=40 direct=true Connection established with peer: {A}"
        self.assertEqual(peers.classify_line(line), (A, "log_connected", "direct"))

    def test_peer_ids_accepts_node_shapes(self):
        self.assertEqual(peers.peer_ids({"peers": [{"peer_id": A}, {"peerId": B}, {"x": 1}]}), {A, B})
        self.assertEqual(peers.peer_ids([{"id": "not-a-peer"}]), set())


class ReportTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.db = os.path.join(self.dir.name, "peers.sqlite3")
        patcher = patch.object(peers, "DB", self.db)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(self.dir.cleanup)

    def test_joins_drops_uptime_and_reasons(self):
        now = 1_000_000.0
        since = now - 3600
        with closing(sqlite3.connect(self.db)) as db, db:
            peers.setup(db)
            peers.apply_poll(db, since - 100, set(), {A}, True)      # connected before the window
            peers.apply_poll(db, since + 900, {A}, set(), False)     # 15 min up
            db.execute("INSERT INTO peer_events VALUES (?,?,?,?)", (since + 899, A, "log_closed", "denied (x3)"))
            peers.apply_poll(db, since + 1800, set(), {A, B}, False)  # back for the last 30 min
            self.assertEqual(peers.connected_from_db(db), {A, B})
        result = peers.report(1, now=now)
        row = next(p for p in result["peers"] if p["peer_id"] == A)
        self.assertTrue(row["connected"])
        self.assertEqual((row["joins"], row["drops"]), (1, 1))
        self.assertEqual(row["uptime_percent"], 75)
        self.assertEqual(row["reasons"], {"denied": 3})
        self.assertEqual(row["events"][0]["kind"], "connected")
        other = next(p for p in result["peers"] if p["peer_id"] == B)
        self.assertEqual(other["uptime_percent"], 50)

    def test_missing_database_returns_none(self):
        self.assertIsNone(peers.report(24))


if __name__ == "__main__":
    unittest.main()
