# AI Astro Lookup — All Pinot Queries (v2.4 final)

Sample date: `2026-12-02`. Change `event_date_ist` to any day. For a range use `BETWEEN`.

**Property ID**: `57398d264f1c1b0016ac7a02`
**App platforms**: `android, ios`
**Web platforms**: `web, mobile_web, tab_web, desktop` (probe-confirmed)
**Multi-Stage Engine**: ON for every `_li` / `_nli` query.
**Completion**: only `_END_TIMEUP` counts.

---

## Smoke

**Query ID**: `smoke`  
Event volumes + unique users across all tracked events — daily sanity check.

```sql
SELECT event_type, COUNT(*) AS n, DISTINCTCOUNTHLL(user_id) AS uniq_users
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02'
  AND event_type IN ('MENU_OPTION_CLICK','BOTTOM_NAVIGATION','AI_ASTRO_DEEPLINK_OPEN',
    'AI_ASTRO_BANNER_VIEW','AI_ASTRO_BANNER_CLICK','PAGE_VIEW',
    'AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK',
    'AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED',
    'AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP','AI_ASTRO_OTP_VERIFIED',
    'APP_INSTALL')
GROUP BY event_type ORDER BY n DESC LIMIT 100
```

## App Installs

**Query ID**: `installs`  
APP_INSTALL events with utm_campaign=au-ai-astro-talk + utm_source=au_mweb.

```sql
SELECT
  COUNT(*) AS installs,
  DISTINCTCOUNTHLL(user_id) AS install_users
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02'
  AND event_type='APP_INSTALL'
  AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')
  AND utm_source LIKE '%au_mweb%'
LIMIT 10
```

## [M] Menu Bar (App) — Identification

**Query ID**: `ep_M_id`  
Entry event count + unique users.

```sql
SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
  AND event_type='MENU_OPTION_CLICK' AND utm_medium LIKE '%menu_screen_item%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')
LIMIT 10
```

## [M] Menu Bar (App) — Logged-in Funnel *(Multi-Stage Engine ON)*

**Query ID**: `ep_M_li`  
LI cohort step-by-step (completion = END_TIMEUP only).

```sql
SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type='MENU_OPTION_CLICK' THEN user_id END) AS s1_menu_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
  AND utm_medium LIKE '%menu_screen_item%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
      AND event_type='MENU_OPTION_CLICK' AND utm_medium LIKE '%menu_screen_item%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND user_is_registered=true
  )
  AND event_type IN ('MENU_OPTION_CLICK','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
```

## [M] Menu Bar (App) — Non-logged-in Funnel *(Multi-Stage Engine ON)*

**Query ID**: `ep_M_nli`  
NLI cohort (includes Login + OTP).

```sql
SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type='MENU_OPTION_CLICK' THEN user_id END) AS s1_menu_click,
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
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
  AND utm_medium LIKE '%menu_screen_item%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
      AND event_type='MENU_OPTION_CLICK' AND utm_medium LIKE '%menu_screen_item%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND user_is_registered=false
  )
  AND event_type IN ('MENU_OPTION_CLICK','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
```

## [B] Bottom Navigation (App) — Identification

**Query ID**: `ep_B_id`  
Entry event count + unique users.

```sql
SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
  AND event_type='BOTTOM_NAVIGATION' AND utm_medium LIKE '%bottom_bar%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')
LIMIT 10
```

## [B] Bottom Navigation (App) — Logged-in Funnel *(Multi-Stage Engine ON)*

**Query ID**: `ep_B_li`  
LI cohort step-by-step (completion = END_TIMEUP only).

```sql
SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type='BOTTOM_NAVIGATION' THEN user_id END) AS s1_bottom_nav_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
  AND utm_medium LIKE '%bottom_bar%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
      AND event_type='BOTTOM_NAVIGATION' AND utm_medium LIKE '%bottom_bar%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND user_is_registered=true
  )
  AND event_type IN ('BOTTOM_NAVIGATION','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
```

## [B] Bottom Navigation (App) — Non-logged-in Funnel *(Multi-Stage Engine ON)*

**Query ID**: `ep_B_nli`  
NLI cohort (includes Login + OTP).

```sql
SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type='BOTTOM_NAVIGATION' THEN user_id END) AS s1_bottom_nav_click,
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
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
  AND utm_medium LIKE '%bottom_bar%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
      AND event_type='BOTTOM_NAVIGATION' AND utm_medium LIKE '%bottom_bar%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND user_is_registered=false
  )
  AND event_type IN ('BOTTOM_NAVIGATION','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
```

## [N] Notification Push (App) — Identification

**Query ID**: `ep_N_id`  
Entry event count + unique users.

```sql
SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
  AND event_type='AI_ASTRO_DEEPLINK_OPEN' AND utm_medium LIKE '%au_app%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND LOWER(utm_source) LIKE '%notification%'
LIMIT 10
```

## [N] Notification Push (App) — Logged-in Funnel *(Multi-Stage Engine ON)*

**Query ID**: `ep_N_li`  
LI cohort step-by-step (completion = END_TIMEUP only).

```sql
SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_DEEPLINK_OPEN' THEN user_id END) AS s1_notif_open,
  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
  AND utm_medium LIKE '%au_app%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND LOWER(utm_source) LIKE '%notification%'
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
      AND event_type='AI_ASTRO_DEEPLINK_OPEN' AND utm_medium LIKE '%au_app%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND LOWER(utm_source) LIKE '%notification%' AND user_is_registered=true
  )
  AND event_type IN ('AI_ASTRO_DEEPLINK_OPEN','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
```

## [N] Notification Push (App) — Non-logged-in Funnel *(Multi-Stage Engine ON)*

**Query ID**: `ep_N_nli`  
NLI cohort (includes Login + OTP).

```sql
SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_DEEPLINK_OPEN' THEN user_id END) AS s1_notif_open,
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
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
  AND utm_medium LIKE '%au_app%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND LOWER(utm_source) LIKE '%notification%'
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
      AND event_type='AI_ASTRO_DEEPLINK_OPEN' AND utm_medium LIKE '%au_app%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND LOWER(utm_source) LIKE '%notification%' AND user_is_registered=false
  )
  AND event_type IN ('AI_ASTRO_DEEPLINK_OPEN','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
```

## [Bn] Banner Story+Listing (App) — Identification

**Query ID**: `ep_Bn_id`  
Entry event count + unique users.

```sql
SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
  AND event_type='AI_ASTRO_BANNER_CLICK' AND flag_key LIKE '%top_banner_listing%' AND flag_variant LIKE '%V1_7%'
LIMIT 10
```

## [Bn] Banner Story+Listing (App) — Logged-in Funnel *(Multi-Stage Engine ON)*

**Query ID**: `ep_Bn_li`  
LI cohort step-by-step (completion = END_TIMEUP only).

```sql
SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_BANNER_CLICK' THEN user_id END) AS s1_banner_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
  AND flag_key LIKE '%top_banner_listing%' AND flag_variant LIKE '%V1_7%'
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
      AND event_type='AI_ASTRO_BANNER_CLICK' AND flag_key LIKE '%top_banner_listing%' AND flag_variant LIKE '%V1_7%' AND user_is_registered=true
  )
  AND event_type IN ('AI_ASTRO_BANNER_CLICK','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
```

## [Bn] Banner Story+Listing (App) — Non-logged-in Funnel *(Multi-Stage Engine ON)*

**Query ID**: `ep_Bn_nli`  
NLI cohort (includes Login + OTP).

```sql
SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_BANNER_CLICK' THEN user_id END) AS s1_banner_click,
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
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
  AND flag_key LIKE '%top_banner_listing%' AND flag_variant LIKE '%V1_7%'
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')
      AND event_type='AI_ASTRO_BANNER_CLICK' AND flag_key LIKE '%top_banner_listing%' AND flag_variant LIKE '%V1_7%' AND user_is_registered=false
  )
  AND event_type IN ('AI_ASTRO_BANNER_CLICK','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
```

## [WBn] Banner (Web) — Identification

**Query ID**: `ep_WBn_id`  
Entry event count + unique users.

```sql
SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')
  AND event_type='AI_ASTRO_BANNER_CLICK' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND utm_medium LIKE '%ai_astro_top_banner%' AND utm_source LIKE '%au_mweb%'
LIMIT 10
```

## [WBn] Banner (Web) — Logged-in Funnel *(Multi-Stage Engine ON)*

**Query ID**: `ep_WBn_li`  
LI cohort step-by-step (completion = END_TIMEUP only).

```sql
SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_BANNER_CLICK' THEN user_id END) AS s1_banner_click_web,
  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')
  AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND utm_medium LIKE '%ai_astro_top_banner%' AND utm_source LIKE '%au_mweb%'
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')
      AND event_type='AI_ASTRO_BANNER_CLICK' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND utm_medium LIKE '%ai_astro_top_banner%' AND utm_source LIKE '%au_mweb%' AND user_is_registered=true
  )
  AND event_type IN ('AI_ASTRO_BANNER_VIEW','AI_ASTRO_BANNER_CLICK','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
```

## [WBn] Banner (Web) — Non-logged-in Funnel *(Multi-Stage Engine ON)*

**Query ID**: `ep_WBn_nli`  
NLI cohort (includes Login + OTP).

```sql
SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_BANNER_CLICK' THEN user_id END) AS s1_banner_click_web,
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
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')
  AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND utm_medium LIKE '%ai_astro_top_banner%' AND utm_source LIKE '%au_mweb%'
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')
      AND event_type='AI_ASTRO_BANNER_CLICK' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND utm_medium LIKE '%ai_astro_top_banner%' AND utm_source LIKE '%au_mweb%' AND user_is_registered=false
  )
  AND event_type IN ('AI_ASTRO_BANNER_VIEW','AI_ASTRO_BANNER_CLICK','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
```

## [WN] Notification (Web) — Identification

**Query ID**: `ep_WN_id`  
Entry event count + unique users.

```sql
SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')
  AND event_type='PAGE_VIEW' AND utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')
LIMIT 10
```

## [WN] Notification (Web) — Logged-in Funnel *(Multi-Stage Engine ON)*

**Query ID**: `ep_WN_li`  
LI cohort step-by-step (completion = END_TIMEUP only).

```sql
SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%' THEN user_id END) AS s1_notif_land_web,
  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,
  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed
FROM events
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')
  AND utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')
      AND event_type='PAGE_VIEW' AND utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND user_is_registered=true
  )
  AND event_type IN ('PAGE_VIEW','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
```

## [WN] Notification (Web) — Non-logged-in Funnel *(Multi-Stage Engine ON)*

**Query ID**: `ep_WN_nli`  
NLI cohort (includes Login + OTP).

```sql
SELECT
  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%' THEN user_id END) AS s1_notif_land_web,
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
WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')
  AND utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')
  AND user_id IN (
    SELECT user_id FROM events
    WHERE event_date_ist='2026-12-02' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')
      AND event_type='PAGE_VIEW' AND utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND user_is_registered=false
  )
  AND event_type IN ('PAGE_VIEW','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')
```
