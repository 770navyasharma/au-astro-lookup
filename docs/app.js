// =============================================================================
// AI Astro Lookup Dashboard — v2.4 (tabbed)
// Range / Day / Month views · tabs · KPI tiles · 10-stage ranking ·
// Day-wise multi-select · Split · Full funnels · Pulse · Conversation Analyser · Light/Dark theme
// =============================================================================

const ENTRY_POINTS = {
  M:   { title: "Menu Bar",             channel: "app", note: "utm_medium=menu_screen_item" },
  B:   { title: "Bottom Nav",           channel: "app", note: "utm_medium=bottom_bar" },
  N:   { title: "Notification (Push)",  channel: "app", note: "utm_source like %notification% + campaign ai-astro-talk (before 18 Dec 2026 also utm_medium=au_app)" },
  Bn:  { title: "Banner (Story+Listing)", channel: "app", note: "flag_key LIKE top_banner_listing V1_7 — ⚠️ over-counts", warn: true },
  WBn: { title: "Banner (Web)",         channel: "web", note: "utmCampaign=au_ai_astro_talk · utmMedium=ai_astro_top_banner · utmSource=au_mweb" },
  WN:  { title: "Notification (Web)",   channel: "web", note: "utm_source like %notification% · utm_campaign=au-ai-astro-talk (before 18 Dec 2026: push_notification + utm_medium=au_web)" },
};
const ENTRY_KEYS = {
  M: "menu_click", B: "bottom_nav_click", N: "notif_open", Bn: "banner_click",
  WBn: "banner_click_web", WN: "notif_land_web",
};

// Full funnel stages (per-EP card)
const ALL_STAGES = [
  { label: "Entry",              liKey: "s1_{entry}",         nliKey: "s1_{entry}" },
  { label: "Listing view",       liKey: "s2_listing_view",    nliKey: "s2_listing_view" },
  { label: "Call click",         liKey: "s3_call_click",      nliKey: "s3_call_click" },
  { label: "Chat click",         liKey: "s3_chat_click",      nliKey: "s3_chat_click" },
  { label: "Login screen view",  liKey: null,                 nliKey: "s4_login_screen_view" },
  { label: "Login success (OTP)",liKey: null,                 nliKey: "s5_login_success" },
  { label: "Call connected",     liKey: "s4_call_connected",  nliKey: "s6_call_connected" },
  { label: "Chat connected",     liKey: "s4_chat_connected",  nliKey: "s6_chat_connected" },
  { label: "Call completed",     liKey: "s5_call_completed",  nliKey: "s7_call_completed" },
  { label: "Chat completed",     liKey: "s5_chat_completed",  nliKey: "s7_chat_completed" },
];

// For ranking — full set of stages (collapsed labels + combined/split)
const RANK_STAGES = [
  { label: "Entry",           keys: { li: "s1_{entry}",         nli: "s1_{entry}" } },
  { label: "Listing",         keys: { li: "s2_listing_view",    nli: "s2_listing_view" } },
  { label: "Call click",      keys: { li: "s3_call_click",      nli: "s3_call_click" } },
  { label: "Chat click",      keys: { li: "s3_chat_click",      nli: "s3_chat_click" } },
  { label: "Login screen",    keys: { li: null,                 nli: "s4_login_screen_view" } },
  { label: "Login OTP",       keys: { li: null,                 nli: "s5_login_success" } },
  { label: "Call connected",  keys: { li: "s4_call_connected",  nli: "s6_call_connected" } },
  { label: "Chat connected",  keys: { li: "s4_chat_connected",  nli: "s6_chat_connected" } },
  { label: "Call completed",  keys: { li: "s5_call_completed",  nli: "s7_call_completed" } },
  { label: "Chat completed",  keys: { li: "s5_chat_completed",  nli: "s7_chat_completed" } },
];

// For day-wise trends — combined + split options
const DAILY_STAGES = [
  { label: "Entry",           kind: "single", li: "s1_{entry}",         nli: "s1_{entry}" },
  { label: "Listing",         kind: "single", li: "s2_listing_view",    nli: "s2_listing_view" },
  { label: "Call click",      kind: "single", li: "s3_call_click",      nli: "s3_call_click" },
  { label: "Chat click",      kind: "single", li: "s3_chat_click",      nli: "s3_chat_click" },
  { label: "Click (combined)",kind: "combo",  li: ["s3_call_click","s3_chat_click"], nli: ["s3_call_click","s3_chat_click"] },
  { label: "Login screen",    kind: "single", li: null,                 nli: "s4_login_screen_view" },
  { label: "Login OTP",       kind: "single", li: null,                 nli: "s5_login_success" },
  { label: "Call connected",  kind: "single", li: "s4_call_connected",  nli: "s6_call_connected" },
  { label: "Chat connected",  kind: "single", li: "s4_chat_connected",  nli: "s6_chat_connected" },
  { label: "Connected (combined)", kind: "combo", li: ["s4_call_connected","s4_chat_connected"], nli: ["s6_call_connected","s6_chat_connected"] },
  { label: "Call completed",  kind: "single", li: "s5_call_completed",  nli: "s7_call_completed" },
  { label: "Chat completed",  kind: "single", li: "s5_chat_completed",  nli: "s7_chat_completed" },
  { label: "Completed (combined)", kind: "combo", li: ["s5_call_completed","s5_chat_completed"], nli: ["s7_call_completed","s7_chat_completed"] },
];

const STAGE_PALETTE = ["#C8102E","#0F7B6C","#B45309","#6B4EFF","#64748B","#A555CC","#E6963B","#2F8DEE","#D63384","#20C997"];

// =============================================================================
// STATE
// =============================================================================
const state = {
  index: null,
  cache: new Map(),
  view: "range",
  channel: "all",
  tab: "deck",   // the presentation is the landing view
  selectedEps: new Set(["M", "B", "N", "Bn", "WBn", "WN"]),
  selectedAstros: null,   // null = all (lazy init on first render)
  dailyStages: new Set(["Entry"]),
  rankStages: new Set(RANK_STAGES.map(s => s.label)),
  stageFilters: {},
  charts: {},
  lastAgg: null,
  lastDates: [],
  lastSnaps: [],
};

// =============================================================================
// THEME
// =============================================================================
function currentTheme() { return document.documentElement.getAttribute("data-theme") || "light"; }
function setTheme(t) {
  document.documentElement.setAttribute("data-theme", t);
  try { localStorage.setItem("au_theme", t); } catch {}
  applyChartTheme();
  const icon = document.querySelector("#theme-toggle .theme-icon");
  if (icon) icon.textContent = t === "light" ? "🌙" : "☀️";
  if (state.lastSnaps && state.lastSnaps.length) rerenderAll();
}
function toggleTheme() { setTheme(currentTheme() === "light" ? "dark" : "light"); }

// =============================================================================
// LOGIN — Google sign-in. Google checks the account; the data file in Drive is
// shared only with allowed emails, so a wrong account simply gets no data.
// Nothing secret lives in this file.
// =============================================================================
const CFG = window.ASTRO_CONFIG || {};
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly";
// DATA_API_URL set: plain "Sign in with Google" (name + email only, no Drive permission screen).
// The page sends Google's sign-in token to our private Google Apps Script, which checks the
// email against who astro-data.json is shared with in Drive and returns the numbers straight
// from Google. GitHub only serves this page's code; no data ever passes through it.
const API_MODE = !!CFG.DATA_API_URL;
function jwtPayload(t) {
  try { const b = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"); return JSON.parse(decodeURIComponent(escape(atob(b)))); } catch { return {}; }
}
async function apiFetch(file) {
  const r = await fetch(CFG.DATA_API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ token: accessToken, file }), cache: "no-store", redirect: "follow" });
  if (!r.ok) throw new Error(`Could not reach the data service (${r.status}).`);
  return r.json();
}
let gisReady = false;
function initGis() {
  if (gisReady) return true;
  if (!window.google || !google.accounts || !google.accounts.id) return false;
  google.accounts.id.initialize({
    client_id: CFG.GOOGLE_CLIENT_ID, auto_select: true, cancel_on_tap_outside: false, use_fedcm_for_prompt: true,
    callback: async (resp) => {
      if (!resp || !resp.credential) { showGate("Sign-in cancelled or failed."); return; }
      const p = jwtPayload(resp.credential);
      accessToken = resp.credential;
      tokenExp = (Number(p.exp) || 0) * 1000 - 120e3;   // 2 min early
      userEmail = p.email || null;
      saveSession();
      await startWithToken(false);
    },
  });
  const box = document.getElementById("gate-gis");
  if (box) google.accounts.id.renderButton(box, { theme: "filled_black", size: "large", shape: "pill", text: "signin_with", width: 280 });
  gisReady = true;
  return true;
}
function whenGis(fn) {
  if (initGis()) { fn(); return; }
  let n = 0; const t = setInterval(() => { if (initGis() || ++n > 100) { clearInterval(t); if (gisReady) fn(); } }, 100);
}
let accessToken = null;
let tokenClient = null;

function showGate(msg) {
  document.getElementById("gate").classList.remove("hidden");
  document.getElementById("app").classList.add("hidden");
  document.getElementById("gate-err").textContent = msg || "";
}
function showApp(email) {
  document.getElementById("gate").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");
  const chip = document.getElementById("user-chip");
  if (chip) chip.textContent = email ? `Signed in as ${email}` : "";
}
// Staying signed in. Google gives a browser-only page an access token that lasts 1 hour and no
// refresh token (that needs a server). So: the token is kept in this browser until it expires
// (reloads and new tabs skip sign-in), and the account email is remembered for 30 days so that,
// after the hour, one click on "Continue as ..." gets a new token without picking an account.
// Sign out clears both and revokes the token.
const SESSION_KEY = "astro_session_v1", HINT_KEY = "astro_hint_v1";
const HINT_DAYS = 30;
let tokenExp = 0, userEmail = null;
function saveSession() {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify({ t: accessToken, exp: tokenExp, email: userEmail })); } catch {}
  if (userEmail) try { localStorage.setItem(HINT_KEY, JSON.stringify({ email: userEmail, until: Date.now() + HINT_DAYS * 864e5 })); } catch {}
}
function clearSession(all) {
  try { localStorage.removeItem(SESSION_KEY); if (all) localStorage.removeItem(HINT_KEY); } catch {}
}
function savedHint() {
  try { const h = JSON.parse(localStorage.getItem(HINT_KEY) || "null"); if (h && h.until > Date.now()) return h.email; } catch {}
  return null;
}
function tokenValid() { return accessToken && Date.now() < tokenExp; }
function updateGateButton() {
  const btn = document.getElementById("gate-google"), hint = savedHint();
  if (API_MODE) {
    if (btn) btn.classList.add("hidden");
    const gis = document.getElementById("gate-gis"); if (gis) gis.classList.remove("hidden");
  }
  if (btn) btn.textContent = hint ? `Continue as ${hint}` : "Sign in with Google";
  const sub = document.querySelector(".gate-sub");
  if (sub) sub.textContent = hint ? "Your Google session ended after an hour. One click to continue." : "Sign in to continue";
}
async function startWithToken(fromSaved) {
  try {
    state.store = await loadStore();
  } catch (e) {
    accessToken = null; clearSession(false);
    if (fromSaved) { updateGateButton(); showGate(""); } else showGate(e.message);
    return;
  }
  showApp(userEmail);
  scheduleExpiry();
  if (state.booted) { state.index = await loadIndex(); await refresh(); return; }   // signed back in on the same page: keep the filters
  state.booted = true;
  await bootstrap();
}
let expiryTimer = null;
function scheduleExpiry() {
  clearTimeout(expiryTimer);
  // When the hour is up, ask for one click instead of failing quietly on the next refresh.
  expiryTimer = setTimeout(() => {
    accessToken = null; clearSession(false); updateGateButton(); showGate("");
    if (API_MODE) whenGis(() => google.accounts.id.prompt());   // usually signs straight back in
  }, Math.max(0, tokenExp - Date.now()));
}
function initGoogle() {
  if (!window.google || !google.accounts || !google.accounts.oauth2) return false;
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CFG.GOOGLE_CLIENT_ID,
    scope: DRIVE_SCOPE + " email",
    callback: async (resp) => {
      if (resp.error || !resp.access_token) { showGate("Sign-in cancelled or failed."); return; }
      accessToken = resp.access_token;
      tokenExp = Date.now() + (Number(resp.expires_in) || 3600) * 1000 - 120e3;   // 2 min early
      userEmail = null;
      try {
        const r = await fetch("https://www.googleapis.com/oauth2/v3/userinfo",
          { headers: { Authorization: `Bearer ${accessToken}` } });
        if (r.ok) userEmail = (await r.json()).email;
      } catch {}
      saveSession();
      await startWithToken(false);
    },
  });
  return true;
}
function resumeSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    if (s && s.t && s.exp > Date.now() + 60e3) {
      accessToken = s.t; tokenExp = s.exp; userEmail = s.email || null;
      const sub = document.querySelector(".gate-sub"); if (sub) sub.textContent = "Signing you back in…";
      startWithToken(true);
      return true;
    }
  } catch {}
  clearSession(false);
  return false;
}

window.addEventListener("DOMContentLoaded", () => {
  updateGateButton();
  const resumed = resumeSession();
  if (API_MODE) whenGis(() => { if (!resumed && savedHint()) google.accounts.id.prompt(); });
  const btn = document.getElementById("gate-google");
  if (btn) btn.addEventListener("click", () => {
    if (!tokenClient && !initGoogle()) { showGate("Google sign-in is still loading, try again."); return; }
    const hint = savedHint();
    tokenClient.requestAccessToken(hint ? { prompt: "", login_hint: hint } : { prompt: "" });
  });
  const logout = document.getElementById("logout-btn");
  if (logout) logout.addEventListener("click", () => {
    if (API_MODE) { if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect(); }
    else if (accessToken && window.google) google.accounts.oauth2.revoke(accessToken, () => {});
    accessToken = null; tokenExp = 0; userEmail = null; clearTimeout(expiryTimer);
    clearSession(true); state.store = null; state.cache.clear();
    updateGateButton();
    showGate("Signed out.");
  });
  const themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) themeBtn.addEventListener("click", toggleTheme);
  const icon = themeBtn ? themeBtn.querySelector(".theme-icon") : null;
  if (icon) icon.textContent = currentTheme() === "light" ? "🌙" : "☀️";
}, { once: true });

// =============================================================================
// DATA
// =============================================================================
async function loadStore() {
  if (API_MODE) {
    const d = await apiFetch("data");
    if (d.status === 403) throw new Error(`This Google account${d.email ? ` (${d.email})` : ""} does not have access to the dashboard data. Ask the owner to share astro-data.json with it.`);
    if (d.status === 401) throw new Error("Your sign-in expired. Sign in again.");
    if (d.status !== 200) throw new Error(d.error || "Could not load the data.");
    return JSON.parse(d.body);
  }
  const r = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(CFG.DRIVE_DATA_FILE_ID)}?alt=media&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" });
  if (r.status === 403 || r.status === 404)
    throw new Error("This Google account does not have access to the dashboard data.");
  if (!r.ok) throw new Error(`Could not load data from Google Drive (${r.status}).`);
  return r.json();
}
async function loadIndex() {
  const dates = Object.keys((state.store && state.store.dates) || {}).sort();
  return { available_dates: dates, latest: dates[dates.length - 1] || null };
}
async function loadDate(date) {
  const d = state.store && state.store.dates && state.store.dates[date];
  if (!d) throw new Error(`No data for ${date}`);
  return d;
}
function fmtYMD(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function parseYMD(s) { const [y,m,d]=s.split("-").map(Number); return new Date(y,m-1,d); }
function datesInRange(from, to) {
  const out=[], end=parseYMD(to); let d=parseYMD(from);
  while (d<=end) { out.push(fmtYMD(d)); d.setDate(d.getDate()+1); }
  return out;
}
async function loadRange(from, to) {
  const avail = new Set(state.index.available_dates);
  const dates = datesInRange(from, to).filter(d => avail.has(d));
  const snaps = await Promise.all(dates.map(loadDate));
  return { dates, snaps };
}

// =============================================================================
// AGGREGATION
// =============================================================================
function emptyAgg() {
  return {
    astrologers: {}, dur: { web: [], app: [], overall: [] }, pinot: {},
    totals: { app_calls: 0, app_chats: 0, web_calls: 0, web_chats: 0 },
    installs: 0, install_users: 0,
    // Range-level aggregates from Yukti stats block (API-filtered)
    stats_sum: {
      total_conversations: 0, total_conversations_app: 0, total_conversations_web: 0,
      total_users: 0,        total_users_app: 0,        total_users_web: 0,
      repeat_consultations: 0, repeat_consultations_app: 0, repeat_consultations_web: 0,
    },
    // Raw duration accumulators for weighted avg
    dur_totals: { web_sec: 0, web_count: 0, app_sec: 0, app_count: 0 },
    raw_total: 0,
  };
}
function aggregateSnaps(snaps) {
  const agg = emptyAgg();
  for (const s of snaps) {
    if (s.yukti) {
      const y = s.yukti;
      // Astrologer × platform aggregation (from recent[] pagination)
      for (const a of (y.astrologers || [])) {
        const key = `${a.name}||${a.platform}`;
        if (!agg.astrologers[key]) agg.astrologers[key] = {
          name: a.name, platform: a.platform, calls: 0, chats: 0,
          call_duration_total: 0, call_count_with_duration: 0,
        };
        agg.astrologers[key].calls += a.calls || 0;
        agg.astrologers[key].chats += a.chats || 0;
        agg.astrologers[key].call_duration_total += a.call_duration_total || 0;
        agg.astrologers[key].call_count_with_duration += a.call_count_with_duration || 0;
      }
      if (y.totals) {
        agg.totals.app_calls += y.totals.app_calls || 0;
        agg.totals.app_chats += y.totals.app_chats || 0;
        agg.totals.web_calls += y.totals.web_calls || 0;
        agg.totals.web_chats += y.totals.web_chats || 0;
      }
      // Duration raw totals (preferred — accurate weighted mean)
      if (y.avg_duration) {
        agg.dur_totals.web_sec   += y.avg_duration.web_call_duration_total || 0;
        agg.dur_totals.web_count += y.avg_duration.web_call_duration_count || 0;
        agg.dur_totals.app_sec   += y.avg_duration.app_call_duration_total || 0;
        agg.dur_totals.app_count += y.avg_duration.app_call_duration_count || 0;
      }
      // Stats block: per-day aggregate using sum/sum formula for repeat %
      const st = y.stats || {};
      const t_overall = Number(st.total_conversations || 0);
      const r_overall = Number(st.repeat_consultations || 0);
      const u_overall = Number(st.total_users || 0);

      // Prefer API-provided platform splits (v2.11+). If missing (older snapshots),
      // derive proportionally from recent[] pagination counts so no data is lost.
      let t_app = st.total_conversations_app;
      let t_web = st.total_conversations_web;
      let r_app = st.repeat_consultations_app;
      let r_web = st.repeat_consultations_web;
      let u_app = st.total_users_app;
      let u_web = st.total_users_web;

      const paginated_app = (y.totals?.app_calls || 0) + (y.totals?.app_chats || 0);
      const paginated_web = (y.totals?.web_calls || 0) + (y.totals?.web_chats || 0);
      const paginated_tot = paginated_app + paginated_web;
      const app_share = paginated_tot > 0 ? paginated_app / paginated_tot : 0;
      const web_share = paginated_tot > 0 ? paginated_web / paginated_tot : 0;

      if (t_app == null) t_app = Math.round(t_overall * app_share);
      if (t_web == null) t_web = t_overall - t_app;
      if (r_app == null) r_app = Math.round(r_overall * app_share);
      if (r_web == null) r_web = r_overall - r_app;
      if (u_app == null) u_app = Math.round(u_overall * app_share);
      if (u_web == null) u_web = u_overall - u_app;

      agg.stats_sum.total_conversations      += t_overall;
      agg.stats_sum.total_conversations_app  += Number(t_app) || 0;
      agg.stats_sum.total_conversations_web  += Number(t_web) || 0;
      agg.stats_sum.total_users              += u_overall;
      agg.stats_sum.total_users_app          += Number(u_app) || 0;
      agg.stats_sum.total_users_web          += Number(u_web) || 0;
      agg.stats_sum.repeat_consultations     += r_overall;
      agg.stats_sum.repeat_consultations_app += Number(r_app) || 0;
      agg.stats_sum.repeat_consultations_web += Number(r_web) || 0;
      agg.raw_total += Number(y.raw_count || 0);
    }
    if (s.pinot) {
      for (const [k, v] of Object.entries(s.pinot)) {
        if (!v || typeof v !== "object" || Array.isArray(v)) continue;
        if (!agg.pinot[k]) agg.pinot[k] = {};
        for (const [m, val] of Object.entries(v)) agg.pinot[k][m] = (agg.pinot[k][m]||0) + (Number(val)||0);
      }
      if (s.pinot.installs) {
        agg.installs      += Number(s.pinot.installs.installs || 0);
        agg.install_users += Number(s.pinot.installs.install_users || 0);
      }
    }
  }
  // Durations — true weighted mean from raw totals
  const dt = agg.dur_totals;
  agg.duration = {
    web:     dt.web_count > 0 ? Math.round(dt.web_sec / dt.web_count * 10) / 10 : 0,
    app:     dt.app_count > 0 ? Math.round(dt.app_sec / dt.app_count * 10) / 10 : 0,
    overall: (dt.web_count + dt.app_count) > 0
      ? Math.round((dt.web_sec + dt.app_sec) / (dt.web_count + dt.app_count) * 10) / 10
      : 0,
  };
  // Repeat rate across range: sum(repeat_consultations) / sum(total_conversations) × 100
  const ss = agg.stats_sum;
  const pct = (num, den) => den > 0 ? Math.round(num / den * 1000) / 10 : 0;
  agg.repeat_rate = {
    overall: pct(ss.repeat_consultations,     ss.total_conversations),
    app:     pct(ss.repeat_consultations_app, ss.total_conversations_app),
    web:     pct(ss.repeat_consultations_web, ss.total_conversations_web),
  };
  agg.astrologers = Object.values(agg.astrologers).sort((a,b) => a.name.localeCompare(b.name) || a.platform.localeCompare(b.platform));
  return agg;
}

// =============================================================================
// FORMATTING
// =============================================================================
function fmt(n) { if (n==null||isNaN(n)) return "—"; return Number(n).toLocaleString("en-IN"); }
function fmtDuration(sec) {
  if (!sec || sec===0) return "—";
  const t=Math.round(sec), m=Math.floor(t/60), s=t%60;
  return m===0 ? `${s}<small>s</small>` : `${m}<small>m ${s}s</small>`;
}
function fmtPct(n) { if (n==null||isNaN(n)) return "—"; return `${Number(n).toFixed(1)}%`; }
function escapeHtml(s) { return String(s??"").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || "#999"; }
// Chart look follows the light/dark theme (text colour, font). Visual only.
function applyChartTheme() {
  if (!window.Chart) return;
  Chart.defaults.color = cssVar("--muted");
  Chart.defaults.font.family = "Inter";
  Chart.defaults.elements.point.borderWidth = 2;
  Chart.defaults.elements.point.hoverBorderWidth = 3;
}
applyChartTheme();
// Soft left-to-right fade for horizontal bars (hex colour in, gradient out).
function barGrad(color) {
  return c => {
    const a = c.chart.chartArea;
    if (!a) return color;
    const g = c.chart.ctx.createLinearGradient(a.left, 0, a.right, 0);
    g.addColorStop(0, color + "8C"); g.addColorStop(1, color);
    return g;
  };
}
function tooltipCfg() {
  return {
    backgroundColor: "rgba(26,24,21,0.92)", titleColor: "#F4EBE0", bodyColor: "#F4EBE0",
    cornerRadius: 10, boxPadding: 4, usePointStyle: true, caretSize: 6,
    titleFont: { family: "Inter", size: 13, weight: "600" },
    bodyFont: { family: "JetBrains Mono", size: 12 },
    padding: 12, borderColor: "rgba(244,235,224,0.15)", borderWidth: 1,
  };
}
function destroyChart(key) { if (state.charts[key]) { state.charts[key].destroy(); delete state.charts[key]; } }

// =============================================================================
// EP HELPERS
// =============================================================================
function epsForChannel() {
  return Object.keys(ENTRY_POINTS).filter(ep => {
    if (state.channel === "all") return true;
    return ENTRY_POINTS[ep].channel === state.channel;
  });
}
function sumKeys(block, keys, entryKey) {
  if (!block || !keys) return 0;
  if (!Array.isArray(keys)) keys = [keys];
  let n = 0;
  for (const k of keys) { if (!k) continue; const col = k.replace("{entry}", entryKey); n += Number(block[col]||0); }
  return n;
}

// =============================================================================
// KPI TILES
// =============================================================================
function renderKPIs(agg, dates) {
  const n = dates.length || 1;
  const ch = state.channel;
  const ss = agg.stats_sum;

  const calls = ch==="app" ? agg.totals.app_calls : ch==="web" ? agg.totals.web_calls : agg.totals.app_calls + agg.totals.web_calls;
  const chats = ch==="app" ? agg.totals.app_chats : ch==="web" ? agg.totals.web_chats : agg.totals.app_chats + agg.totals.web_chats;
  const dur   = ch==="app" ? agg.duration.app : ch==="web" ? agg.duration.web : agg.duration.overall;

  // Platform-filtered Total Conversations
  const totalConvs = ch==="app" ? ss.total_conversations_app
                   : ch==="web" ? ss.total_conversations_web
                   : ss.total_conversations || (calls + chats);
  // Platform-filtered Total Users
  const totalUsers = ch==="app" ? ss.total_users_app
                   : ch==="web" ? ss.total_users_web
                   : ss.total_users || 0;
  // Platform-filtered Repeat Rate
  const repeat     = ch==="app" ? agg.repeat_rate.app
                   : ch==="web" ? agg.repeat_rate.web
                   : agg.repeat_rate.overall;
  const repeatConvs= ch==="app" ? ss.repeat_consultations_app
                   : ch==="web" ? ss.repeat_consultations_web
                   : ss.repeat_consultations;

  const installsNum = agg.installs || 0;

  // total_users is per-day unique — summing across a range double-counts
  // returning users, so show it as avg/day (honest for both single-day and range).
  const usersPerDay = Math.round(totalUsers / n);
  const tiles = [
    { label: "Total Conversations", value: fmt(totalConvs),  sub: `${fmt(usersPerDay)} unique users / day avg`, sub2: `${fmt(Math.round(totalConvs/n))} / day` },
    { label: "Total Calls",         value: fmt(calls),       sub: `${fmt(Math.round(calls/n))} / day` },
    { label: "Total Chats",         value: fmt(chats),       sub: `${fmt(Math.round(chats/n))} / day` },
    { label: "Avg Call Duration",   value: fmtDuration(dur), sub: `${n} day${n>1?"s":""}` },
    { label: "Repeat Rate",         value: fmtPct(repeat),   sub: `${fmt(repeatConvs)} / ${fmt(totalConvs)}` },
    { label: "App Installs",        value: fmt(installsNum), sub: `${fmt(Math.round(installsNum/n))} / day (overall)` },
  ];
  document.getElementById("kpi-grid").innerHTML = tiles.map(t =>
    `<div class="kpi-tile">
       <span class="kpi-label">${t.label}</span>
       <span class="kpi-value">${t.value}</span>
       <span class="kpi-sub">${t.sub}</span>
       ${t.sub2 ? `<span class="kpi-sub kpi-sub-2">${t.sub2}</span>` : ""}
     </div>`
  ).join("");
}

// =============================================================================
// ASTRO TABLE (+ multi-select filter by astrologer name)
// =============================================================================
function renderAstroFilter(allNames) {
  const el = document.getElementById("astro-filter");
  if (!el) return;
  // Lazy init: first render, select all
  if (state.selectedAstros === null) state.selectedAstros = new Set(allNames);
  // Drop names that no longer exist in the data (so the set stays clean across date ranges)
  const nameSet = new Set(allNames);
  for (const n of Array.from(state.selectedAstros)) if (!nameSet.has(n)) state.selectedAstros.delete(n);
  // Add any brand-new name as selected-by-default
  for (const n of allNames) if (!state.selectedAstros.has(n) && state.selectedAstros.size === nameSet.size - 1) {
    // only auto-add new names when the previous state was essentially "all selected"
    state.selectedAstros.add(n);
  }

  const allOn = state.selectedAstros.size === allNames.length;
  el.innerHTML = `
    <div class="astro-filter-row">
      <span class="astro-filter-label">Astrologers:</span>
      <button class="stage-chip ${allOn ? "on" : ""}" data-astro="__all__">All</button>
      ${allNames.map(n => `<button class="stage-chip ${state.selectedAstros.has(n) ? "on" : ""}" data-astro="${escapeHtml(n)}">${escapeHtml(n)}</button>`).join("")}
    </div>`;
  el.querySelectorAll(".stage-chip").forEach(b => b.addEventListener("click", () => {
    const n = b.dataset.astro;
    if (n === "__all__") {
      if (state.selectedAstros.size === allNames.length) state.selectedAstros = new Set();
      else state.selectedAstros = new Set(allNames);
    } else {
      if (state.selectedAstros.has(n)) state.selectedAstros.delete(n);
      else state.selectedAstros.add(n);
    }
    if (state.lastAgg) { renderAstroFilter(allNames); renderAstro(state.lastAgg); }
  }));
}

function renderAstro(agg) {
  const tbody = document.getElementById("astro-tbody");
  const tfoot = document.getElementById("astro-tfoot");

  // Unique astrologer names (across platforms) for the filter chips
  const allNames = Array.from(new Set(agg.astrologers.map(a => a.name))).sort((a,b)=>a.localeCompare(b));
  renderAstroFilter(allNames);

  const rows = agg.astrologers.filter(a => {
    if (state.channel==="app" && a.platform!=="app") return false;
    if (state.channel==="web" && a.platform!=="web") return false;
    if (state.selectedAstros && !state.selectedAstros.has(a.name)) return false;
    return true;
  });
  if (!rows.length) { tbody.innerHTML=`<tr><td colspan="5" class="empty-msg">No astrologers selected (or no data).</td></tr>`; tfoot.innerHTML=""; return; }

  tbody.innerHTML = rows.map(a => `<tr><td>${escapeHtml(a.name)}</td><td><span class="platform-badge ${a.platform}">${a.platform}</span></td><td class="num">${fmt(a.chats)}</td><td class="num">${fmt(a.calls)}</td><td class="num">${fmt((a.chats||0)+(a.calls||0))}</td></tr>`).join("");
  const T = rows.reduce((acc,a) => {
    acc[a.platform]=acc[a.platform]||{chats:0,calls:0};
    acc[a.platform].chats+=a.chats; acc[a.platform].calls+=a.calls;
    acc.all.chats+=a.chats; acc.all.calls+=a.calls;
    return acc;
  }, {all:{chats:0,calls:0}});
  const foot = [];
  if (T.app) foot.push(`<tr><td><strong>Total App</strong></td><td><span class="platform-badge app">app</span></td><td class="num">${fmt(T.app.chats)}</td><td class="num">${fmt(T.app.calls)}</td><td class="num">${fmt(T.app.chats+T.app.calls)}</td></tr>`);
  if (T.web) foot.push(`<tr><td><strong>Total Web</strong></td><td><span class="platform-badge web">web</span></td><td class="num">${fmt(T.web.chats)}</td><td class="num">${fmt(T.web.calls)}</td><td class="num">${fmt(T.web.chats+T.web.calls)}</td></tr>`);
  foot.push(`<tr><td><strong>Grand Total</strong></td><td>—</td><td class="num"><strong>${fmt(T.all.chats)}</strong></td><td class="num"><strong>${fmt(T.all.calls)}</strong></td><td class="num"><strong>${fmt(T.all.chats+T.all.calls)}</strong></td></tr>`);
  tfoot.innerHTML = foot.join("");
}

// =============================================================================
// DURATION
// =============================================================================
function renderDuration(agg) {
  document.getElementById("dur-web").innerHTML     = fmtDuration(agg.duration.web);
  document.getElementById("dur-app").innerHTML     = fmtDuration(agg.duration.app);
  document.getElementById("dur-overall").innerHTML = fmtDuration(agg.duration.overall);
  const dt = agg.dur_totals, all = dt.web_count + dt.app_count;
  const n = (id, c) => { const el = document.getElementById(id); if (el) el.textContent = `from ${fmt(c)} timed call${c === 1 ? "" : "s"}${all && id !== "dur-overall-n" ? ` · ${fmtPct(pctOf(c, all))} of all` : ""}`; };
  n("dur-web-n", dt.web_count); n("dur-app-n", dt.app_count); n("dur-overall-n", all);
}

// =============================================================================
// RANKING — all 10 stages toggle
// =============================================================================
function computeEpStageMatrix(agg) {
  const eps = epsForChannel();
  const rows = eps.map(ep => {
    const entryKey = ENTRY_KEYS[ep];
    const li  = agg.pinot[`ep_${ep}_li`]  || {};
    const nli = agg.pinot[`ep_${ep}_nli`] || {};
    const stages = {};
    for (const s of RANK_STAGES) {
      stages[s.label] = sumKeys(li, s.keys.li, entryKey) + sumKeys(nli, s.keys.nli, entryKey);
    }
    return { ep, title: ENTRY_POINTS[ep].title, channel: ENTRY_POINTS[ep].channel, stages };
  });
  rows.sort((a,b) => (b.stages.Entry||0) - (a.stages.Entry||0));
  return rows;
}
function renderRankStageChooser() {
  const c = document.getElementById("rank-stage-chooser");
  if (!c) return;
  c.innerHTML = RANK_STAGES.map(s =>
    `<button class="stage-chip ${state.rankStages.has(s.label) ? "on" : ""}" data-stage="${escapeHtml(s.label)}">${escapeHtml(s.label)}</button>`
  ).join("");
  c.querySelectorAll(".stage-chip").forEach(b => b.addEventListener("click", () => {
    const l = b.dataset.stage;
    if (state.rankStages.has(l)) state.rankStages.delete(l); else state.rankStages.add(l);
    renderRankStageChooser();
    if (state.lastAgg) renderRank(state.lastAgg);
  }));
}
function renderRank(agg) {
  const rows = computeEpStageMatrix(agg);
  const visibleStages = RANK_STAGES.filter(s => state.rankStages.has(s.label));
  const thead = document.getElementById("rank-thead-row");
  thead.innerHTML = `<th>Entry Point</th>${visibleStages.map(s=>`<th class="num">${escapeHtml(s.label)}</th>`).join("")}<th class="num">E2E %</th>`;
  const tbody = document.getElementById("rank-tbody");
  tbody.innerHTML = rows.map(r => {
    const e2eDenom = r.stages.Entry || 0;
    const completed = (r.stages["Call completed"]||0) + (r.stages["Chat completed"]||0);
    const e2e = e2eDenom > 0 ? (completed/e2eDenom*100).toFixed(1) : "0.0";
    return `<tr><td>${escapeHtml(r.title)} <span class="ch-dot ${r.channel}">${r.channel}</span></td>${visibleStages.map(s=>`<td class="num">${fmt(r.stages[s.label]||0)}</td>`).join("")}<td class="num"><strong>${e2e}%</strong></td></tr>`;
  }).join("") || `<tr><td colspan="${visibleStages.length+2}" class="empty-msg">No data for this channel.</td></tr>`;

  destroyChart("rank");
  const canvas = document.getElementById("chart-rank");
  if (!canvas || rows.length===0 || visibleStages.length===0) return;
  const labels = rows.map(r => r.title);
  const datasets = visibleStages.map((s, i) => ({
    label: s.label, data: rows.map(r => r.stages[s.label]||0),
    backgroundColor: STAGE_PALETTE[i % STAGE_PALETTE.length], borderRadius: 6,
  }));
  state.charts.rank = new Chart(canvas, {
    type: "bar", data: { labels, datasets },
    options: { responsive:true, maintainAspectRatio:false,
      plugins: { legend:{ position:"top", align:"end", labels:{ font:{family:"Inter",size:11}, usePointStyle:true, boxWidth:8, padding:10 } }, tooltip: tooltipCfg() },
      scales: {
        x: { ticks:{ font:{family:"Inter",size:11,weight:"500"}, color:cssVar("--ink"), autoSkip:false, maxRotation:20 }, grid:{display:false} },
        y: { beginAtZero:true, ticks:{ font:{family:"JetBrains Mono",size:11}, color:cssVar("--muted") }, grid:{color:cssVar("--grid")} },
      },
    },
  });
}

// =============================================================================
// SPLIT (Calls vs Chats) per EP
// =============================================================================
function renderSplit(agg) {
  const eps = epsForChannel();
  const callsBy = [], chatsBy = [];
  for (const ep of eps) {
    const entryKey = ENTRY_KEYS[ep];
    const li  = agg.pinot[`ep_${ep}_li`]  || {};
    const nli = agg.pinot[`ep_${ep}_nli`] || {};
    const calls = Number(li.s4_call_connected||0) + Number(nli.s6_call_connected||0);
    const chats = Number(li.s4_chat_connected||0) + Number(nli.s6_chat_connected||0);
    callsBy.push({ title: ENTRY_POINTS[ep].title, val: calls });
    chatsBy.push({ title: ENTRY_POINTS[ep].title, val: chats });
  }
  callsBy.sort((a,b) => b.val - a.val);
  chatsBy.sort((a,b) => b.val - a.val);
  drawHBar("chart-split-calls", callsBy, "#C8102E", "split-calls");
  drawHBar("chart-split-chats", chatsBy, "#0F7B6C", "split-chats");
}
function drawHBar(canvasId, items, color, key) {
  destroyChart(key);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  state.charts[key] = new Chart(canvas, {
    type: "bar",
    data: { labels: items.map(i=>i.title), datasets: [{ label: "Connected", data: items.map(i=>i.val), backgroundColor: barGrad(color), hoverBackgroundColor: color, borderRadius: 8, borderSkipped: false, maxBarThickness: 26 }] },
    options: { indexAxis:"y", responsive:true, maintainAspectRatio:false,
      plugins: { legend:{display:false}, tooltip: tooltipCfg() },
      scales: {
        x: { beginAtZero:true, grid:{color:cssVar("--grid")}, ticks:{font:{family:"JetBrains Mono",size:11}, color:cssVar("--muted")} },
        y: { grid:{display:false}, ticks:{font:{family:"Inter",size:12,weight:"500"}, color:cssVar("--ink")} },
      },
    },
  });
}

// =============================================================================
// DAY-WISE TRENDS — multi-select stages
// =============================================================================
function renderDailyChooser() {
  const c = document.getElementById("stage-chooser");
  if (!c) return;
  c.innerHTML = DAILY_STAGES.map(s =>
    `<button class="stage-chip ${state.dailyStages.has(s.label) ? "on" : ""} ${s.kind==="combo" ? "combo" : ""}" data-stage="${escapeHtml(s.label)}">${escapeHtml(s.label)}</button>`
  ).join("");
  c.querySelectorAll(".stage-chip").forEach(b => b.addEventListener("click", () => {
    const l = b.dataset.stage;
    if (state.dailyStages.has(l)) state.dailyStages.delete(l); else state.dailyStages.add(l);
    renderDailyChooser();
    renderDaily(state.lastDates, state.lastSnaps);
  }));
}
function renderDaily(dates, snaps) {
  const eps = epsForChannel();
  const selected = DAILY_STAGES.filter(s => state.dailyStages.has(s.label));
  const datasets = selected.map((s, i) => {
    const data = snaps.map(snap => {
      let total = 0;
      for (const ep of eps) {
        const entryKey = ENTRY_KEYS[ep];
        const li  = (snap.pinot && snap.pinot[`ep_${ep}_li`])  || {};
        const nli = (snap.pinot && snap.pinot[`ep_${ep}_nli`]) || {};
        total += sumKeys(li, s.li, entryKey) + sumKeys(nli, s.nli, entryKey);
      }
      return total;
    });
    return {
      label: s.label, data,
      borderColor: STAGE_PALETTE[i % STAGE_PALETTE.length],
      backgroundColor: STAGE_PALETTE[i % STAGE_PALETTE.length] + "22",
      tension: 0.35, borderWidth: 2, pointRadius: 3, pointHoverRadius: 6,
      borderDash: s.kind==="combo" ? [] : [],
    };
  });
  destroyChart("daily");
  const canvas = document.getElementById("chart-daily");
  if (!canvas) return;
  state.charts.daily = new Chart(canvas, {
    type: "line",
    data: { labels: dates, datasets },
    options: { responsive:true, maintainAspectRatio:false, interaction:{mode:"index",intersect:false},
      plugins: { legend:{ position:"top", align:"end", labels:{ font:{family:"Inter",size:11}, usePointStyle:true, boxWidth:8, padding:10 } }, tooltip: tooltipCfg() },
      scales: {
        x: { grid:{display:false}, ticks:{ font:{family:"JetBrains Mono",size:11}, color:cssVar("--muted"), maxRotation:35 } },
        y: { beginAtZero:true, grid:{color:cssVar("--grid")}, ticks:{ font:{family:"JetBrains Mono",size:11}, color:cssVar("--muted") } },
      },
    },
  });
}

// =============================================================================
// CONVERSATION ANALYSER (a free model labels each conversation every 2 hours; page builds the view live)
// =============================================================================
const TOPIC_COLOR = "#6B4EFF";
const AGE_ORDER = ["under_25", "25_34", "35_44", "45_59", "60_plus"];
const AGE_LABEL = { under_25: "Under 25", "25_34": "25-34", "35_44": "35-44", "45_59": "45-59", "60_plus": "60+" };
const LANG_LABEL = { hindi: "Hindi", hinglish: "Hinglish", english: "English", other: "Other" };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduceMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const pctOf = (n, d) => d ? 100 * n / d : 0;

function liveBlock() {
  const lv = state.store && state.store.live;
  if (!lv || !lv.analysis) return null;
  const latest = state.index && state.index.latest;
  return (!latest || lv.date > latest) ? lv : null;
}
// Analysis blocks for the selected range (+ today, live, when the range ends at the latest day)
function analyserBlocks(dates, snaps) {
  const out = snaps.map((s, i) => ({ date: dates[i], a: s.analysis || null, digest: s.analysis && s.analysis.digest }));
  const lv = liveBlock();
  const endsAtLatest = dates.length && state.index && dates[dates.length - 1] === state.index.latest;
  const wrap = document.getElementById("an-live-wrap");
  if (wrap) wrap.hidden = !(lv && endsAtLatest);
  if (lv && endsAtLatest && document.getElementById("an-live").checked)
    out.push({ date: lv.date, a: lv.analysis, digest: lv.analysis.digest, live: true });
  return out;
}
function aggregateAnalysis(blocks) {
  const ch = state.channel;
  const A = { labels: { topics: {}, issues: {} }, total: 0, real: 0, noContent: 0, untagged: 0, daysWith: 0, model: "",
    topic: {}, astro: {}, astroTotal: {}, chTopic: { app: {}, web: {} }, chReal: { app: 0, web: 0 },
    type: { call: { n: 0, sec: 0, durN: 0, turns: 0, chars: 0 }, chat: { n: 0, sec: 0, durN: 0, turns: 0, chars: 0 } },
    facet: {}, issueTopic: {}, pos: 0, neg: 0, withIssue: 0 };
  for (const b of blocks) {
    if (!b.a) continue;
    A.daysWith++;
    Object.assign(A.labels.topics, (b.a.labels || {}).topics || {});
    Object.assign(A.labels.issues, (b.a.labels || {}).issues || {});
    A.model = b.a.model || A.model;
    if (b.a.model) (A.models = A.models || new Set()).add(b.a.model);
    A.untagged += b.a.untagged || 0;
    for (const r of b.a.rows || []) {
      if (ch !== "all" && r.platform !== ch) continue;
      A.total += r.count;
      if (r.topic === "no_content") { A.noContent += r.count; continue; }
      A.real += r.count;
      const t = A.topic[r.topic] = A.topic[r.topic] || { n: 0, calls: 0, chats: 0, sec: 0, durN: 0, turns: 0, neg: 0, issue: 0 };
      t.n += r.count; t[r.type === "call" ? "calls" : "chats"] += r.count;
      if (r.type === "call") { t.sec += r.dur_total || 0; t.durN += r.dur_count || 0; }
      t.turns += r.turns || 0; t.neg += r.negative || 0; t.issue += r.with_issue || 0;
      A.pos += r.positive || 0; A.neg += r.negative || 0; A.withIssue += r.with_issue || 0;
      const ty = A.type[r.type === "call" ? "call" : "chat"];
      ty.n += r.count; ty.sec += r.dur_total || 0; ty.durN += r.dur_count || 0; ty.turns += r.turns || 0; ty.chars += r.user_chars || 0;
      A.astro[r.astrologer] = A.astro[r.astrologer] || {};
      A.astro[r.astrologer][r.topic] = (A.astro[r.astrologer][r.topic] || 0) + r.count;
      A.astroTotal[r.astrologer] = (A.astroTotal[r.astrologer] || 0) + r.count;
      if (A.chTopic[r.platform]) { A.chTopic[r.platform][r.topic] = (A.chTopic[r.platform][r.topic] || 0) + r.count; A.chReal[r.platform] += r.count; }
    }
    for (const f of b.a.facets || []) {
      if (ch !== "all" && f.platform !== ch) continue;
      if (f.topic === "no_content") continue;
      const k = `${f.kind}|${f.type}`;
      A.facet[f.kind] = A.facet[f.kind] || {};
      A.facet[f.kind][f.key] = (A.facet[f.kind][f.key] || 0) + f.count;
      A.facet[k] = A.facet[k] || {};
      A.facet[k][f.key] = (A.facet[k][f.key] || 0) + f.count;
      if (f.kind === "issue") {
        A.issueTopic[f.key] = A.issueTopic[f.key] || {};
        A.issueTopic[f.key][f.topic] = (A.issueTopic[f.key][f.topic] || 0) + f.count;
      }
    }
  }
  A.ranked = Object.entries(A.topic).sort((a, b) => b[1].n - a[1].n);
  A.issues = Object.entries(A.facet.issue || {}).sort((a, b) => b[1] - a[1]);
  A.tl = k => A.labels.topics[k] || k;
  A.il = k => A.labels.issues[k] || k;
  return A;
}

// ---------- status line ----------
function setStatus(kind, text, meta) {
  const dot = document.getElementById("an-dot"), t = document.getElementById("an-status-text");
  if (!dot || !t) return;
  dot.className = "an-dot " + kind;
  t.innerHTML = kind === "working" ? `${escapeHtml(text)}<span class="ellipsis"></span>` : escapeHtml(text);
  if (meta !== undefined) document.getElementById("an-status-meta").textContent = meta;
}
function fmtIST(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" }) + " IST";
}
function freshness() {
  const lv = state.store && state.store.live;
  const tabDot = document.getElementById("tab-dot");
  const fresh = lv && lv.updated_at && (Date.now() - new Date(lv.updated_at).getTime()) < 5 * 3600e3;
  if (tabDot) tabDot.className = "tab-dot" + (fresh ? " live" : "");
  return { lv, fresh };
}

// ---------- read-out ----------
function pickDigest(dates, blocks) {
  const ch = state.channel;
  const rd = (state.store && state.store.range_digests) || {};
  const withA = blocks.filter(b => b.a);
  if (withA.length === 1 && withA[0].digest && withA[0].digest[ch])
    return { d: withA[0].digest[ch], badge: withA[0].live ? "AI · today so far" : "AI · day read-out", sub: `${withA[0].date}${withA[0].live ? " (live)" : ""} · ${ch.toUpperCase()}` };
  const realDays = blocks.filter(b => !b.live).map(b => b.date);
  for (const n of [7, 30]) {
    const r = rd[`${n}|${ch}`];
    if (r && realDays.length && r.from === realDays[0] && r.to === realDays[realDays.length - 1])
      return { d: r, badge: `AI · ${n}-day read-out`, sub: `${r.from} → ${r.to} · ${ch.toUpperCase()}` };
  }
  return null;
}
function composeDigest(A) {
  // Plain read-out built from the numbers, for ranges without an AI-written one
  const top = A.ranked.slice(0, 3).map(([k, v]) => `${A.tl(k)} (${fmtPct(pctOf(v.n, A.real))})`);
  const callHeavy = A.ranked.filter(([, v]) => v.n >= 20).sort((a, b) => (b[1].calls / b[1].n) - (a[1].calls / a[1].n))[0];
  const longest = A.ranked.filter(([k, v]) => v.durN >= 10 && k !== "other").sort((a, b) => (b[1].sec / b[1].durN) - (a[1].sec / a[1].durN))[0];
  const call = A.type.call, chat = A.type.chat;
  const lang = Object.entries(A.facet.language || {}).sort((a, b) => b[1] - a[1]);
  const langTot = lang.reduce((s, [, v]) => s + v, 0);
  const worstTopic = A.ranked.filter(([k, v]) => v.n >= 20 && k !== "other").sort((a, b) => (b[1].issue / b[1].n) - (a[1].issue / a[1].n))[0];
  const g = A.facet.gender || {}, gKnown = (g.male || 0) + (g.female || 0), gAll = gKnown + (g.unknown || 0);
  const ag = A.facet.age_group || {}, aKnownList = AGE_ORDER.map(k => [k, ag[k] || 0]), aKnown = aKnownList.reduce((s, [, v]) => s + v, 0);
  const aTop = aKnownList.sort((a, b) => b[1] - a[1])[0];
  const sections = [
    { title: "What people ask", points: [
      `Top topics: ${top.join(", ")}.`,
      callHeavy ? `${A.tl(callHeavy[0])} leans most to calls (${fmtPct(pctOf(callHeavy[1].calls, callHeavy[1].n))} of its conversations).` : null,
    ].filter(Boolean) },
    { title: "How they talk", points: [
      call.n ? `Calls average ${fmtDurationText(call.durN ? call.sec / call.durN : 0)} with ${(call.turns / call.n).toFixed(1)} user turns.` : null,
      chat.n ? `Chats average ${(chat.turns / chat.n).toFixed(1)} user messages of about ${Math.round(chat.turns ? chat.chars / chat.turns : 0)} characters each.` : null,
      longest ? `Longest calls are about ${A.tl(longest[0])} (${fmtDurationText(longest[1].sec / longest[1].durN)}).` : null,
      lang.length ? `Language: ${lang.slice(0, 2).map(([k, v]) => `${LANG_LABEL[k] || k} ${fmtPct(pctOf(v, langTot))}`).join(", ")}.` : null,
    ].filter(Boolean) },
    { title: "What goes wrong", points: [
      A.issues.length ? `${fmtPct(pctOf(A.withIssue, A.real))} of conversations hit at least one issue. Most common: ${A.issues.slice(0, 3).map(([k, v]) => `${A.il(k)} (${fmtPct(pctOf(v, A.real))})`).join(", ")}.` : "No issues flagged.",
      worstTopic ? `${A.tl(worstTopic[0])} has the highest issue rate (${fmtPct(pctOf(worstTopic[1].issue, worstTopic[1].n))}).` : null,
      `${fmtPct(pctOf(A.neg, A.real))} of users seemed unhappy by the end.`,
    ].filter(Boolean) },
    { title: "Who is asking", points: [
      gKnown ? `Where it was clear (${fmtPct(pctOf(gKnown, gAll))} of chats), ${fmtPct(pctOf(g.female || 0, gKnown))} were women and ${fmtPct(pctOf(g.male || 0, gKnown))} men.` : "Gender was not clear in these chats.",
      aKnown && aTop ? `Among users who shared their age, the largest group is ${AGE_LABEL[aTop[0]]} (${fmtPct(pctOf(aTop[1], aKnown))}).` : null,
    ].filter(Boolean) },
  ];
  const headline = A.ranked.length ? `${A.tl(A.ranked[0][0])} leads at ${fmtPct(pctOf(A.ranked[0][1].n, A.real))} of ${fmt(A.real)} conversations${A.issues.length ? `, and the most common problem is ${A.il(A.issues[0][0]).toLowerCase()}` : ""}.` : "Not enough conversations to summarise.";
  return { headline, sections, actions: [] };
}
function fmtDurationText(sec) { if (!sec) return "—"; const t = Math.round(sec), m = Math.floor(t / 60), s = t % 60; return m ? `${m}m ${s}s` : `${s}s`; }

async function typeInto(el, text, run, cps) {
  if (reduceMotion() || state.anInstant) { el.textContent = text; return; }
  const caret = document.createElement("span"); caret.className = "caret";
  el.textContent = ""; el.after(caret);
  const step = Math.max(1, Math.round(text.length / 40));
  for (let i = 0; i < text.length; i += step) {
    if (run !== state.anRun) { caret.remove(); return; }
    el.textContent = text.slice(0, i + step);
    await sleep(1000 / (cps || 60) * step);
  }
  caret.remove();
}
const AN_ICON = {
  ask: '<path d="M4 5h16v11H9l-5 4z"/><path d="M9.5 9a2.5 2.5 0 1 1 3.3 2.4c-.5.2-.8.6-.8 1.1v.3"/><circle cx="12" cy="15.3" r=".6" fill="currentColor"/>',
  talk: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  wrong: '<path d="M12 3l10 18H2z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.5" r=".7" fill="currentColor"/>',
  who: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.6"/><path d="M15.6 14.3A5 5 0 0 1 21.5 19"/>',
  fix: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  day: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  spark: '<path d="M10 3l1.6 4.4L16 9l-4.4 1.6L10 15l-1.6-4.4L4 9l4.4-1.6z"/><path d="M18 13l.9 2.1L21 16l-2.1.9L18 19l-.9-2.1L15 16l2.1-.9z"/>',
};
const anIc = k => `<svg class="an-ic" viewBox="0 0 24 24" aria-hidden="true">${AN_ICON[k] || AN_ICON.spark}</svg>`;
const SEC_KIND = t => /who/i.test(t) ? "who" : /ask/i.test(t) ? "ask" : /talk/i.test(t) ? "talk" : /wrong|problem|issue/i.test(t) ? "wrong" : /fix|action/i.test(t) ? "fix" : "spark";

async function renderReadout(d, meta, dayList, run) {
  const body = document.getElementById("an-readout-body");
  const badge = document.getElementById("an-readout-badge");
  badge.textContent = meta.badge; badge.className = "an-badge" + (meta.numbers ? " numbers" : "");
  document.getElementById("an-readout-sub").textContent = meta.sub;
  const src = document.getElementById("an-readout-src");
  if (src) src.innerHTML = meta.numbers
    ? `<span><b>Written by</b>the dashboard itself, from the counts below (no AI)</span><span><b>Why</b>an AI-written read-out exists only for a single analysed day or the latest 7 or 30 analysed days</span>`
    : `<span><b>Written by</b>AI (${escapeHtml(d.model || state.anModel || "Gemini")})</span><span><b>From</b>the counts below + up to 25 random, anonymised Yukti summaries</span><span><b>Check</b>it can word things loosely: the charts below are the exact numbers</span>`;
  body.innerHTML = "";
  const hero = document.createElement("div"); hero.className = "an-hero";
  hero.innerHTML = `${anIc("spark")}<div><span class="an-hero-k">The one thing to know</span><p class="an-headline"></p></div>`;
  body.appendChild(hero);
  await typeInto(hero.querySelector(".an-headline"), d.headline || "", run, 90);
  const grid = document.createElement("div"); grid.className = "an-ro-grid"; body.appendChild(grid);
  const secs = (d.sections || []).concat(d.actions && d.actions.length ? [{ title: "Suggested fixes", points: d.actions, actions: true }] : []);
  for (const s of secs) {
    if (run !== state.anRun) return;
    const kind = s.actions ? "fix" : SEC_KIND(s.title);
    const card = document.createElement("div"); card.className = `an-ro-card k-${kind}` + (s.actions ? " an-actions" : "");
    card.innerHTML = `<div class="an-ro-h">${anIc(kind)}<h4>${escapeHtml(s.title)}</h4><span class="an-ro-n">${(s.points || []).length}</span></div><ul></ul>`;
    grid.appendChild(card);
    const ul = card.querySelector("ul");
    for (const p of s.points || []) {
      const li = document.createElement("li"); ul.appendChild(li);
      await typeInto(li, p, run, 160);
    }
  }
  if (dayList && dayList.length) {
    const card = document.createElement("div"); card.className = "an-ro-card k-day an-days";
    card.innerHTML = `<div class="an-ro-h">${anIc("day")}<h4>Day by day · AI headline of each analysed day</h4></div><ul>${dayList.map(([d, t]) => `<li><b>${escapeHtml(d)}</b>${escapeHtml(t)}</li>`).join("")}</ul>`;
    body.appendChild(card);
  }
}

// ---------- sections ----------
function anKpis(A) {
  const c = A.type.call, h = A.type.chat;
  const tiles = [
    { label: "Conversations analysed", tag: "AI", value: fmt(A.total), sub: `${fmt(A.real)} with a real question · ${fmt(A.noContent)} without`,
      tip: "Conversations on the analysed days that got labels. 'Without a real question' = the user said nothing, only greeted or tested." },
    { label: "Calls · Chats", tag: "Yukti", value: `${fmt(c.n)}<small>· ${fmt(h.n)}</small>`, sub: `${fmtPct(pctOf(c.n, c.n + h.n))} of real-question conversations are calls`,
      tip: "Call or chat comes from Yukti's record of each conversation." },
    { label: "Avg call time", tag: "Yukti", value: fmtDuration(c.durN ? c.sec / c.durN : 0), sub: `${(c.n ? c.turns / c.n : 0).toFixed(1)} times the user spoke, per call`,
      tip: "Average of Yukti's call duration, over calls that have one." },
    { label: "Avg chat length", tag: "Yukti", value: `${(h.n ? h.turns / h.n : 0).toFixed(1)}<small>msgs</small>`, sub: `user messages per chat · ~${Math.round(h.turns ? h.chars / h.turns : 0)} characters each`,
      tip: "Counted from the user's messages in each chat." },
    { label: "Hit a problem", tag: "AI", value: fmtPct(pctOf(A.withIssue, A.real)), sub: A.issues[0] ? `most common: ${A.il(A.issues[0][0])}` : "none flagged",
      tip: "Share of real-question conversations where the AI flagged at least one of 9 problem types." },
    { label: "Left unhappy", tag: "AI", value: fmtPct(pctOf(A.neg, A.real)), sub: `${fmtPct(pctOf(A.pos, A.real))} left happy · the rest neutral`,
      tip: "The AI's read of the user's mood by the end of the conversation." },
  ];
  document.getElementById("an-kpis").innerHTML = tiles.map(t =>
    `<div class="kpi-tile" title="${escapeHtml(t.tip)}"><span class="kpi-label">${t.label}<i class="an-tag ${t.tag === "AI" ? "ai" : "yk"}">${t.tag === "AI" ? "AI label" : "Yukti data"}</i></span><span class="kpi-value">${t.value}</span><span class="kpi-sub">${t.sub}</span></div>`).join("");
}
// Coverage card: how much of the range is analysed, and what the totals are made of
function anCoverage(A, blocks) {
  const grid = document.getElementById("an-cov-grid"), strip = document.getElementById("an-daystrip");
  if (!grid || !strip) return;
  const days = blocks.filter(b => !b.live), done = days.filter(b => b.a), lv = blocks.find(b => b.live);
  const cards = [
    { k: "Days analysed", v: `${done.length}<small> of ${days.length}</small>`, s: lv ? "in your date range, plus today so far" : "in your date range. A day counts only when all its conversations are handled" },
    { k: "Conversations analysed", v: fmt(A.total), s: `labelled on those days${state.channel !== "all" ? ` · ${state.channel.toUpperCase()} only` : " · app + web"}` },
    { k: "With a real question", v: fmt(A.real), s: `${fmtPct(pctOf(A.real, A.total))} · every % on this tab is out of these` },
    { k: "No real question", v: fmt(A.noContent), s: "user said nothing, only greeted or was testing" },
    { k: "Could not be read", v: fmt(A.untagged), s: A.untagged ? "the AI failed 3 times; left out, never guessed (app + web)" : "every conversation got labels" },
    { k: A.models && A.models.size > 1 ? "Read by (AI models)" : "Read by (AI model)", v: `<span class="an-model">${escapeHtml(A.models && A.models.size ? [...A.models].map(x => x.split("/").pop()).join("\n") : "—")}</span>`,
      s: "Free Gemini API · when Flash-Lite's free daily limit runs out Gemma takes over · days read before the move to Google show Groq's models · only counts are saved" },
  ];
  grid.innerHTML = cards.map((c, i) => `<div class="an-cov-card" style="--i:${i}"><span class="k">${c.k}</span><span class="v">${c.v}</span><span class="s">${c.s}</span></div>`).join("");
  const sd = d => { const x = parseYMD(d); return `${x.getDate()} ${MONTH[x.getMonth()].slice(0, 3)}`; };
  const pills = blocks.map(b => {
    const n = b.a ? b.a.total : 0, cls = b.live ? "live" : b.a ? "done" : "wait";
    const tip = b.live ? `${b.date} · today so far · ${fmt(n)} conversations` : b.a ? `${b.date} · analysed · ${fmt(n)} conversations${b.a.untagged ? ` · ${b.a.untagged} could not be read` : ""}` : `${b.date} · still waiting for the AI`;
    return `<span class="an-day ${cls}" title="${escapeHtml(tip)}"><b>${sd(b.date)}</b><small>${b.live ? "live" : b.a ? fmt(n) : "waiting"}</small></span>`;
  }).join("");
  strip.innerHTML = blocks.length > 62 ? "" : `<span class="an-day-k"><i class="sw done"></i>analysed <i class="sw wait"></i>waiting <i class="sw live"></i>today, live</span>${pills}`;
}
function hbar(key, canvasId, labels, values, color, tip) {
  destroyChart(key);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  state.charts[key] = new Chart(canvas, {
    type: "bar",
    data: { labels, datasets: [{ data: values, backgroundColor: barGrad(color), hoverBackgroundColor: color, borderRadius: 8, borderSkipped: false, maxBarThickness: 22 }] },
    options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, animation: { duration: reduceMotion() ? 0 : 900 },
      layout: { padding: { left: 4 } },
      plugins: { legend: { display: false }, tooltip: { ...tooltipCfg(), callbacks: { label: tip } } },
      scales: {
        x: { beginAtZero: true, grid: { color: cssVar("--grid") }, ticks: { callback: v => v + "%", font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted") } },
        y: { grid: { display: false }, ticks: { font: { family: "Inter", size: 12, weight: "500" }, color: cssVar("--ink") } },
      } },
  });
}
function anTopics(A, dates) {
  document.getElementById("range-tag-topics").textContent = dates.length ? `${dates[0]} → ${dates[dates.length - 1]}` : "";
  hbar("topics", "chart-topics", A.ranked.map(([k]) => A.tl(k)), A.ranked.map(([, v]) => +pctOf(v.n, A.real).toFixed(1)), TOPIC_COLOR,
    c => `${c.raw}% · ${fmt(A.ranked[c.dataIndex][1].n)} conversations`);
  const showCh = state.channel === "all";
  document.getElementById("an-topic-thead").innerHTML = `<th>Topic</th><th class="num">Share</th><th class="num">Calls</th><th class="num">Chats</th>` +
    (showCh ? `<th class="num">App</th><th class="num">Web</th>` : "") +
    `<th class="num">Avg call</th><th class="num">User turns</th><th class="num">Hit issue</th><th class="num">Unhappy</th>`;
  const realIssue = A.real ? A.withIssue / A.real : 0, realNeg = A.real ? A.neg / A.real : 0;
  document.getElementById("an-topic-tbody").innerHTML = A.ranked.map(([k, v]) => {
    const iss = v.issue / v.n, neg = v.neg / v.n;
    return `<tr><td>${escapeHtml(A.tl(k))}</td><td class="num">${fmtPct(pctOf(v.n, A.real))}</td><td class="num">${fmt(v.calls)}</td><td class="num">${fmt(v.chats)}</td>` +
      (showCh ? `<td class="num">${fmtPct(pctOf(A.chTopic.app[k] || 0, A.chReal.app))}</td><td class="num">${fmtPct(pctOf(A.chTopic.web[k] || 0, A.chReal.web))}</td>` : "") +
      `<td class="num">${v.durN ? fmtDuration(v.sec / v.durN) : "—"}</td><td class="num">${(v.turns / v.n).toFixed(1)}</td>` +
      `<td class="num ${iss > realIssue * 1.3 && v.n >= 20 ? "num-neg" : ""}">${fmtPct(100 * iss)}</td><td class="num ${neg > realNeg * 1.3 && v.n >= 20 ? "num-neg" : ""}">${fmtPct(100 * neg)}</td></tr>`;
  }).join("");
  document.getElementById("topics-caveat").textContent =
    `${fmt(A.total)} conversations analysed on ${A.daysWith} day(s) by ${A.model}. Shares leave out the ${fmt(A.noContent)} with no real question.` +
    (A.untagged ? ` ${fmt(A.untagged)} could not be analysed.` : "") + " Red = well above the average for this range.";
}
function anIssues(A) {
  hbar("issues", "chart-issues", A.issues.map(([k]) => A.il(k)), A.issues.map(([, v]) => +pctOf(v, A.real).toFixed(1)), "#C8102E",
    c => `${c.raw}% · ${fmt(A.issues[c.dataIndex][1])} conversations`);
  const el = document.getElementById("an-issue-topics");
  if (!A.issues.length) { el.innerHTML = `<div class="an-empty">No issues flagged.</div>`; return; }
  el.innerHTML = A.issues.slice(0, 6).map(([k, v]) => {
    const tops = Object.entries(A.issueTopic[k] || {}).sort((a, b) => b[1] - a[1]).slice(0, 2)
      .map(([t, n]) => `${A.tl(t)} ${fmtPct(pctOf(n, v))}`).join(" · ");
    return `<div class="an-list-item"><span><strong>${escapeHtml(A.il(k))}</strong></span><span>${escapeHtml(tops)}</span></div>`;
  }).join("");
}
function anTalk(A) {
  const c = A.type.call, h = A.type.chat;
  const lang = Object.entries(A.facet.language || {}).sort((a, b) => b[1] - a[1]);
  const lt = lang.reduce((s, [, v]) => s + v, 0);
  const langCall = A.facet["language|call"] || {}, langChat = A.facet["language|chat"] || {};
  const top = (o) => { const e = Object.entries(o).sort((a, b) => b[1] - a[1])[0]; const t = Object.values(o).reduce((s, v) => s + v, 0); return e ? `${LANG_LABEL[e[0]] || e[0]} ${fmtPct(pctOf(e[1], t))}` : "—"; };
  const longest = A.ranked.filter(([, v]) => v.durN >= 10).sort((a, b) => (b[1].sec / b[1].durN) - (a[1].sec / a[1].durN))[0];
  const chattiest = A.ranked.filter(([, v]) => v.n >= 10).sort((a, b) => (b[1].turns / b[1].n) - (a[1].turns / a[1].n))[0];
  const cards = [
    { k: "Calls", v: fmtDurationText(c.durN ? c.sec / c.durN : 0), s: `average length · ${(c.n ? c.turns / c.n : 0).toFixed(1)} user turns · mostly ${top(langCall)}` },
    { k: "Chats", v: `${(h.n ? h.turns / h.n : 0).toFixed(1)} msgs`, s: `per chat · ~${Math.round(h.turns ? h.chars / h.turns : 0)} chars each · mostly ${top(langChat)}` },
    { k: "Longest talks", v: longest ? escapeHtml(A.tl(longest[0])) : "—", s: longest ? `${fmtDurationText(longest[1].sec / longest[1].durN)} per call on average` : "" },
    { k: "Most back-and-forth", v: chattiest ? escapeHtml(A.tl(chattiest[0])) : "—", s: chattiest ? `${(chattiest[1].turns / chattiest[1].n).toFixed(1)} user turns per conversation` : "" },
    { k: "Language mix", v: lang[0] ? (LANG_LABEL[lang[0][0]] || lang[0][0]) : "—", s: lang.map(([k2, v]) => `${LANG_LABEL[k2] || k2} ${fmtPct(pctOf(v, lt))}`).join(" · ") },
  ];
  document.getElementById("an-talk").innerHTML = cards.map(x => `<div class="an-card"><div class="k">${x.k}</div><div class="v">${x.v}</div><div class="s">${x.s}</div></div>`).join("");
}
function barsHtml(items, total, unknown, all) {
  if (!total) return `<div class="an-empty">Not clear in these conversations.</div>`;
  return items.map(([label, v]) => `<div class="an-bar"><span>${escapeHtml(label)}</span><div class="an-bar-track"><div class="an-bar-fill" data-w="${pctOf(v, total).toFixed(1)}"></div></div><span class="pct">${fmtPct(pctOf(v, total))}</span></div>`).join("") +
    `<p class="an-note">Based on the ${fmtPct(pctOf(total, all))} of conversations where it was clear (${fmt(total)} of ${fmt(all)}). ${fmtPct(pctOf(unknown, all))} unknown.</p>`;
}
function anWho(A) {
  const g = A.facet.gender || {}, gk = (g.male || 0) + (g.female || 0), ga = gk + (g.unknown || 0);
  document.getElementById("an-gender").innerHTML = barsHtml([["Women", g.female || 0], ["Men", g.male || 0]], gk, g.unknown || 0, ga);
  const a = A.facet.age_group || {}, items = AGE_ORDER.map(k => [AGE_LABEL[k], a[k] || 0]), ak = items.reduce((s, [, v]) => s + v, 0);
  document.getElementById("an-age").innerHTML = barsHtml(items, ak, a.unknown || 0, ak + (a.unknown || 0));
  requestAnimationFrame(() => document.querySelectorAll(".an-bar-fill").forEach(el => { el.style.width = el.dataset.w + "%"; }));
}
function anTrend(A, blocks) {
  destroyChart("topic-trend");
  const top = A.ranked.slice(0, 6).map(([k]) => k);
  const days = blocks.filter(b => b.a);
  const mod = document.getElementById("mod-topic-trend");
  if (mod) mod.hidden = days.length < 3;
  if (days.length < 3) return;
  const datasets = top.map((k, i) => ({
    label: A.tl(k),
    data: days.map(b => {
      let c = 0, t = 0;
      for (const r of b.a.rows || []) { if (state.channel !== "all" && r.platform !== state.channel) continue; if (r.topic === "no_content") continue; t += r.count; if (r.topic === k) c += r.count; }
      return t ? +pctOf(c, t).toFixed(1) : null;
    }),
    borderColor: STAGE_PALETTE[i % STAGE_PALETTE.length], backgroundColor: STAGE_PALETTE[i % STAGE_PALETTE.length] + "22",
    tension: 0.35, borderWidth: 2.5, pointRadius: 3, pointHoverRadius: 7, pointBackgroundColor: cssVar("--paper"), spanGaps: true,
  }));
  const tc = document.getElementById("chart-topic-trend");
  if (!tc) return;
  state.charts["topic-trend"] = new Chart(tc, {
    type: "line", data: { labels: days.map(b => b.live ? `${b.date} (live)` : b.date), datasets },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "top", align: "end", labels: { font: { family: "Inter", size: 11 }, usePointStyle: true, boxWidth: 8, padding: 10 } },
        tooltip: { ...tooltipCfg(), callbacks: { label: c => `${c.dataset.label}: ${c.raw}%` } } },
      scales: {
        x: { grid: { display: false }, ticks: { font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted"), maxRotation: 35 } },
        y: { beginAtZero: true, grid: { color: cssVar("--grid") }, ticks: { callback: v => v + "%", font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted") } },
      } },
  });
}
function anAstro(A) {
  const astros = Object.keys(A.astroTotal).sort((a, b) => A.astroTotal[b] - A.astroTotal[a]);
  document.getElementById("topic-thead-row").innerHTML = `<th>Topic</th>` + astros.map(a => `<th class="num">${escapeHtml(a)}</th>`).join("");
  document.getElementById("topic-tbody").innerHTML = A.ranked.map(([k]) =>
    `<tr><td>${escapeHtml(A.tl(k))}</td>` + astros.map(a => `<td class="num">${fmtPct(pctOf(A.astro[a][k] || 0, A.astroTotal[a]))}</td>`).join("") + `</tr>`).join("");
}

// ---------- the live run ----------
async function runAnalyser(animate) {
  const run = state.anRun = (state.anRun || 0) + 1;
  const dates = state.lastDates, snaps = state.lastSnaps;
  const { lv, fresh } = freshness();
  const pace = (animate && !reduceMotion()) ? 420 : 0;
  state.anInstant = !pace;
  const reveal = document.querySelectorAll("#an-kpis, .an-reveal");
  if (pace) reveal.forEach(el => el.classList.add("pending"));
  const step = async (msg) => { if (run !== state.anRun) throw "stale"; setStatus("working", msg); if (pace) await sleep(pace); if (run !== state.anRun) throw "stale"; };
  const show = sel => { const el = document.querySelector(sel); if (el) el.classList.remove("pending"); };
  try {
    const range = dates.length ? `${dates[0]} → ${dates[dates.length - 1]}` : "";
    await step(`Fetching conversations · ${range} · ${state.channel.toUpperCase()}`);
    const blocks = analyserBlocks(dates, snaps);
    const A = aggregateAnalysis(blocks);
    const done = blocks.filter(b => b.a), inRange = blocks.filter(b => !b.live).length;
    const sd = d => { const x = parseYMD(d); return `${x.getDate()} ${MONTH[x.getMonth()].slice(0, 3)}`; };
    const doneTxt = done.map(b => b.live ? `${sd(b.date)} (today, live)` : sd(b.date)).join(", ");
    const doneInRange = done.filter(b => !b.live).length;
    const coverage = `Analysed ${doneInRange} of ${inRange} day${inRange === 1 ? "" : "s"} in your range` + (done.some(b => b.live) ? " + today" : "");
    const covEl = document.getElementById("an-coverage");
    if (covEl) {
      covEl.hidden = doneInRange === inRange;   // the day strip above already shows a fully analysed range
      covEl.innerHTML = `<b>${coverage}.</b> ${done.length ? `Results below come only from: ${escapeHtml(doneTxt)}.` : ""}` +
        (doneInRange < inRange ? ` The other days are still being read by the AI model, newest first (every 2 hours). Numbers will change as they fill in.` : "");
      if (!done.length) anCoverage(A, blocks);
    }
    if (!A.total) {
      reveal.forEach(el => el.classList.remove("pending"));
      setStatus("stale", "No analysed conversations for this range yet", "Runs every 2 hours once the Gemini key (LLM_API_KEY) is in the jobs' Script properties");
      document.getElementById("an-readout-body").innerHTML = `<div class="an-empty">Nothing to read out yet.</div>`;
      document.getElementById("an-readout-badge").textContent = "";
      document.getElementById("an-readout-sub").textContent = "";
      document.getElementById("an-kpis").innerHTML = "";
      ["topics", "issues", "topic-trend"].forEach(destroyChart);
      return;
    }
    state.anModel = A.model;
    anCoverage(A, blocks);
    await step(`Sorting ${fmt(A.total)} conversations into topics`);
    anKpis(A); show("#an-kpis"); anTopics(A, dates); show("#mod-an-topics");
    await step("Finding issues users ran into");
    anIssues(A); show("#mod-an-issues");
    await step("Reading how people talk");
    anTalk(A); show("#mod-an-talk");
    await step("Estimating who is asking");
    anWho(A); show("#mod-an-who"); anTrend(A, blocks); show("#mod-topic-trend"); anAstro(A); show("#mod-topic-table");
    setStatus("working", "Writing the read-out");
    const picked = pickDigest(dates, blocks);
    const ch = state.channel;
    const dayList = blocks.filter(b => b.digest && b.digest[ch] && b.digest[ch].headline).map(b => [b.live ? `${b.date} live` : b.date, b.digest[ch].headline]);
    const readout = picked || { d: composeDigest(A), badge: "From the numbers", numbers: true,
      sub: `Summed from the analysed days (${doneTxt}) · ${ch.toUpperCase()}. A summary written by the AI appears when you pick one analysed day, or the latest 7 or 30 analysed days.` };
    await renderReadout(readout.d, readout, picked ? null : dayList.slice(-10), run);
    if (run !== state.anRun) return;
    const analysedAt = lv && lv.updated_at ? `last analysed ${fmtIST(lv.updated_at)} · refreshes every 2 hours` : "";
    if (fresh) setStatus("live", `${coverage} · ${fmt(A.total)} conversations`, analysedAt);
    else setStatus("stale", `${coverage} · ${fmt(A.total)} conversations`, analysedAt || "Live updates start after the first 2-hourly run");
  } catch (e) {
    if (e !== "stale") { console.error(e); setStatus("stale", `Could not build the analysis: ${e.message || e}`); }
  }
}

// Re-read the Drive file every 5 minutes while the Analyser tab is open, so new results stream in.
async function pollLive() {
  if (state.tab !== "analyser" || document.hidden || !tokenValid()) return;
  try {
    const before = state.store && state.store.live && state.store.live.updated_at;
    setStatus("working", "Checking for new conversations");
    const store = await loadStore();
    const oldLatest = state.store && state.store.latest;
    state.store = store;
    if (store.latest !== oldLatest) { state.index = await loadIndex(); await refresh(); return; }  // a new day landed
    const after = store.live && store.live.updated_at;
    if (after && after !== before) { await runAnalyser(true); return; }
    const { fresh } = freshness();
    setStatus(fresh ? "live" : "stale", fresh ? "Live · no new conversations since last check" : "Up to date", document.getElementById("an-status-meta").textContent);
  } catch (e) { console.warn("live poll", e); }
}
setInterval(pollLive, 5 * 60 * 1000);

// =============================================================================
// MOVING AVERAGES
// =============================================================================
const MA_METRICS = [
  { key: "conversations", label: "Conversations", get: (s, ch) => { const st = (s.yukti || {}).stats || {}; return ch === "app" ? st.total_conversations_app : ch === "web" ? st.total_conversations_web : st.total_conversations; } },
  { key: "calls", label: "Calls", get: (s, ch) => { const t = (s.yukti || {}).totals; if (!t) return null; return ch === "app" ? t.app_calls : ch === "web" ? t.web_calls : (t.app_calls || 0) + (t.web_calls || 0); } },
  { key: "chats", label: "Chats", get: (s, ch) => { const t = (s.yukti || {}).totals; if (!t) return null; return ch === "app" ? t.app_chats : ch === "web" ? t.web_chats : (t.app_chats || 0) + (t.web_chats || 0); } },
  { key: "avg_call", label: "Avg call (sec)", get: (s, ch) => { const d = (s.yukti || {}).avg_duration; if (!d) return null;
      const sec = ch === "app" ? d.app_call_duration_total : ch === "web" ? d.web_call_duration_total : (d.app_call_duration_total || 0) + (d.web_call_duration_total || 0);
      const n = ch === "app" ? d.app_call_duration_count : ch === "web" ? d.web_call_duration_count : (d.app_call_duration_count || 0) + (d.web_call_duration_count || 0);
      return n ? Math.round(sec / n) : null; } },
  { key: "users", label: "Unique users", get: (s, ch) => { const st = (s.yukti || {}).stats || {}; return ch === "app" ? st.total_users_app : ch === "web" ? st.total_users_web : st.total_users; } },
  { key: "installs", label: "App installs", get: s => ((s.pinot || {}).installs || {}).installs ?? null },
];
state.maMetric = "conversations";
function renderMA(dates, snaps) {
  const chooser = document.getElementById("ma-chooser");
  if (!chooser) return;
  chooser.innerHTML = MA_METRICS.map(m => `<button class="stage-chip ${state.maMetric === m.key ? "on" : ""}" data-k="${m.key}">${m.label}</button>`).join("");
  chooser.querySelectorAll(".stage-chip").forEach(b => b.addEventListener("click", () => { state.maMetric = b.dataset.k; renderMA(state.lastDates, state.lastSnaps); }));
  const m = MA_METRICS.find(x => x.key === state.maMetric);
  // Use up to 6 earlier days from Drive so the first days of the range get a full 7-day average
  const allDates = Object.keys((state.store && state.store.dates) || {}).sort();
  const firstIdx = allDates.indexOf(dates[0]);
  const ext = firstIdx >= 0 ? allDates.slice(Math.max(0, firstIdx - 6), firstIdx).concat(dates) : dates;
  const vals = ext.map(d => { const v = m.get(state.store.dates[d] || {}, state.channel); return v == null ? null : Number(v); });
  const ma = vals.map((_, i) => { const w = vals.slice(Math.max(0, i - 6), i + 1).filter(v => v != null); return w.length >= 4 ? +(w.reduce((s, v) => s + v, 0) / w.length).toFixed(1) : null; });
  const off = ext.length - dates.length;
  // Mark days 25%+ below the average of the 7 days before them
  const flagged = dates.map((d, i) => {
    const j = i + off, prev = vals.slice(Math.max(0, j - 7), j).filter(v => v != null);
    return vals[j] != null && prev.length >= 5 && vals[j] <= 0.75 * (prev.reduce((s, v) => s + v, 0) / prev.length);
  });
  destroyChart("ma");
  const canvas = document.getElementById("chart-ma");
  if (!canvas) return;
  state.charts.ma = new Chart(canvas, {
    type: "line",
    data: { labels: dates, datasets: [
      { label: m.label, data: vals.slice(off), borderColor: "#C8102E", backgroundColor: "#C8102E22", tension: 0.3, borderWidth: 2,
        pointRadius: flagged.map(f => f ? 7 : 2), pointBackgroundColor: flagged.map(f => f ? "#C8102E" : "#C8102E"), pointHoverRadius: 6 },
      { label: "7-day average", data: ma.slice(off), borderColor: cssVar("--ink"), borderDash: [6, 4], borderWidth: 2, pointRadius: 0, tension: 0.3 },
    ] },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "top", align: "end", labels: { font: { family: "Inter", size: 11 }, usePointStyle: true, boxWidth: 8 } }, tooltip: tooltipCfg() },
      scales: {
        x: { grid: { display: false }, ticks: { font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted"), maxRotation: 35 } },
        y: { beginAtZero: true, grid: { color: cssVar("--grid") }, ticks: { font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted") } },
      } },
  });
  const lastMa = ma[ma.length - 1], prevMa = ma[ma.length - 8];
  document.getElementById("ma-caveat").textContent = lastMa != null && prevMa != null
    ? `7-day average is ${fmt(lastMa)} now vs ${fmt(prevMa)} a week earlier (${lastMa >= prevMa ? "+" : ""}${fmtPct(pctOf(lastMa - prevMa, prevMa))}).`
    : "Pick a longer range to compare week on week.";
}

// =============================================================================
// PULSE: how the day went, vital signs, which way it's going, what moved
// =============================================================================
const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ch3 = (ch, all, app, web) => ch === "app" ? app : ch === "web" ? web : all;
const sumOr = (a, b) => (a == null && b == null) ? null : (a || 0) + (b || 0);
const totals = s => (s && s.yukti && s.yukti.totals) || null;
const PS_COMPARE = [
  { key: "wd4", label: d => `Last 4 ${WEEKDAY[parseYMD(d).getDay()]}s`, phrase: d => `a usual ${WEEKDAY[parseYMD(d).getDay()]}` },
  { key: "d7", label: () => "Last 7 days", phrase: () => "the last 7 days' average" },
];
// How much
const PS_VOLUME = [
  { key: "conv", label: "Conversations", hint: "calls + chats", get: (s, ch) => { const st = (s.yukti || {}).stats; if (!st) return null; return ch3(ch, st.total_conversations, st.total_conversations_app, st.total_conversations_web); } },
  { key: "users", label: "People", hint: "unique users that day", get: (s, ch) => { const st = (s.yukti || {}).stats; if (!st) return null; return ch3(ch, st.total_users, st.total_users_app, st.total_users_web); } },
  { key: "calls", label: "Calls", hint: "voice", get: (s, ch) => { const t = totals(s); if (!t) return null; return ch3(ch, sumOr(t.app_calls, t.web_calls), t.app_calls, t.web_calls); } },
  { key: "chats", label: "Chats", hint: "text", get: (s, ch) => { const t = totals(s); if (!t) return null; return ch3(ch, sumOr(t.app_chats, t.web_chats), t.app_chats, t.web_chats); } },
  { key: "installs", label: "App installs", hint: "from Pinot, all platforms", allOnly: true, get: s => ((s.pinot || {}).installs || {}).installs ?? null },
];
// How good
const PS_QUALITY = [
  { key: "repeat", label: "Came back", hint: "conversations by returning users", pts: true, settling: true, get: (s, ch) => { const st = (s.yukti || {}).stats; if (!st) return null; const v = ch3(ch, st.repeat_percentage, st.repeat_percentage_app, st.repeat_percentage_web); return v == null ? null : Number(v); } },
  { key: "avgcall", label: "Average call", hint: "how long a call lasts", fmt: v => fmtDurationText(v), get: (s, ch) => { const d = (s.yukti || {}).avg_duration; if (!d) return null;
      const sec = ch3(ch, sumOr(d.app_call_duration_total, d.web_call_duration_total), d.app_call_duration_total, d.web_call_duration_total);
      const n = ch3(ch, sumOr(d.app_call_duration_count, d.web_call_duration_count), d.app_call_duration_count, d.web_call_duration_count);
      return n ? sec / n : null; } },
  { key: "appshare", label: "On the app", hint: "share of conversations in the app", pts: true, allOnly: true, get: s => { const t = totals(s); if (!t) return null; const a = (t.app_calls || 0) + (t.app_chats || 0), w = (t.web_calls || 0) + (t.web_chats || 0); return a + w ? 100 * a / (a + w) : null; } },
  { key: "chatshare", label: "Chose chat", hint: "share of conversations that were chats", pts: true, neutral: true, get: (s, ch) => { const t = totals(s); if (!t) return null; const c = ch3(ch, sumOr(t.app_chats, t.web_chats), t.app_chats, t.web_chats) || 0, k = ch3(ch, sumOr(t.app_calls, t.web_calls), t.app_calls, t.web_calls) || 0; return c + k ? 100 * c / (c + k) : null; } },
  { key: "unhappy", label: "Left unhappy", hint: "AI read of the conversation", pts: true, lowerBetter: true, get: (s, ch) => anRate(s, ch, "negative") },
  { key: "issue", label: "Hit a problem", hint: "AI read: any issue raised", pts: true, lowerBetter: true, get: (s, ch) => anRate(s, ch, "with_issue") },
  { key: "timeup", label: "Ran out of time", hint: "AI read: time limit came up", pts: true, lowerBetter: true, get: (s, ch) => anFacet(s, ch, "issue", "time_limit") },
];
const PS_DIR_METRICS = PS_VOLUME.filter(m => ["conv", "users", "calls", "chats"].includes(m.key));
function anRate(s, ch, field) {
  const a = s.analysis; if (!a) return null;
  let n = 0, k = 0;
  for (const r of a.rows || []) { if (ch !== "all" && r.platform !== ch) continue; if (r.topic === "no_content") continue; n += r.count; k += r[field] || 0; }
  return n ? 100 * k / n : null;
}
function anFacet(s, ch, kind, key) {
  const a = s.analysis; if (!a) return null;
  let n = 0, k = 0;
  for (const r of a.rows || []) { if (ch !== "all" && r.platform !== ch) continue; if (r.topic !== "no_content") n += r.count; }
  for (const f of a.facets || []) { if (ch !== "all" && f.platform !== ch) continue; if (f.kind === kind && f.key === key) k += f.count; }
  return n ? 100 * k / n : null;
}
state.plCompare = "wd4"; state.psDir = "conv"; state.plDim = "ep";

const D = d => state.store.dates[d];
const addDays = (d, n) => { const x = parseYMD(d); x.setDate(x.getDate() + n); return fmtYMD(x); };
const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
const shortDate = d => { const x = parseYMD(d); return `${x.getDate()} ${MONTH[x.getMonth()].slice(0, 3)}`; };
const fmtK = n => n == null ? "—" : n >= 1e5 ? `${(n / 1e5).toFixed(2)}L` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : fmt(Math.round(n));

// Which earlier days make up "usual" for a day. For "last 4 same weekdays", a day far off
// the others (under 60% or over 160% of their median, e.g. before a launch ramp-up) is
// left out so one odd day can't skew the comparison; compareOut() names what was dropped.
const _cmpOut = {};
function compareDays(day, mode) {
  const have = d => state.store.dates[d];
  if (mode === "wd4") {
    const out = []; for (let k = 1; out.length < 4 && k <= 8; k++) { const d = addDays(day, -7 * k); if (have(d)) out.push(d); }
    const tot = d => { const st = (D(d).yukti || {}).stats; return st ? st.total_conversations : null; };
    const vs = out.map(tot).filter(v => v != null).sort((a, b) => a - b);
    const med = vs.length >= 3 ? vs[Math.floor(vs.length / 2)] : null;
    const keep = med ? out.filter(d => { const v = tot(d); return v == null || (v >= 0.6 * med && v <= 1.6 * med); }) : out;
    _cmpOut[day] = out.filter(d => !keep.includes(d));
    return keep;
  }
  _cmpOut[day] = [];
  const out = []; for (let k = 1; k <= 7; k++) { const d = addDays(day, -k); if (have(d)) out.push(d); } return out;
}
const compareOut = day => _cmpOut[day] || [];
function usualOf(days, get) { return mean(days.map(d => get(D(d), state.channel)).filter(v => v != null)); }
// "+6.8%" / "−1.2 pts" pill. Good/bad colour only where it means something.
function pill(v, base, m = {}) {
  if (v == null || base == null) return `<span class="ps-pill flat">—</span>`;
  let d, txt;
  if (m.pts) { d = v - base; if (Math.abs(d) < 0.05) return `<span class="ps-pill flat">no change</span>`; txt = `${Math.abs(d).toFixed(1)} pts`; }
  else { if (!base) return `<span class="ps-pill flat">new</span>`; d = 100 * (v - base) / base; if (Math.abs(d) < 0.05) return `<span class="ps-pill flat">no change</span>`; txt = `${Math.abs(d).toFixed(Math.abs(d) < 10 ? 1 : 0)}%`; }
  const cls = m.neutral ? "neutral" : ((m.lowerBetter ? d < 0 : d > 0) ? "up" : "down");
  return `<span class="ps-pill ${cls}">${d > 0 ? "▲" : "▼"} ${txt}</span>`;
}
// kept for the live "today" block
function deltaHtml(v, base, opts = {}) { return pill(v, base, opts); }

function segButtons(id, items, cur, onPick) {
  const el = document.getElementById(id); if (!el) return;
  el.innerHTML = items.map(i => `<button class="${i.key === cur ? "on" : ""}" data-k="${i.key}">${escapeHtml(i.label)}</button>`).join("");
  el.querySelectorAll("button").forEach(b => b.addEventListener("click", () => onPick(b.dataset.k)));
}
// Small inline SVG line, last point marked
function sparkSvg(vals, { w = 140, h = 34, usual = null } = {}) {
  const pts = vals.map((v, i) => [i, v]).filter(p => p[1] != null);
  if (pts.length < 2) return `<svg class="ps-spark" viewBox="0 0 ${w} ${h}"></svg>`;
  const ys = pts.map(p => p[1]).concat(usual != null ? [usual] : []);
  const lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
  const X = i => 2 + (w - 6) * i / (vals.length - 1), Y = v => h - 3 - (h - 6) * (v - lo) / span;
  const path = pts.map((p, j) => `${j ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join("");
  const last = pts[pts.length - 1];
  const area = `${path}L${X(last[0]).toFixed(1)},${h}L${X(pts[0][0]).toFixed(1)},${h}Z`;
  return `<svg class="ps-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">` +
    (usual != null ? `<line x1="0" x2="${w}" y1="${Y(usual).toFixed(1)}" y2="${Y(usual).toFixed(1)}" class="u"/>` : "") +
    `<path d="${area}" class="a"/><path d="${path}" class="l"/><circle cx="${X(last[0]).toFixed(1)}" cy="${Y(last[1]).toFixed(1)}" r="3" class="p"/></svg>`;
}

function renderPulse() {
  if (!state.store || !state.store.dates || !state.lastDates.length) return;
  const all = Object.keys(state.store.dates).sort();
  const day = state.lastDates[state.lastDates.length - 1];   // focus day = "To" of the main filter
  const ch = state.channel;
  const cmp = PS_COMPARE.find(c => c.key === state.plCompare) || PS_COMPARE[0];
  segButtons("pl-compare", PS_COMPARE.map(c => ({ key: c.key, label: c.label(day) })), cmp.key, k => { state.plCompare = k; renderPulse(); });
  const cdays = compareDays(day, cmp.key);
  const conv = PS_VOLUME[0];
  const v = conv.get(D(day), ch), u = usualOf(cdays, conv.get);
  const p = v != null && u ? 100 * (v - u) / u : null;
  const x = parseYMD(day);
  const chName = { all: "App and web", app: "App only", web: "Web only" }[ch];

  // ---------- hero ----------
  document.getElementById("ps-eyebrow").textContent = `${WEEKDAY[x.getDay()]}, ${x.getDate()} ${MONTH[x.getMonth()]} · ${chName}`;
  const tag = p == null ? ["flat", "Not enough history"] : Math.round(p) >= 8 ? ["up", "Busier than usual"] : Math.round(p) <= -8 ? ["down", "Quieter than usual"] : ["flat", "A usual day"];
  document.getElementById("ps-tag").className = `ps-tag ${tag[0]}`;
  document.getElementById("ps-tag").textContent = tag[1];
  document.getElementById("ps-headline").innerHTML = v == null ? "No data for this day yet."
    : `<span class="ps-big">${fmt(v)}</span> conversations` + (p == null ? "." :
      `, <span class="${Math.round(Math.abs(p)) < 8 ? "" : p >= 0 ? "pos" : "neg"}">${Math.abs(p) < 0.5 ? "right on" : `${Math.abs(p).toFixed(0)}% ${p > 0 ? "above" : "below"}`}</span> ${cmp.phrase(day)}.`);
  document.getElementById("ps-usual-note").textContent = cdays.length
    ? `Usual = ${cdays.length > 1 ? "average of " : ""}${cdays.map(shortDate).join(", ")}: ${fmt(Math.round(u))}.` +
      (compareOut(day).length ? ` Left out ${compareOut(day).map(shortDate).join(", ")}: far off the other days, so not a fair comparison.` : "") : "No earlier days to compare with yet.";
  renderWhy(day, cdays);
  renderStrip(all, day, u);

  // ---------- status ----------
  const lv = state.store.live, lastFull = all[all.length - 1];
  const fresh = lv && lv.updated_at && (Date.now() - new Date(lv.updated_at).getTime()) < 5 * 3600e3;
  document.getElementById("pl-dot").className = "an-dot " + (fresh ? "live" : "stale");
  const pd = document.getElementById("pulse-dot"); if (pd) pd.className = "tab-dot" + (fresh ? " live" : "");
  document.getElementById("pl-status").textContent = `Full days up to ${shortDate(lastFull)}` +
    (lv && lv.updated_at ? ` · today last updated ${fmtIST(lv.updated_at)}` : " · today's numbers start after the first 2-hourly run") +
    (day !== lastFull ? ` · showing ${shortDate(day)}, change it with the To date` : "");

  const liveToday = lv && lv.yukti && lv.date === addDays(day, 1) && day === lastFull ? lv : null;
  renderPulseToday(liveToday, cmp);
  renderVitals(all, day, cdays);
  renderDirection(all, day);
  renderMoved(day, cdays, cmp);
}

// Where the change came from: for each source, the biggest mover in the same direction as the day.
// Topics only count when the day and most comparison days have been read by the analyser.
function topicsComparable(day, cdays) {
  const ok = d => D(d) && D(d).analysis && Object.keys(dimRows(D(d), "topic")).length;
  return ok(day) && cdays.filter(ok).length >= Math.max(2, Math.ceil(cdays.length / 2));
}
function renderWhy(day, cdays) {
  const el = document.getElementById("ps-why");
  const conv = PS_VOLUME[0], v = conv.get(D(day), state.channel), u = usualOf(cdays, conv.get);
  const dir = v != null && u ? Math.sign(v - u) : 0;
  const srcs = [
    { key: "ep", label: "Entry point", unit: "visits to AI Astro" },
    { key: "mix", label: "App / web, call / chat", unit: "conversations" },
  ];
  const lines = srcs.map(src => {
    const t = dimRows(D(day), src.key), b = avgDimRows(cdays, src.key, t);
    const rows = Array.from(new Set(Object.keys(t).concat(Object.keys(b)))).map(k => ({ k, a: t[k] || 0, c: b[k] || 0 }))
      .map(r => ({ ...r, d: r.a - r.c })).filter(r => r.a || r.c).sort((x, y) => x.d - y.d);   // biggest fall first
    if (!rows.length) return "";
    const line = r => { const up = r.d > 0, flat = Math.round(r.d) === 0, cls = flat ? "flat" : up ? "up" : "down";
      const pc = r.c ? `${up ? "+" : r.d < 0 ? "−" : ""}${Math.abs(100 * r.d / r.c).toFixed(0)}%` : "new";
      return `<div class="ps-ml"><span class="n">${escapeHtml(r.k)}</span><span class="vs">${fmt(r.a)} <i>vs ${fmt(Math.round(r.c))}</i></span>` +
        `<span class="dd ${cls}"><b>${flat ? "±0" : (up ? "+" : "−") + fmt(Math.abs(Math.round(r.d)))}</b> ${pc}</span></div>`; };
    return `<div class="ps-src"><span class="k">${src.label}<small>${src.unit}</small></span><div class="ml">${rows.map(line).join("")}</div></div>`;
  }).join("");
  document.getElementById("ps-why-label").textContent = (dir < 0 ? "Where the drop came from" : dir > 0 ? "Where the rise came from" : "What moved") + " · biggest fall at the top";
  el.innerHTML = lines;
}

// Last 21 days as bars, the focus day in red, usual as a dashed line
function renderStrip(all, day, u) {
  const days = []; for (let k = 20; k >= 0; k--) days.push(addDays(day, -k));
  const vals = days.map(d => D(d) ? PS_VOLUME[0].get(D(d), state.channel) : null);
  const hi = Math.max(1, ...vals.filter(v => v != null), u || 0) * 1.08;
  const W = 420, H = 120, bw = W / days.length;
  const bars = days.map((d, i) => {
    const v = vals[i]; if (v == null) return "";
    const h = (H - 18) * v / hi, isDay = d === day, wknd = [0, 6].includes(parseYMD(d).getDay());
    return `<rect x="${(i * bw + 2).toFixed(1)}" y="${(H - 18 - h).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="2.5" class="${isDay ? "on" : wknd ? "we" : ""}"><title>${shortDate(d)}: ${fmt(v)}</title></rect>`;
  }).join("");
  const uy = u ? (H - 18 - (H - 18) * u / hi).toFixed(1) : null;
  document.getElementById("ps-strip").innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${bars}` +
    (uy ? `<line x1="0" x2="${W}" y1="${uy}" y2="${uy}" class="u"/>` : "") +
    `<text x="2" y="${H - 3}">${shortDate(days[0])}</text><text x="${W - 2}" y="${H - 3}" text-anchor="end">${shortDate(day)}</text></svg>`;
  document.getElementById("ps-strip-cap").textContent = "Last 3 weeks of conversations. Dashed line is usual; lighter bars are weekends.";
}

function renderVitals(all, day, cdays) {
  const ch = state.channel;
  const hist = []; for (let k = 27; k >= 0; k--) hist.push(addDays(day, -k));
  const row = m => {
    if (m.allOnly && ch !== "all") return "";
    const v = D(day) ? m.get(D(day), ch) : null;
    const series = hist.map(d => D(d) ? m.get(D(d), ch) : null);
    if (v == null && series.every(z => z == null)) return "";
    const u = usualOf(cdays, m.get);
    const f = m.fmt || (m.pts ? (z => z == null ? "—" : `${z.toFixed(1)}%`) : (z => z == null ? "—" : fmt(Math.round(z))));
    const right = m.settling
      ? `<span class="ps-pill flat" title="Yukti keeps adding returning users to recent days for a few weeks, so a fresh day always looks lower than older ones.">still settling</span>`
      : pill(v, u, m);
    return `<div class="ps-vital"><div class="n"><b>${m.label}</b><small>${m.hint}</small></div>${sparkSvg(series, { usual: m.settling ? null : u })}` +
      `<div class="v">${f(v)}</div><div class="d">${right}<small>${m.settling ? "fair comparison after ~3 weeks" : `usual ${f(u)}`}</small></div></div>`;
  };
  document.getElementById("ps-vol").innerHTML = PS_VOLUME.map(row).join("");
  const q = PS_QUALITY.map(row).join("");
  document.getElementById("ps-qual").innerHTML = q || `<p class="mod-sub">No quality numbers for this day yet.</p>`;
}

// Week by week (average per day, so a part week is fair), plus three plain facts
function renderDirection(all, day) {
  const ch = state.channel;
  const m = PS_DIR_METRICS.find(z => z.key === state.psDir) || PS_DIR_METRICS[0];
  segButtons("ps-dir-metric", PS_DIR_METRICS, m.key, k => { state.psDir = k; renderDirection(all, day); });
  const g = d => D(d) ? m.get(D(d), ch) : null;
  const noun = m.label.toLowerCase();
  // weeks Monday to Sunday, ending with the week that holds the focus day
  const x = parseYMD(day), mon = addDays(day, -((x.getDay() + 6) % 7));
  const weeks = [];
  for (let w = 7; w >= 0; w--) {
    const s = addDays(mon, -7 * w), vals = [];
    for (let i = 0; i < 7; i++) { const d = addDays(s, i); if (d > day) break; const v = g(d); if (v != null) vals.push(v); }
    if (vals.length) weeks.push({ s, avg: mean(vals), n: vals.length, part: vals.length < 7 });
  }
  const labels = weeks.map(w => `${shortDate(w.s)}${w.part ? ` (${w.n}d)` : ""}`);
  destroyChart("ps-weeks");
  const canvas = document.getElementById("chart-ps-weeks");
  if (canvas && weeks.length) state.charts["ps-weeks"] = new Chart(canvas, {
    type: "bar",
    data: { labels, datasets: [{ label: `Average ${noun} per day`, data: weeks.map(w => Math.round(w.avg)),
      backgroundColor: weeks.map((w, i) => i === weeks.length - 1 ? "#C8102E" : cssVar("--bar")), borderRadius: 6, maxBarThickness: 46 }] },
    options: { responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { ...tooltipCfg(), callbacks: { title: c => `Week of ${c[0].label}`, label: c => `${fmt(c.raw)} ${noun} a day` } } },
      scales: { x: { grid: { display: false }, ticks: { font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted") } },
        y: { beginAtZero: true, grid: { color: cssVar("--grid") }, ticks: { font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted") } } } },
  });
  document.getElementById("ps-dir-sub").textContent = `Average ${noun} per day, week by week (Monday to Sunday). Using a daily average keeps the current part week fair.`;

  const facts = [];
  // 1. last 7 days against the 7 before
  const span = (a, b) => { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) { const v = g(d); if (v != null) out.push(v); } return out; };
  const l7 = span(addDays(day, -6), day), p7 = span(addDays(day, -13), addDays(day, -7));
  if (l7.length === 7 && p7.length === 7) {
    const a = mean(l7), b = mean(p7);
    facts.push({ k: "Week on week", v: pill(a, b), t: `${fmt(Math.round(a))} a day in ${shortDate(addDays(day, -6))} to ${shortDate(day)}, against ${fmt(Math.round(b))} in the 7 days before.` });
  }
  // 2. this month's daily average against the 14 days just before it (equal-length, recent, so a slow start a month ago doesn't skew it)
  const mStart = fmtYMD(new Date(x.getFullYear(), x.getMonth(), 1));
  const mtd = span(mStart, day), pre = span(addDays(mStart, -14), addDays(mStart, -1));
  if (mtd.length && pre.length >= 12) {
    const a = mean(mtd), b = mean(pre);
    facts.push({ k: `${MONTH[x.getMonth()]} so far`, v: pill(a, b), t: `${fmt(Math.round(a))} a day over ${mtd.length} day${mtd.length > 1 ? "s" : ""}, against ${fmt(Math.round(b))} a day in the 2 weeks before it (${shortDate(addDays(mStart, -14))} to ${shortDate(addDays(mStart, -1))}).` });
  }
  // 3. month pace: the rest of the month like the last 14 days (range = their 20th to 80th percentile)
  if (m.key !== "users") {
    const mEnd = fmtYMD(new Date(x.getFullYear(), x.getMonth() + 1, 0));
    const left = Math.round((parseYMD(mEnd) - x) / 864e5);
    const recent = span(addDays(day, -13), day).sort((a, b) => a - b);
    const q = f => { const i = (recent.length - 1) * f, lo = Math.floor(i), hi = Math.ceil(i); return recent[lo] + (recent[hi] - recent[lo]) * (i - lo); };
    const sofar = mtd.reduce((s, v) => s + v, 0);
    if (left && recent.length >= 10) facts.push({ k: `${MONTH[x.getMonth()]} on pace for`, v: `<span class="ps-pace">${fmtK(sofar + left * mean(recent))}</span>`,
      t: `${fmt(sofar)} so far. If the remaining ${left} days look like the last 2 weeks, the month ends between ${fmtK(sofar + left * q(0.2))} and ${fmtK(sofar + left * q(0.8))}.` });
    else if (!left) facts.push({ k: `${MONTH[x.getMonth()]} total`, v: `<span class="ps-pace">${fmtK(sofar)}</span>`, t: "The month is complete." });
  }
  document.getElementById("ps-dir-facts").innerHTML = facts.length ? facts.map(f =>
    `<div class="ps-fact"><div class="k">${f.k}</div><div class="v">${f.v}</div><p>${f.t}</p></div>`).join("") : `<p class="mod-sub">Needs at least two full weeks of data.</p>`;
}

function renderPulseToday(lv, cmp) {
  const mod = document.getElementById("pl-today-mod");
  const hourly = (state.store.hourly || {});
  const today = lv ? lv.date : null;
  if (!lv || !hourly[today]) { mod.hidden = true; destroyChart("pl-today"); return; }
  mod.hidden = false;
  const ch = state.channel;
  const hk = ch3(ch, "c", "ca", "cw");
  const hours = Object.keys(hourly[today]).sort();
  const lastH = hours[hours.length - 1];
  const cdaysAll = compareDays(today, cmp.key), cdays = cdaysAll.filter(d => hourly[d]);
  const atHour = (d, h) => { const hh = hourly[d] || {}; const ks = Object.keys(hh).filter(k => k <= h).sort(); return ks.length ? hh[ks[ks.length - 1]][hk] : null; };
  const nowV = hourly[today][lastH][hk];
  const near = (d, h) => { const hh = hourly[d] || {}; const k = Object.keys(hh).filter(x => Math.abs(Number(x) - Number(h)) <= 1).sort((a, b) => Math.abs(a - h) - Math.abs(b - h))[0]; return k ? hh[k][hk] : null; };
  const usualNow = mean(cdays.map(d => near(d, lastH)).filter(v => v != null));
  const usualDay = mean(cdays.map(d => D(d) && PS_VOLUME[0].get(D(d), ch)).filter(v => v != null));
  const share = usualNow && usualDay ? usualNow / usualDay : null;
  const istLabel = h => { const t = (Number(h) * 60 + 330) % 1440; return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
  document.getElementById("pl-today-pill").textContent = `live · ${fmtIST(lv.updated_at)}`;
  document.getElementById("pl-today-pill").className = "pl-pill live";
  document.getElementById("pl-today-sub").textContent = `Yukti's day starts 05:30 IST. Up to ${istLabel(lastH)} IST, against ${cmp.phrase(today)} at the same time${cdays.length < cdaysAll.length ? ` (${cdays.length} of ${cdaysAll.length} have a reading near this time)` : ""}.`;
  const cells = [
    { k: "Conversations so far", v: fmt(nowV), s: usualNow != null ? `${pill(nowV, usualNow)} usual by now ${fmt(Math.round(usualNow))}` : "Usual-by-now appears once the comparison days have a reading near this time (runs are every 2 hours)" },
    { k: "Day likely ends near", v: share ? fmt(Math.round(nowV / share)) : "—", s: share ? `if the rest of the day follows the usual pace (${Math.round(100 * share)}% is usually in by now)` : "Needs earlier days read at about the same time" },
  ];
  document.getElementById("pl-today-stats").innerHTML = cells.map(c => `<div class="pl-cell"><div class="k">${c.k}</div><div class="v">${c.v}</div><div class="s">${c.s}</div></div>`).join("");
  const H = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
  const todayLine = H.map(h => h <= lastH ? atHour(today, h) : null);
  const usualLine = H.map(h => { const v = cdays.map(d => atHour(d, h)).filter(v => v != null); return v.length ? Math.round(mean(v)) : null; });
  destroyChart("pl-today");
  state.charts["pl-today"] = new Chart(document.getElementById("chart-pl-today"), {
    type: "line",
    data: { labels: H.map(istLabel), datasets: [
      { label: "Usual", data: usualLine, borderColor: cssVar("--muted"), borderDash: [6, 5], borderWidth: 2, pointRadius: 0, tension: 0.3, spanGaps: true },
      { label: "Today", data: todayLine, borderColor: "#C8102E", backgroundColor: "#C8102E18", fill: true, borderWidth: 3, pointRadius: todayLine.map((v, i) => H[i] === lastH ? 5 : 0), tension: 0.3, spanGaps: true },
    ] },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "top", align: "start", labels: { font: { family: "Inter", size: 12 }, usePointStyle: true, boxWidth: 10 } }, tooltip: tooltipCfg() },
      scales: { x: { grid: { display: false }, ticks: { font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted"), maxTicksLimit: 9 } },
        y: { beginAtZero: true, grid: { color: cssVar("--grid") }, ticks: { font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted") } } } },
  });
}

// {label: count} for one day and one breakdown, honouring the channel filter
function dimRows(snap, dim) {
  const ch = state.channel, out = {};
  if (!snap) return out;
  const add = (k, n) => { if (n == null) return; out[k] = (out[k] || 0) + n; };
  const y = snap.yukti || {};
  if (dim === "mix") {
    const t = y.totals || {};
    for (const p of ["app", "web"]) {
      if (ch !== "all" && ch !== p) continue;
      const P = p === "app" ? "App" : "Web";
      add(`${P} calls`, t[`${p}_calls`]); add(`${P} chats`, t[`${p}_chats`]);
    }
  } else if (dim === "astro") {
    for (const a of y.astrologers || []) { if (ch !== "all" && a.platform !== ch) continue; add(a.name, (a.calls || 0) + (a.chats || 0)); }
  } else if (dim === "ep") {
    for (const [ep, meta] of Object.entries(ENTRY_POINTS)) {
      if (ch !== "all" && meta.channel !== ch) continue;
      const e = ((snap.pinot || {})[`ep_${ep}_id`] || {}).entries;
      if (e != null) add(meta.title, e);
    }
  } else if (dim === "topic") {
    const a = snap.analysis; if (!a) return out;
    const lab = (a.labels || {}).topics || {};
    for (const r of a.rows || []) { if (ch !== "all" && r.platform !== ch) continue; if (r.topic === "no_content") continue; add(lab[r.topic] || r.topic, r.count); }
  }
  return out;
}
function avgDimRows(days, dim, today) {
  const out = {}; const have = days.filter(d => D(d) && Object.keys(dimRows(D(d), dim)).length);
  if (dim === "topic") {
    // mix shift: usual share of each topic x the topics read on the focus day
    const T = Object.values(today || {}).reduce((s, v) => s + v, 0);
    for (const d of have) { const r = dimRows(D(d), dim), n = Object.values(r).reduce((s, v) => s + v, 0); if (!n) continue;
      for (const [k, v] of Object.entries(r)) out[k] = (out[k] || 0) + T * v / n / have.length; }
    return out;
  }
  for (const d of have) for (const [k, v] of Object.entries(dimRows(D(d), dim))) out[k] = (out[k] || 0) + v / have.length;
  return out;
}
function renderMoved(day, cdays, cmp) {
  const dims = [{ key: "ep", label: "Entry point" }, { key: "mix", label: "App / web × call / chat" }, { key: "astro", label: "Astrologer" }];
  segButtons("pl-dim", dims, state.plDim, k => { state.plDim = k; renderMoved(day, cdays, cmp); });
  const dim = state.plDim;
  if (dim === "topic" && !topicsComparable(day, cdays)) {
    document.getElementById("ps-moved-sub").textContent = `${shortDate(day)} against ${cmp.phrase(day)}.`;
    document.getElementById("ps-moved").innerHTML = `<p class="mod-sub">Topics can't be compared yet: the analyser hasn't read enough of the usual days (it fills older days in over the next few days). Entry point, astrologer and app / web work now.</p>`;
    return;
  }
  const t = dimRows(D(day), dim), b = avgDimRows(cdays, dim, t);
  const rows = Array.from(new Set(Object.keys(t).concat(Object.keys(b)))).map(k => ({ k, v: t[k] || 0, u: b[k] || 0 })).map(r => ({ ...r, d: r.v - r.u }))
    .filter(r => r.v || r.u).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  const unit = dim === "ep" ? "visits to AI Astro (from Pinot)" : "conversations";
  document.getElementById("ps-moved-sub").textContent = `${shortDate(day)} against ${cmp.phrase(day)}, in ${unit}. Biggest change first.` +
    (dim === "topic" ? " Topics compare the mix: usual is each topic's normal share applied to the chats read that day, so a day the AI has only partly read is still fair." : "");
  const el = document.getElementById("ps-moved");
  if (!rows.length) { el.innerHTML = `<p class="mod-sub">${dim === "topic" ? "Topics appear once the Conversation Analyser has read this day." : "No data for this breakdown."}</p>`; return; }
  const max = Math.max(...rows.map(r => Math.abs(r.d)), 1);
  el.innerHTML = rows.map(r => {
    const w = (50 * Math.abs(r.d) / max).toFixed(1), up = r.d >= 0;
    const pct = r.u ? `${up ? "+" : "−"}${Math.abs(100 * r.d / r.u).toFixed(0)}%` : "new";
    return `<div class="ps-mrow"><div class="n">${escapeHtml(r.k)}<small>${fmt(r.v)} · usual ${fmt(Math.round(r.u))}</small></div>` +
      `<div class="track"><span class="mid"></span><span class="bar ${up ? "up" : "down"}" style="${up ? "left:50%" : `right:50%`};width:${w}%"></span></div>` +
      `<div class="d ${up ? "up" : "down"}"><b>${up ? "+" : "−"}${fmt(Math.abs(Math.round(r.d)))}</b><small>${pct}</small></div></div>`;
  }).join("");
}

// =============================================================================
// FULL EP FUNNELS (ep-deep tab)
// =============================================================================
function renderEntryPointControls() {
  const c = document.getElementById("ep-controls");
  if (!c) return;
  c.innerHTML = Object.entries(ENTRY_POINTS).map(([ep, meta]) =>
    `<label class="ep-check"><input type="checkbox" value="${ep}" ${state.selectedEps.has(ep) ? "checked" : ""}><span>${escapeHtml(meta.title)} <em class="ch-dot ${meta.channel}">${meta.channel}</em></span></label>`
  ).join("");
  c.querySelectorAll("input").forEach(cb => cb.addEventListener("change", () => {
    if (cb.checked) state.selectedEps.add(cb.value); else state.selectedEps.delete(cb.value);
    renderEntryFunnels(state.lastAgg);
  }));
}
function renderEntryFunnels(agg) {
  state.lastAgg = agg;
  const area = document.getElementById("funnel-area");
  const visible = Array.from(state.selectedEps).filter(ep => state.channel==="all" ? true : ENTRY_POINTS[ep].channel===state.channel);
  if (!visible.length) { area.innerHTML = `<p class="empty-msg">Select at least one entry point for this channel.</p>`;
    Object.keys(state.charts).filter(k=>k.startsWith("ep-")).forEach(destroyChart); return;
  }
  area.innerHTML = visible.map(ep => {
    const meta = ENTRY_POINTS[ep];
    const idData = agg.pinot[`ep_${ep}_id`];
    const idStr = idData ? `${fmt(idData.unique_users)} unique entries` : "no identification data";
    if (!state.stageFilters[ep]) state.stageFilters[ep] = new Set(ALL_STAGES.map(s=>s.label));
    const pills = ALL_STAGES.map(s =>
      `<label class="stage-pill"><input type="checkbox" value="${escapeHtml(s.label)}" data-ep="${ep}" ${state.stageFilters[ep].has(s.label)?"checked":""}><span>${escapeHtml(s.label)}</span></label>`
    ).join("");
    return `<div class="ep-card${meta.warn?" warn":""}">
      <div class="ep-card-header"><h3>${escapeHtml(meta.title)}</h3><span class="ch-dot ${meta.channel}">${meta.channel}</span></div>
      <p class="ep-meta">${idStr} · <code>${escapeHtml(meta.note)}</code></p>
      ${meta.warn ? `<p class="ep-warning">⚠️ V1_7 flag attributes every event from a variant-user to the banner. Directional, not exact.</p>` : ""}
      <div class="stage-filter"><span class="stage-filter-label">Show events:</span>${pills}</div>
      <div class="chart-wrap"><canvas id="chart-ep-${ep}"></canvas></div>
    </div>`;
  }).join("");
  visible.forEach(ep => {
    document.querySelectorAll(`input[data-ep="${ep}"]`).forEach(cb => cb.addEventListener("change", e => {
      if (e.target.checked) state.stageFilters[ep].add(e.target.value); else state.stageFilters[ep].delete(e.target.value);
      drawFunnelChart(ep);
    }));
    drawFunnelChart(ep);
  });
}
function drawFunnelChart(ep) {
  const key = `ep-${ep}`;
  destroyChart(key);
  const canvas = document.getElementById(`chart-ep-${ep}`);
  if (!canvas || !state.lastAgg) return;
  const li  = state.lastAgg.pinot[`ep_${ep}_li`]  || {};
  const nli = state.lastAgg.pinot[`ep_${ep}_nli`] || {};
  const entryKey = ENTRY_KEYS[ep];
  const liEntry  = Number(li[`s1_${entryKey}`] || 0);
  const nliEntry = Number(nli[`s1_${entryKey}`] || 0);
  const vis = ALL_STAGES.filter(s => state.stageFilters[ep].has(s.label));
  const labels = vis.map(s => s.label);
  const liData  = vis.map(s => s.liKey  ? Number(li[s.liKey.replace("{entry}", entryKey)]  || 0) : null);
  const nliData = vis.map(s => s.nliKey ? Number(nli[s.nliKey.replace("{entry}", entryKey)] || 0) : null);
  if (vis.length===0) return;
  state.charts[key] = new Chart(canvas, {
    type: "line",
    data: { labels, datasets: [
      { label: `Logged-in (${fmt(liEntry)} entries)`, data: liData, borderColor:"#C8102E", backgroundColor:"rgba(200,16,46,0.12)", tension:0.4, fill:true, spanGaps:true, pointRadius:5, pointHoverRadius:8, borderWidth:2.5, pointBackgroundColor:"#C8102E" },
      { label: `Non-logged-in (${fmt(nliEntry)} entries)`, data: nliData, borderColor:"#0F7B6C", backgroundColor:"rgba(15,123,108,0.12)", tension:0.4, fill:true, spanGaps:true, pointRadius:5, pointHoverRadius:8, borderWidth:2.5, pointBackgroundColor:"#0F7B6C" },
    ]},
    options: { responsive:true, maintainAspectRatio:false, interaction:{mode:"index",intersect:false},
      plugins: {
        legend: { position:"top", align:"end", labels:{font:{family:"Inter",size:12}, usePointStyle:true, boxWidth:8, padding:14} },
        tooltip: { ...tooltipCfg(), callbacks: { label: (ctx) => {
          const v = ctx.parsed.y; if (v==null) return `${ctx.dataset.label}: —`;
          const ent = ctx.datasetIndex===0 ? liEntry : nliEntry;
          const pct = ent>0 ? ((v/ent)*100).toFixed(1) : "0";
          return `${ctx.dataset.label}: ${fmt(v)} (${pct}% of entry)`;
        }}},
      },
      scales: { y: { beginAtZero:true, grid:{color:cssVar("--grid")}, ticks:{font:{family:"JetBrains Mono",size:11}, color:cssVar("--muted")} },
                x: { grid:{display:false}, ticks:{font:{family:"Inter",size:11,weight:"500"}, color:cssVar("--ink"), maxRotation:35, autoSkip:false} } },
    },
  });
}

// =============================================================================
// META
// =============================================================================
function renderMeta(from, to, snaps) {
  const el = document.getElementById("data-meta");
  const n = snaps.length;
  if (n===0) el.textContent = `No data for ${from} → ${to}`;
  else el.textContent = `${from} → ${to} · ${n} day${n===1?"":"s"} · ${state.channel.toUpperCase()}`;
  document.querySelectorAll(".range-tag").forEach(e => e.textContent = `${from} → ${to}`);
}

// =============================================================================
// HOW IT'S CALCULATED (private Drive file, read with the viewer's own token)
// =============================================================================
let methodLoaded = false, methodLoading = false;
async function loadMethod() {
  if (methodLoaded || methodLoading) return;
  const box = document.getElementById("method-body");
  const lock = document.getElementById("method-lock");
  if (!CFG.METHOD_FILE_ID) { box.innerHTML = `<p class="muted">Not set up.</p>`; return; }
  if (!tokenValid()) { box.innerHTML = `<p class="muted">Sign in again to open this section.</p>`; return; }
  methodLoading = true;
  try {
    let r;
    if (API_MODE) {
      const d = await apiFetch("method");
      r = { status: d.status === 401 ? 403 : d.status, ok: d.status === 200, text: async () => d.body || "" };
    } else {
      r = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(CFG.METHOD_FILE_ID)}?alt=media&supportsAllDrives=true`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" });
    }
    if (r.status === 403 || r.status === 404) {
      lock.classList.add("denied");
      box.innerHTML = `<p class="method-denied">Your Google account${userEmail ? ` (${escapeHtml(userEmail)})` : ""} does not have access to this section. Ask the dashboard owner to share <b>astro-how-the-numbers-are-made.md</b> with you in Google Drive.</p>`;
      return;
    }
    if (!r.ok) throw new Error(`Drive returned ${r.status}`);
    box.innerHTML = renderMarkdown(await r.text());
    lock.classList.add("open");
    methodLoaded = true;
  } catch (e) {
    box.innerHTML = `<p class="method-denied">Could not load this section (${escapeHtml(e.message)}). Try again.</p>`;
  } finally { methodLoading = false; }
}

// Small Markdown renderer: headings, paragraphs, lists, tables, code blocks,
// inline code, bold, italics. Everything is HTML-escaped first.
function renderMarkdown(md) {
  const inline = t => escapeHtml(t)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\w)/g, "$1<i>$2</i>");
  const lines = md.replace(/\r/g, "").split("\n");
  const out = []; let i = 0;
  const isRow = l => /^\s*\|.*\|\s*$/.test(l);
  const cells = l => l.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) {
      const buf = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++; out.push(`<pre class="method-code"><code>${escapeHtml(buf.join("\n"))}</code></pre>`); continue;
    }
    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if (h) { const n = h[1].length; out.push(`<h${n+1} class="method-h${n}">${inline(h[2])}</h${n+1}>`); i++; continue; }
    if (isRow(l) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i+1])) {
      const head = cells(l); i += 2; const rows = [];
      while (i < lines.length && isRow(lines[i])) rows.push(cells(lines[i++]));
      out.push(`<div class="table-wrap"><table class="method-table"><thead><tr>${head.map(c=>`<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l); const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ""));
      out.push(`<${ordered?"ol":"ul"}>${items.map(t=>`<li>${inline(t)}</li>`).join("")}</${ordered?"ol":"ul"}>`); continue;
    }
    if (!l.trim()) { i++; continue; }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*([-*]|\d+\.)\s)/.test(lines[i]) && !isRow(lines[i])) para.push(lines[i++]);
    if (!para.length) { out.push(`<p>${inline(lines[i++])}</p>`); continue; }
    out.push(`<p>${inline(para.join(" "))}</p>`);
  }
  return out.join("\n");
}

// =============================================================================
// TAB SWITCH
// =============================================================================
function switchTab(tab) {
  const changed = state.tab !== tab;
  state.tab = tab;
  if (changed && tab === "analyser" && state.lastSnaps.length) setTimeout(() => runAnalyser(true), 0);
  if (tab === "method") loadMethod();
  document.querySelectorAll(".dash-tab").forEach(b => b.classList.toggle("active", b.dataset.tab===tab));
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("hidden", p.dataset.tab!==tab));
  if (typeof Deck !== "undefined") Deck.onTab(tab);
}

// =============================================================================
// RE-RENDER
// =============================================================================
function rerenderAll() {
  if (!state.lastSnaps.length) return;
  const agg = aggregateSnaps(state.lastSnaps);
  renderKPIs(agg, state.lastDates);
  renderAstro(agg);
  renderDuration(agg);
  renderRankStageChooser();
  renderRank(agg);
  renderSplit(agg);
  renderDailyChooser();
  renderDaily(state.lastDates, state.lastSnaps);
  renderEntryFunnels(agg);
  renderPulse();
  renderMA(state.lastDates, state.lastSnaps);
  freshness();
  runAnalyser(state.tab === "analyser");
  renderMeta(state.lastDates[0]||"", state.lastDates[state.lastDates.length-1]||"", state.lastSnaps);
}

// =============================================================================
// FLOW
// =============================================================================
async function refresh() {
  let from, to;
  if (state.view==="range") { from = document.getElementById("date-from").value; to = document.getElementById("date-to").value; }
  else if (state.view==="day") { from = to = document.getElementById("single-day").value; }
  else if (state.view==="month") {
    const m = document.getElementById("month-picker").value;
    if (!m) { document.getElementById("data-meta").textContent = "Pick a month."; return; }
    const [y, mo] = m.split("-").map(Number);
    from = fmtYMD(new Date(y, mo-1, 1)); to = fmtYMD(new Date(y, mo, 0));
  }
  if (!from || !to || from > to) { document.getElementById("data-meta").textContent = "Invalid date range"; return; }
  try {
    const { dates, snaps } = await loadRange(from, to);
    state.lastDates = dates; state.lastSnaps = snaps;
    renderMeta(from, to, snaps);
    rerenderAll();
    if (typeof Deck !== "undefined") Deck.build();
    const link = document.getElementById("raw-link");
    if (dates.length) link.href = `data/${dates[dates.length-1]}.json`;
  } catch (e) {
    console.error(e);
    document.getElementById("data-meta").textContent = `Load error: ${e.message}`;
  }
}

async function bootstrap() {
  try { state.index = await loadIndex(); }
  catch (e) { document.getElementById("data-meta").textContent = `Could not load data index: ${e.message}`; return; }
  const latest = state.index.latest;
  if (!latest) { document.getElementById("data-meta").textContent = "No snapshots yet. Run scripts/daily_snapshot.py first."; return; }

  const end = parseYMD(latest);
  const start = parseYMD(latest); start.setDate(start.getDate()-6);
  document.getElementById("date-from").value = fmtYMD(start);
  document.getElementById("date-to").value   = fmtYMD(end);
  document.getElementById("single-day").value = latest;
  document.getElementById("month-picker").value = latest.slice(0,7);

  document.getElementById("apply-btn").addEventListener("click", refresh);

  document.querySelectorAll(".view-tab").forEach(t => t.addEventListener("click", () => {
    state.view = t.dataset.view;
    document.querySelectorAll(".view-tab").forEach(x => x.classList.toggle("active", x===t));
    document.querySelectorAll(".ctrl-group").forEach(g => g.classList.toggle("hidden", g.dataset.for !== state.view));
    refresh();
  }));

  document.querySelectorAll(".ch-tab").forEach(t => t.addEventListener("click", () => {
    state.channel = t.dataset.ch;
    document.querySelectorAll(".ch-tab").forEach(x => x.classList.toggle("active", x===t));
    rerenderAll();
  }));

  document.querySelectorAll(".dash-tab").forEach(t => t.addEventListener("click", () => switchTab(t.dataset.tab)));
  const liveBox = document.getElementById("an-live");
  if (liveBox) liveBox.addEventListener("change", () => runAnalyser(true));

  renderEntryPointControls();
  switchTab(state.tab);
  await refresh();
}
