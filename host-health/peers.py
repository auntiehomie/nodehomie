"""Per-peer activity recorder.

Polls the node's own /v1/currentPeers every 30 seconds and records when each
peer joins or leaves. It also reads any peer lines the container already logs
(closed connections, failed dials, denied or limit errors). It never changes
the node or its log level, so what it can see from logs depends on RUST_LOG.
Only peer IDs, timestamps, and classified reasons are stored or served.
"""
import json
import os
import re
import sqlite3
import subprocess
import threading
import time
from contextlib import closing
from datetime import datetime, timezone
from urllib.request import urlopen

DB = os.path.join(os.getenv("STATE_DIRECTORY", "/var/lib/nodehomie-host-health"), "peers.sqlite3")
NODE = os.getenv("NODEHOMIE_NODE_URL", "http://127.0.0.1:3381")
INTERVAL = 30
KEEP_SECONDS = 8 * 24 * 3600
MAX_ROWS = 60000
PEER = re.compile(r"12D3KooW[1-9A-HJ-NP-Za-km-z]{44}")
ANSI = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")

# First match wins, so the reasons operators ask about come first.
REASONS = [
    (r"limit", "connection limit"),
    (r"duplicate|already connected", "duplicate"),
    (r"denied", "denied"),
    (r"keep.?alive", "keep-alive timeout"),
    (r"timed? ?out|timeout", "timeout"),
    (r"refused", "refused"),
    (r"handshake|noise|tls", "handshake failed"),
    (r"wrong ?peer ?id|wrongpeerid", "wrong peer ID"),
    (r"no ?addresses|noaddresses", "no address"),
    (r"application ?close|closed by peer|connection ?reset|reset", "closed by remote"),
    (r"aborted|cancel", "aborted"),
    (r"unreachable|no route", "unreachable"),
    (r"\bio\b|i/o", "I/O error"),
]

LOG_RULES = [
    (r"Connection established with peer", "log_connected"),
    (r"Connection closed with peer", "log_closed"),
    (r"Failed to dial peer|Discovery dial deferred", "dial_failed"),
    (r"missing CONTACT_INFO subscription", "bounced"),
    (r"Failed to send RPC (?:request|response) to peer", "rpc_failed"),
    (r"(?-i:\b(?:ERROR|WARN)\b)", "warning"),
]

LABELS = {
    "connected": "Joined peer list",
    "disconnected": "Left peer list",
    "log_connected": "Connection established (log)",
    "log_closed": "Connection closed (log)",
    "dial_failed": "Dial failed (log)",
    "bounced": "Bounced: no contact-info subscription (log)",
    "rpc_failed": "RPC send failed (log)",
    "warning": "Warning mentioning this peer (log)",
}


def reason(text):
    lowered = text.lower()
    for pattern, label in REASONS:
        if re.search(pattern, lowered):
            return label
    return None


def classify_line(line, own=None):
    """Return (peer, kind, reason) for a log line that names a peer, else None."""
    clean = ANSI.sub("", line)
    peers = [p for p in PEER.findall(clean) if p != own]
    if not peers:
        return None
    for pattern, kind in LOG_RULES:
        if re.search(pattern, clean, re.I):
            _, _, cause = clean.partition("due to:")
            if kind == "dial_failed" and not cause:
                cause = clean.partition("error=")[2]
            detail = reason(cause) if cause else None
            if kind in ("log_closed", "dial_failed", "warning"):
                detail = detail or (reason(clean) if kind == "warning" else None) or "other"
            if kind == "log_connected" and re.search(r"direct=true", clean):
                detail = "direct"
            return peers[0], kind, detail
    return None


def peer_ids(payload):
    if isinstance(payload, dict):
        payload = payload.get("peers") or payload.get("currentPeers") or payload.get("contacts") or []
    ids = set()
    for peer in payload if isinstance(payload, list) else []:
        if not isinstance(peer, dict):
            continue
        value = peer.get("peer_id") or peer.get("peerId") or peer.get("id")
        if isinstance(value, str) and PEER.fullmatch(value):
            ids.add(value)
    return ids


def setup(db):
    db.execute("CREATE TABLE IF NOT EXISTS peer_events (stamp REAL, peer TEXT, kind TEXT, detail TEXT)")
    db.execute("CREATE INDEX IF NOT EXISTS peer_events_peer ON peer_events (peer, stamp)")
    db.execute("CREATE INDEX IF NOT EXISTS peer_events_stamp ON peer_events (stamp)")


def connected_from_db(db):
    rows = db.execute(
        "SELECT peer, kind FROM peer_events WHERE rowid IN ("
        "SELECT max(rowid) FROM peer_events WHERE kind IN ('connected','disconnected') GROUP BY peer)")
    return {peer for peer, kind in rows if kind == "connected"}


def apply_poll(db, now, previous, current, resumed):
    """Record joins and leaves between two peer-list samples."""
    note = "after recorder gap" if resumed else None
    for peer in sorted(current - previous):
        db.execute("INSERT INTO peer_events VALUES (?,?,?,?)", (now, peer, "connected", note))
    for peer in sorted(previous - current):
        db.execute("INSERT INTO peer_events VALUES (?,?,?,?)", (now, peer, "disconnected", note))


def read_logs(db, container, start, now, own):
    result = subprocess.run(
        ["docker", "logs", "--timestamps", "--since", str(start), "--until", str(now),
         "--tail", "3000", container], check=True, stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT, timeout=8, text=True, errors="replace")
    grouped = {}
    for line in result.stdout.splitlines():
        if "12D3KooW" not in line:
            continue
        stamp, _, body = line.partition(" ")
        event = classify_line(body, own)
        if not event:
            continue
        try:
            when = datetime.fromisoformat(stamp[:26].rstrip("Z") + "+00:00").timestamp()
        except ValueError:
            continue
        if start <= when < now:
            first, count = grouped.get(event, (when, 0))
            grouped[event] = (first, count + 1)
    for (peer, kind, detail), (when, count) in grouped.items():
        text = f"{detail} (x{count})" if detail and count > 1 else (f"x{count}" if count > 1 else detail)
        db.execute("INSERT INTO peer_events VALUES (?,?,?,?)", (when, peer, kind, text))


def run(container):
    previous = None
    last = None
    own = None
    while True:
        now = int(time.time())
        try:
            with urlopen(f"{NODE}/v1/currentPeers", timeout=8) as response:
                current = peer_ids(json.load(response))
            if own is None:
                with urlopen(f"{NODE}/v1/info", timeout=4) as response:
                    info = json.load(response)
                own = info.get("peerId") or info.get("peer_id")
        except (OSError, ValueError):
            current = None  # the node answers 400 while busy; treat as a gap, not as drops
        try:
            with closing(sqlite3.connect(DB)) as db, db:
                setup(db)
                gap = last is None or now - last > 3 * INTERVAL
                if current is not None:
                    if previous is None:
                        previous = connected_from_db(db)
                    apply_poll(db, now, previous, current, gap)
                    previous = current
                try:
                    read_logs(db, container, last if not gap else now - INTERVAL, now, own)
                except (OSError, subprocess.SubprocessError):
                    pass
                db.execute("DELETE FROM peer_events WHERE stamp < ?", (now - KEEP_SECONDS,))
                db.execute("DELETE FROM peer_events WHERE rowid <= (SELECT max(rowid) - ? FROM peer_events)", (MAX_ROWS,))
            if current is not None:
                last = now
        except sqlite3.Error:
            previous = None
        time.sleep(INTERVAL)


def start(container):
    threading.Thread(target=run, args=(container,), daemon=True).start()


def summarize(rows, since, now, state_before):
    """Build one peer's summary from its events (oldest first) inside the window."""
    connected = state_before
    changed_at = since
    up = 0.0
    counts = {}
    reasons = {}
    for stamp, kind, detail in rows:
        counts[kind] = counts.get(kind, 0) + 1
        if kind in ("log_closed", "dial_failed", "warning") and detail:
            key = re.sub(r" \(x\d+\)$", "", detail)
            repeat = re.search(r"\(x(\d+)\)$", detail)
            reasons[key] = reasons.get(key, 0) + (int(repeat[1]) if repeat else 1)
        if kind in ("connected", "disconnected"):
            if connected:
                up += stamp - changed_at
            connected = kind == "connected"
            changed_at = stamp
    if connected:
        up += now - changed_at
    known = state_before is not None or any(k in ("connected", "disconnected") for _, k, _ in rows)
    return {
        "connected": bool(connected),
        "since": iso(changed_at) if changed_at > since else None,
        "joins": counts.get("connected", 0),
        "drops": counts.get("disconnected", 0),
        "uptime_percent": round(100 * up / (now - since)) if known and now > since else None,
        "log_counts": {k: v for k, v in counts.items() if k not in ("connected", "disconnected")},
        "reasons": reasons,
        "last_event": iso(rows[-1][0]) if rows else None,
    }


def iso(stamp):
    return datetime.fromtimestamp(stamp, timezone.utc).isoformat()


def report(hours=24, events_per_peer=25, now=None):
    now = now or time.time()
    hours = max(1, min(int(hours), 192))
    since = now - hours * 3600
    try:
        with closing(sqlite3.connect(f"file:{DB}?mode=ro", uri=True)) as db:
            before = {peer: kind == "connected" for peer, kind in db.execute(
                "SELECT peer, kind FROM peer_events WHERE rowid IN (SELECT max(rowid) FROM peer_events "
                "WHERE stamp < ? AND kind IN ('connected','disconnected') GROUP BY peer)", (since,))}
            rows = db.execute("SELECT stamp, peer, kind, detail FROM peer_events WHERE stamp >= ? "
                              "ORDER BY stamp, rowid", (since,)).fetchall()
            oldest = db.execute("SELECT min(stamp) FROM peer_events").fetchone()[0]
    except sqlite3.Error:
        return None
    by_peer = {}
    for stamp, peer, kind, detail in rows:
        by_peer.setdefault(peer, []).append((stamp, kind, detail))
    peers = []
    for peer in sorted(set(by_peer) | {p for p, up in before.items() if up}):
        events = by_peer.get(peer, [])
        summary = summarize(events, since, now, before.get(peer))
        summary["peer_id"] = peer
        summary["events"] = [{"time": iso(t), "kind": k, "label": LABELS.get(k, k), "detail": d}
                             for t, k, d in reversed(events[-events_per_peer:])]
        peers.append(summary)
    return {"generated_at": iso(now), "window_hours": hours,
            "recording_since": iso(oldest) if oldest else None, "peers": peers}
