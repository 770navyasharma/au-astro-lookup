"""
Yukti scraper — Amar Ujala property only (v2.7).

Important corrections in this revision:
  - **Strict property filter**: Yukti's `property` param is advisory; the API
    returns ALL properties in `recent[]`. We filter client-side to the configured
    property name (default "Amar Ujala") so Myjyotish / other properties do NOT
    bleed into the counts.
  - **Strict conv-date filter**: `recent[]` can include conversations whose
    `created_at` falls outside the requested day. We filter to the exact day
    so day-wise aggregation stays correct.
  - **Repeat rate computed locally** from the filtered conversations
    (unique-users vs total-convs on that day) — Yukti's `stats.repeat_percentage`
    is for ALL properties combined, so unusable for Amar Ujala-specific numbers.

ENV VARS
    YUKTI_BASE_URL          default https://yukti-ui.amarujala.com
    AU_PROPERTY_ID          default 57398d264f1c1b0016ac7a02
    YUKTI_PROPERTY_NAME     default "Amar Ujala"
    YUKTI_COOKIE            optional
"""
import os
import time
import requests
from collections import defaultdict, Counter

BASE_URL = os.environ.get("YUKTI_BASE_URL", "https://yukti-ui.amarujala.com")
PROPERTY_ID = os.environ.get("AU_PROPERTY_ID", "57398d264f1c1b0016ac7a02")
PROPERTY_NAME = os.environ.get("YUKTI_PROPERTY_NAME", "Amar Ujala")
COOKIE = os.environ.get("YUKTI_COOKIE", "")

CONVERSATIONS_PATH = "/api/dashboard/conversations"
PER_PAGE = 100


class YuktiError(Exception):
    pass


def _session() -> requests.Session:
    s = requests.Session()
    s.headers.update({
        "User-Agent": "au-astro-lookup/2.7",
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
        "platform": platform,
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
    if s in ("web", "mweb", "mobile_web", "desktop", "tab_web"):
        return "web"
    if s in ("app", "android", "ios", "mobile"):
        return "app"
    if s == "whatsapp":
        return "whatsapp"
    return "unknown"


def _ingest_page(convs, per_astro, user_convs, day: str, allowed_property: str) -> int:
    """Per-conversation aggregation. Strict property + date filter.
    Returns the number of rows KEPT after filtering (for logging)."""
    kept = 0
    for c in convs:
        # 1. Property filter — only conversations for our property
        if (c.get("property_name") or "").strip() != allowed_property:
            continue
        # 2. Date filter — only conversations whose created_at is the queried day
        created = (c.get("created_at") or "")[:10]
        if created != day:
            continue

        name = c.get("agent_name") or "Unknown"
        plat = _normalize_platform(c.get("platform"))
        # Only count app/web (drop whatsapp / unknown for this dashboard's scope)
        if plat not in ("app", "web"):
            continue
        ctype = (c.get("conv_type") or "").lower()
        duration = c.get("duration") or 0
        user_id = c.get("user_id") or ""

        key = (name, plat)
        row = per_astro[key]
        if ctype == "call":
            row["calls"] += 1
            if duration:
                row["call_duration_total"] += int(duration)
            kept += 1
        elif ctype == "chat":
            row["chats"] += 1
            if duration:
                row["chat_duration_total"] += int(duration)
            kept += 1

        if user_id:
            user_convs[user_id] += 1
    return kept


def _pull_platform(session, date: str, platform: str, per_astro, user_convs,
                   suggested_categories, allowed_property: str):
    """Paginate one platform. Returns (raw_count_from_pagination, kept_after_filter)."""
    try:
        first = _fetch_page(session, date, 1, platform)
    except YuktiError as e:
        print(f"  warning ({platform}): page 1 failed: {e}")
        return 0, 0

    pagination = first.get("pagination", {}) or {}
    total_pages = pagination.get("total_pages", 1)
    raw_count = pagination.get("total_count", 0)

    # Suggested categories (top-level) — these are already filtered by whatever
    # query the API actually honored; take them as-is (may include other props)
    for item in (first.get("suggested_categories") or []):
        n = (item.get("name") or "").strip()
        if not n:
            continue
        suggested_categories[n] += int(item.get("total") or 0)

    kept = _ingest_page(first.get("recent", []), per_astro, user_convs, date, allowed_property)

    for p in range(2, total_pages + 1):
        try:
            page_data = _fetch_page(session, date, p, platform)
            kept += _ingest_page(page_data.get("recent", []), per_astro, user_convs, date, allowed_property)
            time.sleep(0.15)
        except YuktiError as e:
            print(f"  warning ({platform}): skipping page {p}: {e}")

    print(f"  {platform}: {raw_count} raw conv in response → {kept} kept after {allowed_property} + date filter")
    return raw_count, kept


def fetch_yukti_day(date: str) -> dict:
    """Pull one day's data, filtered strictly to one property + that exact day."""
    session = _session()
    per_astro = defaultdict(
        lambda: {"calls": 0, "chats": 0, "call_duration_total": 0, "chat_duration_total": 0}
    )
    user_convs_app = Counter()
    user_convs_web = Counter()
    suggested_categories = Counter()

    app_raw, app_kept = _pull_platform(session, date, "app", per_astro, user_convs_app,
                                        suggested_categories, PROPERTY_NAME)
    web_raw, web_kept = _pull_platform(session, date, "web", per_astro, user_convs_web,
                                        suggested_categories, PROPERTY_NAME)

    # Build astrologer list (filtered to property already)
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

    totals = {
        "web_calls": _plat_sum("web", "calls"),
        "app_calls": _plat_sum("app", "calls"),
        "web_chats": _plat_sum("web", "chats"),
        "app_chats": _plat_sum("app", "chats"),
    }
    totals["overall_calls"] = totals["web_calls"] + totals["app_calls"]
    totals["overall_chats"] = totals["web_chats"] + totals["app_chats"]
    totals["overall_convs"] = totals["overall_calls"] + totals["overall_chats"]

    # Durations — weighted mean
    web_calls = totals["web_calls"]
    app_calls = totals["app_calls"]
    web_call_dur = sum(a["avg_call_duration"] * a["calls"] for a in astrologers if a["platform"] == "web")
    app_call_dur = sum(a["avg_call_duration"] * a["calls"] for a in astrologers if a["platform"] == "app")
    avg_duration = {
        "web": round(web_call_dur / web_calls, 1) if web_calls else 0,
        "app": round(app_call_dur / app_calls, 1) if app_calls else 0,
        "overall": round((web_call_dur + app_call_dur) / (web_calls + app_calls), 1) if (web_calls + app_calls) else 0,
    }

    # Repeat rate — computed ourselves from the filtered user→conv counts.
    # "Same-day repeat": a conversation is a repeat if it's not the user's first
    # that day. repeat_convs = sum over users of (count - 1).
    def _repeat_metrics(user_convs: Counter, conv_total: int):
        uniq_users = len(user_convs)
        repeat_convs = sum(c - 1 for c in user_convs.values() if c > 1)
        pct = round(repeat_convs / conv_total * 100, 1) if conv_total else 0
        return uniq_users, repeat_convs, pct

    app_users, app_repeat_convs, app_repeat_pct = _repeat_metrics(user_convs_app, totals["app_calls"] + totals["app_chats"])
    web_users, web_repeat_convs, web_repeat_pct = _repeat_metrics(user_convs_web, totals["web_calls"] + totals["web_chats"])

    # Overall: combine app + web user sets
    overall_users = Counter()
    for u, c in user_convs_app.items(): overall_users[u] += c
    for u, c in user_convs_web.items(): overall_users[u] += c
    uniq_users_overall, overall_repeat_convs, overall_repeat_pct = _repeat_metrics(overall_users, totals["overall_convs"])

    stats = {
        "property": PROPERTY_NAME,
        "total_conversations": totals["overall_convs"],
        "total_users": uniq_users_overall,
        "total_agents": len({a["name"] for a in astrologers}),
        "repeat_consultations": overall_repeat_convs,
        "repeat_percentage_overall": overall_repeat_pct,
        "repeat_percentage_app": app_repeat_pct,
        "repeat_percentage_web": web_repeat_pct,
        "total_users_app": app_users,
        "total_users_web": web_users,
        # Legacy field kept for backward-compat with older frontend code
        "repeat_percentage": overall_repeat_pct,
    }

    top_categories = [{"name": k, "count": v} for k, v in suggested_categories.most_common(20)]

    return {
        "stats": stats,
        "astrologers": astrologers,
        "avg_duration": avg_duration,
        "totals": totals,
        "categories": top_categories,
        "raw_count": totals["overall_convs"],
        "raw_count_app": totals["app_calls"] + totals["app_chats"],
        "raw_count_web": totals["web_calls"] + totals["web_chats"],
        "property_filter": PROPERTY_NAME,
        "api_raw_count_app": app_raw,   # for debugging: what Yukti returned
        "api_raw_count_web": web_raw,
    }


if __name__ == "__main__":
    import sys, json
    d = sys.argv[1] if len(sys.argv) > 1 else "2026-11-17"
    out = fetch_yukti_day(d)
    print(json.dumps(out, indent=2, ensure_ascii=False))
