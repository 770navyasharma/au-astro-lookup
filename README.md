# AI Astro Lookup Dashboard — v2

Daily snapshot dashboard for the AI Astro Talk product at Amar Ujala.
Pulls funnel metrics from Pinot and conversation data from Yukti, writes a JSON
snapshot per day, and serves the static dashboard from GitHub Pages.
No data and no passwords are stored in this repo: both live in Google Drive.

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
| N   | app     | Notification (Push)   | `utm_medium=au_app` + `utm_source LIKE %notification%` |
| Bn  | app     | Banner (Story+Listing)| `flag_key=top_banner_listing`, `V1_7` |
| WBn | web     | Banner (Web)          | `utmCampaign=au_ai_astro_talk` · `utmMedium=ai_astro_top_banner` · `utmSource=au_mweb` |
| WN  | web     | Notification (Web)    | `utm_source LIKE %notification%` + `utm_campaign IN (au_ai_astro_talk, au-ai-astro-talk)` |

## Funnel stages (shared across EPs)

Entry → Listing view → Call click / Chat click → (Login screen → Login success OTP, NLI only) → Call / Chat connected → Call / Chat completed.

Completion counts both `_END_USER` and `_END_TIMEUP` events.

## Run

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
- **Pinot / Yukti keys:** `astro-config.json` in Drive, shared only with the service account.
- **Conversation Analyser AI:** an open model (`AI_MODEL` repo variable, default `gemma3:4b`) runs
  inside the job itself via Ollama on the GitHub machine, listening on 127.0.0.1 only. Conversation
  text never goes to an outside AI company and no AI key is needed. Fallback: repo variable
  `AI_ENGINE=groq` uses the old Groq free setup (`LLM_API_KEY` in `astro-config.json`). The same
  code works with a model on a company server: set `LLM_BASE_URL` to it.
- **2-hourly job (`Hourly Pulse + Conversation Analysis`):** started every 2 hours by the
  `Analyser timer` workflow (GitHub skips most cron slots, so the timer keeps its own loop; cron is
  a backup). It only does work once 2 hours have passed since the last run, and starts the next run
  at once while older days are still missing. It records today's running totals for the Pulse
  tab, labels each new Yukti chat once (topic, issues, mood, language, estimated gender/age) and back-fills
  older days as the free allowance permits. Only counts and AI read-outs are saved to Drive; no
  conversation text, names, phone numbers or ids.
- **Google sign-in for the jobs is keyless** (Workload Identity Federation): each run gets a
  short-lived token that Google accepts only from this repository (by repository id and owner id)
  and only for scheduled or hand-started runs, never from pull requests. No key is stored in GitHub.
  Repo **variables** (not secrets): `GCP_WIF_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `DRIVE_DATA_FILE_ID`,
  `DRIVE_CONFIG_FILE_ID`. The old `GDRIVE_SA_KEY` secret is only a fallback until it is deleted.
  One-time setup: see "Keyless Google sign-in setup" below.
- **Public config:** `docs/config.js` holds the OAuth client ID and Drive file ID (not secrets).

## Keyless Google sign-in setup (one time, ~15 minutes)

1. Open https://console.cloud.google.com/?cloudshell=true signed in as the owner of the
   `astro-lookup` Google Cloud project, and paste this into the Cloud Shell box at the bottom:

```bash
PROJECT_ID=astro-lookup
SA=astro-lookup@astro-lookup.iam.gserviceaccount.com
REPO_ID=1462526801      # 770navyasharma/au-astro-lookup
OWNER_ID=115488727      # 770navyasharma
gcloud config set project $PROJECT_ID
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com
gcloud iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers create-oidc au-astro-lookup \
  --location=global --workload-identity-pool=github --display-name="au-astro-lookup" \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id,attribute.repository_owner_id=assertion.repository_owner_id,attribute.event_name=assertion.event_name" \
  --attribute-condition="assertion.repository_id=='$REPO_ID' && assertion.repository_owner_id=='$OWNER_ID' && assertion.event_name in ['schedule','workflow_dispatch']"
PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
gcloud iam service-accounts add-iam-policy-binding $SA --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository_id/$REPO_ID"
echo; echo "GCP_WIF_PROVIDER    = projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/au-astro-lookup"
echo "GCP_SERVICE_ACCOUNT = $SA"
```

2. GitHub repo > Settings > Secrets and variables > Actions > **Variables** tab > New repository
   variable, four times: `GCP_WIF_PROVIDER` and `GCP_SERVICE_ACCOUNT` (the two lines printed above),
   `DRIVE_DATA_FILE_ID` and `DRIVE_CONFIG_FILE_ID` (same values as the old secrets).
3. Run "Daily Snapshot" and "Hourly Pulse + Conversation Analysis" by hand. In the log, the step
   "Sign in to Google without a stored key" must be green.
4. Then remove the old key for good: delete the `GDRIVE_SA_KEY`, `DRIVE_DATA_FILE_ID` and
   `DRIVE_CONFIG_FILE_ID` **secrets** in GitHub, and in Google Cloud > IAM & Admin > Service accounts >
   astro-lookup > Keys, delete the JSON key. Also delete `LLM_API_KEY` from `astro-config.json` and the
   key in console.groq.com.

## Known caveats

- **Banner (Story+Listing) over-counts.** The `V1_7` flag attributes every event from a variant-user to the banner, so numbers are directional. Dashboard shows a warning.
- **Pinot DISTINCTCOUNTHLL across days is approximate.** Daily uniques summed across a range over-count a user who returned on multiple days.
- **Category data lands from the next snapshot onward.** The scraper now captures Yukti's `category` field; the dashboard shows a note until data arrives.
- **Repeat-rate uses weighted means** across days, weighted by raw conversation count per day. If web has no conversations on a day the web rate is skipped.
