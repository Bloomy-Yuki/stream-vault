#!/usr/bin/env python3
"""Merge Moodle bell notifications into a CSV and a Markdown table, newest first. Read-only: notifications stay unread."""

import argparse
import csv
import datetime
import html
import json
import re
import urllib.parse
import urllib.request
import zoneinfo
from pathlib import Path

VAULT = Path(__file__).resolve().parents[3]
DEFAULT_CONFIG = Path.home() / "Library/Application Support/Moodle-DL/config.json"
DEFAULT_OUT = VAULT / "Files" / "Myfiles" / "moodle_bell_notifications.csv"
DEFAULT_MD = VAULT / "Files" / "Myfiles" / "moodle_bell_notifications.md"
PAGE = 100
PLACEHOLDER = "<!-- Replace with a short summary of the notifications from the last 14 days. -->"
FIELDS = ["id", "time", "read", "component", "subject", "text", "link", "first_seen"]


def call(url, token, function, **params):
    data = {"wstoken": token, "wsfunction": function, "moodlewsrestformat": "json", **params}
    request = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode())
    with urllib.request.urlopen(request, timeout=60) as response:
        result = json.loads(response.read())
    if isinstance(result, dict) and "exception" in result:
        raise RuntimeError(f"{function}: {result.get('errorcode')}: {result.get('message')}")
    return result


def webservice_url(config):
    scheme = "http://" if config.get("use_http") else "https://"
    path = config.get("moodle_path") or "/"
    if not path.endswith("/"):
        path += "/"
    return f"{scheme}{config['moodle_domain']}{path}webservice/rest/server.php"


def plain_text(raw):
    text = html.unescape(re.sub(r"<[^>]+>", " ", raw or ""))
    return re.sub(r"\s+", " ", text).strip()


def table_cell(raw):
    return re.sub(r"\s+", " ", raw or "").replace("|", "\\|").strip()


def fetch_notifications(url, token, tz):
    userid = call(url, token, "core_webservice_get_site_info")["userid"]
    notifications = []
    unread_on_moodle = None
    offset = 0
    while True:
        page = call(url, token, "message_popup_get_popup_notifications",
                    useridto=userid, newestfirst=1, limit=PAGE, offset=offset)
        if unread_on_moodle is None:
            unread_on_moodle = page.get("unreadcount")
        batch = page.get("notifications", [])
        notifications.extend(batch)
        if len(batch) < PAGE:
            break
        offset += PAGE
    fetched = {}
    for note in notifications:
        dt = datetime.datetime.fromtimestamp(note["timecreated"], tz)
        key = str(note.get("id"))
        fetched[key] = {
            "id": key,
            "time": dt.isoformat(timespec="minutes"),
            "read": "yes" if note.get("timeread") else "no",
            "component": note.get("component") or "",
            "subject": note.get("subject") or "",
            "text": plain_text(note.get("fullmessage") or note.get("subject")),
            "link": note.get("contexturl") or "",
        }
    return fetched, unread_on_moodle


def load_rows(path):
    if not path.exists():
        return {}
    with path.open(newline="", encoding="utf-8") as handle:
        return {row["id"]: row for row in csv.DictReader(handle)}


def load_summary(path):
    if not path.exists():
        return PLACEHOLDER
    match = re.search(r"^## Summary\n(.*?)^## All notifications", path.read_text(encoding="utf-8"), re.S | re.M)
    summary = match.group(1).strip() if match else ""
    return summary if summary and summary != PLACEHOLDER else PLACEHOLDER


def write_markdown(path, rows, summary, now, new_count):
    unread = sum(1 for row in rows if row["read"] == "no")
    lines = [
        "# Moodle bell notifications",
        "",
        f"Updated {now:%a %d.%m.%Y %H:%M}. {len(rows)} notifications stored, {unread} unread, {new_count} new in the latest run.",
        "",
        "## Summary",
        "",
        summary,
        "",
        "## All notifications",
        "",
        "| Time | Read | Subject | Link |",
        "| --- | --- | --- | --- |",
    ]
    for row in rows:
        when = datetime.datetime.fromisoformat(row["time"])
        lines.append(f"| {when:%a %d.%m %H:%M} | {row['read']} | {table_cell(row['subject'])} | {row['link']} |")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG,
                        help="Moodle-DL config.json with token and moodle_domain")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--md", type=Path, default=DEFAULT_MD)
    parser.add_argument("--tz", default="Europe/Berlin")
    args = parser.parse_args()

    config = json.loads(args.config.read_text(encoding="utf-8"))
    url = webservice_url(config)
    tz = zoneinfo.ZoneInfo(args.tz)
    now = datetime.datetime.now(tz)

    fetched, unread_on_moodle = fetch_notifications(url, config["token"], tz)
    stored = load_rows(args.out)
    summary = load_summary(args.md)

    merged = dict(stored)
    new_ids = [key for key in fetched if key not in stored]
    for key, row in fetched.items():
        row["first_seen"] = stored.get(key, {}).get("first_seen") or now.date().isoformat()
        merged[key] = row

    rows = sorted(merged.values(), key=lambda row: datetime.datetime.fromisoformat(row["time"]), reverse=True)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    write_markdown(args.md, rows, summary, now, len(new_ids))

    print(f"{len(rows)} stored ({unread_on_moodle} unread on Moodle), {len(new_ids)} new -> {args.out}")
    print(f"Markdown updated -> {args.md}")
    for key in new_ids:
        row = fetched[key]
        print(f"NEW {datetime.datetime.fromisoformat(row['time']):%a %d.%m %H:%M} | {row['subject']}")


if __name__ == "__main__":
    main()
