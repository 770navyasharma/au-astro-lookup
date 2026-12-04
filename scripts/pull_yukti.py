"""
Yukti scraper — v2.9 (one paginated pull per day, trust stats block).

Confirmed via DevTools network probe:
  - `property=57398d264f1c1b0016ac7a02` filter DOES work on the API side.
    The response's `stats` block is pre-filtered (total_agents returned as 4
    for Amar Ujala; the 11-agent list does not appear).
  - `stats.total_conversations`, `stats.total_users`, `stats.repeat_consultations`
    and `stats.repeat_percentage` are correct property-filtered numbers for the
    queried day.
  - For agent-wise + duration + platform split we paginate all pages and
    aggregate from `recent[]` client-side.

Range aggregation (done in the frontend) uses:
  - Total conversations: sum of per-day stats.total_conversations
  - Repeat rate: sum(repeat_consultations) / sum(total_conversations) × 100
  - Platform split / astrologer split / durations: sum of per-day counts
"""

import os
import time
import requests
from collections import defaultdict

BASE_URL = os.environ.get("YUKTI_BASE_URL", "https://yukti-ui.amarujala.com")
PROPERTY_ID = os.environ.get("AU_PROPERTY_ID", "57398d264f1c1b0016ac7a02")
PROPERTY_NAME = os.environ.get("YUKTI_PROPERTY_NAME", "Amar Ujala")
COOKIE = os.environ.get("YUKTI_COOKIE", "")

CONVERSATIONS_PATH = "/api/dashboard/conversations"
PER_PAGE = 100  # bigger page = fewer requests


class YuktiError(Exception):
    pass


def _session() -> requests.Session:
    s = requests.Session()
    s.headers.update({
        "User-Agent": "au-astro-lookup/2.9",
        "Referer": f"{BASE_URL}/dashboard/conversations",
    })
    if COOKIE:
        s.headers["Cookie"] = COOKIE
    return s


def _normalize_platform(raw) -> str:
    if not raw:
        return "unknown"
    s = str(raw).lower().strip()
    if s in ("web", "mweb", "mobile_web", "desktop", "tab_web"):
        return "web"
    if s in ("app", "android", "ios", "mobile"):
        return "app"
    if s == "whatsapp":
        return "whatsapp"
    return "unknown"


def _fetch(session: requests.Session, page: int, date: str) -> dict:
    params = {
        "page": page,
        "per_page": PER_PAGE,
        "property": PROPERTY_ID,
        "date_from": date,
        "date_to": date,
    }
    r = session.get(BASE_URL + CONVERSATIONS_PATH, params=params, timeout=60)
    if r.status_code >= 400:
        raise YuktiError(f"HTTP {r.status_code}: {r.text[:200]}")
    return r.json()


def fetch_yukti_day(date: str) -> dict:
    session = _session()

    # --- Page 1: stats block + pagination info + first batch ---
    first = _fetch(session, 1, date)
    stats_api = first.get("stats", {}) or {}
    suggested = first.get("suggested_categories", []) or []
    pagination = first.get("pagination", {}) or {}
    total_pages = max(int(pagination.get("total_pages") or 1), 1)
    api_total_count = int(pagination.get("total_count") or 0)

    # --- Per-astrologer aggregator ---
    per_astro = defaultdict(lambda: {
        "calls": 0,
        "chats": 0,
        "call_duration_total": 0,
        "chat_duration_total": 0,
        "call_count_with_duration": 0,
        "chat_count_with_duration": 0,
    })
    # Per-platform user ID sets — for per-platform repeat rate
    users_app = set()
    users_web = set()
    users_overall = set()
    # Per-platform conversation counters
    plat_conv_count = {"app": 0, "web": 0}

    def ingest(convs):
        """Aggregate one page of conversations into per_astro + user sets."""
        for c in convs:
            # Safety: property filter (API should already do this but double-check)
            prop = (c.get("property_name") or "").strip()
            if prop and prop != PROPERTY_NAME:
                continue
            # Safety: date filter (conversation must be from the queried day)
            created_day = (c.get("created_at") or "")[:10]
            if created_day and created_day != date:
                continue

            name = c.get("agent_name") or "Unknown"
            plat = _normalize_platform(c.get("platform"))
            ctype = (c.get("conv_type") or "").lower()
            duration = c.get("duration") or 0
            user_id = c.get("user_id") or ""

            if plat not in ("app", "web"):
                continue

            row = per_astro[(name, plat)]
            if ctype == "call":
                row["calls"] += 1
                plat_conv_count[plat] += 1
                if duration:
                    row["call_duration_total"] += int(duration)
                    row["call_count_with_duration"] += 1
            elif ctype == "chat":
                row["chats"] += 1
                plat_conv_count[plat] += 1
                if duration:
                    row["chat_duration_total"] += int(duration)
                    row["chat_count_with_duration"] += 1

            if user_id:
                users_overall.add(user_id)
                if plat == "app":
                    users_app.add(user_id)
                elif plat == "web":
                    users_web.add(user_id)

    ingest(first.get("recent", []) or [])

    # --- Paginate remaining pages ---
    for p in range(2, total_pages + 1):
        try:
            data = _fetch(session, p, date)
            ingest(data.get("recent", []) or [])
            time.sleep(0.1)
        except YuktiError as e:
            print(f"  warning page {p}: {e}")

    # --- Astrologer list (sorted) ---
    astrologers = []
    for (name, plat), v in sorted(per_astro.items()):
        total = v["calls"] + v["chats"]
        astrologers.append({
            "name": name,
            "platform": plat,
            "calls": v["calls"],
            "chats": v["chats"],
            # Raw duration totals so the frontend can sum across days accurately
            "call_duration_total": v["call_duration_total"],
            "chat_duration_total": v["chat_duration_total"],
            "call_count_with_duration": v["call_count_with_duration"],
            "chat_count_with_duration": v["chat_count_with_duration"],
            # Pre-computed per-day averages (convenience)
            "avg_call_duration": round(v["call_duration_total"] / v["call_count_with_duration"], 1) if v["call_count_with_duration"] else 0,
            "avg_chat_duration": round(v["chat_duration_total"] / v["chat_count_with_duration"], 1) if v["chat_count_with_duration"] else 0,
            "total": total,
        })

    # --- Platform totals from astrologer aggregation ---
    def _plat_sum(plat, key):
        return sum(a[key] for a in astrologers if a["platform"] == plat)

    totals = {
        "app_calls": _plat_sum("app", "calls"),
        "app_chats": _plat_sum("app", "chats"),
        "web_calls": _plat_sum("web", "calls"),
        "web_chats": _plat_sum("web", "chats"),
    }
    totals["overall_calls"] = totals["app_calls"] + totals["web_calls"]
    totals["overall_chats"] = totals["app_chats"] + totals["web_chats"]
    totals["overall_convs"] = totals["overall_calls"] + totals["overall_chats"]

    # --- Platform-level call duration (weighted by count-with-duration) ---
    def _plat_dur_total(plat):
        return sum(per_astro[(n, p)]["call_duration_total"] for (n, p) in per_astro if p == plat)

    def _plat_dur_count(plat):
        return sum(per_astro[(n, p)]["call_count_with_duration"] for (n, p) in per_astro if p == plat)

    web_cd_total = _plat_dur_total("web")
    web_cd_count = _plat_dur_count("web")
    app_cd_total = _plat_dur_total("app")
    app_cd_count = _plat_dur_count("app")

    avg_duration = {
        "web":     round(web_cd_total / web_cd_count, 1) if web_cd_count else 0,
        "app":     round(app_cd_total / app_cd_count, 1) if app_cd_count else 0,
        "overall": round((web_cd_total + app_cd_total) / (web_cd_count + app_cd_count), 1) if (web_cd_count + app_cd_count) else 0,
        "web_call_duration_total": web_cd_total,
        "web_call_duration_count": web_cd_count,
        "app_call_duration_total": app_cd_total,
        "app_call_duration_count": app_cd_count,
    }

    # --- Per-platform repeat metrics (same-day semantics) ---
    # On a single day: repeat_consultations = total_convs - unique_users.
    # Across a range the frontend sums both and divides for a weighted mean.
    app_repeat_convs = max(plat_conv_count["app"] - len(users_app), 0)
    web_repeat_convs = max(plat_conv_count["web"] - len(users_web), 0)

    # --- Stats block (API-side property-filtered + platform-split locally) ---
    stats = {
        "property": PROPERTY_NAME,
        "total_conversations": int(stats_api.get("total_conversations") or 0),
        "total_users": int(stats_api.get("total_users") or 0),
        "total_agents": int(stats_api.get("total_agents") or 0),
        "repeat_consultations": int(stats_api.get("repeat_consultations") or 0),
        "repeat_percentage": float(stats_api.get("repeat_percentage") or 0),
        "today_count": int(stats_api.get("today_count") or 0),
        # Per-platform (locally computed from recent[] pagination)
        "total_users_app": len(users_app),
        "total_users_web": len(users_web),
        "total_users_local": len(users_overall),  # from pagination, may differ from API
        "total_conversations_app": plat_conv_count["app"],
        "total_conversations_web": plat_conv_count["web"],
        "repeat_consultations_app": app_repeat_convs,
        "repeat_consultations_web": web_repeat_convs,
    }

    # --- Top categories from Yukti's LLM-tagged suggested_categories ---
    top_categories = []
    for item in suggested:
        n = (item.get("name") or "").strip()
        if n:
            top_categories.append({"name": n, "count": int(item.get("total") or 0)})

    print(f"  day={date}: api_stats={stats['total_conversations']} convs, {stats['total_users']} users, "
          f"{stats['repeat_percentage']}% repeat | paginated={totals['overall_convs']} convs across {total_pages} pages "
          f"({len(astrologers)} astro×platform rows)")

    return {
        "stats": stats,
        "astrologers": astrologers,
        "avg_duration": avg_duration,
        "totals": totals,
        "categories": top_categories,
        "raw_count": stats["total_conversations"],
        "raw_count_app": totals["app_calls"] + totals["app_chats"],
        "raw_count_web": totals["web_calls"] + totals["web_chats"],
        "pages_fetched": total_pages,
        "api_total_count": api_total_count,
    }


if __name__ == "__main__":
    import sys, json
    d = sys.argv[1] if len(sys.argv) > 1 else "2026-12-03"
    print(json.dumps(fetch_yukti_day(d), indent=2, ensure_ascii=False))
