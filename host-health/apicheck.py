"""Reads the logs of apicheck.sh, which tests each part of the public API path.

Only times, causes, status codes and response times are served, never the
addresses in the logs.
"""
import os
import re
from datetime import datetime, timedelta, timezone

LOG_DIR = os.getenv("NODEHOMIE_APICHECK_DIR", "/home/homie/hypersnap/apicheck-logs")
MAX_DAYS = 14
MAX_EVENTS = 60
# Samples are 20 s apart, or up to about 45 s when several probes time out.
SAME_EVENT_SECONDS = 75
LINE = re.compile(r"^\d\d-\d\d (\d\d:\d\d:\d\d) UTC \([^)]*\) ([A-Z_]+) (.*)$")
PROBES = ("node", "funnel", "public", "notif_node", "notif_public", "direct", "vercel_public", "vercel_direct")


def parse_line(line, day):
    """Return (time, verdict, fields) for one sample on `day` (YYYY-MM-DD), else None."""
    match = LINE.match(line.strip())
    if not match:
        return None
    clock, verdict, rest = match.groups()
    try:
        when = datetime.fromisoformat(f"{day}T{clock}+00:00")
    except ValueError:
        return None
    return when, verdict, dict(part.split("=", 1) for part in rest.split() if "=" in part)


def describe(probe):
    """Turn '<http code>/<curl exit>/<seconds>/<ip>/<error>' into a short result."""
    parts = (probe or "-").split("/")
    if len(parts) < 3:
        return None
    code, exit_code = parts[0], parts[1]
    if exit_code == "28":
        return "timeout"
    if code == "000":
        return "no answer"
    return code if exit_code == "0" else f"{code}, cut off"


def group(failures):
    """Join failed samples with the same cause that follow each other closely."""
    events = []
    for when, verdict, fields in failures:
        last = events[-1] if events else None
        if last and last["cause"] == verdict and (when - last["_end"]).total_seconds() <= SAME_EVENT_SECONDS:
            last["_end"] = when
            last["samples"] += 1
            continue
        results = {name: describe(fields.get(name)) for name in PROBES}
        events.append({"_start": when, "_end": when, "cause": verdict, "samples": 1,
                       "results": {name: value for name, value in results.items() if value}})
    return events


def report(days=7, now=None):
    now = now or datetime.now(timezone.utc)
    days = max(1, min(int(days), MAX_DAYS))
    summaries, failures, notifications_since, latest = [], [], None, None
    for offset in range(days - 1, -1, -1):
        day = (now - timedelta(days=offset)).strftime("%Y-%m-%d")
        try:
            with open(os.path.join(LOG_DIR, f"{day}.log"), encoding="utf-8", errors="replace") as log:
                lines = log.readlines()
        except OSError:
            continue
        samples, causes = 0, {}
        for line in lines:
            sample = parse_line(line, day)
            if not sample:
                continue
            when, verdict, fields = sample
            samples += 1
            latest = when
            if notifications_since is None and fields.get("notif_node", "-") != "-":
                notifications_since = when
            if verdict != "OK":
                causes[verdict] = causes.get(verdict, 0) + 1
                failures.append(sample)
        if samples:
            summaries.append({"date": day, "samples": samples, "failed": sum(causes.values()), "causes": causes})
    if not summaries:
        return None
    events = group(failures)
    counts = {}
    for event in events:
        counts[event["cause"]] = counts.get(event["cause"], 0) + 1
    return {
        "generated_at": now.isoformat(),
        "window_days": days,
        "latest_sample": latest.isoformat(),
        "notifications_since": notifications_since.isoformat() if notifications_since else None,
        "days": summaries,
        "event_counts": counts,
        "events": [{"start": event["_start"].isoformat(), "end": event["_end"].isoformat(),
                    "cause": event["cause"], "samples": event["samples"], "results": event["results"]}
                   for event in reversed(events[-MAX_EVENTS:])],
    }
