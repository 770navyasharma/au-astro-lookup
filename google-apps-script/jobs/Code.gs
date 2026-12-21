// AI Astro Lookup jobs (Google Apps Script). One file: paste all of it into Code.gs.

// ===================================================== Config
/**
 * AI Astro Lookup: background jobs, run entirely inside Google (no GitHub).
 *
 * Where things live:
 *   - This code: a private Apps Script project, visible only to its owner/editors.
 *   - Keys (Pinot, Gemini): Project Settings > Script properties of THIS project.
 *     Never in the code, never in a file anyone else can open.
 *   - Data: astro-data.json in Google Drive (same file the dashboard reads).
 *   - Schedule: Apps Script triggers (run installTriggers() once).
 *
 * Script properties (Project Settings > Script properties > Add):
 *   PINOT_URL, PINOT_USER, PINOT_PASSWORD   Pinot query endpoint + login
 *   DATA_FILE_ID                            Drive id of astro-data.json
 *   LLM_API_KEY      free Gemini API key from aistudio.google.com/apikey (no billing). Leave empty
 *                    to pause the Conversation Analyser; the rest keeps running. Free tier: Google
 *                    may use the text to improve its products, so phones/emails are masked first.
 *   LLM_MODELS       optional, default "gemini-3.5-flash-lite,gemma-4-31b-it" (tried in order; when
 *                    one hits its free daily limit the next takes over)
 *   Optional: YUKTI_BASE_URL, YUKTI_COOKIE, LLM_BASE_URL, LLM_MIN_GAP_SEC, BACKFILL_DAYS,
 *             RELABEL_OTHER_MODELS ("true" re-reads days labelled by an older model)
 */

const RUN_SECONDS = 270;           // Apps Script stops a run at 6 minutes; stop work well before
const FIRST_DATE = '2026-11-01';
const PROP_ID = '57398d264f1c1b0016ac7a02';

function cfg(key, dflt) {
  const v = PropertiesService.getScriptProperties().getProperty(key);
  return (v === null || v === undefined || v === '') ? (dflt === undefined ? '' : dflt) : v;
}

function deadlineFrom(start) { return start + RUN_SECONDS * 1000; }

// ---------- dates ----------
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function ymdUTC(d) { return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); }
function istYesterday() {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  ist.setUTCDate(ist.getUTCDate() - 1);
  return ymdUTC(ist);
}
function addDays(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return ymdUTC(d);
}
function daterange(start, end) {
  const out = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

// ---------- Google Drive (as the script owner) ----------
function driveRead(fileId) {
  const txt = DriveApp.getFileById(fileId).getBlob().getDataAsString('UTF-8');
  return txt && txt.trim() ? JSON.parse(txt) : {};
}
function driveWrite(fileId, obj) {
  const body = JSON.stringify(obj);
  for (let i = 0; i < 4; i++) {
    try { DriveApp.getFileById(fileId).setContent(body); return; }
    catch (e) { if (i === 3) throw e; Utilities.sleep(3000 * (i + 1)); }
  }
}
function dataFileId() {
  const id = cfg('DATA_FILE_ID');
  if (!id) throw new Error('Script property DATA_FILE_ID is not set');
  return id;
}

// Only one job writes the Drive file at a time.
function withLock(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) { console.log('Another job is running; skipping this turn.'); return; }
  try { return fn(); } finally { lock.releaseLock(); }
}

// ===================================================== Labels
// Labels, prompts and answer shapes for the Conversation Analyser.
// Generated from the Python analyser so labels stay identical to the numbers already in Drive.
const TOPICS = {
 "love_marriage": [
  "Love & marriage",
  "marriage timing, rishta/match, kundli milan, love life, partner, divorce, relationship problems"
 ],
 "career_job": [
  "Career & job",
  "job, promotion, transfer, government job, interview, career choice, workplace issues"
 ],
 "business_money": [
  "Business & money",
  "business, profit/loss, investment, debt/loan, financial condition, wealth"
 ],
 "health": [
  "Health",
  "own or a family member's illness, recovery, surgery, mental health, pregnancy health"
 ],
 "education": [
  "Education & exams",
  "studies, exams, competitive exams, admission, which subject or course"
 ],
 "family_children": [
  "Family & children",
  "children, childbirth/santan, parents, in-laws, family disputes, family peace"
 ],
 "property_legal": [
  "Property & legal",
  "house, land, vehicle purchase, court case, legal dispute"
 ],
 "foreign_travel": [
  "Foreign & travel",
  "going abroad, visa, settling outside, travel"
 ],
 "kundli_general": [
  "Kundli & future",
  "general kundli reading, rashi/horoscope, 'how will my future/year be', dasha, sade sati, no single life area"
 ],
 "remedies_puja": [
  "Remedies & puja",
  "upay, puja, mantra, vrat, gemstones, vastu, muhurat, religious questions"
 ],
 "other": [
  "Other",
  "a real question that fits none of the above"
 ],
 "no_content": [
  "No real question",
  "only greetings, testing, silence, or the user never said what they wanted"
 ]
};
const ISSUES = {
 "repetitive_answer": [
  "Repetitive answers",
  "astrologer repeats itself or loops"
 ],
 "generic_answer": [
  "Vague / generic answer",
  "user's actual question not answered specifically, or user says so"
 ],
 "misunderstood": [
  "Misunderstood user",
  "astrologer misheard or misread what the user said"
 ],
 "language_trouble": [
  "Language trouble",
  "user wanted another language/script, or replies mismatch the user's language"
 ],
 "audio_or_drop": [
  "Audio / call dropped",
  "can't hear, silence, call cut abruptly mid-conversation"
 ],
 "time_limit": [
  "Hit the time limit",
  "conversation ended because free time/quota ran out while user still wanted more"
 ],
 "asked_price_human": [
  "Asked about price / human",
  "user asks cost, payment, recharge, or for a real/human astrologer"
 ],
 "frustrated": [
  "User frustrated",
  "user is annoyed, rude, distrustful, or says it is useless"
 ],
 "details_friction": [
  "Birth-details friction",
  "trouble or reluctance giving date/time/place of birth"
 ]
};
const SENTIMENTS = [
 "positive",
 "neutral",
 "negative"
];
const GENDERS = [
 "male",
 "female",
 "unknown"
];
const AGES = [
 "under_25",
 "25_34",
 "35_44",
 "45_59",
 "60_plus",
 "unknown"
];
const LANGS = [
 "hindi",
 "hinglish",
 "english",
 "other"
];
const SYSTEM_PROMPT = "You review conversations between users and an AI astrologer on a Hindi news app. For each numbered conversation return labels about the USER only.\n\ntopic: the ONE life area the user most wanted to know about.\n- love_marriage: marriage timing, rishta/match, kundli milan, love life, partner, divorce, relationship problems\n- career_job: job, promotion, transfer, government job, interview, career choice, workplace issues\n- business_money: business, profit/loss, investment, debt/loan, financial condition, wealth\n- health: own or a family member's illness, recovery, surgery, mental health, pregnancy health\n- education: studies, exams, competitive exams, admission, which subject or course\n- family_children: children, childbirth/santan, parents, in-laws, family disputes, family peace\n- property_legal: house, land, vehicle purchase, court case, legal dispute\n- foreign_travel: going abroad, visa, settling outside, travel\n- kundli_general: general kundli reading, rashi/horoscope, 'how will my future/year be', dasha, sade sati, no single life area\n- remedies_puja: upay, puja, mantra, vrat, gemstones, vastu, muhurat, religious questions\n- other: a real question that fits none of the above\n- no_content: only greetings, testing, silence, or the user never said what they wanted\n\nissues: every problem the user ran into (empty list if none).\n- repetitive_answer: astrologer repeats itself or loops\n- generic_answer: user's actual question not answered specifically, or user says so\n- misunderstood: astrologer misheard or misread what the user said\n- language_trouble: user wanted another language/script, or replies mismatch the user's language\n- audio_or_drop: can't hear, silence, call cut abruptly mid-conversation\n- time_limit: conversation ended because free time/quota ran out while user still wanted more\n- asked_price_human: user asks cost, payment, recharge, or for a real/human astrologer\n- frustrated: user is annoyed, rude, distrustful, or says it is useless\n- details_friction: trouble or reluctance giving date/time/place of birth\n\nsentiment: how the user seemed by the end (positive, neutral, negative).\nlanguage: how the user wrote or spoke (hindi = Devanagari or pure Hindi, hinglish = Hindi in Latin letters or mixed, english, other).\ngender: only from clear first-person cues, such as Hindi verb endings (main jaata hoon = male, main jaati hoon = female) or the user saying it. A question about a husband, wife or child does NOT tell you the user's gender. Otherwise unknown.\nage_group: only if the user gives their own date of birth or age (current year is 2026). Birth details given for someone else do not count. Otherwise unknown.\nDo not guess. 'unknown' is the right answer whenever the cue is not clear.";
const SCHEMA = {
 "type": "object",
 "properties": {
  "items": {
   "type": "array",
   "items": {
    "type": "object",
    "properties": {
     "n": {
      "type": "integer"
     },
     "topic": {
      "type": "string",
      "enum": [
       "love_marriage",
       "career_job",
       "business_money",
       "health",
       "education",
       "family_children",
       "property_legal",
       "foreign_travel",
       "kundli_general",
       "remedies_puja",
       "other",
       "no_content"
      ]
     },
     "issues": {
      "type": "array",
      "items": {
       "type": "string",
       "enum": [
        "repetitive_answer",
        "generic_answer",
        "misunderstood",
        "language_trouble",
        "audio_or_drop",
        "time_limit",
        "asked_price_human",
        "frustrated",
        "details_friction"
       ]
      }
     },
     "sentiment": {
      "type": "string",
      "enum": [
       "positive",
       "neutral",
       "negative"
      ]
     },
     "language": {
      "type": "string",
      "enum": [
       "hindi",
       "hinglish",
       "english",
       "other"
      ]
     },
     "gender": {
      "type": "string",
      "enum": [
       "male",
       "female",
       "unknown"
      ]
     },
     "age_group": {
      "type": "string",
      "enum": [
       "under_25",
       "25_34",
       "35_44",
       "45_59",
       "60_plus",
       "unknown"
      ]
     }
    },
    "required": [
     "n",
     "topic",
     "issues",
     "sentiment",
     "language",
     "gender",
     "age_group"
    ],
    "additionalProperties": false
   }
  }
 },
 "required": [
  "items"
 ],
 "additionalProperties": false
};
const DIGEST_SYSTEM = "You are an analyst for Amar Ujala's AI astrologer product, writing for the product manager. From the aggregate numbers (and sample summaries, if given) write a short, specific read-out: what people talk about, how they talk (calls vs chats, length, language), what goes wrong, and who the users seem to be. Use numbers. Gender and age are estimates from what users said, with a large unknown share: say so when you use them. Never include names, phone numbers, places, dates of birth or any detail that could identify a person. Plain English, no hype. Conversations where the user said nothing are counted separately: mention their share once, under 'How they talk', and work out every other percentage over the real conversations only.";
const DIGEST_SCHEMA = {
 "type": "object",
 "properties": {
  "headline": {
   "type": "string",
   "description": "one sentence, the single most useful takeaway"
  },
  "sections": {
   "type": "array",
   "items": {
    "type": "object",
    "properties": {
     "title": {
      "type": "string"
     },
     "points": {
      "type": "array",
      "items": {
       "type": "string"
      }
     }
    },
    "required": [
     "title",
     "points"
    ],
    "additionalProperties": false
   }
  },
  "actions": {
   "type": "array",
   "items": {
    "type": "string"
   },
   "description": "2-3 concrete product fixes"
  }
 },
 "required": [
  "headline",
  "sections",
  "actions"
 ],
 "additionalProperties": false
};
const DIGEST_SHAPE = "Use these sections in order: 'What people ask', 'How they talk', 'What goes wrong', 'Who is asking'. 2-4 points each, each point one sentence.";

// ===================================================== PinotQueries
// The 20 Pinot queries, exactly as the Python job ran them. __DATE__ is replaced with the day.
const QUERY_TEMPLATES = {
 "smoke": {
  "sql": "SELECT event_type, COUNT(*) AS n, DISTINCTCOUNTHLL(user_id) AS uniq_users\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02'\n  AND event_type IN ('MENU_OPTION_CLICK','BOTTOM_NAVIGATION','AI_ASTRO_DEEPLINK_OPEN',\n    'AI_ASTRO_BANNER_VIEW','AI_ASTRO_BANNER_CLICK','PAGE_VIEW',\n    'AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK',\n    'AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED',\n    'AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP','AI_ASTRO_OTP_VERIFIED',\n    'APP_INSTALL')\nGROUP BY event_type ORDER BY n DESC LIMIT 100",
  "multi_stage": false
 },
 "installs": {
  "sql": "SELECT\n  COUNT(*) AS installs,\n  DISTINCTCOUNTHLL(user_id) AS install_users\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02'\n  AND event_type='APP_INSTALL'\n  AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')\n  AND utm_source LIKE '%au_mweb%'\nLIMIT 10",
  "multi_stage": false
 },
 "ep_M_id": {
  "sql": "SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n  AND event_type='MENU_OPTION_CLICK' AND utm_medium LIKE '%menu_screen_item%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')\nLIMIT 10",
  "multi_stage": false
 },
 "ep_M_li": {
  "sql": "SELECT\n  DISTINCTCOUNTHLL(CASE WHEN event_type='MENU_OPTION_CLICK' THEN user_id END) AS s1_menu_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n  AND utm_medium LIKE '%menu_screen_item%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')\n  AND user_id IN (\n    SELECT user_id FROM events\n    WHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n      AND event_type='MENU_OPTION_CLICK' AND utm_medium LIKE '%menu_screen_item%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND user_is_registered=true\n  )\n  AND event_type IN ('MENU_OPTION_CLICK','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')",
  "multi_stage": true
 },
 "ep_M_nli": {
  "sql": "SELECT\n  DISTINCTCOUNTHLL(CASE WHEN event_type='MENU_OPTION_CLICK' THEN user_id END) AS s1_menu_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroLogin' THEN user_id END) AS s4_login_screen_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_OTP_VERIFIED' THEN user_id END) AS s5_login_success,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s6_call_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s6_chat_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s7_call_completed,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s7_chat_completed\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n  AND utm_medium LIKE '%menu_screen_item%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')\n  AND user_id IN (\n    SELECT user_id FROM events\n    WHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n      AND event_type='MENU_OPTION_CLICK' AND utm_medium LIKE '%menu_screen_item%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND user_is_registered=false\n  )\n  AND event_type IN ('MENU_OPTION_CLICK','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')",
  "multi_stage": true
 },
 "ep_B_id": {
  "sql": "SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n  AND event_type='BOTTOM_NAVIGATION' AND utm_medium LIKE '%bottom_bar%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')\nLIMIT 10",
  "multi_stage": false
 },
 "ep_B_li": {
  "sql": "SELECT\n  DISTINCTCOUNTHLL(CASE WHEN event_type='BOTTOM_NAVIGATION' THEN user_id END) AS s1_bottom_nav_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n  AND utm_medium LIKE '%bottom_bar%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')\n  AND user_id IN (\n    SELECT user_id FROM events\n    WHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n      AND event_type='BOTTOM_NAVIGATION' AND utm_medium LIKE '%bottom_bar%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND user_is_registered=true\n  )\n  AND event_type IN ('BOTTOM_NAVIGATION','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')",
  "multi_stage": true
 },
 "ep_B_nli": {
  "sql": "SELECT\n  DISTINCTCOUNTHLL(CASE WHEN event_type='BOTTOM_NAVIGATION' THEN user_id END) AS s1_bottom_nav_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroLogin' THEN user_id END) AS s4_login_screen_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_OTP_VERIFIED' THEN user_id END) AS s5_login_success,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s6_call_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s6_chat_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s7_call_completed,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s7_chat_completed\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n  AND utm_medium LIKE '%bottom_bar%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')\n  AND user_id IN (\n    SELECT user_id FROM events\n    WHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n      AND event_type='BOTTOM_NAVIGATION' AND utm_medium LIKE '%bottom_bar%' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND user_is_registered=false\n  )\n  AND event_type IN ('BOTTOM_NAVIGATION','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')",
  "multi_stage": true
 },
 "ep_N_id": {
  "sql": "SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n  AND event_type='AI_ASTRO_DEEPLINK_OPEN' AND (utm_medium LIKE '%au_app%' OR event_date_ist >= '2026-12-18') AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND LOWER(utm_source) LIKE '%notification%'\nLIMIT 10",
  "multi_stage": false
 },
 "ep_N_li": {
  "sql": "SELECT\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_DEEPLINK_OPEN' THEN user_id END) AS s1_notif_open,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n  AND (utm_medium LIKE '%au_app%' OR event_date_ist >= '2026-12-18') AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND LOWER(utm_source) LIKE '%notification%'\n  AND user_id IN (\n    SELECT user_id FROM events\n    WHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n      AND event_type='AI_ASTRO_DEEPLINK_OPEN' AND (utm_medium LIKE '%au_app%' OR event_date_ist >= '2026-12-18') AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND LOWER(utm_source) LIKE '%notification%' AND user_is_registered=true\n  )\n  AND event_type IN ('AI_ASTRO_DEEPLINK_OPEN','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')",
  "multi_stage": true
 },
 "ep_N_nli": {
  "sql": "SELECT\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_DEEPLINK_OPEN' THEN user_id END) AS s1_notif_open,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroLogin' THEN user_id END) AS s4_login_screen_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_OTP_VERIFIED' THEN user_id END) AS s5_login_success,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s6_call_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s6_chat_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s7_call_completed,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s7_chat_completed\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n  AND (utm_medium LIKE '%au_app%' OR event_date_ist >= '2026-12-18') AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND LOWER(utm_source) LIKE '%notification%'\n  AND user_id IN (\n    SELECT user_id FROM events\n    WHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n      AND event_type='AI_ASTRO_DEEPLINK_OPEN' AND (utm_medium LIKE '%au_app%' OR event_date_ist >= '2026-12-18') AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND LOWER(utm_source) LIKE '%notification%' AND user_is_registered=false\n  )\n  AND event_type IN ('AI_ASTRO_DEEPLINK_OPEN','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')",
  "multi_stage": true
 },
 "ep_Bn_id": {
  "sql": "SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n  AND event_type='AI_ASTRO_BANNER_CLICK' AND flag_key LIKE '%top_banner_listing%' AND flag_variant LIKE '%V1_7%'\nLIMIT 10",
  "multi_stage": false
 },
 "ep_Bn_li": {
  "sql": "SELECT\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_BANNER_CLICK' THEN user_id END) AS s1_banner_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n  AND flag_key LIKE '%top_banner_listing%' AND flag_variant LIKE '%V1_7%'\n  AND user_id IN (\n    SELECT user_id FROM events\n    WHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n      AND event_type='AI_ASTRO_BANNER_CLICK' AND flag_key LIKE '%top_banner_listing%' AND flag_variant LIKE '%V1_7%' AND user_is_registered=true\n  )\n  AND event_type IN ('AI_ASTRO_BANNER_CLICK','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')",
  "multi_stage": true
 },
 "ep_Bn_nli": {
  "sql": "SELECT\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_BANNER_CLICK' THEN user_id END) AS s1_banner_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroLogin' THEN user_id END) AS s4_login_screen_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_OTP_VERIFIED' THEN user_id END) AS s5_login_success,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s6_call_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s6_chat_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s7_call_completed,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s7_chat_completed\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n  AND flag_key LIKE '%top_banner_listing%' AND flag_variant LIKE '%V1_7%'\n  AND user_id IN (\n    SELECT user_id FROM events\n    WHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('android','ios')\n      AND event_type='AI_ASTRO_BANNER_CLICK' AND flag_key LIKE '%top_banner_listing%' AND flag_variant LIKE '%V1_7%' AND user_is_registered=false\n  )\n  AND event_type IN ('AI_ASTRO_BANNER_CLICK','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')",
  "multi_stage": true
 },
 "ep_WBn_id": {
  "sql": "SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')\n  AND event_type='AI_ASTRO_BANNER_CLICK' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND utm_medium LIKE '%ai_astro_top_banner%' AND utm_source LIKE '%au_mweb%'\nLIMIT 10",
  "multi_stage": false
 },
 "ep_WBn_li": {
  "sql": "SELECT\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_BANNER_CLICK' THEN user_id END) AS s1_banner_click_web,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')\n  AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND utm_medium LIKE '%ai_astro_top_banner%' AND utm_source LIKE '%au_mweb%'\n  AND user_id IN (\n    SELECT user_id FROM events\n    WHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')\n      AND event_type='AI_ASTRO_BANNER_CLICK' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND utm_medium LIKE '%ai_astro_top_banner%' AND utm_source LIKE '%au_mweb%' AND user_is_registered=true\n  )\n  AND event_type IN ('AI_ASTRO_BANNER_VIEW','AI_ASTRO_BANNER_CLICK','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')",
  "multi_stage": true
 },
 "ep_WBn_nli": {
  "sql": "SELECT\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_BANNER_CLICK' THEN user_id END) AS s1_banner_click_web,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroLogin' THEN user_id END) AS s4_login_screen_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_OTP_VERIFIED' THEN user_id END) AS s5_login_success,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s6_call_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s6_chat_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s7_call_completed,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s7_chat_completed\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')\n  AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND utm_medium LIKE '%ai_astro_top_banner%' AND utm_source LIKE '%au_mweb%'\n  AND user_id IN (\n    SELECT user_id FROM events\n    WHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')\n      AND event_type='AI_ASTRO_BANNER_CLICK' AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND utm_medium LIKE '%ai_astro_top_banner%' AND utm_source LIKE '%au_mweb%' AND user_is_registered=false\n  )\n  AND event_type IN ('AI_ASTRO_BANNER_VIEW','AI_ASTRO_BANNER_CLICK','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')",
  "multi_stage": true
 },
 "ep_WN_id": {
  "sql": "SELECT COUNT(*) AS entries, DISTINCTCOUNTHLL(user_id) AS unique_users\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')\n  AND event_type='PAGE_VIEW' AND ((utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%') OR (event_date_ist >= '2026-12-18' AND LOWER(utm_source) LIKE '%notification%')) AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')\nLIMIT 10",
  "multi_stage": false
 },
 "ep_WN_li": {
  "sql": "SELECT\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND ((utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%') OR (event_date_ist >= '2026-12-18' AND LOWER(utm_source) LIKE '%notification%')) THEN user_id END) AS s1_notif_land_web,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s4_call_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s4_chat_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s5_call_completed,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s5_chat_completed\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')\n  AND ((utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%') OR (event_date_ist >= '2026-12-18' AND LOWER(utm_source) LIKE '%notification%')) AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')\n  AND user_id IN (\n    SELECT user_id FROM events\n    WHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')\n      AND event_type='PAGE_VIEW' AND ((utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%') OR (event_date_ist >= '2026-12-18' AND LOWER(utm_source) LIKE '%notification%')) AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND user_is_registered=true\n  )\n  AND event_type IN ('PAGE_VIEW','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')",
  "multi_stage": true
 },
 "ep_WN_nli": {
  "sql": "SELECT\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND ((utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%') OR (event_date_ist >= '2026-12-18' AND LOWER(utm_source) LIKE '%notification%')) THEN user_id END) AS s1_notif_land_web,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroListing' THEN user_id END) AS s2_listing_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CLICK' THEN user_id END) AS s3_call_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CLICK' THEN user_id END) AS s3_chat_click,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='PAGE_VIEW' AND screen_name='AiAstroLogin' THEN user_id END) AS s4_login_screen_view,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_OTP_VERIFIED' THEN user_id END) AS s5_login_success,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_CONNECTED' THEN user_id END) AS s6_call_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_CONNECTED' THEN user_id END) AS s6_chat_connected,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CALL_END_TIMEUP' THEN user_id END) AS s7_call_completed,\n  DISTINCTCOUNTHLL(CASE WHEN event_type='AI_ASTRO_CHAT_END_TIMEUP' THEN user_id END) AS s7_chat_completed\nFROM events\nWHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')\n  AND ((utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%') OR (event_date_ist >= '2026-12-18' AND LOWER(utm_source) LIKE '%notification%')) AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%')\n  AND user_id IN (\n    SELECT user_id FROM events\n    WHERE event_date_ist='__DATE__' AND property_id='57398d264f1c1b0016ac7a02' AND platform IN ('web','mobile_web','tab_web','desktop')\n      AND event_type='PAGE_VIEW' AND ((utm_source LIKE '%push_notification%' AND utm_medium LIKE '%au_web%') OR (event_date_ist >= '2026-12-18' AND LOWER(utm_source) LIKE '%notification%')) AND (utm_campaign LIKE '%ai_astro_talk%' OR utm_campaign LIKE '%ai-astro-talk%') AND user_is_registered=false\n  )\n  AND event_type IN ('PAGE_VIEW','PAGE_VIEW','AI_ASTRO_CALL_CLICK','AI_ASTRO_CHAT_CLICK','AI_ASTRO_OTP_VERIFIED','AI_ASTRO_CALL_CONNECTED','AI_ASTRO_CHAT_CONNECTED','AI_ASTRO_CALL_END_TIMEUP','AI_ASTRO_CHAT_END_TIMEUP')",
  "multi_stage": true
 }
};

// Notification entry points (app N + web WN) use ONE rule that covers both link formats:
//   before 2026-12-18 (old links): app  utm_medium au_app + utm_source %notification%
//                                  web  utm_source push_notification + utm_medium au_web
//   from 2026-12-18 (new links):   NO utm_medium; utm_source %notification% and utm_campaign
//                                  ai-astro-talk / au-ai-astro-talk (or with underscores)
// The date check sits inside the SQL, so older days give exactly the numbers they always did.
// App vs web comes from the CDP platform column (Yukti uses its own platform field).
const NOTIF_NEW_UTM_FROM = '2026-12-18';
const NOTIF_QUERY_IDS = ['ep_N_id', 'ep_N_li', 'ep_N_nli', 'ep_WN_id', 'ep_WN_li', 'ep_WN_nli'];

function buildQueries(date, onlyIds) {
  const out = {};
  (onlyIds || Object.keys(QUERY_TEMPLATES)).forEach(function (id) {
    out[id] = { sql: QUERY_TEMPLATES[id].sql.split('__DATE__').join(date), multi_stage: QUERY_TEMPLATES[id].multi_stage };
  });
  return out;
}

// ===================================================== Sources
// Pinot (app/web events) and Yukti (conversations). Same logic as the Python job.

// ===================== PINOT =====================
function pinotQuery(sql, multiStage) {
  const url = cfg('PINOT_URL'), pw = cfg('PINOT_PASSWORD');
  if (!url || !pw) throw new Error('PINOT_URL / PINOT_PASSWORD script properties are not set');
  const body = { sql: sql, queryOptions: (multiStage ? 'useMultistageEngine=true;' : '') + 'timeoutMs=60000' };
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = UrlFetchApp.fetch(url, {
        method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true,
        headers: { Authorization: 'Basic ' + Utilities.base64Encode(cfg('PINOT_USER') + ':' + pw) },
      });
      if (r.getResponseCode() >= 400) throw new Error('HTTP ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
      const data = JSON.parse(r.getContentText());
      if (data.exceptions && data.exceptions.length) throw new Error('Query exception: ' + JSON.stringify(data.exceptions).slice(0, 300));
      const rt = data.resultTable;
      if (!rt) return [];
      const cols = (rt.dataSchema || {}).columnNames || [];
      return (rt.rows || []).map(function (row) {
        const o = {}; cols.forEach(function (c, i) { o[c] = row[i]; }); return o;
      });
    } catch (e) {
      last = e;
      if (attempt < 2) Utilities.sleep(1000 * Math.pow(2, attempt));
    }
  }
  throw new Error('Pinot query failed after 3 attempts: ' + last);
}

function runPinotForDate(date, onlyIds) {
  const results = {}, errors = {};
  const qs = buildQueries(date, onlyIds);
  Object.keys(qs).forEach(function (qid) {
    try {
      const rows = pinotQuery(qs[qid].sql, qs[qid].multi_stage);
      results[qid] = (rows.length === 1 && qid !== 'smoke') ? rows[0] : rows;
      console.log('  ok ' + qid + ': ' + rows.length + ' row(s)');
    } catch (e) {
      errors[qid] = String(e); results[qid] = null;
      console.log('  FAILED ' + qid + ': ' + e);
    }
  });
  return { results: results, errors: errors };
}

// ===================== YUKTI =====================
const YUKTI_PROPERTY_NAME = 'Amar Ujala';

function yuktiFetch(page, date, platform, perPage) {
  const base = cfg('YUKTI_BASE_URL', 'https://yukti-ui.amarujala.com');
  const params = { page: page, per_page: perPage || 100, property: PROP_ID, date_from: date, date_to: date, hide_test: 1 };
  if (platform) params.platform = platform;
  const qs = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
  const headers = { Referer: base + '/dashboard/conversations' };
  if (cfg('YUKTI_COOKIE')) headers.Cookie = cfg('YUKTI_COOKIE');
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const r = UrlFetchApp.fetch(base + '/api/dashboard/conversations?' + qs, { headers: headers, muteHttpExceptions: true });
      if (r.getResponseCode() >= 400) throw new Error('HTTP ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
      return JSON.parse(r.getContentText());
    } catch (e) { last = e; Utilities.sleep(1500 * (i + 1)); }
  }
  throw new Error('Yukti: ' + last);
}

function normPlatform(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (['web', 'mweb', 'mobile_web', 'desktop', 'tab_web'].indexOf(s) >= 0) return 'web';
  if (['app', 'android', 'ios', 'mobile'].indexOf(s) >= 0) return 'app';
  if (s === 'whatsapp') return 'whatsapp';
  return 'unknown';
}

/** One day of Yukti. collect=true also returns _convs (conversation text, memory only, never saved). */
function fetchYuktiDay(date, collect) {
  const convs = [];
  const first = yuktiFetch(1, date);
  const sAll = first.stats || {};
  const pg = first.pagination || {};
  const totalPages = Math.max(parseInt(pg.total_pages || 1, 10), 1);
  const apiTotal = parseInt(pg.total_count || 0, 10);
  let sApp = {}, sWeb = {};
  try { sApp = yuktiFetch(1, date, 'app', 1).stats || {}; } catch (e) { console.log('  warning stats app: ' + e); }
  try { sWeb = yuktiFetch(1, date, 'mweb', 1).stats || {}; } catch (e) { console.log('  warning stats web: ' + e); }

  const per = {};   // "name|plat" -> counters
  const seen = {};
  function ingest(list) {
    (list || []).forEach(function (c) {
      const cid = c.conv_id;
      if (cid) { if (seen[cid]) return; seen[cid] = 1; }
      const prop = String(c.property_name || '').trim();
      if (prop && prop !== YUKTI_PROPERTY_NAME) return;
      const day = String(c.created_at || '').slice(0, 10);
      if (day && day !== date) return;
      const name = c.agent_name || 'Unknown', plat = normPlatform(c.platform);
      const ctype = String(c.conv_type || '').toLowerCase(), dur = c.duration || 0;
      if (plat !== 'app' && plat !== 'web') return;
      if (collect) convs.push(conversationRecord(c, plat, name, ctype, dur));
      const k = name + '|' + plat;
      const row = per[k] || (per[k] = { calls: 0, chats: 0, call_duration_total: 0, chat_duration_total: 0, call_count_with_duration: 0, chat_count_with_duration: 0 });
      if (ctype === 'call') { row.calls++; if (dur) { row.call_duration_total += parseInt(dur, 10); row.call_count_with_duration++; } }
      else if (ctype === 'chat') { row.chats++; if (dur) { row.chat_duration_total += parseInt(dur, 10); row.chat_count_with_duration++; } }
    });
  }
  ingest(first.recent);
  if (totalPages > 1 && apiTotal > 0) {
    for (let p = 2; p <= totalPages; p++) {
      try { ingest(yuktiFetch(p, date).recent); } catch (e) { console.log('  warning page ' + p + ': ' + e); }
    }
  }

  const r1 = function (x) { return Math.round(x * 10) / 10; };
  const astrologers = Object.keys(per).sort().map(function (k) {
    const v = per[k], parts = k.split('|');
    return { name: parts[0], platform: parts[1], calls: v.calls, chats: v.chats,
      call_duration_total: v.call_duration_total, chat_duration_total: v.chat_duration_total,
      call_count_with_duration: v.call_count_with_duration, chat_count_with_duration: v.chat_count_with_duration,
      avg_call_duration: v.call_count_with_duration ? r1(v.call_duration_total / v.call_count_with_duration) : 0,
      avg_chat_duration: v.chat_count_with_duration ? r1(v.chat_duration_total / v.chat_count_with_duration) : 0,
      total: v.calls + v.chats };
  });
  const sum = function (plat, key) { return astrologers.filter(function (a) { return a.platform === plat; }).reduce(function (t, a) { return t + a[key]; }, 0); };
  const totals = { app_calls: sum('app', 'calls'), app_chats: sum('app', 'chats'), web_calls: sum('web', 'calls'), web_chats: sum('web', 'chats') };
  totals.overall_calls = totals.app_calls + totals.web_calls;
  totals.overall_chats = totals.app_chats + totals.web_chats;
  totals.overall_convs = totals.overall_calls + totals.overall_chats;
  const wT = sum('web', 'call_duration_total'), wN = sum('web', 'call_count_with_duration');
  const aT = sum('app', 'call_duration_total'), aN = sum('app', 'call_count_with_duration');
  const avg_duration = { web: wN ? r1(wT / wN) : 0, app: aN ? r1(aT / aN) : 0, overall: (wN + aN) ? r1((wT + aT) / (wN + aN)) : 0,
    web_call_duration_total: wT, web_call_duration_count: wN, app_call_duration_total: aT, app_call_duration_count: aN };
  const I = function (o, k) { return parseInt(o[k] || 0, 10); }, F = function (o, k) { return parseFloat(o[k] || 0); };
  const stats = { property: YUKTI_PROPERTY_NAME,
    total_conversations: I(sAll, 'total_conversations'), total_users: I(sAll, 'total_users'), total_agents: I(sAll, 'total_agents'),
    repeat_consultations: I(sAll, 'repeat_consultations'), repeat_percentage: F(sAll, 'repeat_percentage'), today_count: I(sAll, 'today_count'),
    total_conversations_app: I(sApp, 'total_conversations'), total_users_app: I(sApp, 'total_users'),
    repeat_consultations_app: I(sApp, 'repeat_consultations'), repeat_percentage_app: F(sApp, 'repeat_percentage'),
    total_conversations_web: I(sWeb, 'total_conversations'), total_users_web: I(sWeb, 'total_users'),
    repeat_consultations_web: I(sWeb, 'repeat_consultations'), repeat_percentage_web: F(sWeb, 'repeat_percentage') };
  console.log('  yukti ' + date + ': ' + stats.total_conversations + ' conversations, ' + totalPages + ' pages, ' + astrologers.length + ' rows');
  const out = { stats: stats, astrologers: astrologers, avg_duration: avg_duration, totals: totals,
    raw_count: stats.total_conversations, raw_count_app: totals.app_calls + totals.app_chats,
    raw_count_web: totals.web_calls + totals.web_chats, pages_fetched: totalPages, api_total_count: apiTotal, hide_test: true };
  if (collect) out._convs = convs;
  return out;
}

// ===================================================== Analyser
// Conversation Analyser on the free Gemini API (Gemini Flash-Lite first, Gemma when its daily limit runs out). Same labels, prompts and roll-ups as the
// Python version. Phone numbers and emails are masked before anything is sent, and only
// counts + read-outs are saved: no conversation text, names, phone numbers or ids.

const LLM_BASE_URL = function () { return cfg('LLM_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/$/, ''); };
const LLM_MODELS = function () { return cfg('LLM_MODELS', 'gemini-3.5-flash-lite,gemma-4-31b-it').split(',').map(function (s) { return s.trim(); }).filter(String); };
const BATCH_SIZE = 10;
const HEAD_CHARS = 1000, TAIL_CHARS = 400;   // free-tier token limits: start + end of each conversation

function llmEnabled() { return !!cfg('LLM_API_KEY'); }

const PHONE_RE = /(?<!\d)(?:\+?91[\s-]?)?\d{10}(?!\d)/g;
const EMAIL_RE = /\S+@\S+\.\S+/g;
function cleanText(s) { return String(s || '').replace(PHONE_RE, '[phone]').replace(EMAIL_RE, '[email]'); }

function conversationRecord(c, platform, astrologer, ctype, duration) {
  const msgs = (c.messages || []).filter(function (m) { return m.role === 'user' || m.role === 'assistant'; });
  const userMsgs = msgs.filter(function (m) { return m.role === 'user'; }).map(function (m) { return String(m.text || '').trim(); }).filter(String);
  let transcript = msgs.map(function (m) { return (m.role === 'user' ? 'U' : 'A') + ': ' + String(m.text || '').trim(); }).join('\n');
  if (transcript.length > HEAD_CHARS + TAIL_CHARS) transcript = transcript.slice(0, HEAD_CHARS) + '\n[...]\n' + transcript.slice(-TAIL_CHARS);
  return { id: c.conv_id || '', platform: platform, astrologer: astrologer, type: ctype || 'unknown',
    duration: parseInt(duration || 0, 10), turns: userMsgs.length,
    user_chars: userMsgs.reduce(function (t, u) { return t + u.length; }, 0),
    summary: cleanText(String(c.summary || '').trim()).slice(0, 400), text: cleanText(transcript) };
}

function OutOfQuota() { this.name = 'OutOfQuota'; this.message = 'model limit reached, continuing next run'; }

// ---------- the model client ----------
const LLM = {
  exhausted: {}, noSchema: {}, noReasoning: {}, lastCall: 0, calls: 0, tokensIn: 0, tokensOut: 0, usedModel: null,
  model: function () {
    const left = LLM_MODELS().filter(function (m) { return !LLM.exhausted[m]; });
    if (!left.length) throw new OutOfQuota();
    return left[0];
  },
  allExhausted: function () { return LLM_MODELS().every(function (m) { return LLM.exhausted[m]; }); },
  json: function (system, user, schema, maxTokens) {
    const prompt = system + '\n\nReply with JSON only, matching this JSON schema:\n' + JSON.stringify(schema);
    const gap = parseFloat(cfg('LLM_MIN_GAP_SEC', '4')) * 1000;   // free tier: stay under requests-per-minute
    let budget = maxTokens || 3000, transient = false;
    for (let attempt = 0; attempt < LLM_MODELS().length * 3 + 2; attempt++) {
      const model = LLM.model();
      const wait = gap - (Date.now() - LLM.lastCall);
      if (wait > 0) Utilities.sleep(wait);
      LLM.lastCall = Date.now();
      const p = { model: model, temperature: 0, max_tokens: budget,
        messages: [{ role: 'system', content: prompt }, { role: 'user', content: user }],
        response_format: LLM.noSchema[model] ? { type: 'json_object' } : { type: 'json_schema', json_schema: { name: 'answer', schema: schema } } };
      if (!LLM.noReasoning[model]) p.reasoning_effort = 'low';   // labelling needs little thinking (billed as output)
      let r;
      try {
        r = UrlFetchApp.fetch(LLM_BASE_URL() + '/chat/completions', { method: 'post', contentType: 'application/json',
          headers: { Authorization: 'Bearer ' + cfg('LLM_API_KEY') }, payload: JSON.stringify(p), muteHttpExceptions: true });
      } catch (e) { console.log('  ' + model + ': ' + e + ', retrying'); transient = true; Utilities.sleep(5000); continue; }
      const code = r.getResponseCode(), txt = r.getContentText();
      transient = code === 429 || code >= 500;
      if (code === 429) {
        // Free tier: a per-day limit -> use the next model (resets next day); a per-minute limit -> wait.
        const h = r.getHeaders(), m = txt.match(/retryDelay"?\s*:\s*"?(\d+(?:\.\d+)?)s/);
        const ra = parseFloat(h['Retry-After'] || h['retry-after'] || (m && m[1]) || '30');
        if (/PerDay|per day|daily/i.test(txt) || ra > 90) { console.log('  ' + model + ': free daily limit reached, switching model'); LLM.exhausted[model] = 1; }
        else Utilities.sleep(Math.min(ra + 1, 65) * 1000);
        continue;
      }
      if (code === 400 || code === 404) {
        let err = {};
        try { err = (JSON.parse(txt).error) || {}; if (Array.isArray(err)) err = err[0] || {}; if (typeof err !== 'object') err = { message: String(err) }; } catch (e) { err = { message: txt.slice(0, 200) }; }
        const ecode = String(err.code || ''), msg = String(err.message || '').slice(0, 200);
        if (code === 404 || /does not exist|not found|decommission/i.test(msg)) { console.log('  ' + model + ': not available, skipping'); LLM.exhausted[model] = 1; continue; }
        if (!LLM.noSchema[model] && /response_format|json_schema|schema/i.test(msg)) { LLM.noSchema[model] = 1; console.log('  ' + model + ': schema not accepted, plain JSON'); continue; }
        if (!LLM.noReasoning[model] && /reasoning|thinking/i.test(msg)) { LLM.noReasoning[model] = 1; continue; }
        if (/max_tokens|max completion|json/i.test(msg)) { budget = Math.min(budget * 2, 8000); continue; }
        console.log('  ' + model + ': 400 ' + ecode + ' ' + msg);
        break;
      }
      if (code >= 500) { Utilities.sleep(5000); continue; }
      if (code >= 400) { console.log('  ' + model + ': HTTP ' + code + ' ' + txt.slice(0, 200)); break; }
      const data = JSON.parse(txt);
      LLM.calls++; LLM.usedModel = model;
      const u = data.usage || {};
      LLM.tokensIn += u.prompt_tokens || 0; LLM.tokensOut += u.completion_tokens || 0;
      let out = ((data.choices || [])[0] || {}).message; out = (out && out.content) || '{}';
      const a = out.indexOf('{'), b = out.lastIndexOf('}');
      try { return JSON.parse(a >= 0 && b > a ? out.slice(a, b + 1) : '{}'); }
      catch (e) { budget = Math.min(budget * 2, 8000); continue; }   // answer cut off: retry with more room
    }
    if (transient) { LLM_MODELS().forEach(function (m) { LLM.exhausted[m] = 1; }); throw new OutOfQuota(); }
    throw new Error('no usable model response');
  },
};
function modelName() { return LLM.usedModel || LLM_MODELS()[0] || ''; }

// ---------- labelling ----------
function normLabel(item) {
  const t = item && item.topic;
  if (!TOPICS[t]) return null;
  const pick = function (v, ok, d) { return ok.indexOf(v) >= 0 ? v : d; };
  const iss = {}; (item.issues || []).forEach(function (i) { if (ISSUES[i]) iss[i] = 1; });
  return { topic: t, issues: Object.keys(iss).sort(), sentiment: pick(item.sentiment, SENTIMENTS, 'neutral'),
    language: pick(item.language, LANGS, 'other'), gender: pick(item.gender, GENDERS, 'unknown'), age_group: pick(item.age_group, AGES, 'unknown') };
}

function labelBatch(recs) {
  const body = recs.map(function (r, i) { return '### ' + (i + 1) + '\n' + (r.summary ? 'Summary: ' + r.summary + '\n' : '') + r.text; }).join('\n\n');
  let data;
  try { data = LLM.json(SYSTEM_PROMPT, body, SCHEMA, 1200 + 150 * recs.length); }
  catch (e) { if (e instanceof OutOfQuota) throw e; console.log('  warning label batch: ' + e); return recs.map(function () { return null; }); }
  const out = recs.map(function () { return null; });
  ((data && data.items) || []).forEach(function (item) {
    const n = parseInt(item && item.n, 10) - 1;
    if (n >= 0 && n < recs.length) out[n] = normLabel(item);
  });
  return out;
}

const EMPTY_LABEL = { topic: 'no_content', issues: [], sentiment: 'neutral', language: 'other', gender: 'unknown', age_group: 'unknown' };

/** Returns [labels, attempted flags]. Stops quietly at the deadline or when the model limit is hit. */
function labelConversations(recs, deadline) {
  const labels = recs.map(function () { return null; }), attempted = recs.map(function () { return false; });
  const todo = [];
  recs.forEach(function (r, i) {
    if (r.turns === 0 && r.summary.length < 20) labels[i] = JSON.parse(JSON.stringify(EMPTY_LABEL));
    else todo.push(i);
  });
  for (let k = 0; k < todo.length; k += BATCH_SIZE) {
    if (Date.now() > deadline) { console.log('  run time budget reached, continuing next run'); break; }
    const b = todo.slice(k, k + BATCH_SIZE);
    let res;
    try { res = labelBatch(b.map(function (i) { return recs[i]; })); }
    catch (e) { if (e instanceof OutOfQuota) { console.log('  model limit reached, continuing next run'); break; } throw e; }
    b.forEach(function (i, j) { labels[i] = res[j]; attempted[i] = true; });
  }
  return [labels, attempted];
}

// ---------- roll-ups (counts only) ----------
function rollup(recs, labels) {
  const rows = {}, facets = {};
  let untagged = 0;
  recs.forEach(function (r, i) {
    const lab = labels[i];
    if (!lab) { untagged++; return; }
    const k = [lab.topic, r.platform, r.astrologer, r.type].join('\u0001');
    const row = rows[k] || (rows[k] = { count: 0, dur_total: 0, dur_count: 0, turns: 0, user_chars: 0, positive: 0, negative: 0, with_issue: 0 });
    row.count++;
    if (r.duration) { row.dur_total += r.duration; row.dur_count++; }
    row.turns += r.turns; row.user_chars += r.user_chars;
    if (lab.sentiment === 'positive' || lab.sentiment === 'negative') row[lab.sentiment]++;
    if (lab.issues.length) row.with_issue++;
    const base = [r.platform, r.type, lab.topic];
    const add = function (kind, key) { const fk = base.concat([kind, key]).join('\u0001'); facets[fk] = (facets[fk] || 0) + 1; };
    lab.issues.forEach(function (iss) { add('issue', iss); });
    ['sentiment', 'language', 'gender', 'age_group'].forEach(function (kind) { add(kind, lab[kind]); });
  });
  return { total: recs.length, untagged: untagged,
    rows: Object.keys(rows).sort().map(function (k) { const p = k.split('\u0001'); const o = { topic: p[0], platform: p[1], astrologer: p[2], type: p[3] }; Object.keys(rows[k]).forEach(function (x) { o[x] = rows[k][x]; }); return o; }),
    facets: Object.keys(facets).sort().map(function (k) { const p = k.split('\u0001'); return { platform: p[0], type: p[1], topic: p[2], kind: p[3], key: p[4], count: facets[k] }; }) };
}

function labelsMeta() {
  const t = {}, i = {};
  Object.keys(TOPICS).forEach(function (k) { t[k] = TOPICS[k][0]; });
  Object.keys(ISSUES).forEach(function (k) { i[k] = ISSUES[k][0]; });
  return { topics: t, issues: i };
}

function compactStats(blocks, channel) {
  channel = channel || 'all';
  const meta = labelsMeta(), tm = meta.topics, im = meta.issues;
  const topic = {}, facet = {}, issueTopic = {}, empty = { calls: 0, chats: 0 };
  blocks.forEach(function (b) {
    (b.rows || []).forEach(function (r) {
      if (channel !== 'all' && r.platform !== channel) return;
      if (r.topic === 'no_content') { empty[r.type === 'call' ? 'calls' : 'chats'] += r.count; return; }
      const name = tm[r.topic] || r.topic;
      const t = topic[name] || (topic[name] = { conversations: 0, calls: 0, chats: 0, call_sec: 0, call_n: 0, user_turns: 0, negative: 0, with_issue: 0 });
      t.conversations += r.count; t[r.type === 'call' ? 'calls' : 'chats'] += r.count;
      if (r.type === 'call') { t.call_sec += r.dur_total; t.call_n += r.dur_count; }
      t.user_turns += r.turns; t.negative += r.negative; t.with_issue += r.with_issue;
    });
    (b.facets || []).forEach(function (f) {
      if (channel !== 'all' && f.platform !== channel) return;
      if (f.topic === 'no_content') return;
      const key = f.kind === 'issue' ? (im[f.key] || f.key) : f.key, fk = f.kind + '|' + f.type;
      (facet[fk] = facet[fk] || {})[key] = (facet[fk][key] || 0) + f.count;
      if (f.kind === 'issue') { const tn = tm[f.topic] || f.topic; (issueTopic[key] = issueTopic[key] || {})[tn] = (issueTopic[key][tn] || 0) + f.count; }
    });
  });
  const r1 = function (x) { return Math.round(x * 10) / 10; };
  const outTopics = {};
  Object.keys(topic).sort(function (a, b) { return topic[b].conversations - topic[a].conversations; }).forEach(function (k) {
    const v = topic[k];
    outTopics[k] = { conversations: v.conversations, calls: v.calls, chats: v.chats,
      avg_call_sec: v.call_n ? Math.round(v.call_sec / v.call_n) : null,
      avg_user_turns: v.conversations ? r1(v.user_turns / v.conversations) : null,
      negative_pct: v.conversations ? r1(100 * v.negative / v.conversations) : null,
      with_issue_pct: v.conversations ? r1(100 * v.with_issue / v.conversations) : null };
  });
  return { channel: channel, empty_conversations_user_said_nothing: empty,
    note: 'topics and facets cover only conversations where the user actually asked something',
    topics: outTopics, facets_by_kind_and_type: facet, issues_by_topic: issueTopic };
}

function writeDigest(stats, context, samples) {
  let user = context + '\n' + DIGEST_SHAPE + '\n\nNumbers:\n' + JSON.stringify(stats);
  if (samples && samples.length) user += '\n\nSample conversation summaries (anonymised):\n' + samples.map(function (s) { return '- ' + s; }).join('\n');
  let d;
  try { d = LLM.json(DIGEST_SYSTEM, user, DIGEST_SCHEMA, 2500); }
  catch (e) { if (e instanceof OutOfQuota) throw e; console.log('  warning digest: ' + e); return null; }
  if (!d || !d.headline) return null;
  return { headline: String(d.headline),
    sections: (d.sections || []).filter(function (x) { return x && typeof x === 'object'; }).slice(0, 4).map(function (x) { return { title: String(x.title || ''), points: (x.points || []).slice(0, 4).map(String) }; }),
    actions: (d.actions || []).slice(0, 3).map(String), model: modelName() };
}

function seededSample(pool, n, seed) {
  let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  const a = pool.slice();
  for (let i = a.length - 1; i > 0; i--) { h = (h * 1103515245 + 12345) | 0; const j = Math.abs(h) % (i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a.slice(0, n);
}

function dayDigests(block, recs, date) {
  const out = {};
  ['all', 'app', 'web'].forEach(function (ch) {
    const pool = recs.filter(function (r) { return r.summary && (ch === 'all' || r.platform === ch); }).map(function (r) { return r.summary; });
    if (!pool.length && ch !== 'all') return;
    const d = writeDigest(compactStats([block], ch), 'Conversations on ' + date + ' (UTC day), channel: ' + ch + '.', seededSample(pool, 25, date + ch));
    if (d) out[ch] = d;
  });
  return out;
}

function finishDay(recs, labels, date) {
  const block = rollup(recs, labels);
  block.model = modelName(); block.labels = labelsMeta();
  if (block.total) {
    try { block.digest = dayDigests(block, recs, date); }
    catch (e) { if (e instanceof OutOfQuota) block.digest = {}; else throw e; }
  }
  return block;
}

// ===================================================== Jobs
// The two scheduled jobs + one-time setup and checks.
//   dailyTick    every hour: fills any day missing in Drive (Pinot + Yukti), then once a day
//                re-pulls Yukti for the last 30 days (repeat rate keeps rising after a day ends).
//   analyseTick  every 2 hours: today's running totals + Conversation Analyser; while older
//                days are still waiting it starts itself again a minute later.

// =========================== SETUP ===========================
/** Run once (select it in the toolbar, press Run). Replaces any earlier schedule. */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyTick').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('analyseTick').timeBased().everyHours(2).create();
  console.log('Schedule set: dailyTick every hour, analyseTick every 2 hours.');
}

/** Run once after adding the script properties: checks every connection without writing anything. */
function checkSetup() {
  const ok = function (m) { console.log('OK    ' + m); }, bad = function (m) { console.log('FAIL  ' + m); };
  try { const s = driveRead(dataFileId()); ok('Drive data file readable: ' + Object.keys(s.dates || {}).length + ' days, latest ' + s.latest); }
  catch (e) { bad('Drive data file: ' + e + '  (is DATA_FILE_ID right, and does this Google account own or edit the file?)'); }
  try { const r = pinotQuery("SELECT COUNT(*) AS n FROM events WHERE event_date_ist='" + istYesterday() + "' AND property_id='" + PROP_ID + "' LIMIT 1", false); ok('Pinot reachable: ' + JSON.stringify(r[0])); }
  catch (e) { bad('Pinot: ' + e); }
  try { const y = yuktiFetch(1, istYesterday(), null, 1); ok('Yukti reachable: ' + ((y.stats || {}).total_conversations) + ' conversations yesterday'); }
  catch (e) { bad('Yukti: ' + e); }
  if (!llmEnabled()) { console.log('SKIP  Gemini: LLM_API_KEY not set (Conversation Analyser paused)'); return; }
  try {
    const d = LLM.json('Return the word ok.', 'Say ok', { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'] }, 200);
    ok('Gemini (' + modelName() + ') answered: ' + JSON.stringify(d));
  } catch (e) { bad('Gemini: ' + e); }
}

// =========================== DAILY ===========================
function dailyTick() { withLock(dailyWork); }

function snapshotDay(date) {
  console.log('=== Snapshot ' + date + ' ===');
  const pinot = runPinotForDate(date);
  let yukti = null, yerr = null;
  try { yukti = fetchYuktiDay(date, false); } catch (e) { yerr = String(e); console.log('  yukti FAILED: ' + e); }
  return { date: date, generated_at: new Date().toISOString(), pinot: pinot.results, pinot_errors: pinot.errors, yukti: yukti, yukti_error: yerr };
}

function dailyWork() {
  const t0 = Date.now(), deadline = deadlineFrom(t0);
  const fid = dataFileId();
  const store = driveRead(fid);
  store.dates = store.dates || {};
  const end = istYesterday();
  let changed = false;

  // 1. every missing day up to yesterday (IST)
  const missing = daterange(FIRST_DATE, end).filter(function (d) { return !store.dates[d]; });
  for (let i = 0; i < missing.length; i++) {
    if (Date.now() > deadline - 60000) { console.log('Time up; the next hourly run continues.'); break; }
    const d = missing[i], snap = snapshotDay(d);
    const old = store.dates[d] || {};
    if (old.analysis && !snap.analysis) snap.analysis = old.analysis;
    store.dates[d] = snap; changed = true;
    store.latest = Object.keys(store.dates).sort().pop();
    driveWrite(fid, store);   // save each day as soon as it is done
  }

  // 2. once a day: re-pull Yukti for the last 30 days
  const props = PropertiesService.getScriptProperties();
  const from = [FIRST_DATE, addDays(end, -29)].sort()[1];
  if (props.getProperty('YUKTI_REFRESH_FOR') !== end) {
    let next = props.getProperty('YUKTI_REFRESH_NEXT');
    if (!next || next < from || props.getProperty('YUKTI_REFRESH_RANGE_END') !== end) next = from;
    props.setProperty('YUKTI_REFRESH_RANGE_END', end);
    while (next <= end && Date.now() < deadline - 20000) {
      if (store.dates[next]) {
        try {
          const y = fetchYuktiDay(next, false);
          store.dates[next].yukti = y; store.dates[next].yukti_error = null;
          store.dates[next].yukti_refreshed_at = new Date().toISOString(); changed = true;
        } catch (e) { console.log('  refresh ' + next + ' FAILED: ' + e); }
      }
      next = addDays(next, 1);
      props.setProperty('YUKTI_REFRESH_NEXT', next);
    }
    if (next > end) { props.setProperty('YUKTI_REFRESH_FOR', end); console.log('Yukti refresh done for ' + from + ' to ' + end); }
  }
  if (changed) driveWrite(fid, store);
  console.log('Daily job finished in ' + Math.round((Date.now() - t0) / 1000) + 's');
}

// =========================== ANALYSER ===========================
const MAX_TRIES = 3;
const HOURLY_KEEP_DAYS = 70;

function analyseTick() { withLock(analyseWork); }

function convKey(id) {
  if (!id) return null;
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, id, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('').slice(0, 16);
}
function givenUp(v) { return typeof v === 'number' && v >= MAX_TRIES; }
function sameList(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }

function labelWithCache(recs, cache, deadline) {
  const keys = recs.map(function (r) { return convKey(r.id); });
  const todo = [];
  keys.forEach(function (k, i) { if (!(k && (typeof cache[k] === 'object' && cache[k] !== null || givenUp(cache[k])))) todo.push(i); });
  const res = todo.length ? labelConversations(todo.map(function (i) { return recs[i]; }), deadline) : [[], []];
  const labels = keys.map(function (k) { return k && cache[k] && typeof cache[k] === 'object' ? cache[k] : null; });
  todo.forEach(function (i, j) {
    const k = keys[i], lab = res[0][j];
    if (!lab && k && res[1][j]) cache[k] = (typeof cache[k] === 'number' ? cache[k] : 0) + 1;
    labels[i] = lab;
    if (lab && k) cache[k] = lab;
  });
  console.log('  ' + recs.length + ' conversations, ' + todo.length + ' new, ' + labels.filter(Boolean).length + ' labelled');
  return labels;
}
function dayComplete(recs, labels, cache) {
  return recs.length > 0 && recs.every(function (r, i) { return labels[i] || givenUp(cache[convKey(r.id)]); });
}
function hourlyCounts(y) {
  const st = y.stats || {}, t = y.totals || {};
  return { c: st.total_conversations, ca: st.total_conversations_app, cw: st.total_conversations_web, u: st.total_users,
    calls: (t.app_calls || 0) + (t.web_calls || 0), chats: (t.app_chats || 0) + (t.web_chats || 0),
    ac: t.app_calls, ah: t.app_chats, wc: t.web_calls, wh: t.web_chats };
}

function rangeDigests(store, deadline) {
  const dates = Object.keys(store.dates || {}).filter(function (d) { return store.dates[d].analysis; }).sort();
  if (!dates.length) return;
  const end = dates[dates.length - 1];
  store.range_digests = store.range_digests || {};
  const rd = store.range_digests;
  [7, 30].forEach(function (days) {
    const window = dates.filter(function (d) { return d > addDays(end, -days); });
    ['all', 'app', 'web'].forEach(function (ch) {
      const key = days + '|' + ch;
      if ((rd[key] || {}).to === end || Date.now() > deadline) return;
      const stats = compactStats(window.map(function (d) { return store.dates[d].analysis; }), ch);
      stats.daily_headlines = {};
      window.forEach(function (d) { const h = ((store.dates[d].analysis.digest || {})[ch] || {}).headline; if (h) stats.daily_headlines[d] = h; });
      let dg = null;
      try { dg = writeDigest(stats, 'Conversations from ' + window[0] + ' to ' + end + ' (' + window.length + ' days), channel: ' + ch + '. Point out changes over the period where the daily headlines show them.'); }
      catch (e) { if (e instanceof OutOfQuota) return; throw e; }
      if (dg) { dg.from = window[0]; dg.to = end; rd[key] = dg; console.log('Range read-out ' + key); }
    });
  });
}

function analyseWork() {
  const t0 = Date.now(), deadline = deadlineFrom(t0) - 45000;   // leave room for read-outs + saving
  const fid = dataFileId();
  const store = driveRead(fid);
  store.dates = store.dates || {};
  const now = new Date(), today = ymdUTC(now), hour = pad2(now.getUTCHours());
  const models = LLM_MODELS();
  const enabled = llmEnabled();

  // 1. today's running totals for this hour
  console.log('Today ' + today + ':');
  const y = fetchYuktiDay(today, enabled);
  const recs = y._convs || []; delete y._convs;
  const hourly = store.hourly || {};
  (hourly[today] = hourly[today] || {})[hour] = hourlyCounts(y);
  const cutoff = addDays(today, -HOURLY_KEEP_DAYS);
  store.hourly = {}; Object.keys(hourly).forEach(function (d) { if (d >= cutoff) store.hourly[d] = hourly[d]; });

  let moreWork = false;
  if (!enabled) {
    console.log('LLM_API_KEY not set: hourly counts only, Conversation Analyser paused.');
  } else {
    // 2. today, live
    const live = store.live || {};
    const caches = store.label_cache || {};
    if (live.date && live.date !== today && live.cache) {
      const carry = caches[live.date] = caches[live.date] || {};
      if (sameList(carry._models || live.models, live.models)) { Object.keys(live.cache).forEach(function (k) { carry[k] = live.cache[k]; }); carry._models = live.models; }
    }
    const sameModels = sameList(live.models, models);
    const cache = (live.date === today && sameModels) ? (live.cache || {}) : {};
    const labels = labelWithCache(recs, cache, deadline);
    const block = rollup(recs, labels);
    block.model = modelName(); block.labels = labelsMeta();
    const old = live.date === today ? (live.analysis || {}) : {};
    const ageH = (live.date === today && live.digest_at) ? (now - new Date(live.digest_at)) / 3600000 : 99;
    const read = block.total - block.untagged;
    let digestAt;
    if (sameModels && old.digest && read < (old.digest_total || 0) * 1.15 && ageH < 3) {
      block.digest = old.digest; block.digest_total = old.digest_total; digestAt = live.digest_at;
    } else {
      try { block.digest = block.total ? dayDigests(block, recs, today + ' (so far)') : {}; }
      catch (e) { if (e instanceof OutOfQuota) block.digest = old.digest || {}; else throw e; }
      block.digest_total = read; digestAt = now.toISOString();
    }
    store.live = { date: today, updated_at: now.toISOString(), digest_at: digestAt,
      yukti: { stats: y.stats, totals: y.totals, avg_duration: y.avg_duration }, analysis: block, cache: cache, models: models };

    // 3. back-fill older days, newest first
    const relabel = cfg('RELABEL_OTHER_MODELS', 'false') === 'true';
    const first = [FIRST_DATE, addDays(today, -parseInt(cfg('BACKFILL_DAYS', '45'), 10))].sort()[1];
    const needsWork = function (snap) {
      const a = snap.analysis;
      if (!a) return true;
      if (a.total && !a.digest) return true;
      return relabel && models.indexOf(a.model) < 0;
    };
    const pending = Object.keys(store.dates).filter(function (d) { return d >= first && d < today && needsWork(store.dates[d]); }).sort().reverse();
    const done = {};
    for (let i = 0; i < pending.length; i++) {
      const d = pending[i];
      if (Date.now() > deadline) { moreWork = true; break; }
      if (LLM.allExhausted()) break;
      console.log('Back-fill ' + d + ':');
      const yd = fetchYuktiDay(d, true);
      const drecs = yd._convs || [];
      const dcache = caches[d] = caches[d] || {};
      if (!sameList(dcache._models, models)) { Object.keys(dcache).forEach(function (k) { delete dcache[k]; }); dcache._models = models; }
      const dlabels = labelWithCache(drecs, dcache, deadline);
      if (dayComplete(drecs, dlabels, dcache)) {
        done[d] = finishDay(drecs, dlabels, d);
        if (done[d].digest && Object.keys(done[d].digest).length || !done[d].total) { delete caches[d]; console.log('  ' + d + ' done'); }
        else console.log('  ' + d + ' labelled, read-out next run');
      } else { moreWork = Date.now() > deadline && !LLM.allExhausted(); break; }
    }
    store.label_cache = {}; Object.keys(caches).forEach(function (d) { if (d >= first) store.label_cache[d] = caches[d]; });
    Object.keys(done).forEach(function (d) { if (store.dates[d]) store.dates[d].analysis = done[d]; });
    const left = pending.filter(function (d) { return !done[d]; });
    console.log('Days still to analyse: ' + (left.join(', ') || 'none'));
    moreWork = moreWork && left.length > 0;
    rangeDigests(store, deadlineFrom(t0) - 20000);
  }

  // 4. save
  store.pulse_updated_at = now.toISOString();
  driveWrite(fid, store);
  console.log('Saved. ' + LLM.calls + ' model calls, ' + LLM.tokensIn + ' input + ' + LLM.tokensOut + ' output tokens in ' + Math.round((Date.now() - t0) / 1000) + 's');
  chainNext(moreWork);
}

/** Older days still waiting: run again in a minute instead of waiting 2 hours. */
function chainNext(more) {
  const props = PropertiesService.getScriptProperties();
  const oldId = props.getProperty('CHAIN_TRIGGER_ID');
  if (oldId) ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getUniqueId() === oldId) ScriptApp.deleteTrigger(t); });
  props.deleteProperty('CHAIN_TRIGGER_ID');
  if (more) {
    const t = ScriptApp.newTrigger('analyseTick').timeBased().after(60 * 1000).create();
    props.setProperty('CHAIN_TRIGGER_ID', t.getUniqueId());
    console.log('Older days still waiting: next run in 1 minute.');
  }
}

// =========================== NOTIFICATION UTM CHANGE ===========================
/**
 * Run once after pasting this version (select it in the toolbar, press Run).
 * From 18 Dec 2026 the notification links have no utm_medium, so the old rule missed them.
 * This re-pulls ONLY the Notification entry points (app + web) for 18 Dec up to yesterday.
 * Every other number, and every day before 18 Dec, stays exactly as it was.
 * If the log ends with "Time up", press Run again: it carries on where it stopped.
 */
function fixNotificationData() { withLock(fixNotificationWork); }

function fixNotificationWork() {
  const t0 = Date.now(), deadline = deadlineFrom(t0);
  const props = PropertiesService.getScriptProperties();
  const end = istYesterday();
  const fid = dataFileId(), store = driveRead(fid);
  store.dates = store.dates || {};
  let next = props.getProperty('NOTIF_REPULL_NEXT');
  if (!next || next < NOTIF_NEW_UTM_FROM) next = NOTIF_NEW_UTM_FROM;
  const ent = function (p, id) { return ((p || {})[id] || {}).entries; };
  while (next <= end) {
    if (Date.now() > deadline - 30000) { console.log('Time up at ' + next + '. Press Run again to continue.'); return; }
    const day = store.dates[next];
    if (day) {
      day.pinot = day.pinot || {}; day.pinot_errors = day.pinot_errors || {};
      const bN = ent(day.pinot, 'ep_N_id'), bW = ent(day.pinot, 'ep_WN_id');
      const r = runPinotForDate(next, NOTIF_QUERY_IDS);
      NOTIF_QUERY_IDS.forEach(function (id) {
        if (r.results[id] !== null && r.results[id] !== undefined) { day.pinot[id] = r.results[id]; delete day.pinot_errors[id]; }
        else day.pinot_errors[id] = r.errors[id];   // keep the old number rather than blank it
      });
      day.notif_repulled_at = new Date().toISOString();
      driveWrite(fid, store);
      console.log(next + '  app notification entries ' + bN + ' -> ' + ent(day.pinot, 'ep_N_id') +
        '   web notification entries ' + bW + ' -> ' + ent(day.pinot, 'ep_WN_id'));
    }
    next = addDays(next, 1);
    props.setProperty('NOTIF_REPULL_NEXT', next);
  }
  props.deleteProperty('NOTIF_REPULL_NEXT');
  console.log('Done: notification entry points corrected from ' + NOTIF_NEW_UTM_FROM + ' to ' + end + '.');
}
