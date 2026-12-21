# AI Astro Lookup Dashboard — v2

Daily snapshot dashboard for the AI Astro Talk product at Amar Ujala.
Pulls funnel metrics from Pinot and conversation data from Yukti into Google Drive, and
serves the static dashboard page from GitHub Pages.

**No data ever passes through GitHub.** GitHub holds only code: the page design (`docs/`) and
a copy of the Google Apps Script code (`google-apps-script/`). All jobs, keys and data live in
Navya's Google account:

- `google-apps-script/jobs`: private Apps Script project "AI Astro jobs". Google timers run it
  (hourly: new days from Pinot + Yukti; every 2 hours: Conversation Analyser on the free Gemini
  API). Keys are in its Script properties. It reads and writes `astro-data.json` in Drive.
- `google-apps-script/data-service`: private Apps Script web app "AI Astro dashboard", run as
  Navya. The page sends the viewer's Google sign-in token; the script confirms it with Google,
  checks the email is the owner/editor/viewer of `astro-data.json`, and only then returns the data.
- `docs/`: the page. Plain "Sign in with Google" (name + email only), then loads data from the
  data service (`DATA_API_URL` in `docs/config.js`).

The Python scripts in `scripts/` are the earlier GitHub Actions version, kept for reference only;
the GitHub data workflows are removed.

## What's new in v2

- **Views**: Range · Day-wise · Month tabs
- **Channel tabs**: All · App only · Web only
- **KPI tiles**: Total calls, Total chats, Avg call duration, Avg call/day, App installs, Repeat rate
- **Entry-point ranking**: Grouped-bar chart + end-to-end % table, sorted by Entry desc
- **Entry-point split (Calls vs Chats)**: Horizontal bars, sorted desc — see which EPs skew to calls vs chats
- **Day-wise funnel**: Each stage over the selected range so you can spot the day a step started leaking
- **Top 10 categories**: From Yukti conversation `category` field
- **Web entry points**: Banner (web) and Notification (web) added alongside existing app EPs
- **App installs**: From Pinot `FIRST_OPEN` / `APP_INSTALL` events

## Entry points

| Key | Channel | Title | Identifier |
|-----|---------|-------|------------|
| M   | app     | Menu Bar              | `utm_medium=menu_screen_item` |
| B   | app     | Bottom Navigation     | `utm_medium=bottom_bar` |
| N   | app     | Notification (Push)   | `utm_source LIKE %notification%` + campaign `ai-astro-talk` / `au-ai-astro-talk` (before 2026-12-18 also `utm_medium=au_app`) |
| Bn  | app     | Banner (Story+Listing)| `flag_key=top_banner_listing`, `V1_7` |
| WBn | web     | Banner (Web)          | `utmCampaign=au_ai_astro_talk` · `utmMedium=ai_astro_top_banner` · `utmSource=au_mweb` |
| WN  | web     | Notification (Web)    | `utm_source LIKE %notification%` + `utm_campaign IN (au_ai_astro_talk, au-ai-astro-talk)` |

## Funnel stages (shared across EPs)

Entry → Listing view → Call click / Chat click → (Login screen → Login success OTP, NLI only) → Call / Chat connected → Call / Chat completed.

Completion counts both `_END_USER` and `_END_TIMEUP` events.

## Run (old Python version, reference only)

```bash
pip install -r requirements.txt

# Yesterday's snapshot
python scripts/daily_snapshot.py

# Specific date
python scripts/daily_snapshot.py --date 2026-11-30

# Backfill range
python scripts/daily_snapshot.py --range 2026-11-01 2026-11-30
```

`daily_snapshot.py` writes `docs/data/YYYY-MM-DD.json` locally (git-ignored). In CI,
`scripts/drive_sync.py push` merges them into `astro-data.json` in Google Drive, and the
frontend reads that file with the signed-in user's Google token.

## Data shape per snapshot

```jsonc
{
  "date": "YYYY-MM-DD",
  "pinot": {
    "smoke": [...],
    "installs": { "installs": 123, "dau": 45678 },
    "conv_totals": { "app_calls_connected": ..., "web_chats_connected": ..., ... },
    "ep_M_id":  { "entries": ..., "unique_users": ... },
    "ep_M_li":  { "s1_menu_click": ..., "s2_listing_view": ..., ... },
    "ep_M_nli": { "s1_menu_click": ..., "s4_login_screen_view": ..., ... },
    "ep_WBn_id": { ... }, "ep_WBn_li": { ... }, "ep_WBn_nli": { ... },
    "ep_WN_id":  { ... }, "ep_WN_li":  { ... }, "ep_WN_nli":  { ... }
  },
  "yukti": {
    "stats": { "repeat_percentage_overall": 78.9, "repeat_percentage_app": 80.1, "repeat_percentage_web": 0 },
    "astrologers": [ { "name": "...", "platform": "app|web", "calls": ..., "chats": ... } ],
    "avg_duration": { "web": ..., "app": ..., "overall": ... },
    "totals": { "web_calls": ..., "app_calls": ..., "web_chats": ..., "app_chats": ..., "overall_calls": ..., "overall_chats": ... },
    "categories": [ { "name": "Career", "count": 42 }, ... ]
  }
}
```

## Security & login

- **Login:** "Sign in with Google" (Google Identity Services). Only accounts that
  `astro-data.json` is shared with can read data; Google enforces this, not the browser.
- **Data:** `astro-data.json` in Navya's Drive, shared with allowed emails (Viewer) and the
  service account (Editor). Never committed; `docs/data/` is git-ignored.
- **Pinot / Yukti / LLM keys:** `astro-config.json` in Drive, shared only with the service account.
  Conversation Analyser needs a free Groq key as `LLM_API_KEY` (console.groq.com, no card; Groq
  keeps no inference data). Optional: `LLM_MODELS` (comma list, tried in order), or `LLM_BASE_URL`
  for any OpenAI-compatible server (Ollama; the Gemini API paid tier is supported too, but not used).
- **2-hourly job (`Hourly Pulse + Conversation Analysis`):** started every 2 hours by the
  `Analyser timer` workflow (GitHub skips most cron slots, so the timer keeps its own loop; cron is
  a backup). It only does work once 2 hours have passed since the last run, and starts the next run
  at once while older days are still missing. It records today's running totals for the Pulse
  tab, labels each new Yukti chat once (topic, issues, mood, language, estimated gender/age) and back-fills
  older days as the free allowance permits. Only counts and AI read-outs are saved to Drive; no
  conversation text, names, phone numbers or ids.
- **GitHub secrets:** only `GDRIVE_SA_KEY`, `DRIVE_CONFIG_FILE_ID`, `DRIVE_DATA_FILE_ID`.
- **Public config:** `docs/config.js` holds the OAuth client ID and Drive file ID (not secrets).

## Known caveats

- **Banner (Story+Listing) over-counts.** The `V1_7` flag attributes every event from a variant-user to the banner, so numbers are directional. Dashboard shows a warning.
- **Pinot DISTINCTCOUNTHLL across days is approximate.** Daily uniques summed across a range over-count a user who returned on multiple days.
- **Category data lands from the next snapshot onward.** The scraper now captures Yukti's `category` field; the dashboard shows a note until data arrives.
- **Repeat-rate uses weighted means** across days, weighted by raw conversation count per day. If web has no conversations on a day the web rate is skipped.
