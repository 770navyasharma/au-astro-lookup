"""
Pinot query templates for the AI Astro Lookup dashboard.

Call build_queries(date_str) to get {query_id: {sql, multi_stage}} for a date.
Covers:
  - App entry points: Menu, Bottom Nav, Notification (push), Banner (Story+Listing)
  - Web entry points: Banner (web), Notification (web)
  - App installs (FIRST_OPEN / APP_INSTALL — uses SESSION_START as proxy if missing)
  - Platform split for every EP
"""

PROP = "57398d264f1c1b0016ac7a02"
APP_PLATFORMS = "('android','ios')"
WEB_PLATFORMS = "('web','mobile_web','desktop')"

# ---------------------------------------------------------------------------
# ENTRY-POINT DEFINITIONS
# ---------------------------------------------------------------------------
# channel = "app" or "web" — decides platform filter and funnel-step wiring.
# ---------------------------------------------------------------------------
ENTRY_POINTS = {
    # ---------- APP ----------
    "M": {
        "channel": "app",
        "title": "Menu Bar (App)",
        "entry_event": "MENU_OPTION_CLICK",
        "step_label": "menu_click",
        "downstream": "AND utm_medium='menu_screen_item' AND utm_campaign='au-ai-astro-talk'",
        "sub_where": "AND event_type='MENU_OPTION_CLICK' AND utm_medium='menu_screen_item' AND utm_campaign='au-ai-astro-talk'",
        "entry_case": "event_type='MENU_OPTION_CLICK'",
        "entry_events": "'MENU_OPTION_CLICK',",
    },
    "B": {
        "channel": "app",
        "title": "Bottom Navigation (App)",
        "entry_event": "BOTTOM_NAVIGATION",
        "step_label": "bottom_nav_click",
        "downstream": "AND utm_medium='bottom_bar' AND utm_campaign='au_ai_astro_talk'",
        "sub_where": "AND event_type='BOTTOM_NAVIGATION' AND utm_medium='bottom_bar' AND utm_campaign='au_ai_astro_talk'",
        "entry_case": "event_type='BOTTOM_NAVIGATION'",
        "entry_events": "'BOTTOM_NAVIGATION',",
    },
    "N": {
        "channel": "app",
        "title": "Notification Push (App)",
        "entry_event": "AI_ASTRO_DEEPLINK_OPEN",
        "step_label": "notif_open",
        "downstream": "AND utm_medium='au_app' AND utm_campaign IN ('au-ai-astro-talk','au_ai_astro_talk') AND LOWER(utm_source) LIKE '%notification%'",
        "sub_where": "AND event_type='AI_ASTRO_DEEPLINK_OPEN' AND utm_medium='au_app' AND utm_campaign IN ('au-ai-astro-talk','au_ai_astro_talk') AND LOWER(utm_source) LIKE '%notification%'",
        "entry_case": "event_type='AI_ASTRO_DEEPLINK_OPEN'",
        "entry_events": "'AI_ASTRO_DEEPLINK_OPEN',",
    },
    "Bn": {
        "channel": "app",
        "title": "Banner Story+Listing (App)",
        "entry_event": "AI_ASTRO_BANNER_CLICK",
        "step_label": "banner_click",
        "downstream": "AND flag_key='top_banner_listing' AND flag_variant LIKE '%V1_7%'",
        "sub_where": "AND event_type='AI_ASTRO_BANNER_CLICK' AND flag_key='top_banner_listing' AND flag_variant LIKE '%V1_7%'",
        "entry_case": "event_type='AI_ASTRO_BANNER_CLICK'",
        "entry_events": "'AI_ASTRO_BANNER_CLICK',",
    },
    # ---------- WEB ----------
    "WBn": {
        "channel": "web",
        "title": "Banner (Web)",
        "entry_event": "AI_ASTRO_BANNER_CLICK",
        "step_label": "banner_click_web",
        # Web banner UTM set (from the latest Web events sheet / network payloads)
        "downstream": "AND utm_campaign='au_ai_astro_talk' AND utm_medium='ai_astro_top_banner' AND utm_source='au_mweb'",
        "sub_where": "AND event_type='AI_ASTRO_BANNER_CLICK' AND utm_campaign='au_ai_astro_talk' AND utm_medium='ai_astro_top_banner' AND utm_source='au_mweb'",
        "entry_case": "event_type='AI_ASTRO_BANNER_CLICK'",
        "entry_events": "'AI_ASTRO_BANNER_VIEW','AI_ASTRO_BANNER_CLICK',",
    },
    "WN": {
        "channel": "web",
        "title": "Notification (Web)",
        "entry_event": "PAGE_VIEW",  # user lands via notification URL — first PV with notif UTM
        "step_label": "notif_land_web",
        "downstream": "AND LOWER(utm_source) LIKE '%notification%' AND utm_campaign IN ('au_ai_astro_talk','au-ai-astro-talk')",
        "sub_where": "AND event_type='PAGE_VIEW' AND LOWER(utm_source) LIKE '%notification%' AND utm_campaign IN ('au_ai_astro_talk','au-ai-astro-talk')",
        "entry_case": "event_type='PAGE_VIEW' AND LOWER(utm_source) LIKE '%notification%'",
        "entry_events": "'PAGE_VIEW',",
    },
}

# ---------------------------------------------------------------------------
# Funnel event lists
# ---------------------------------------------------------------------------
_LI_EVENTS = (
    "'PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK',"
    "'AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED',"
    "'AI_ASTRO_CALL_END_USER','AI_ASTRO_CHAT_END_USER',"
    "'AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP'"
)
_NLI_EVENTS = (
    "'PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED',"
    "'AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED',"
    "'AI_ASTRO_CALL_END_USER','AI_ASTRO_CHAT_END_USER',"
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
    'AI_ASTRO_CALL_END_USER','AI_ASTRO_CHAT_END_USER',
    'AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP','AI_ASTRO_OTP_VERIFIED',
    'SESSION_START','FIRST_OPEN','APP_INSTALL')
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
  DISTINCTCOUNTHLL(CASE WHEN event_type IN ('AI_ASTRO_CALL_END_USER','AI_ASTRO_CALL_END_TIMEUP') THEN user_id END) AS s5_call_completed,
  DISTINCTCOUNTHLL(CASE WHEN event_type IN ('AI_ASTRO_CHAT_END_USER','AI_ASTRO_CHAT_END_TIMEUP') THEN user_id END) AS s5_chat_completed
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
  DISTINCTCOUNTHLL(CASE WHEN event_type IN ('AI_ASTRO_CALL_END_USER','AI_ASTRO_CALL_END_TIMEUP') THEN user_id END) AS s7_call_completed,
  DISTINCTCOUNTHLL(CASE WHEN event_type IN ('AI_ASTRO_CHAT_END_USER','AI_ASTRO_CHAT_END_TIMEUP') THEN user_id END) AS s7_chat_completed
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
# Standard CDP install event is FIRST_OPEN (Android/iOS). Some pipelines emit
# APP_INSTALL. We query both and sum. SESSION_START is the DAU proxy.
# ---------------------------------------------------------------------------
def q_app_installs(date: str) -> str:
    return f"""SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type IN ('FIRST_OPEN','APP_INSTALL') THEN user_id END) AS installs,
  DISTINCTCOUNTHLL(CASE WHEN event_type='SESSION_START' THEN user_id END) AS dau
FROM events
WHERE event_date_ist='{date}' AND property_id='{PROP}' AND platform IN {APP_PLATFORMS}
  AND event_type IN ('FIRST_OPEN','APP_INSTALL','SESSION_START')
LIMIT 10"""


# ---------------------------------------------------------------------------
# COMBINED CONVERSATION COUNTS (Pinot cross-check vs Yukti)
# ---------------------------------------------------------------------------
def q_conversation_totals(date: str) -> str:
    """Call/chat starts and completes split by channel — for the day KPI tiles."""
    return f"""SELECT
  COUNT(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' AND platform IN {APP_PLATFORMS} THEN 1 END) AS app_calls_connected,
  COUNT(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' AND platform IN {APP_PLATFORMS} THEN 1 END) AS app_chats_connected,
  COUNT(CASE WHEN event_type IN ('AI_ASTRO_CALL_END_USER','AI_ASTRO_CALL_END_TIMEUP') AND platform IN {APP_PLATFORMS} THEN 1 END) AS app_calls_completed,
  COUNT(CASE WHEN event_type IN ('AI_ASTRO_CHAT_END_USER','AI_ASTRO_CHAT_END_TIMEUP') AND platform IN {APP_PLATFORMS} THEN 1 END) AS app_chats_completed,
  COUNT(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' AND platform IN {WEB_PLATFORMS} THEN 1 END) AS web_calls_connected,
  COUNT(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' AND platform IN {WEB_PLATFORMS} THEN 1 END) AS web_chats_connected,
  COUNT(CASE WHEN event_type IN ('AI_ASTRO_CALL_END_USER','AI_ASTRO_CALL_END_TIMEUP') AND platform IN {WEB_PLATFORMS} THEN 1 END) AS web_calls_completed,
  COUNT(CASE WHEN event_type IN ('AI_ASTRO_CHAT_END_USER','AI_ASTRO_CHAT_END_TIMEUP') AND platform IN {WEB_PLATFORMS} THEN 1 END) AS web_chats_completed
FROM events
WHERE event_date_ist='{date}' AND property_id='{PROP}'
  AND event_type IN ('AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED',
                     'AI_ASTRO_CALL_END_USER','AI_ASTRO_CHAT_END_USER',
                     'AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
LIMIT 10"""


# ---------------------------------------------------------------------------
# BUILD
# ---------------------------------------------------------------------------
def build_queries(date: str) -> dict:
    out = {
        "smoke": {"sql": q_smoke(date), "multi_stage": False},
        "installs": {"sql": q_app_installs(date), "multi_stage": False},
        "conv_totals": {"sql": q_conversation_totals(date), "multi_stage": False},
    }
    for ep_id in ENTRY_POINTS:
        out[f"ep_{ep_id}_id"] = {"sql": q_identification(date, ep_id), "multi_stage": False}
        out[f"ep_{ep_id}_li"] = {"sql": q_cohort_li(date, ep_id), "multi_stage": True}
        out[f"ep_{ep_id}_nli"] = {"sql": q_cohort_nli(date, ep_id), "multi_stage": True}
    return out
