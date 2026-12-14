"""
Google Drive bridge for the GitHub Action.

  python scripts/drive_sync.py secrets   # load Pinot/Yukti keys from Drive into the job env
  python scripts/drive_sync.py push      # merge docs/data/*.json into the Drive data file
  python scripts/drive_sync.py due       # is the 2-hourly analysis due? (reads pulse_updated_at)
  python scripts/drive_sync.py plan      # work out which days are missing in Drive (auto catch-up)
                                         # and from which day to re-pull Yukti (last 30 days)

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


def _with_retry(call, what: str):
    """Drive sometimes drops a connection or answers 429/5xx. Try up to 4 times
    (waits 5, 15, 45 s) so one hiccup doesn't throw away a whole run's work."""
    import time
    import requests
    for attempt in range(4):
        try:
            r = call()
            if r.status_code in (429, 500, 502, 503, 504) and attempt < 3:
                raise requests.HTTPError(f"{r.status_code}", response=r)
            r.raise_for_status()
            return r
        except (requests.ConnectionError, requests.Timeout, requests.HTTPError) as e:
            resp = getattr(e, "response", None)
            if attempt == 3 or (resp is not None and resp.status_code not in (429, 500, 502, 503, 504)):
                raise
            wait = 5 * 3 ** attempt
            print(f"  Drive {what}: {type(e).__name__} {e}; retrying in {wait}s")
            time.sleep(wait)


def download(s: AuthorizedSession, file_id: str) -> bytes:
    return _with_retry(lambda: s.get(f"{API}/drive/v3/files/{file_id}",
                                     params={"alt": "media", "supportsAllDrives": "true"}, timeout=120),
                       "download").content


def upload(s: AuthorizedSession, file_id: str, body: bytes) -> None:
    _with_retry(lambda: s.patch(
        f"{API}/upload/drive/v3/files/{file_id}",
        params={"uploadType": "media", "supportsAllDrives": "true"},
        headers={"Content-Type": "application/json"},
        data=body, timeout=180,
    ), "upload")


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
            old = store["dates"].get(p.stem) or {}
            if old.get("analysis") and "analysis" not in snap:
                snap["analysis"] = old["analysis"]  # keep the hourly job's conversation analysis
            store["dates"][p.stem] = snap
    dates = sorted(store["dates"])
    store["latest"] = dates[-1]
    upload(s, file_id, json.dumps(store, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    print(f"Pushed {len(new)} day(s); Drive file now has {len(dates)} day(s), latest {dates[-1]}")


FIRST_DATE = os.environ.get("FIRST_DATE", "2026-11-01")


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
    lines = [f"start={start or ''}", f"end={end.isoformat()}", f"refresh_from={refresh_from.isoformat()}"]
    print("Missing from", start, "to", end) if start else print("Drive is up to date")
    if out:
        with open(out, "a", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")


def cmd_due(s: AuthorizedSession) -> None:
    """GitHub often delays or drops scheduled runs, so the workflow wakes every 30 minutes
    and only does real work once EVERY_HOURS have passed since the last successful run."""
    every = float(os.environ.get("EVERY_HOURS", "2"))
    store = json.loads(download(s, os.environ["DRIVE_DATA_FILE_ID"]) or b"{}")
    last = store.get("pulse_updated_at")
    age = (dt.datetime.now(dt.timezone.utc) - dt.datetime.fromisoformat(last)).total_seconds() / 3600 if last else 99
    due = age >= every - 0.25   # 15 min slack so a run that started a little early still counts
    print(f"Last run {last} ({age:.1f} h ago); every {every:g} h -> {'due' if due else 'not due yet'}")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"due={'true' if due else 'false'}\n")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd not in ("secrets", "push", "plan", "due"):
        sys.exit(__doc__)
    s = session()
    {"secrets": cmd_secrets, "push": cmd_push, "plan": cmd_plan, "due": cmd_due}[cmd](s)
