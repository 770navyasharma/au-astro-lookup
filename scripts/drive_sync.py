"""
Google Drive bridge for the GitHub Action.

  python scripts/drive_sync.py secrets   # load Pinot/Yukti keys from Drive into the job env
  python scripts/drive_sync.py push      # merge docs/data/*.json into the Drive data file,
                                         # then refresh alerts and 7/30-day AI read-outs
  python scripts/drive_sync.py live      # analyse today's conversations so far (hourly job)
  python scripts/drive_sync.py plan      # work out which days are missing in Drive (auto catch-up),
                                         # from which day to re-pull Yukti (last 30 days),
                                         # and which days still need conversation analysis

Needs env:
  GDRIVE_SA_KEY          service-account JSON key (GitHub secret, the only key kept there)
  DRIVE_CONFIG_FILE_ID   id of astro-config.json in Drive (flat {"PINOT_PASSWORD": "...", ...})
  DRIVE_DATA_FILE_ID     id of astro-data.json in Drive ({"dates": {"YYYY-MM-DD": {...}}})

Both Drive files are owned by Navya and shared ONLY with the service account,
so storage counts to her account and nothing is public.
"""
import datetime as dt
import json
import os
import sys
from pathlib import Path

from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

ROOT = Path(__file__).resolve().parent.parent
# Temp folder only. In CI this is outside the repo (runner temp), so it can never be committed.
DATA_DIR = Path(os.environ["SNAPSHOT_DIR"]) if os.environ.get("SNAPSHOT_DIR") else ROOT / "docs" / "data"
API = "https://www.googleapis.com"


def session() -> AuthorizedSession:
    info = json.loads(os.environ["GDRIVE_SA_KEY"])
    creds = service_account.Credentials.from_service_account_info(
        info, scopes=["https://www.googleapis.com/auth/drive"]
    )
    return AuthorizedSession(creds)


def download(s: AuthorizedSession, file_id: str) -> bytes:
    r = s.get(f"{API}/drive/v3/files/{file_id}", params={"alt": "media", "supportsAllDrives": "true"})
    r.raise_for_status()
    return r.content


def upload(s: AuthorizedSession, file_id: str, body: bytes) -> None:
    r = s.patch(
        f"{API}/upload/drive/v3/files/{file_id}",
        params={"uploadType": "media", "supportsAllDrives": "true"},
        headers={"Content-Type": "application/json"},
        data=body,
    )
    r.raise_for_status()


def cmd_secrets(s: AuthorizedSession) -> None:
    cfg = json.loads(download(s, os.environ["DRIVE_CONFIG_FILE_ID"]) or b"{}")
    env_file = os.environ.get("GITHUB_ENV")
    if not env_file:
        sys.exit("GITHUB_ENV not set (run inside GitHub Actions)")
    with open(env_file, "a", encoding="utf-8") as f:
        for k, v in cfg.items():
            if not k.replace("_", "").isalnum() or not k.isupper():
                continue
            v = str(v)
            print(f"::add-mask::{v}")  # hide the value in all later logs
            if "\n" in v:
                f.write(f"{k}<<__EOF__\n{v}\n__EOF__\n")
            else:
                f.write(f"{k}={v}\n")
            print(f"loaded {k}")


def cmd_push(s: AuthorizedSession) -> None:
    file_id = os.environ["DRIVE_DATA_FILE_ID"]
    raw = download(s, file_id)
    store = json.loads(raw) if raw.strip() else {}
    store.setdefault("dates", {})
    new = sorted(p for p in DATA_DIR.glob("[0-9]*.json"))
    if not new:
        sys.exit("No snapshot files to push")
    for p in new:
        snap = json.loads(p.read_text(encoding="utf-8"))
        if snap.pop("partial", False):
            # Yukti-only refresh: update that part of an existing day, keep its Pinot data
            if p.stem not in store["dates"]:
                continue
            store["dates"][p.stem].update(snap)
        else:
            store["dates"][p.stem] = snap
    dates = sorted(store["dates"])
    store["latest"] = dates[-1]
    post_process(store)
    upload(s, file_id, json.dumps(store, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    print(f"Pushed {len(new)} day(s); Drive file now has {len(dates)} day(s), latest {dates[-1]}")


FIRST_DATE = os.environ.get("FIRST_DATE", "2026-11-01")


def post_process(store: dict) -> None:
    """Alerts for every recent day, and AI read-outs for the last 7 and 30 days."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import alerts
    import analyser
    alerts.update_alerts(store)
    if not analyser.enabled():
        return
    dates = sorted(d for d, snap in store["dates"].items() if snap.get("analysis"))
    if not dates:
        return
    end = dates[-1]
    rd = store.setdefault("range_digests", {})
    for days in (7, 30):
        window = [d for d in dates if d > (dt.date.fromisoformat(end) - dt.timedelta(days=days)).isoformat()]
        start = window[0]
        for ch in ("all", "app", "web"):
            key = f"{days}|{ch}"
            if (rd.get(key) or {}).get("to") == end:
                continue  # already written for this window
            blocks = [store["dates"][d]["analysis"] for d in window]
            daily = {d: ((store["dates"][d]["analysis"].get("digest") or {}).get(ch) or {}).get("headline")
                     for d in window}
            stats = analyser.compact_stats(blocks, ch)
            stats["daily_headlines"] = {d: h for d, h in daily.items() if h}
            dg = analyser.write_digest(stats, f"Conversations from {start} to {end} ({len(window)} days), channel: {ch}. "
                                              "Point out changes over the period where the daily headlines show them.")
            if dg:
                rd[key] = {"from": start, "to": end, **dg}
                print(f"Range read-out {key}: {start} to {end}")


def cmd_live(s: AuthorizedSession) -> None:
    """Hourly: analyse today's (UTC) conversations so far. Labels already given are
    reused (keyed by a hash of the conversation id), so each chat is analysed once."""
    import hashlib
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import analyser
    from pull_yukti import fetch_yukti_day
    if not analyser.enabled():
        print("ANTHROPIC_API_KEY not set: skipping live analysis.")
        return
    today = dt.datetime.now(dt.timezone.utc).date().isoformat()
    y = fetch_yukti_day(today, collect=True)
    recs = y.pop("_convs")
    file_id = os.environ["DRIVE_DATA_FILE_ID"]
    raw = download(s, file_id)
    store = json.loads(raw) if raw.strip() else {}
    live = store.get("live") or {}
    cache = live.get("cache", {}) if live.get("date") == today else {}
    keys = [hashlib.sha256(r["id"].encode()).hexdigest()[:16] if r["id"] else None for r in recs]
    todo = [i for i, k in enumerate(keys) if not k or k not in cache]
    new = analyser.label_conversations([recs[i] for i in todo])
    for i, lab in zip(todo, new):
        if lab and keys[i]:
            cache[keys[i]] = lab
    labels = [cache.get(k) if k else None for k in keys]
    for i, lab in zip(todo, new):
        if not keys[i]:
            labels[i] = lab
    block = analyser.rollup(recs, labels)
    block.update({"model": analyser.TOPIC_MODEL, "labels": analyser.labels_meta()})
    print(f"Live {today}: {len(recs)} conversations, {len(todo)} newly analysed")
    # Re-write the read-out when the day has grown 15%+ or it is 3h old
    old = live.get("analysis") or {}
    old_digest, old_total = old.get("digest"), old.get("digest_total", 0)
    age_h = (dt.datetime.now(dt.timezone.utc) - dt.datetime.fromisoformat(live["digest_at"])).total_seconds() / 3600 \
        if live.get("digest_at") and live.get("date") == today else 99
    if live.get("date") == today and old_digest and block["total"] < old_total * 1.15 and age_h < 3:
        block["digest"], block["digest_total"], digest_at = old_digest, old_total, live["digest_at"]
    else:
        block["digest"] = analyser.day_digests(block, recs, today + " (so far)") if block["total"] else {}
        block["digest_total"], digest_at = block["total"], dt.datetime.now(dt.timezone.utc).isoformat()
    # Re-read the file just before writing, so a daily run that finished meanwhile is kept
    raw = download(s, file_id)
    store = json.loads(raw) if raw.strip() else {}
    store["live"] = {"date": today, "updated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
                     "digest_at": digest_at, "yukti": {k: y.get(k) for k in ("stats", "totals", "avg_duration")},
                     "analysis": block, "cache": cache}
    upload(s, file_id, json.dumps(store, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def ist_yesterday() -> str:
    ist = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)
    return (ist.date() - dt.timedelta(days=1)).isoformat()


def cmd_plan(s: AuthorizedSession) -> None:
    """Find the first day missing in Drive, so the job fills every gap up to yesterday.
    Empty Drive file -> start from FIRST_DATE (full backfill)."""
    raw = download(s, os.environ["DRIVE_DATA_FILE_ID"])
    store = json.loads(raw) if raw.strip() else {}
    have = set((store.get("dates") or {}).keys())
    end = dt.date.fromisoformat(ist_yesterday())
    cur = dt.date.fromisoformat(FIRST_DATE)
    start = None
    while cur <= end:
        if cur.isoformat() not in have:
            start = cur.isoformat()
            break
        cur += dt.timedelta(days=1)
    out = os.environ.get("GITHUB_OUTPUT")
    # Yukti numbers for recent days keep changing (repeat rate), so re-pull the last 30.
    refresh_days = int(os.environ.get("YUKTI_REFRESH_DAYS", "30"))
    refresh_from = max(dt.date.fromisoformat(FIRST_DATE), end - dt.timedelta(days=refresh_days - 1))
    # Days already in Drive with no conversation analysis yet (first run back-fills from FIRST_DATE).
    dates = store.get("dates") or {}
    analysis_dates = sorted(d for d, snap in dates.items() if d >= FIRST_DATE and "analysis" not in snap)
    lines = [f"start={start or ''}", f"end={end.isoformat()}", f"refresh_from={refresh_from.isoformat()}",
             f"analysis_dates={','.join(analysis_dates)}"]
    print(f"{len(analysis_dates)} day(s) in Drive without conversation analysis")
    print("Missing from", start, "to", end) if start else print("Drive is up to date")
    if out:
        with open(out, "a", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd not in ("secrets", "push", "plan", "live"):
        sys.exit(__doc__)
    s = session()
    {"secrets": cmd_secrets, "push": cmd_push, "plan": cmd_plan, "live": cmd_live}[cmd](s)
