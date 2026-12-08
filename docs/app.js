// =============================================================================
// AI Astro Lookup Dashboard — v2.4 (tabbed)
// Range / Day / Month views · tabs · KPI tiles · 10-stage ranking ·
// Day-wise multi-select · Split · Full funnels · Topics · Light/Dark theme
// =============================================================================

const ENTRY_POINTS = {
  M:   { title: "Menu Bar",             channel: "app", note: "utm_medium=menu_screen_item" },
  B:   { title: "Bottom Nav",           channel: "app", note: "utm_medium=bottom_bar" },
  N:   { title: "Notification (Push)",  channel: "app", note: "utm_medium=au_app + utm_source like %notification%" },
  Bn:  { title: "Banner (Story+Listing)", channel: "app", note: "flag_key LIKE top_banner_listing V1_7 — ⚠️ over-counts", warn: true },
  WBn: { title: "Banner (Web)",         channel: "web", note: "utmCampaign=au_ai_astro_talk · utmMedium=ai_astro_top_banner · utmSource=au_mweb" },
  WN:  { title: "Notification (Web)",   channel: "web", note: "utm_source=push_notification · utm_medium=au_web · utm_campaign=au-ai-astro-talk" },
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

const STAGE_PALETTE = ["#C8102E","#0F7B6C","#B45309","#6B4EFF","#1A1815","#A555CC","#E6963B","#2F8DEE","#D63384","#20C997"];

// =============================================================================
// STATE
// =============================================================================
const state = {
  index: null,
  cache: new Map(),
  view: "range",
  channel: "all",
  tab: "overview",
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
function initGoogle() {
  if (!window.google || !google.accounts || !google.accounts.oauth2) return false;
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CFG.GOOGLE_CLIENT_ID,
    scope: DRIVE_SCOPE + " email",
    callback: async (resp) => {
      if (resp.error || !resp.access_token) { showGate("Sign-in cancelled or failed."); return; }
      accessToken = resp.access_token;
      let email = null;
      try {
        const r = await fetch("https://www.googleapis.com/oauth2/v3/userinfo",
          { headers: { Authorization: `Bearer ${accessToken}` } });
        if (r.ok) email = (await r.json()).email;
      } catch {}
      try {
        state.store = await loadStore();
      } catch (e) {
        accessToken = null;
        showGate(e.message);
        return;
      }
      showApp(email);
      await bootstrap();
    },
  });
  return true;
}

window.addEventListener("DOMContentLoaded", () => {
  const btn = document.getElementById("gate-google");
  if (btn) btn.addEventListener("click", () => {
    if (!tokenClient && !initGoogle()) { showGate("Google sign-in is still loading, try again."); return; }
    tokenClient.requestAccessToken({ prompt: "" });
  });
  const logout = document.getElementById("logout-btn");
  if (logout) logout.addEventListener("click", () => {
    if (accessToken && window.google) google.accounts.oauth2.revoke(accessToken, () => {});
    accessToken = null; state.store = null; state.cache.clear();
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
function tooltipCfg() {
  return {
    backgroundColor: "#1A1815", titleColor: "#F4EBE0", bodyColor: "#F4EBE0",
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
    backgroundColor: STAGE_PALETTE[i % STAGE_PALETTE.length], borderRadius: 4,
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
    data: { labels: items.map(i=>i.title), datasets: [{ label: "Connected", data: items.map(i=>i.val), backgroundColor: color, borderRadius: 4 }] },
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
// TOPICS (Claude-tagged from conversation content)
// =============================================================================
function topicRowsFor(snap) {
  const t = snap && snap.topics;
  if (!t) return [];
  // Channel filter only: the table already splits by astrologer
  return (t.rows || []).filter(r => state.channel === "all" || r.platform === state.channel);
}
function renderTopics(dates, snaps) {
  const labels = {};
  let total = 0, untagged = 0, daysTagged = 0, model = "";
  const byTopic = {}, byTopicCh = { app: {}, web: {} }, byAstro = {}, astroTotals = {}, chTotals = { app: 0, web: 0 };
  const dur = {};
  for (const snap of snaps) {
    if (!snap.topics) continue;
    daysTagged++;
    Object.assign(labels, snap.topics.labels || {});
    model = snap.topics.model || model;
    untagged += snap.topics.untagged || 0;
    for (const r of topicRowsFor(snap)) {
      total += r.count;
      byTopic[r.topic] = (byTopic[r.topic] || 0) + r.count;
      if (byTopicCh[r.platform]) { byTopicCh[r.platform][r.topic] = (byTopicCh[r.platform][r.topic] || 0) + r.count; chTotals[r.platform] += r.count; }
      byAstro[r.astrologer] = byAstro[r.astrologer] || {};
      byAstro[r.astrologer][r.topic] = (byAstro[r.astrologer][r.topic] || 0) + r.count;
      astroTotals[r.astrologer] = (astroTotals[r.astrologer] || 0) + r.count;
      if (r.type === "call") { dur[r.topic] = dur[r.topic] || [0, 0]; dur[r.topic][0] += r.dur_total || 0; dur[r.topic][1] += r.dur_count || 0; }
    }
  }
  const tag = document.getElementById("range-tag-topics");
  if (tag) tag.textContent = dates.length ? `${dates[0]} → ${dates[dates.length-1]}` : "";
  const caveat = document.getElementById("topics-caveat");
  const insight = document.getElementById("topic-insight");
  const label = k => labels[k] || k;
  destroyChart("topics"); destroyChart("topic-trend");
  if (!daysTagged || !total) {
    caveat.textContent = "No topic tags for these days yet. They appear after the daily job runs with an Anthropic API key in astro-config.json.";
    insight.textContent = "";
    document.getElementById("topic-thead-row").innerHTML = "";
    document.getElementById("topic-tbody").innerHTML = "";
    return;
  }
  // "No real question" is shown in the caveat, not ranked with real topics
  const noContent = byTopic.no_content || 0;
  const real = total - noContent;
  const ranked = Object.entries(byTopic).filter(([k]) => k !== "no_content").sort((a, b) => b[1] - a[1]);
  const pct = (n, d) => d ? (100 * n / d) : 0;

  caveat.textContent = `${fmt(total)} conversations tagged on ${daysTagged} of ${dates.length} day(s) by ${model}. ` +
    `${fmt(noContent)} (${fmtPct(pct(noContent, total))}) had no real question and are left out of the shares.` +
    (untagged ? ` ${fmt(untagged)} could not be tagged.` : "");

  // Callouts: top topic, and the biggest mover between the first and second half of the range
  const parts = [];
  if (ranked.length) parts.push(`<strong>${escapeHtml(label(ranked[0][0]))}</strong> is the top topic at ${fmtPct(pct(ranked[0][1], real))} of conversations.`);
  const tagged = snaps.filter(s => s.topics);
  if (tagged.length >= 4) {
    const half = Math.floor(tagged.length / 2);
    const share = list => { const c = {}; let t = 0; for (const s of list) for (const r of topicRowsFor(s)) { if (r.topic === "no_content") continue; c[r.topic] = (c[r.topic] || 0) + r.count; t += r.count; } return { c, t }; };
    const A = share(tagged.slice(0, half)), B = share(tagged.slice(half));
    let best = null;
    for (const [k] of ranked) {
      const d = pct(B.c[k] || 0, B.t) - pct(A.c[k] || 0, A.t);
      if (!best || Math.abs(d) > Math.abs(best.d)) best = { k, d, a: pct(A.c[k] || 0, A.t), b: pct(B.c[k] || 0, B.t) };
    }
    if (best && Math.abs(best.d) >= 2) parts.push(`<strong>${escapeHtml(label(best.k))}</strong> ${best.d > 0 ? "rose" : "fell"} from ${fmtPct(best.a)} to ${fmtPct(best.b)} between the first and second half of this range.`);
  }
  if (state.channel === "all" && chTotals.app && chTotals.web && ranked.length) {
    let gap = null;
    for (const [k] of ranked.slice(0, 6)) {
      const d = pct(byTopicCh.app[k] || 0, chTotals.app) - pct(byTopicCh.web[k] || 0, chTotals.web);
      if (!gap || Math.abs(d) > Math.abs(gap.d)) gap = { k, d };
    }
    if (gap && Math.abs(gap.d) >= 3) parts.push(`<strong>${escapeHtml(label(gap.k))}</strong> is ${Math.abs(gap.d).toFixed(1)} points more common on ${gap.d > 0 ? "App" : "Web"}.`);
  }
  insight.innerHTML = parts.join(" ");

  // Share bar
  const canvas = document.getElementById("chart-topics");
  if (canvas) state.charts.topics = new Chart(canvas, {
    type: "bar",
    data: { labels: ranked.map(([k]) => label(k)), datasets: [{ label: "Share", data: ranked.map(([, v]) => +pct(v, real).toFixed(1)), backgroundColor: "#6B4EFF", borderRadius: 4 }] },
    options: { indexAxis: "y", responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { ...tooltipCfg(), callbacks: { label: c => `${c.raw}% · ${fmt(ranked[c.dataIndex][1])} conversations` } } },
      scales: {
        x: { beginAtZero: true, grid: { color: cssVar("--grid") }, ticks: { callback: v => v + "%", font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted") } },
        y: { grid: { display: false }, ticks: { font: { family: "Inter", size: 12, weight: "500" }, color: cssVar("--ink") } },
      } },
  });

  // Daily share trend, top 6
  const top = ranked.slice(0, 6).map(([k]) => k);
  const datasets = top.map((k, i) => ({
    label: label(k),
    data: snaps.map(s => {
      if (!s.topics) return null;
      let c = 0, t = 0;
      for (const r of topicRowsFor(s)) { if (r.topic === "no_content") continue; t += r.count; if (r.topic === k) c += r.count; }
      return t ? +pct(c, t).toFixed(1) : null;
    }),
    borderColor: STAGE_PALETTE[i % STAGE_PALETTE.length], backgroundColor: STAGE_PALETTE[i % STAGE_PALETTE.length] + "22",
    tension: 0.35, borderWidth: 2, pointRadius: 3, pointHoverRadius: 6, spanGaps: true,
  }));
  const tc = document.getElementById("chart-topic-trend");
  if (tc) state.charts["topic-trend"] = new Chart(tc, {
    type: "line", data: { labels: dates, datasets },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "top", align: "end", labels: { font: { family: "Inter", size: 11 }, usePointStyle: true, boxWidth: 8, padding: 10 } },
        tooltip: { ...tooltipCfg(), callbacks: { label: c => `${c.dataset.label}: ${c.raw}%` } } },
      scales: {
        x: { grid: { display: false }, ticks: { font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted"), maxRotation: 35 } },
        y: { beginAtZero: true, grid: { color: cssVar("--grid") }, ticks: { callback: v => v + "%", font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted") } },
      } },
  });

  // Table: topic × (overall, app, web, avg call, each astrologer)
  const astros = Object.keys(astroTotals).sort((a, b) => astroTotals[b] - astroTotals[a]);
  const showCh = state.channel === "all";
  const realOf = (counts, tot) => tot - (counts.no_content || 0);
  document.getElementById("topic-thead-row").innerHTML =
    `<th>Topic</th><th class="num">Conversations</th><th class="num">Share</th>` +
    (showCh ? `<th class="num">App</th><th class="num">Web</th>` : "") +
    `<th class="num">Avg call</th>` + astros.map(a => `<th class="num">${escapeHtml(a)}</th>`).join("");
  document.getElementById("topic-tbody").innerHTML = ranked.map(([k, v]) => {
    const d = dur[k];
    return `<tr><td>${escapeHtml(label(k))}</td><td class="num">${fmt(v)}</td><td class="num">${fmtPct(pct(v, real))}</td>` +
      (showCh ? `<td class="num">${fmtPct(pct(byTopicCh.app[k] || 0, realOf(byTopicCh.app, chTotals.app)))}</td><td class="num">${fmtPct(pct(byTopicCh.web[k] || 0, realOf(byTopicCh.web, chTotals.web)))}</td>` : "") +
      `<td class="num">${d && d[1] ? fmtDuration(d[0] / d[1]) : "—"}</td>` +
      astros.map(a => `<td class="num">${fmtPct(pct(byAstro[a][k] || 0, realOf(byAstro[a], astroTotals[a])))}</td>`).join("") + `</tr>`;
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
// TAB SWITCH
// =============================================================================
function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll(".dash-tab").forEach(b => b.classList.toggle("active", b.dataset.tab===tab));
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("hidden", p.dataset.tab!==tab));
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
  renderTopics(state.lastDates, state.lastSnaps);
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

  renderEntryPointControls();
  await refresh();
}
