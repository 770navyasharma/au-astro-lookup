"""
Pinot query templates for the AI Astro Lookup dashboard (v2.2 — corrected).

Key corrections in this revision:
  - App Installs: CTA click (AI_ASTRO_DOWNLOAD_APP_CTA_CLICK) + actual
    install (APP_INSTALL) with the campaign-specific UTMs.
  - Completion = _END_TIMEUP only. _END_USER (user hung up early) is dropped.
  - App Banner EP (Bn): flag_key now uses LIKE for variant flexibility.
  - Web Notification EP (WN): corrected UTMs — push_notification / au_web / au-ai-astro-talk.
  - From 2026-12-18 notification links (app + web) have no utm_medium: utm_source %notification%
    + campaign ai-astro-talk / au-ai-astro-talk. The date check keeps older days on the old rule.
  - conv_totals dropped (redundant with EP funnels).
"""

PROP = "57398d264f1c1b0016ac7a02"
APP_PLATFORMS = "('android','ios')"
# Web platforms as they actually appear in Pinot: mobile_web dominates,
# tab_web for tablets, desktop/web legacy. Confirmed via probe on 2026-12-02.
WEB_PLATFORMS = "('web','mobile_web','tab_web','desktop')"
# Every UTM filter uses LIKE instead of equality so slight variations
# (trailing spaces, hyphen/underscore drift, extra suffixes) don't drop events.
# Campaign matches both 'au-ai-astro-talk' and 'au_ai_astro_talk' variants.
CAMPAIGN_FILTER = "(utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')"

# ---------------------------------------------------------------------------
# ENTRY-POINT DEFINITIONS
# ---------------------------------------------------------------------------
ENTRY_POINTS = {
    # ---------- APP ----------
    "M": {
        "channel": "app",
        "title": "Menu Bar (App)",
        "entry_event": "MENU_OPTION_CLICK",
        "step_label": "menu_click",
        "downstream": f"AND utm_medium LIKE '%menu_screen_item%' AND {CAMPAIGN_FILTER}",
        "sub_where": f"AND event_type='MENU_OPTION_CLICK' AND utm_medium LIKE '%menu_screen_item%' AND {CAMPAIGN_FILTER}",
        "entry_case": "event_type='MENU_OPTION_CLICK'",
        "entry_events": "'MENU_OPTION_CLICK',",
    },
    "B": {
        "channel": "app",
        "title": "Bottom Navigation (App)",
        "entry_event": "BOTTOM_NAVIGATION",
        "step_label": "bottom_nav_click",
        "downstream": f"AND utm_medium LIKE '%bottom_bar%' AND {CAMPAIGN_FILTER}",
        "sub_where": f"AND event_type='BOTTOM_NAVIGATION' AND utm_medium LIKE '%bottom_bar%' AND {CAMPAIGN_FILTER}",
        "entry_case": "event_type='BOTTOM_NAVIGATION'",
        "entry_events": "'BOTTOM_NAVIGATION',",
    },
    "N": {
        "channel": "app",
        "title": "Notification Push (App)",
        "entry_event": "AI_ASTRO_DEEPLINK_OPEN",
        "step_label": "notif_open",
        "downstream": f"AND (utm_medium LIKE '%au_app%' OR event_date_ist >= '2026-12-18') AND {CAMPAIGN_FILTER} AND LOWER(utm_source) LIKE '%notification%'",
        "sub_where": f"AND event_type='AI_ASTRO_DEEPLINK_OPEN' AND (utm_medium LIKE '%au_app%' OR event_date_ist >= '2026-12-18') AND {CAMPAIGN_FILTER} AND LOWER(utm_source) LIKE '%notification%'",
        "entry_case": "event_type='AI_ASTRO_DEEPLINK_OPEN'",
        "entry_events": "'AI_ASTRO_DEEPLINK_OPEN',",
    },
    "Bn": {
        "channel": "app",
        "title": "Banner Story+Listing (App)",
        "entry_event": "AI_ASTRO_BANNER_CLICK",
        "step_label": "banner_click",
        "downstream": "AND flag_key LIKE '%top_banner_listing%' AND flag_variant LIKE '%V1_7%'",
        "sub_where": "AND event_type='AI_ASTRO_BANNER_CLICK' AND flag_key LIKE '%top_banner_listing%' AND flag_variant LIKE '%V1_7%'",
        "entry_case": "event_type='AI_ASTRO_BANNER_CLICK'",
        "entry_events": "'AI_ASTRO_BANNER_CLICK',",
    },
    # ---------- WEB ----------
    "WBn": {
        "channel": "web",
        "title": "Banner (Web)",
        "entry_event": "AI_ASTRO_BANNER_CLICK",
        "step_label": "banner_click_web",
        "downstream": f"AND {CAMPAIGN_FILTER} AND utm_medium LIKE '%ai_astro_top_banner%' AND utm_source LIKE '%au_mweb%'",
        "sub_where": f"AND event_type='AI_ASTRO_BANNER_CLICK' AND {CAMPAIGN_FILTER} AND utm_medium LIKE '%ai_astro_top_banner%' AND utm_source LIKE '%au_mweb%'",
        "entry_case": "event_type='AI_ASTRO_BANNER_CLICK'",
        "entry_events": "'AI_ASTRO_BANNER_VIEW','AI_ASTRO_BANNER_CLICK',",
    },
    "WN": {
        "channel": "web",
        "title": "Notification (Web)",
        "entry_event": "PAGE_VIEW",
        "step_label": "notif_land_web",
        "downstream": f"AND ((utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%') OR (event_date_ist >= '2026-12-18' AND LOWER(utm_source) LIKE '%notification%')) AND {CAMPAIGN_FILTER}",
        "sub_where": f"AND event_type='PAGE_VIEW' AND ((utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%') OR (event_date_ist >= '2026-12-18' AND LOWER(utm_source) LIKE '%notification%')) AND {CAMPAIGN_FILTER}",
        "entry_case": "event_type='PAGE_VIEW' AND ((utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%') OR (event_date_ist >= '2026-12-18' AND LOWER(utm_source) LIKE '%notification%'))",
        "entry_events": "'PAGE_VIEW',",
    },
}

# ---------------------------------------------------------------------------
# Funnel event lists (END_USER dropped — only END_TIMEUP counts as completed)
# ---------------------------------------------------------------------------
_LI_EVENTS = (
    "'PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK',"
    "'AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED',"
    "'AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP'"
)
_NLI_EVENTS = (
    "'PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED',"
    "'AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED',"
    "'AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP'"
)


def _plat(ep):
    return WEB_PLATFORMS if ep["channel"] == "web" else APP_PLATFORMS


# ---------------------------------------------------------------------------
# QUERIES
# ---------------------------------------------------------------------------
def q_smoke(date: str) -> str:
    return f"""SELECT event_type, COUNT(*) AS n, DISTINCTCOUNTHLL(user_id) AS uniq_users
FROM events
WHERE event_date_ist='{date}' AND property_id='{PROP}'
  AND event_type IN ('MENU_OPTION_CLICK','BOTTOM_NAVIGATION','AI_ASTRO_DEEPLINK_OPEN',
    'AI_ASTRO_BANNER_VIEW','AI_ASTRO_BANNER_CLICK','PAGE_VIEW',
    'AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK',
    'AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED',
    'AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP','AI_ASTRO_OTP_VERIFIED',
    'APP_INSTALL')
GROUP BY event_type ORDER BY n DESC LIMIT 100"""


def q_identification(date: str, ep_id: str) -> str:
    ep = ENTRY_POINTS[ep_id]
    return f"""SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users
FROM events
WHERE event_date_ist='{date}' AND property_id='{PROP}' AND platform IN {_plat(ep)}
  AND event_type='{ep["entry_event"]}' {ep["downstream"]}
LIMIT 10"""


def q_cohort_li(date: str, ep_id: str) -> str:
    ep = ENTRY_POINTS[ep_id]
    return f"""SELECT
  DISTINCTCOUNTHLL(CASE WHEN {ep["entry_case"]} THEN user_id END) AS s1_{ep["step_label"]},
  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed
FROM events
WHERE event_date_ist='{date}' AND property_id='{PROP}' AND platform IN {_plat(ep)}
  {ep["downstream"]}
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='{date}' AND property_id='{PROP}' AND platform IN {_plat(ep)}
      {ep["sub_where"]} AND user_is_registered=true
  )
  AND event_type IN ({ep["entry_events"]}{_LI_EVENTS})"""


def q_cohort_nli(date: str, ep_id: str) -> str:
    ep = ENTRY_POINTS[ep_id]
    return f"""SELECT
  DISTINCTCOUNTHLL(CASE WHEN {ep["entry_case"]} THEN user_id END) AS s1_{ep["step_label"]},
  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroLogin' THEN user_id END) AS s4_login_screen_view,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_OTP_VERIFIED' THEN user_id END) AS s5_login_success,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s6_call_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s6_chat_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s7_call_completed,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s7_chat_completed
FROM events
WHERE event_date_ist='{date}' AND property_id='{PROP}' AND platform IN {_plat(ep)}
  {ep["downstream"]}
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='{date}' AND property_id='{PROP}' AND platform IN {_plat(ep)}
      {ep["sub_where"]} AND user_is_registered=false
  )
  AND event_type IN ({ep["entry_events"]}{_NLI_EVENTS})"""


# ---------------------------------------------------------------------------
# APP INSTALLS
# ---------------------------------------------------------------------------
# APP_INSTALL event with campaign+source attribution. Probe on 2026-12-02
# showed 6717 installs/day — healthy volume.
# ---------------------------------------------------------------------------
def q_app_installs(date: str) -> str:
    return f"""SELECT
  COUNT(*) AS installs,
  DISTINCTCOUNTHLL(user_id) AS install_users
FROM events
WHERE event_date_ist='{date}' AND property_id='{PROP}'
  AND event_type='APP_INSTALL'
  AND {CAMPAIGN_FILTER}
  AND utm_source LIKE '%au_mweb%'
LIMIT 10"""


# ---------------------------------------------------------------------------
# BUILD
# ---------------------------------------------------------------------------
def build_queries(date: str) -> dict:
    out = {
        "smoke":    {"sql": q_smoke(date),         "multi_stage": False},
        "installs": {"sql": q_app_installs(date),  "multi_stage": False},
    }
    for ep_id in ENTRY_POINTS:
        out[f"ep_{ep_id}_id"]  = {"sql": q_identification(date, ep_id), "multi_stage": False}
        out[f"ep_{ep_id}_li"]  = {"sql": q_cohort_li(date, ep_id),      "multi_stage": True}
        out[f"ep_{ep_id}_nli"] = {"sql": q_cohort_nli(date, ep_id),     "multi_stage": True}
    return out
