"""
Yukti scraper — Full mode (web + app).

Paginates /api/dashboard/conversations for both web and app platforms and
aggregates per-astrologer × type × platform, plus category breakdown, plus
average durations, plus repeat-rate from the per-platform stats block.

ENV VARS
    YUKTI_BASE_URL   default https://yukti-ui.amarujala.com
    AU_PROPERTY_ID   default 57398d264f1c1b0016ac7a02
    YUKTI_COOKIE     optional — only if API ever starts requiring auth
"""
import os
import time
import requests
from collections import defaultdict, Counter

BASE_URL = os.environ.get("YUKTI_BASE_URL", "https://yukti-ui.amarujala.com")
PROPERTY_ID = os.environ.get("AU_PROPERTY_ID", "57398d264f1c1b0016ac7a02")
COOKIE = os.environ.get("YUKTI_COOKIE", "")

CONVERSATIONS_PATH = "/api/dashboard/conversations"
PER_PAGE = 100


class YuktiError(Exception):
    pass


def _session() -> requests.Session:
    s = requests.Session()
    s.headers.update({
        "User-Agent": "au-astro-lookup/2.0",
        "Referer": f"{BASE_URL}/dashboard/conversations",
    })
    if COOKIE:
        s.headers["Cookie"] = COOKIE
    return s


def _fetch_page(session, date: str, page: int, platform: str) -> dict:
    params = {
        "page": page,
        "per_page": PER_PAGE,
        "property": PROPERTY_ID,
        "platform": platform,  # "app" or "web"
        "date_from": date,
        "date_to": date,
    }
    r = session.get(BASE_URL + CONVERSATIONS_PATH, params=params, timeout=60)
    if r.status_code >= 400:
        raise YuktiError(f"{platform} page {page}: {r.status_code} {r.text[:200]}")
    return r.json()


def _normalize_platform(raw) -> str:
    if not raw:
        return "unknown"
    s = str(raw).lower()
    if s in ("web", "mweb", "mobile_web", "desktop"):
        return "web"
    if s in ("app", "android", "ios", "mobile"):
        return "app"
    return "unknown"


def _ingest_page(convs, per_astro):
    """Per-conversation aggregation (astrologer × platform, duration totals)."""
    for c in convs:
        name = c.get("agent_name") or "Unknown"
        plat = _normalize_platform(c.get("platform"))
        ctype = (c.get("conv_type") or "").lower()
        duration = c.get("duration") or 0

        key = (name, plat)
        row = per_astro[key]
        if ctype == "call":
            row["calls"] += 1
            row["call_duration_total"] += int(duration)
        elif ctype == "chat":
            row["chats"] += 1
            row["chat_duration_total"] += int(duration)


def _pull_platform(session, date: str, platform: str, per_astro, suggested_categories):
    """Paginate one platform. Returns (stats, raw_count).

    Also merges `suggested_categories` (LLM-generated topic tags) from the
    first page's response into the shared accumulator. Confirmed via network
    probe: category tags live at root.suggested_categories = [{name, total}].
    """
    try:
        first = _fetch_page(session, date, 1, platform)
    except YuktiError as e:
        print(f"  warning ({platform}): page 1 failed: {e}")
        return {}, 0

    stats = first.get("stats", {}) or {}
    pagination = first.get("pagination", {}) or {}
    total_pages = pagination.get("total_pages", 1)
    raw_count = pagination.get("total_count", 0)

    # Suggested categories live at the top level of the response
    for item in (first.get("suggested_categories") or []):
        n = (item.get("name") or "").strip()
        if not n:
            continue
        suggested_categories[n] += int(item.get("total") or 0)

    _ingest_page(first.get("recent", []), per_astro)

    for p in range(2, total_pages + 1):
        try:
            page_data = _fetch_page(session, date, p, platform)
            _ingest_page(page_data.get("recent", []), per_astro)
            time.sleep(0.15)
        except YuktiError as e:
            print(f"  warning ({platform}): skipping page {p}: {e}")

    return stats, raw_count


def fetch_yukti_day(date: str) -> dict:
    """Pull one day's full Yukti data covering web + app with categories."""
    session = _session()

    per_astro = defaultdict(
        lambda: {"calls": 0, "chats": 0, "call_duration_total": 0, "chat_duration_total": 0}
    )
    suggested_categories = Counter()

    app_stats, app_raw = _pull_platform(session, date, "app", per_astro, suggested_categories)
    web_stats, web_raw = _pull_platform(session, date, "web", per_astro, suggested_categories)

    # Build astrologers list
    astrologers = []
    for (name, plat), v in sorted(per_astro.items()):
        total = v["calls"] + v["chats"]
        astrologers.append({
            "name": name,
            "platform": plat,
            "calls": v["calls"],
            "chats": v["chats"],
            "avg_call_duration": round(v["call_duration_total"] / v["calls"], 1) if v["calls"] else 0,
            "avg_chat_duration": round(v["chat_duration_total"] / v["chats"], 1) if v["chats"] else 0,
            "total": total,
        })

    def _plat_sum(plat, key):
        return sum(a[key] for a in astrologers if a["platform"] == plat)

    def _plat_dur(plat):
        calls = _plat_sum(plat, "calls")
        total = sum(a["avg_call_duration"] * a["calls"] for a in astrologers if a["platform"] == plat)
        return round(total / calls, 1) if calls else 0

    totals = {
        "web_calls": _plat_sum("web", "calls"),
        "app_calls": _plat_sum("app", "calls"),
        "web_chats": _plat_sum("web", "chats"),
        "app_chats": _plat_sum("app", "chats"),
    }
    totals["overall_calls"] = totals["web_calls"] + totals["app_calls"]
    totals["overall_chats"] = totals["web_chats"] + totals["app_chats"]

    web_calls = totals["web_calls"]
    app_calls = totals["app_calls"]
    web_call_dur = sum(a["avg_call_duration"] * a["calls"] for a in astrologers if a["platform"] == "web")
    app_call_dur = sum(a["avg_call_duration"] * a["calls"] for a in astrologers if a["platform"] == "app")

    avg_duration = {
        "web": round(web_call_dur / web_calls, 1) if web_calls else 0,
        "app": round(app_call_dur / app_calls, 1) if app_calls else 0,
        "overall": round((web_call_dur + app_call_dur) / (web_calls + app_calls), 1) if (web_calls + app_calls) else 0,
    }

    # Repeat rate: weighted mean of per-platform repeat_percentage by raw_count
    def _repeat_for(stats):
        return float(stats.get("repeat_percentage") or 0)

    total_raw = (app_raw or 0) + (web_raw or 0)
    if total_raw > 0:
        repeat_pct_overall = round(
            (_repeat_for(app_stats) * (app_raw or 0) + _repeat_for(web_stats) * (web_raw or 0))
            / total_raw, 1
        )
    else:
        repeat_pct_overall = 0

    # Top categories — from Yukti's `suggested_categories` (LLM-tagged)
    top_categories = [{"name": k, "count": v} for k, v in suggested_categories.most_common(20)]

    return {
        "stats": {
            "app": app_stats,
            "web": web_stats,
            "repeat_percentage_overall": repeat_pct_overall,
            "repeat_percentage_app": _repeat_for(app_stats),
            "repeat_percentage_web": _repeat_for(web_stats),
            "total_users_app": app_stats.get("total_users", 0),
            "total_users_web": web_stats.get("total_users", 0),
        },
        "astrologers": astrologers,
        "avg_duration": avg_duration,
        "totals": totals,
        "categories": top_categories,
        "raw_count": total_raw,
        "raw_count_app": app_raw,
        "raw_count_web": web_raw,
    }


if __name__ == "__main__":
    import sys, json
    d = sys.argv[1] if len(sys.argv) > 1 else "2026-11-17"
    out = fetch_yukti_day(d)
    print(json.dumps(out, indent=2, ensure_ascii=False))
