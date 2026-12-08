---
name: moodle-notifications
description: Read the Moodle bell notifications (RWTH Moodle), merge them into a running CSV and Markdown log in Files/Myfiles with the newest on top, and keep a summary of the last two weeks. Use for requests like "check my moodle notifications", "what do the bell notifications say", "export moodle notifications", "save my notifications to a csv", or "update my notifications brief".
---

# Moodle bell notifications: running CSV and Markdown log

`scripts/bell_notifications.py` calls the Moodle web service with the token that Moodle-DL already stores. It needs only the Python standard library.

## Run

```bash
python3 "<skill folder>/scripts/bell_notifications.py"
```

Outputs, all in `Files/Myfiles/`. Each run merges into them and does not start over:

- `moodle_bell_notifications.csv`: one row per notification, newest first. Columns: `id`, `time` (local, ISO), `read` (yes/no), `component`, `subject`, `text` (plain text of the notification), `link`, `first_seen` (the date this skill first logged it). Notifications already in the file are kept, and new ones are added. Read status is refreshed from Moodle.
- `moodle_bell_notifications.md`: the header line (stored count, unread count, new count in this run), then `## Summary`, then `## All notifications`. The table lists every stored notification, newest first, so new ones appear on top and the table grows over time.

The script prints the stored count, the new count, and one `NEW <time> | <subject>` line per new notification.

Options: `--out PATH` and `--md PATH` for other outputs, `--config PATH` for another Moodle-DL config, and `--tz` for the timezone (default `Europe/Berlin`).

## Sync

A sync is the script run plus the summary update below. The script only rewrites the CSV and the table; it does not touch `## Summary`. A sync is not finished until the summary has been checked, whether it was started by the user, by "sync bell notifications", or by a scheduled automation. Do not stop after the script's output.

## Update the summary

The `## Summary` text is kept between runs. The summary is for the last 14 days. Each run starts without memory of earlier runs, so read the current `## Summary` in the `.md` before changing it.

1. Run the script and read the `NEW` lines.
2. If there are new notifications, add a bullet for each one at the top of `## Summary`. Put items due or happening today or in the next few days first. Keep the older bullets below, and remove bullets for notifications older than 14 days.
3. If there are no new notifications, leave the summary unchanged.
4. Give dates and locations exactly as the notifications state them, and say where the material is (for example, the Lernraum section) when the notification says so. Do not invent details the notifications don't contain.
5. Never edit the table. The script rewrites it each run.

On the first run, `## Summary` holds a placeholder comment. Replace it with 3–6 bullets from the last 14 days.

## Behaviour

- Read-only. The call sends no `markasread` flag and never calls a mark-as-read function, so notifications stay unread in Moodle. The Moodle 4.5 server rejects `markasread` on this function.
- The token is read from `~/Library/Application Support/Moodle-DL/config.json`. Never print it or copy it into the vault.
- Works with any Moodle site that Moodle-DL can sync. The web service URL is built from `use_http`, `moodle_domain` and `moodle_path` in the config, the same way Moodle-DL builds it, so subpaths such as `/moodle/` and HTTP-only sites work. For another site, pass its config with `--config`. The token must be allowed to call `message_popup_get_popup_notifications` on that site.
- Notification text is the Moodle digest copy. For forum announcements it gives the subject, forum name and link, not the full post. To read a post, open the link or fetch it with `mod_forum_get_discussion_posts`.
- Notifications that Moodle no longer returns stay in the CSV and table.

## Verify

- The script's stored count should match the number of notifications in Moodle plus any kept from earlier runs.
- The `read` column must match the bell: unread items show `no`.
- Run it twice in a row. The second run should report `0 new`, and the table should be unchanged.
- After a sync that printed `NEW` lines, `## Summary` must have a bullet for each of them, and the `.md` header's "new" count must match the run.
