import os
import subprocess
import tempfile
import threading
import unittest
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest.mock import patch

import apicheck

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "apicheck.sh")
OK = "200/0/0.1/127.0.0.1/-"
OLD = "12-29 10:00:{s} UTC (05:00:{s} EST) {v} node=200/0/0.01/127.0.0.1/- funnel={f} public=502/0/0.2/1.2.3.4/ROUTER_EXTERNAL_TARGET_ERROR internet=up\n"


class ReportTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = folder.name
        patcher = patch.object(apicheck, "LOG_DIR", self.dir)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.now = datetime(2026, 12, 30, 12, tzinfo=timezone.utc)

    def write(self, day, text):
        with open(os.path.join(self.dir, f"{day}.log"), "w") as log:
            log.write(text)

    def test_no_logs(self):
        self.assertIsNone(apicheck.report(now=self.now))

    def test_groups_old_format_and_hides_addresses(self):
        self.write("2026-12-29", OLD.format(s="00", v="FUNNEL", f="000/28/10.0/-/-")
                   + OLD.format(s="20", v="FUNNEL", f="000/28/10.0/-/-")
                   + OLD.format(s="40", v="PUBLIC", f=OK) + "garbage\n")
        result = apicheck.report(now=self.now)
        self.assertEqual(result["days"], [{"date": "2026-12-29", "samples": 3, "failed": 3,
                                           "causes": {"FUNNEL": 2, "PUBLIC": 1}}])
        self.assertEqual([(e["cause"], e["samples"]) for e in result["events"]], [("PUBLIC", 1), ("FUNNEL", 2)])
        self.assertEqual(result["events"][1]["results"], {"node": "200", "funnel": "timeout", "public": "502"})
        self.assertIsNone(result["notifications_since"])
        self.assertNotIn("1.2.3.4", str(result))

    def test_notifications_only_failure(self):
        line = ("12-30 11:00:{s} UTC (06:00:{s} EST) {v} node=" + OK + " funnel=" + OK + " public=" + OK
                + " internet=- notif_node={n} notif_public=" + OK + "\n")
        self.write("2026-12-30", line.format(s="00", v="OK", n=OK)
                   + line.format(s="20", v="NOTIF_NODE", n="000/28/10.0/-/-"))
        result = apicheck.report(now=self.now)
        self.assertEqual(result["event_counts"], {"NOTIF_NODE": 1})
        self.assertEqual(result["events"][0]["results"]["notif_node"], "timeout")
        self.assertEqual(result["notifications_since"], "2026-12-30T11:00:00+00:00")


class ScriptTests(unittest.TestCase):
    """Runs the real script once against a fake node that fails chosen requests."""

    def sample(self, failing):
        class Fake(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(502 if failing(self.path) else 200)
                self.end_headers()
                if self.path == "/vercel":
                    self.wfile.write(b"vercel_public=502/0/0.5/-/- vercel_direct=200/0/0.1/-/-\n")

            def log_message(self, *_args):
                pass

        server = HTTPServer(("127.0.0.1", 0), Fake)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        base = f"http://127.0.0.1:{server.server_port}"
        with tempfile.TemporaryDirectory() as logs:
            env = {**os.environ, "LOG_DIR": logs, "LOCAL_URL": f"{base}/node/v1/info", "DOH_URL": "",
                   "FUNNEL_URL": f"{base}/funnel/v1/info", "PUBLIC_URL": f"{base}/public/v1/info",
                   "NET_URL": base, "VERCEL_CHECK_URL": f"{base}/vercel", "DIRECT_URL": f"{base}/direct/v1/info", "no_proxy": "127.0.0.1", "NO_PROXY": "127.0.0.1"}
            line = subprocess.run(["bash", SCRIPT, "once"], env=env, check=True, capture_output=True,
                                  text=True, timeout=30).stdout
        return apicheck.parse_line(line, "2027-01-01")

    def test_verdicts(self):
        cases = {
            "OK": lambda path: False,
            "NODE": lambda path: path.startswith("/node/v1"),
            "FUNNEL": lambda path: path.startswith("/funnel"),
            "PUBLIC": lambda path: path.startswith("/public/v1"),
            "NOTIF_NODE": lambda path: "notifications" in path,
            "NOTIF_PATH": lambda path: path.startswith("/public/v2"),
        }
        for verdict, failing in cases.items():
            with self.subTest(verdict):
                self.assertEqual(self.sample(failing)[1], verdict)

    def test_relay_server_is_recorded_without_changing_the_verdict(self):
        _, verdict, fields = self.sample(lambda path: path.startswith("/direct"))
        self.assertEqual(verdict, "OK")
        self.assertEqual(apicheck.describe(fields["direct"]), "502")
        self.assertEqual(apicheck.describe(fields["vercel_public"]), "502")
        self.assertEqual(apicheck.describe(fields["vercel_direct"]), "200")


if __name__ == "__main__":
    unittest.main()
