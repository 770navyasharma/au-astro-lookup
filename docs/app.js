// =============================================================================
// AI Astro Lookup Dashboard — v2
// Range / Day / Month views · KPI tiles · Entry-point ranking · Split ·
// Day-wise funnel · Duration · Top Categories · Full per-EP funnels (App + Web)
// =============================================================================

// -----------------------------------------------------------------------------
// USERS — username + SHA-256 of password. Generate hashes via gen-pw-hash.html
// -----------------------------------------------------------------------------
const USERS = [
  { username: "navya", hash: "a046d5f2b5191ab02a4715f9f1aabecc76d3de54df09a852621605b075165218" },
  { username: "purav", hash: "1c7836ba5ac6d42477bb0d61c2ea26c956fc8578eb9b1fc58c9720bae7964a6f" },
  { username: "guest", hash: "1a880046bfcc30d45b4d7aa9ff2df382b8ac138cec0192b34cb84883c5613912" },
];

// Entry-point metadata (must match pinot_queries.py ENTRY_POINTS keys)
const ENTRY_POINTS = {
  M:   { title: "Menu Bar",             channel: "app", note: "utm_medium=menu_screen_item" },
  B:   { title: "Bottom Nav",           channel: "app", note: "utm_medium=bottom_bar" },
  N:   { title: "Notification (Push)",  channel: "app", note: "utm_medium=au_app + utm_source like %notification%" },
  Bn:  { title: "Banner (Story+Listing)", channel: "app", note: "flag_key=top_banner_listing V1_7 — ⚠️ over-counts", warn: true },
  WBn: { title: "Banner (Web)",         channel: "web", note: "utmCampaign=au_ai_astro_talk · utmMedium=ai_astro_top_banner · utmSource=au_mweb" },
  WN:  { title: "Notification (Web)",   channel: "web", note: "utmSource LIKE %notification%" },
};

// Map entry-step keys in Pinot output back to label
const ENTRY_KEYS = {
  M: "menu_click", B: "bottom_nav_click", N: "notif_open", Bn: "banner_click",
  WBn: "banner_click_web", WN: "notif_land_web",
};

// Full funnel stages — LI + NLI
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

// Rank-table / split stages (collapsed labels)
const RANK_STAGES = [
  { label: "Entry",     keys: { li: "s1_{entry}", nli: "s1_{entry}" } },
  { label: "Listing",   keys: { li: "s2_listing_view", nli: "s2_listing_view" } },
  { label: "Click",     keys: { li: ["s3_call_click","s3_chat_click"], nli: ["s3_call_click","s3_chat_click"] } },
  { label: "Connected", keys: { li: ["s4_call_connected","s4_chat_connected"], nli: ["s6_call_connected","s6_chat_connected"] } },
  { label: "Completed", keys: { li: ["s5_call_completed","s5_chat_completed"], nli: ["s7_call_completed","s7_chat_completed"] } },
];

// =============================================================================
// STATE
// =============================================================================
const state = {
  index: null,
  cache: new Map(),
  view: "range",                 // range | day | month
  channel: "all",                // all | app | web
  selectedEps: new Set(["M", "B", "N", "Bn", "WBn", "WN"]),
  dailyStageLabel: "Entry",
  stageFilters: {},
  charts: {},
  lastAgg: null,
  lastDates: [],
  lastSnaps: [],
};

// =============================================================================
// LOGIN GATE
// =============================================================================
async function sha256(s) {
  const buf = new TextEncoder().encode(s);
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, "0")).join("");
}
function findUser(u) {
  const name = (u || "").trim().toLowerCase();
  return USERS.find(x => x.username.toLowerCase() === name) || null;
}
function showGate() {
  document.getElementById("gate").classList.remove("hidden");
  document.getElementById("app").classList.add("hidden");
  const u = document.getElementById("gate-user"); if (u) { u.value = ""; u.focus(); }
  const p = document.getElementById("gate-pw"); if (p) p.value = "";
}
function showApp(username) {
  document.getElementById("gate").classList.add("hidden");
  document.getElementById("app").classList.remove("hidden");
  const chip = document.getElementById("user-chip");
  if (chip) chip.textContent = username ? `Signed in as ${username}` : "";
}
document.getElementById("gate-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const rawU = document.getElementById("gate-user").value;
  const rawP = document.getElementById("gate-pw").value;
  const err = document.getElementById("gate-err");
  err.textContent = "";
  const user = findUser(rawU);
  const h = await sha256((rawP || "").trim());
  if (user && h === user.hash.toLowerCase()) {
    try { sessionStorage.setItem("au_auth", "1"); sessionStorage.setItem("au_user", user.username); } catch {}
    showApp(user.username);
    await bootstrap();
  } else {
    err.textContent = "Wrong username or password.";
  }
});
document.addEventListener("DOMContentLoaded", () => {
  const btn = document.getElementById("logout-btn");
  if (btn) btn.addEventListener("click", () => {
    try { sessionStorage.removeItem("au_auth"); sessionStorage.removeItem("au_user"); } catch {}
    showGate();
  });
  // Theme toggle — persists in localStorage, flips data-theme on <html>
  const themeBtn = document.getElementById("theme-toggle");
  const themeIcon = themeBtn ? themeBtn.querySelector(".theme-icon") : null;
  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    if (themeIcon) themeIcon.textContent = t === "light" ? "🌙" : "☀️";
    // Redraw charts so their grid/text colors match the new theme
    if (state.lastSnaps && state.lastSnaps.length) {
      const agg = aggregateSnaps(state.lastSnaps);
      renderRank(agg); renderSplit(agg); renderDaily(state.lastDates, state.lastSnaps);
      renderCategories(agg); renderEntryFunnels(agg);
    }
  }
  const saved = (() => { try { return localStorage.getItem("au_theme"); } catch { return null; } })() || "light";
  applyTheme(saved);
  if (themeBtn) themeBtn.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") || "light";
    const next = cur === "light" ? "dark" : "light";
    try { localStorage.setItem("au_theme", next); } catch {}
    applyTheme(next);
  });
}, { once: true });
try {
  if (sessionStorage.getItem("au_auth") === "1") {
    const saved = sessionStorage.getItem("au_user");
    const user = findUser(saved);
    if (user) {
      showApp(user.username);
      window.addEventListener("DOMContentLoaded", bootstrap, { once: true });
    } else {
      sessionStorage.removeItem("au_auth"); sessionStorage.removeItem("au_user");
    }
  }
} catch {}

// =============================================================================
// DATA
// =============================================================================
async function loadIndex() {
  const r = await fetch("data/index.json", { cache: "no-store" });
  if (!r.ok) throw new Error("Could not load data/index.json");
  return r.json();
}
async function loadDate(date) {
  if (state.cache.has(date)) return state.cache.get(date);
  const r = await fetch(`data/${date}.json`, { cache: "no-store" });
  if (!r.ok) throw new Error(`Could not load data/${date}.json`);
  const d = await r.json();
  state.cache.set(date, d);
  return d;
}
function fmtYMD(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function parseYMD(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function datesInRange(from, to) {
  const out = []; const end = parseYMD(to); let d = parseYMD(from);
  while (d <= end) { out.push(fmtYMD(d)); d.setDate(d.getDate() + 1); }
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
    astrologers: {}, dur: { web: [], app: [], overall: [] }, pinot: {}, categories: {},
    totals: { app_calls: 0, app_chats: 0, web_calls: 0, web_chats: 0 },
    installs: 0, install_users: 0,
    repeat: { overall: [], app: [], web: [] },
    raw_total: 0,
  };
}

function aggregateSnaps(snaps) {
  const agg = emptyAgg();

  for (const s of snaps) {
    // -------- Yukti --------
    if (s.yukti) {
      const y = s.yukti;
      for (const a of (y.astrologers || [])) {
        const key = `${a.name}||${a.platform}`;
        if (!agg.astrologers[key]) agg.astrologers[key] = { name: a.name, platform: a.platform, calls: 0, chats: 0 };
        agg.astrologers[key].calls += a.calls || 0;
        agg.astrologers[key].chats += a.chats || 0;
      }
      if (y.totals) {
        agg.totals.app_calls += y.totals.app_calls || 0;
        agg.totals.app_chats += y.totals.app_chats || 0;
        agg.totals.web_calls += y.totals.web_calls || 0;
        agg.totals.web_chats += y.totals.web_chats || 0;
      }
      const n = y.raw_count || 0;
      if (y.avg_duration) {
        if (y.avg_duration.web)     agg.dur.web.push([y.avg_duration.web, n]);
        if (y.avg_duration.app)     agg.dur.app.push([y.avg_duration.app, n]);
        if (y.avg_duration.overall) agg.dur.overall.push([y.avg_duration.overall, n]);
      }
      // Categories
      for (const c of (y.categories || [])) {
        agg.categories[c.name] = (agg.categories[c.name] || 0) + (c.count || 0);
      }
      // Repeat rate (weighted by raw_count per platform where available)
      const st = y.stats || {};
      if (st.repeat_percentage_overall != null) {
        agg.repeat.overall.push([Number(st.repeat_percentage_overall) || 0, n]);
      } else if (st.repeat_percentage != null) {
        // legacy snapshot shape
        agg.repeat.overall.push([Number(st.repeat_percentage) || 0, n]);
      }
      if (st.repeat_percentage_app != null) {
        agg.repeat.app.push([Number(st.repeat_percentage_app) || 0, y.raw_count_app || 0]);
      }
      if (st.repeat_percentage_web != null) {
        agg.repeat.web.push([Number(st.repeat_percentage_web) || 0, y.raw_count_web || 0]);
      }
      agg.raw_total += n;
    }

    // -------- Pinot --------
    if (s.pinot) {
      for (const [k, v] of Object.entries(s.pinot)) {
        if (!v || typeof v !== "object" || Array.isArray(v)) continue;
        if (!agg.pinot[k]) agg.pinot[k] = {};
        for (const [m, val] of Object.entries(v)) {
          agg.pinot[k][m] = (agg.pinot[k][m] || 0) + (Number(val) || 0);
        }
      }
      // Installs: shape = { installs, install_users }
      if (s.pinot.installs) {
        agg.installs      += Number(s.pinot.installs.installs || 0);
        agg.install_users += Number(s.pinot.installs.install_users || 0);
      }
    }
  }

  const weighted = (arr) => {
    const totalN = arr.reduce((a, [, n]) => a + n, 0);
    if (totalN === 0) return 0;
    return Math.round(arr.reduce((a, [v, n]) => a + v * n, 0) / totalN * 10) / 10;
  };
  agg.duration = {
    web: weighted(agg.dur.web),
    app: weighted(agg.dur.app),
    overall: weighted(agg.dur.overall),
  };
  agg.repeat_rate = {
    overall: weighted(agg.repeat.overall),
    app: weighted(agg.repeat.app),
    web: weighted(agg.repeat.web),
  };
  agg.astrologers = Object.values(agg.astrologers).sort((a, b) =>
    a.name.localeCompare(b.name) || a.platform.localeCompare(b.platform)
  );
  return agg;
}

// =============================================================================
// FORMATTING
// =============================================================================
function fmt(n) {
  if (n == null || isNaN(n)) return "—";
  return Number(n).toLocaleString("en-IN");
}
function fmtDuration(seconds) {
  if (!seconds || seconds === 0) return "—";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (m === 0) return `${s}<small>s</small>`;
  return `${m}<small>m ${s}s</small>`;
}
function fmtPct(n) { if (n == null || isNaN(n)) return "—"; return `${Number(n).toFixed(1)}%`; }
function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// =============================================================================
// KPI TILES
// =============================================================================
function renderKPIs(agg, dates) {
  const n = dates.length || 1;
  const ch = state.channel;

  const calls = ch === "app" ? agg.totals.app_calls
              : ch === "web" ? agg.totals.web_calls
              : agg.totals.app_calls + agg.totals.web_calls;
  const chats = ch === "app" ? agg.totals.app_chats
              : ch === "web" ? agg.totals.web_chats
              : agg.totals.app_chats + agg.totals.web_chats;
  const dur   = ch === "app" ? agg.duration.app
              : ch === "web" ? agg.duration.web
              : agg.duration.overall;
  const repeat = ch === "app" ? agg.repeat_rate.app
               : ch === "web" ? agg.repeat_rate.web
               : agg.repeat_rate.overall;

  const callsPerDay = Math.round(calls / n);
  const chatsPerDay = Math.round(chats / n);
  const durPerDay = dur; // duration is already an average, not a sum

  const installsNum = agg.installs || 0;
  const installsPerDay = Math.round(installsNum / n);

  const tiles = [
    { label: "Total Calls",       value: fmt(calls),         sub: `${fmt(callsPerDay)} / day` },
    { label: "Total Chats",       value: fmt(chats),         sub: `${fmt(chatsPerDay)} / day` },
    { label: "Avg Call Duration", value: fmtDuration(dur),   sub: `${n} day${n>1?"s":""}` },
    { label: "Avg Call / Day",    value: fmtDuration(durPerDay), sub: "per completed call" },
    { label: "App Installs",      value: fmt(installsNum),   sub: `${fmt(installsPerDay)} / day` },
    { label: "Repeat Rate",       value: fmtPct(repeat),     sub: "returning users" },
  ];

  const g = document.getElementById("kpi-grid");
  g.innerHTML = tiles.map(t => `
    <div class="kpi-tile">
      <span class="kpi-label">${t.label}</span>
      <span class="kpi-value">${t.value}</span>
      <span class="kpi-sub">${t.sub}</span>
    </div>
  `).join("");
}

// =============================================================================
// ASTROLOGER TABLE
// =============================================================================
function renderAstro(agg) {
  const tbody = document.getElementById("astro-tbody");
  const tfoot = document.getElementById("astro-tfoot");

  const rows = agg.astrologers.filter(a => {
    if (state.channel === "app") return a.platform === "app";
    if (state.channel === "web") return a.platform === "web";
    return true;
  });

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty-msg">No Yukti rows for this channel &amp; range.</td></tr>`;
    tfoot.innerHTML = "";
    return;
  }
  tbody.innerHTML = rows.map(a => `
    <tr>
      <td>${escapeHtml(a.name)}</td>
      <td><span class="platform-badge ${a.platform}">${a.platform}</span></td>
      <td class="num">${fmt(a.chats)}</td>
      <td class="num">${fmt(a.calls)}</td>
      <td class="num">${fmt((a.chats||0)+(a.calls||0))}</td>
    </tr>
  `).join("");

  const totals = rows.reduce((acc, a) => {
    acc[a.platform] = acc[a.platform] || { chats: 0, calls: 0 };
    acc[a.platform].chats += a.chats; acc[a.platform].calls += a.calls;
    acc.all.chats += a.chats; acc.all.calls += a.calls;
    return acc;
  }, { all: { chats: 0, calls: 0 } });

  const foot = [];
  if (totals.app) foot.push(`<tr><td><strong>Total App</strong></td><td><span class="platform-badge app">app</span></td><td class="num">${fmt(totals.app.chats)}</td><td class="num">${fmt(totals.app.calls)}</td><td class="num">${fmt(totals.app.chats+totals.app.calls)}</td></tr>`);
  if (totals.web) foot.push(`<tr><td><strong>Total Web</strong></td><td><span class="platform-badge web">web</span></td><td class="num">${fmt(totals.web.chats)}</td><td class="num">${fmt(totals.web.calls)}</td><td class="num">${fmt(totals.web.chats+totals.web.calls)}</td></tr>`);
  foot.push(`<tr><td><strong>Grand Total</strong></td><td>—</td><td class="num"><strong>${fmt(totals.all.chats)}</strong></td><td class="num"><strong>${fmt(totals.all.calls)}</strong></td><td class="num"><strong>${fmt(totals.all.chats+totals.all.calls)}</strong></td></tr>`);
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
// HELPER: sum a list of stage keys for an EP cohort block
// =============================================================================
function sumKeys(block, keys, entryKey) {
  if (!block) return 0;
  if (!Array.isArray(keys)) keys = [keys];
  let n = 0;
  for (const k of keys) {
    const col = k.replace("{entry}", entryKey);
    n += Number(block[col] || 0);
  }
  return n;
}

// Return EPs filtered by current channel selection
function epsForChannel() {
  return Object.keys(ENTRY_POINTS).filter(ep => {
    if (state.channel === "all") return true;
    return ENTRY_POINTS[ep].channel === state.channel;
  });
}

// =============================================================================
// ENTRY-POINT RANKING (combined LI + NLI per EP, each stage)
// =============================================================================
function computeEpStageMatrix(agg) {
  const eps = epsForChannel();
  const rows = eps.map(ep => {
    const entryKey = ENTRY_KEYS[ep];
    const li  = agg.pinot[`ep_${ep}_li`]  || {};
    const nli = agg.pinot[`ep_${ep}_nli`] || {};
    const stages = {};
    for (const s of RANK_STAGES) {
      const liVal  = sumKeys(li,  s.keys.li,  entryKey);
      const nliVal = sumKeys(nli, s.keys.nli, entryKey);
      stages[s.label] = liVal + nliVal;
    }
    return { ep, title: ENTRY_POINTS[ep].title, channel: ENTRY_POINTS[ep].channel, stages };
  });
  // Sort descending by Entry
  rows.sort((a, b) => (b.stages.Entry || 0) - (a.stages.Entry || 0));
  return rows;
}

function renderRank(agg) {
  const rows = computeEpStageMatrix(agg);

  // Table
  const tbody = document.getElementById("rank-tbody");
  tbody.innerHTML = rows.map(r => {
    const e2e = r.stages.Entry > 0 ? (r.stages.Completed / r.stages.Entry * 100).toFixed(1) : "0.0";
    return `<tr>
      <td>${escapeHtml(r.title)} <span class="ch-dot ${r.channel}">${r.channel}</span></td>
      <td class="num">${fmt(r.stages.Entry)}</td>
      <td class="num">${fmt(r.stages.Listing)}</td>
      <td class="num">${fmt(r.stages.Click)}</td>
      <td class="num">${fmt(r.stages.Connected)}</td>
      <td class="num">${fmt(r.stages.Completed)}</td>
      <td class="num"><strong>${e2e}%</strong></td>
    </tr>`;
  }).join("") || `<tr><td colspan="7" class="empty-msg">No funnel data for this channel.</td></tr>`;

  // Grouped-bar chart
  destroyChart("rank");
  const canvas = document.getElementById("chart-rank");
  if (!canvas || rows.length === 0) return;
  const labels = rows.map(r => r.title);
  const palette = ["#C8102E", "#0F7B6C", "#B45309", "#6B4EFF", "#1A1815"];
  const datasets = RANK_STAGES.map((s, i) => ({
    label: s.label,
    data: rows.map(r => r.stages[s.label] || 0),
    backgroundColor: palette[i % palette.length],
    borderRadius: 4,
  }));
  state.charts.rank = new Chart(canvas, {
    type: "bar",
    data: { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: "top", align: "end", labels: { font: { family: "Inter", size: 12 }, usePointStyle: true, boxWidth: 8, padding: 14 } },
        tooltip: tooltipCfg(),
      },
      scales: {
        x: { ticks: { font: { family: "Inter", size: 11, weight: "500" }, color: cssVar("--ink"), autoSkip: false, maxRotation: 20 }, grid: { display: false } },
        y: { beginAtZero: true, ticks: { font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted") }, grid: { color: cssVar("--grid") } },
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
    const calls = (Number(li.s4_call_connected || 0) + Number(nli.s6_call_connected || 0));
    const chats = (Number(li.s4_chat_connected || 0) + Number(nli.s6_chat_connected || 0));
    callsBy.push({ title: ENTRY_POINTS[ep].title, channel: ENTRY_POINTS[ep].channel, val: calls });
    chatsBy.push({ title: ENTRY_POINTS[ep].title, channel: ENTRY_POINTS[ep].channel, val: chats });
  }
  callsBy.sort((a, b) => b.val - a.val);
  chatsBy.sort((a, b) => b.val - a.val);

  drawHBar("chart-split-calls", callsBy, "#C8102E", "split-calls");
  drawHBar("chart-split-chats", chatsBy, "#0F7B6C", "split-chats");
}

function drawHBar(canvasId, items, color, chartKey) {
  destroyChart(chartKey);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const labels = items.map(i => i.title);
  const data   = items.map(i => i.val);
  state.charts[chartKey] = new Chart(canvas, {
    type: "bar",
    data: { labels, datasets: [{ label: "Connected", data, backgroundColor: color, borderRadius: 4 }] },
    options: {
      indexAxis: "y",
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: tooltipCfg(),
        datalabels: false,
      },
      scales: {
        x: { beginAtZero: true, grid: { color: cssVar("--grid") }, ticks: { font: { family: "JetBrains Mono", size: 11 } } },
        y: { grid: { display: false }, ticks: { font: { family: "Inter", size: 12, weight: "500" }, color: cssVar("--ink") } },
      },
    },
  });
}

// =============================================================================
// DAY-WISE FUNNEL SERIES
// =============================================================================
function renderDaily(dates, snaps) {
  // Stage chooser pills
  const chooser = document.getElementById("stage-chooser");
  const stageLabels = ["Entry", "Listing", "Click", "Connected", "Completed"];
  if (!stageLabels.includes(state.dailyStageLabel)) state.dailyStageLabel = "Entry";
  chooser.innerHTML = stageLabels.map(l =>
    `<button class="stage-chip ${l === state.dailyStageLabel ? "on" : ""}" data-stage="${l}">${l}</button>`
  ).join("");
  chooser.querySelectorAll(".stage-chip").forEach(b => b.addEventListener("click", () => {
    state.dailyStageLabel = b.dataset.stage;
    renderDaily(state.lastDates, state.lastSnaps);
  }));

  // Build series: one dataset per selected EP
  const eps = epsForChannel();
  const palette = ["#C8102E", "#0F7B6C", "#B45309", "#6B4EFF", "#1A1815", "#A555CC"];
  const stageDef = RANK_STAGES.find(s => s.label === state.dailyStageLabel);

  const datasets = eps.map((ep, i) => {
    const entryKey = ENTRY_KEYS[ep];
    const data = snaps.map(s => {
      const li  = (s.pinot && s.pinot[`ep_${ep}_li`])  || {};
      const nli = (s.pinot && s.pinot[`ep_${ep}_nli`]) || {};
      return sumKeys(li, stageDef.keys.li, entryKey) + sumKeys(nli, stageDef.keys.nli, entryKey);
    });
    return {
      label: ENTRY_POINTS[ep].title,
      data,
      borderColor: palette[i % palette.length],
      backgroundColor: palette[i % palette.length] + "22",
      tension: 0.35, borderWidth: 2, pointRadius: 3, pointHoverRadius: 6,
    };
  });

  destroyChart("daily");
  const canvas = document.getElementById("chart-daily");
  if (!canvas) return;
  state.charts.daily = new Chart(canvas, {
    type: "line",
    data: { labels: dates, datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "top", align: "end", labels: { font: { family: "Inter", size: 12 }, usePointStyle: true, boxWidth: 8, padding: 12 } },
        tooltip: tooltipCfg(),
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted"), maxRotation: 35 } },
        y: { beginAtZero: true, grid: { color: cssVar("--grid") }, ticks: { font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted") } },
      },
    },
  });
}

// =============================================================================
// TOP CATEGORIES
// =============================================================================
function renderCategories(agg) {
  const entries = Object.entries(agg.categories || {})
    .filter(([k, _]) => k && k !== "Uncategorized")
    .sort((a, b) => b[1] - a[1]).slice(0, 10);

  const caveat = document.getElementById("cats-caveat");
  if (!entries.length) {
    caveat.textContent = "No category data yet. Yukti scraper now captures the `category` field per conversation — will fill from the next snapshot onward.";
    destroyChart("cats");
    return;
  }
  caveat.textContent = "";

  destroyChart("cats");
  const canvas = document.getElementById("chart-cats");
  if (!canvas) return;
  state.charts.cats = new Chart(canvas, {
    type: "bar",
    data: {
      labels: entries.map(([k]) => k),
      datasets: [{ label: "Conversations", data: entries.map(([, v]) => v), backgroundColor: "#6B4EFF", borderRadius: 4 }],
    },
    options: {
      indexAxis: "y",
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: tooltipCfg() },
      scales: {
        x: { beginAtZero: true, grid: { color: cssVar("--grid") }, ticks: { font: { family: "JetBrains Mono", size: 11 } } },
        y: { grid: { display: false }, ticks: { font: { family: "Inter", size: 12, weight: "500" }, color: cssVar("--ink") } },
      },
    },
  });
}

// =============================================================================
// FULL ENTRY-POINT FUNNELS (one card per EP)
// =============================================================================
function renderEntryPointControls() {
  const cont = document.getElementById("ep-controls");
  cont.innerHTML = Object.entries(ENTRY_POINTS).map(([ep, meta]) =>
    `<label class="ep-check">
      <input type="checkbox" value="${ep}" ${state.selectedEps.has(ep) ? "checked" : ""}>
      <span>${escapeHtml(meta.title)} <em class="ch-dot ${meta.channel}">${meta.channel}</em></span>
    </label>`
  ).join("");
  cont.querySelectorAll("input").forEach(cb => {
    cb.addEventListener("change", () => {
      if (cb.checked) state.selectedEps.add(cb.value);
      else state.selectedEps.delete(cb.value);
      renderEntryFunnels(state.lastAgg);
    });
  });
}

function renderEntryFunnels(agg) {
  state.lastAgg = agg;
  const area = document.getElementById("funnel-area");
  const visible = Array.from(state.selectedEps).filter(ep => {
    if (state.channel === "all") return true;
    return ENTRY_POINTS[ep].channel === state.channel;
  });
  if (!visible.length) {
    area.innerHTML = `<p class="empty-msg">Select at least one entry point for this channel.</p>`;
    Object.keys(state.charts).filter(k => k.startsWith("ep-")).forEach(destroyChart);
    return;
  }

  area.innerHTML = visible.map(ep => {
    const meta = ENTRY_POINTS[ep];
    const idData = agg.pinot[`ep_${ep}_id`];
    const idStr = idData ? `${fmt(idData.unique_users)} unique entries` : "no identification data";
    if (!state.stageFilters[ep]) {
      state.stageFilters[ep] = new Set(ALL_STAGES.map(s => s.label));
    }
    const stagePills = ALL_STAGES.map(s => `
      <label class="stage-pill">
        <input type="checkbox" value="${s.label}" data-ep="${ep}" ${state.stageFilters[ep].has(s.label) ? "checked" : ""}>
        <span>${s.label}</span>
      </label>
    `).join("");

    return `
      <div class="ep-card${meta.warn ? " warn" : ""}">
        <div class="ep-card-header">
          <h3>${escapeHtml(meta.title)}</h3>
          <span class="ch-dot ${meta.channel}">${meta.channel}</span>
        </div>
        <p class="ep-meta">${idStr} · <code>${escapeHtml(meta.note)}</code></p>
        ${meta.warn ? `<p class="ep-warning">⚠️ V1_7 flag attributes every event from a variant-user to the banner. Directional, not exact.</p>` : ""}
        <div class="stage-filter"><span class="stage-filter-label">Show events:</span>${stagePills}</div>
        <div class="chart-wrap"><canvas id="chart-ep-${ep}"></canvas></div>
      </div>
    `;
  }).join("");

  visible.forEach(ep => {
    document.querySelectorAll(`input[data-ep="${ep}"]`).forEach(cb => {
      cb.addEventListener("change", (e) => {
        if (e.target.checked) state.stageFilters[ep].add(e.target.value);
        else state.stageFilters[ep].delete(e.target.value);
        drawFunnelChart(ep);
      });
    });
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

  const visibleStages = ALL_STAGES.filter(s => state.stageFilters[ep].has(s.label));
  const labels = visibleStages.map(s => s.label);
  const liData  = visibleStages.map(s => s.liKey  ? (Number(li [s.liKey.replace("{entry}", entryKey)]  || 0)) : null);
  const nliData = visibleStages.map(s => s.nliKey ? (Number(nli[s.nliKey.replace("{entry}", entryKey)] || 0)) : null);

  if (visibleStages.length === 0) return;

  state.charts[key] = new Chart(canvas, {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: `Logged-in (${fmt(liEntry)} entries)`, data: liData,
          borderColor: "#C8102E", backgroundColor: "rgba(200,16,46,0.12)",
          tension: 0.4, fill: true, spanGaps: true, pointRadius: 5, pointHoverRadius: 8, borderWidth: 2.5, pointBackgroundColor: "#C8102E" },
        { label: `Non-logged-in (${fmt(nliEntry)} entries)`, data: nliData,
          borderColor: "#0F7B6C", backgroundColor: "rgba(15,123,108,0.12)",
          tension: 0.4, fill: true, spanGaps: true, pointRadius: 5, pointHoverRadius: 8, borderWidth: 2.5, pointBackgroundColor: "#0F7B6C" },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "top", align: "end", labels: { font: { family: "Inter", size: 12 }, usePointStyle: true, boxWidth: 8, padding: 14 } },
        tooltip: {
          ...tooltipCfg(),
          callbacks: {
            label: (ctx) => {
              const val = ctx.parsed.y;
              if (val == null) return `${ctx.dataset.label}: —`;
              const entry = ctx.datasetIndex === 0 ? liEntry : nliEntry;
              const pct = entry > 0 ? ((val / entry) * 100).toFixed(1) : "0";
              return `${ctx.dataset.label}: ${fmt(val)} (${pct}% of entry)`;
            },
          },
        },
      },
      scales: {
        y: { beginAtZero: true, grid: { color: cssVar("--grid") }, ticks: { font: { family: "JetBrains Mono", size: 11 }, color: cssVar("--muted") } },
        x: { grid: { display: false }, ticks: { font: { family: "Inter", size: 11, weight: "500" }, color: cssVar("--ink"), maxRotation: 35, autoSkip: false } },
      },
    },
  });
}

// =============================================================================
// CHART HELPERS
// =============================================================================
function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#999";
}
function tooltipCfg() {
  return {
    backgroundColor: "#1A1815",
    titleColor: "#F4EBE0", bodyColor: "#F4EBE0",
    titleFont: { family: "Inter", size: 13, weight: "600" },
    bodyFont: { family: "JetBrains Mono", size: 12 },
    padding: 12, borderColor: "rgba(244,235,224,0.15)", borderWidth: 1,
  };
}
function destroyChart(key) {
  if (state.charts[key]) { state.charts[key].destroy(); delete state.charts[key]; }
}

// =============================================================================
// META
// =============================================================================
function renderMeta(from, to, snaps) {
  const el = document.getElementById("data-meta");
  const n = snaps.length;
  if (n === 0) el.textContent = `No data for ${from} → ${to}`;
  else el.textContent = `${from} → ${to} · ${n} day${n === 1 ? "" : "s"} loaded · channel: ${state.channel.toUpperCase()}`;
  document.querySelectorAll(".range-tag").forEach(e => e.textContent = `${from} → ${to}`);
}

// =============================================================================
// FLOW
// =============================================================================
async function refresh() {
  let from, to;
  if (state.view === "range") {
    from = document.getElementById("date-from").value;
    to   = document.getElementById("date-to").value;
  } else if (state.view === "day") {
    from = to = document.getElementById("single-day").value;
  } else if (state.view === "month") {
    const m = document.getElementById("month-picker").value;
    if (!m) { document.getElementById("data-meta").textContent = "Pick a month."; return; }
    const [y, mo] = m.split("-").map(Number);
    const first = new Date(y, mo - 1, 1);
    const last  = new Date(y, mo, 0);
    from = fmtYMD(first); to = fmtYMD(last);
  }
  if (!from || !to || from > to) { document.getElementById("data-meta").textContent = "Invalid date range"; return; }

  try {
    const { dates, snaps } = await loadRange(from, to);
    state.lastDates = dates; state.lastSnaps = snaps;
    renderMeta(from, to, snaps);
    const agg = aggregateSnaps(snaps);

    renderKPIs(agg, dates);
    renderAstro(agg);
    renderDuration(agg);
    renderRank(agg);
    renderSplit(agg);
    renderDaily(dates, snaps);
    renderCategories(agg);
    renderEntryFunnels(agg);

    const link = document.getElementById("raw-link");
    if (dates.length) link.href = `data/${dates[dates.length - 1]}.json`;
  } catch (e) {
    console.error(e);
    document.getElementById("data-meta").textContent = `Load error: ${e.message}`;
  }
}

// -----------------------------------------------------------------------------
// INIT
// -----------------------------------------------------------------------------
async function bootstrap() {
  try { state.index = await loadIndex(); }
  catch (e) { document.getElementById("data-meta").textContent = `Could not load data index: ${e.message}`; return; }

  const latest = state.index.latest;
  if (!latest) { document.getElementById("data-meta").textContent = "No snapshots yet. Run scripts/daily_snapshot.py first."; return; }

  // Default range: last 7 days up to latest
  const end = parseYMD(latest);
  const start = parseYMD(latest); start.setDate(start.getDate() - 6);
  document.getElementById("date-from").value = fmtYMD(start);
  document.getElementById("date-to").value   = fmtYMD(end);
  document.getElementById("single-day").value = latest;
  document.getElementById("month-picker").value = latest.slice(0, 7);

  // Buttons
  document.getElementById("apply-btn").addEventListener("click", refresh);
  document.getElementById("day-apply-btn").addEventListener("click", refresh);
  document.getElementById("month-apply-btn").addEventListener("click", refresh);

  // View tabs
  document.querySelectorAll(".view-tab").forEach(t => t.addEventListener("click", () => {
    state.view = t.dataset.view;
    document.querySelectorAll(".view-tab").forEach(x => x.classList.toggle("active", x === t));
    document.querySelectorAll(".ctrl-group").forEach(g => g.classList.toggle("hidden", g.dataset.for !== state.view));
    refresh();
  }));

  // Channel tabs
  document.querySelectorAll(".ch-tab").forEach(t => t.addEventListener("click", () => {
    state.channel = t.dataset.ch;
    document.querySelectorAll(".ch-tab").forEach(x => x.classList.toggle("active", x === t));
    if (state.lastSnaps.length) {
      const agg = aggregateSnaps(state.lastSnaps);
      renderKPIs(agg, state.lastDates);
      renderAstro(agg);
      renderRank(agg);
      renderSplit(agg);
      renderDaily(state.lastDates, state.lastSnaps);
      renderEntryFunnels(agg);
      renderMeta(state.lastDates[0] || "", state.lastDates[state.lastDates.length-1] || "", state.lastSnaps);
    }
  }));

  renderEntryPointControls();
  await refresh();
}
