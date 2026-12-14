"""
Hourly job: Conversation Analyser on free models + hourly counts for the Pulse view.

Each run:
  1. Records today's running totals (conversations, calls, chats by platform) for this
     hour, so the dashboard can compare "today so far" with the usual day at this hour.
  2. Labels today's new conversations (each chat once; labels cached by a hash of its id).
  3. With whatever free allowance and time is left, back-fills older days that have no
     analysis yet, newest first. A day is written once every chat is labelled (or the
     model failed on it 3 times; those show as "could not be analysed", never guessed).
  4. Writes AI read-outs for the latest 7 and 30 days once a day.
Free-tier limits simply pause the work; the next run carries on.

  python scripts/analyse_job.py
Env: GDRIVE_SA_KEY, DRIVE_DATA_FILE_ID, LLM_* (see analyser.py)
"""
import datetime as dt
import hashlib
import json
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import analyser  # noqa: E402
import drive_sync  # noqa: E402
from pull_yukti import fetch_yukti_day  # noqa: E402

RUN_MINUTES = float(os.environ.get("ANALYSE_RUN_MINUTES", "40"))
BACKFILL_DAYS = int(os.environ.get("BACKFILL_DAYS", "45"))
RELABEL = os.environ.get("RELABEL_OTHER_MODELS", "true").lower() != "false"
HOURLY_KEEP_DAYS = 70


def _key(conv_id: str):
    return hashlib.sha256(conv_id.encode()).hexdigest()[:16] if conv_id else None


MAX_TRIES = 3


def _given_up(v) -> bool:
    return isinstance(v, int) and v >= MAX_TRIES


def label_with_cache(recs: list, cache: dict, deadline: float) -> list:
    """cache: {hash: label dict} or {hash: n} = failed n times so far. A chat the model
    could not read after MAX_TRIES attempts (over separate calls) is left unlabelled and shown
    as "could not be analysed": it is never guessed into a topic, and it does not block its day."""
    keys = [_key(r["id"]) for r in recs]
    todo = [i for i, k in enumerate(keys) if not (k and (isinstance(cache.get(k), dict) or _given_up(cache.get(k))))]
    new = analyser.label_conversations([recs[i] for i in todo], deadline) if todo else []
    labels = [cache.get(k) if k and isinstance(cache.get(k), dict) else None for k in keys]
    for i, lab in zip(todo, new):
        k = keys[i]
        if lab is None and k and analyser.last_attempted(recs[i]):
            cache[k] = (cache.get(k) or 0) + 1
        labels[i] = lab
        if lab and k:
            cache[k] = lab
    gave_up = sum(1 for k in keys if k and _given_up(cache.get(k)))
    print(f"  {len(recs)} conversations, {len(todo)} new, {sum(1 for x in labels if x)} labelled"
          + (f", {gave_up} could not be read after {MAX_TRIES} tries" if gave_up else ""))
    return labels


def day_complete(recs: list, labels: list, cache: dict) -> bool:
    """Every chat is labelled, or the model failed on it MAX_TRIES times."""
    return bool(recs) and all(lab or _given_up(cache.get(_key(r["id"]))) for r, lab in zip(recs, labels))


def _output(name: str, value: str) -> None:
    """Tell the workflow (e.g. more=true: time ran out with free allowance left, start again now)."""
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            f.write(f"{name}={value}\n")


def hourly_counts(y: dict) -> dict:
    st, tot = y.get("stats") or {}, y.get("totals") or {}
    return {"c": st.get("total_conversations"), "ca": st.get("total_conversations_app"),
            "cw": st.get("total_conversations_web"), "u": st.get("total_users"),
            "calls": (tot.get("app_calls") or 0) + (tot.get("web_calls") or 0),
            "chats": (tot.get("app_chats") or 0) + (tot.get("web_chats") or 0),
            "ac": tot.get("app_calls"), "ah": tot.get("app_chats"), "wc": tot.get("web_calls"), "wh": tot.get("web_chats")}


def range_digests(store: dict, deadline: float) -> None:
    dates = sorted(d for d, snap in (store.get("dates") or {}).items() if snap.get("analysis"))
    if not dates:
        return
    end = dates[-1]
    rd = store.setdefault("range_digests", {})
    for days in (7, 30):
        window = [d for d in dates if d > (dt.date.fromisoformat(end) - dt.timedelta(days=days)).isoformat()]
        for ch in ("all", "app", "web"):
            key = f"{days}|{ch}"
            if (rd.get(key) or {}).get("to") == end or time.time() > deadline:
                continue
            blocks = [store["dates"][d]["analysis"] for d in window]
            stats = analyser.compact_stats(blocks, ch)
            stats["daily_headlines"] = {d: h for d in window
                                        if (h := (((store["dates"][d]["analysis"].get("digest") or {}).get(ch)) or {}).get("headline"))}
            try:
                dg = analyser.write_digest(stats, f"Conversations from {window[0]} to {end} ({len(window)} days), channel: {ch}. "
                                                  "Point out changes over the period where the daily headlines show them.")
            except analyser.OutOfFreeQuota:
                return
            if dg:
                rd[key] = {"from": window[0], "to": end, **dg}
                print(f"Range read-out {key}: {window[0]} to {end}")


def main():
    t0 = time.time()
    deadline = t0 + RUN_MINUTES * 60
    s = drive_sync.session()
    file_id = os.environ["DRIVE_DATA_FILE_ID"]
    raw = drive_sync.download(s, file_id)
    store = json.loads(raw) if raw.strip() else {}
    now = dt.datetime.now(dt.timezone.utc)
    today = now.date().isoformat()
    changes = {}   # only these keys are written back, onto a fresh copy of the file

    # --- 1. today's running totals for this hour ---
    print(f"Today {today}:")
    y = fetch_yukti_day(today, collect=analyser.enabled())
    recs = y.pop("_convs", [])
    hourly = store.get("hourly") or {}
    hourly.setdefault(today, {})[f"{now.hour:02d}"] = hourly_counts(y)
    cutoff = (now.date() - dt.timedelta(days=HOURLY_KEEP_DAYS)).isoformat()
    changes["hourly"] = {d: v for d, v in hourly.items() if d >= cutoff}

    if not analyser.enabled():
        print("LLM_API_KEY / LLM_BASE_URL not set: hourly counts only, no conversation analysis.")
    else:
        # --- 2. today, live ---
        live = store.get("live") or {}
        caches = store.get("label_cache") or {}
        if live.get("date") and live.get("date") != today and live.get("cache"):
            carry = caches.setdefault(live["date"], {})   # yesterday's live labels carry over
            if carry.get("_models", live.get("models")) == live.get("models"):
                carry.update(live["cache"])
                carry["_models"] = live.get("models")
        same_models = live.get("models") == analyser.LLM_MODELS
        if not same_models:
            print(f"Model changed to {analyser.LLM_MODELS}: today is re-read by the new model")
        cache = live.get("cache", {}) if live.get("date") == today and same_models else {}
        labels = label_with_cache(recs, cache, deadline)
        block = analyser.rollup(recs, labels)
        block.update({"model": analyser.model_name(), "labels": analyser.labels_meta()})
        old = (live.get("analysis") or {}) if live.get("date") == today else {}
        age_h = (now - dt.datetime.fromisoformat(live["digest_at"])).total_seconds() / 3600 \
            if live.get("date") == today and live.get("digest_at") else 99
        read = block["total"] - block["untagged"]   # refresh the read-out as more chats get read, not as the day grows
        # Today's read-out costs 3 model calls; refresh it every 6 hours (or once 50% more chats are
        # read) so the free daily allowance goes to labelling, which back-fill needs.
        if same_models and old.get("digest") and read < old.get("digest_total", 0) * 1.5 and age_h < 6:
            block["digest"], block["digest_total"], digest_at = old["digest"], old["digest_total"], live["digest_at"]
        else:
            try:
                block["digest"] = analyser.day_digests(block, recs, today + " (so far)") if block["total"] else {}
            except analyser.OutOfFreeQuota:
                block["digest"] = old.get("digest") or {}
            block["digest_total"], digest_at = read, now.isoformat()
        changes["live"] = {"date": today, "updated_at": now.isoformat(), "digest_at": digest_at,
                           "yukti": {k: y.get(k) for k in ("stats", "totals", "avg_duration")},
                           "analysis": block, "cache": cache, "models": analyser.LLM_MODELS}

        # --- 3. back-fill older days, newest first ---
        done = {}
        more_work = False
        first = max(drive_sync.FIRST_DATE, (now.date() - dt.timedelta(days=BACKFILL_DAYS)).isoformat())
        def needs_work(snap):
            a = snap.get("analysis")
            if not a:
                return True
            if a.get("total") and not a.get("digest"):
                return True
            # days read by an older model are read again by the current one, so every day in
            # range is labelled the same way (old numbers stay on show until the new ones are done)
            return RELABEL and a.get("model") not in analyser.LLM_MODELS
        pending = sorted((d for d, snap in (store.get("dates") or {}).items() if d >= first and needs_work(snap)),
                         reverse=True)
        for d in pending:
            if time.time() > deadline:
                more_work = True
                break
            if (analyser._llm and len(analyser._llm.exhausted) >= len(analyser.LLM_MODELS)):
                break
            print(f"Back-fill {d}:")
            yd = fetch_yukti_day(d, collect=True)
            drecs = yd.pop("_convs", [])
            dcache = caches.setdefault(d, {})
            if dcache.get("_models") != analyser.LLM_MODELS:   # labels from another model: start the day afresh
                dcache.clear()
                dcache["_models"] = analyser.LLM_MODELS
            dlabels = label_with_cache(drecs, dcache, deadline)
            if day_complete(drecs, dlabels, dcache):
                done[d] = analyser.finish_day(drecs, dlabels, d)
                if done[d].get("digest") or not done[d].get("total"):
                    caches.pop(d, None)
                    print(f"  {d} done")
                else:   # labels kept, read-out retried next run from the cache (no re-labelling)
                    print(f"  {d} labelled, read-out waits for free allowance")
            else:
                # allowance or time ran out mid-day; resume here next run
                more_work = time.time() > deadline and not (analyser._llm and len(analyser._llm.exhausted) >= len(analyser.LLM_MODELS))
                break
        changes["label_cache"] = {d: c for d, c in caches.items() if d >= first}
        changes["done_days"] = done
        left = [d for d in pending if d not in done]
        print(f"Days still to analyse: {', '.join(sorted(left)) or 'none'}")
        _output("more", "true" if more_work and left else "false")

    # --- 4. write back onto the latest file (a daily run may have finished meanwhile) ---
    raw = drive_sync.download(s, file_id)
    fresh = json.loads(raw) if raw.strip() else {}
    fresh.setdefault("dates", {})
    for k in ("hourly", "live", "label_cache"):
        if k in changes:
            fresh[k] = changes[k]
    for d, block in (changes.get("done_days") or {}).items():
        if d in fresh["dates"]:
            fresh["dates"][d]["analysis"] = block
    if analyser.enabled():
        range_digests(fresh, deadline + 300)
    fresh["pulse_updated_at"] = now.isoformat()
    drive_sync.upload(s, file_id, json.dumps(fresh, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    L = analyser._llm
    print(f"Saved. {L.calls if L else 0} model calls, {L.tokens_in if L else 0} input + {L.tokens_out if L else 0} "
          f"output tokens in {int(time.time() - t0)}s")


if __name__ == "__main__":
    main()
