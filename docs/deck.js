// =============================================================================
// PRESENTATION (first tab): an 8-slide walk-through. Slide 1 is the overview, slides 2-4
// are clickable flowcharts of how the system works (data, security, AI), 5-6 are live
// numbers, 7 is a clickable tour of the Conversation Insights tab (what every number,
// chart and table means and where it comes from) and 8 hands over to the dashboard. Built from the same Drive data as every
// other tab, always App + Web and the latest days, whatever filters are set below.
// Slides are drawn on a fixed 1600px-wide canvas that is scaled to the screen, so the
// layout is the same in a small window and in full screen.
// Keys: ← → (or Space / PgUp / PgDn) step through a flowchart, then move slides;
// 1-8 jump, F full screen, D dashboard.
// =============================================================================
const Deck = (() => {
  const SLIDES = [
    { key: "cover",  label: "Overview" },
    { key: "pipe",   label: "Data flow" },
    { key: "secure", label: "Security" },
    { key: "ai",     label: "AI analyser" },
    { key: "day",    label: "This week" },
    { key: "funnel", label: "Funnel" },
    { key: "tour",   label: "Reading Insights" },
    { key: "ask",    label: "Over to you" },
  ];
  const TAB_NAME = { pulse: "Daily Check", overview: "Overview", ranking: "Funnel Ranking", trends: "Day-wise Trends",
    "ep-deep": "Entry Points", analyser: "Conversation Insights", method: "How it's calculated" };
  let cur = 0, builtFor = null, wired = false, wheelLock = 0;

  // Small animated line icons (stroke = currentColor). Motion lives in deck.css (.ic-*).
  const ICON = {
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><g class="a-bob"><circle cx="17" cy="9" r="2.6"/><path d="M15.6 14.3A5 5 0 0 1 21.5 19"/></g>',
    phone: '<g class="a-ring"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></g><path class="a-w1" d="M15 3a6 6 0 0 1 6 6"/><path class="a-w2" d="M15 6.5a2.5 2.5 0 0 1 2.5 2.5"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/><circle class="a-t1" cx="8.5" cy="10.5" r="1.1"/><circle class="a-t2" cx="12" cy="10.5" r="1.1"/><circle class="a-t3" cx="15.5" cy="10.5" r="1.1"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path class="a-hand" d="M12 12V6.5"/><path class="a-hand2" d="M12 12h3.5"/>',
    repeat: '<g class="a-spin"><path d="M20 12a8 8 0 0 1-14 5.3"/><path d="M4 12a8 8 0 0 1 14-5.3"/><path d="M18.5 3v4h-4"/><path d="M5.5 21v-4h4"/></g>',
    download: '<path d="M4 16v4h16v-4"/><g class="a-drop"><path d="M12 3v11"/><path d="M7.5 9.5 12 14l4.5-4.5"/></g>',
    sun: '<circle cx="12" cy="12" r="4"/><g class="a-rays"><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></g>',
    funnel: '<path d="M3 4h18l-7 8v6l-4 2v-8z"/><circle class="a-fall" cx="12" cy="1" r="1.3" fill="currentColor"/>',
    trend: '<path class="a-draw" d="M3 17l5-5 4 3 8-8"/><path d="M15 7h5v5"/>',
    door: '<path d="M14 4h5v16h-5"/><g class="a-in"><path d="M3 12h11"/><path d="M10 8l4 4-4 4"/></g>',
    spark: '<path class="a-tw1" d="M10 3l1.6 4.4L16 9l-4.4 1.6L10 15l-1.6-4.4L4 9l4.4-1.6z"/><path class="a-tw2" d="M18 13l.9 2.1L21 16l-2.1.9L18 19l-.9-2.1L15 16l2.1-.9z"/>',
    compass: '<circle cx="12" cy="12" r="9"/><g class="a-needle"><path d="M12 5.5l2.4 6.5L12 18.5 9.6 12z"/></g>',
    bell: '<g class="a-swing"><path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></g>',
    menu: '<path class="a-m1" d="M4 6h16"/><path class="a-m2" d="M4 12h16"/><path class="a-m3" d="M4 18h16"/>',
    navbar: '<rect x="3" y="14" width="18" height="7" rx="2"/><circle cx="7.5" cy="17.5" r="1"/><circle cx="12" cy="17.5" r="1"/><circle cx="16.5" cy="17.5" r="1"/><circle class="a-slide" cx="7.5" cy="17.5" r="2.2"/><path d="M6 4h12M6 8h8"/>',
    banner: '<rect x="3" y="5" width="18" height="11" rx="2"/><path class="a-shine" d="M8 5l-4 11"/><path d="M8 20h8"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path class="a-shackle" d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><rect class="a-day" x="13" y="13" width="4" height="4" rx="1" fill="currentColor"/>',
    gear: '<g class="a-spin-slow"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></g>',
    db: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13"/><path class="a-db1" d="M4.5 10c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/><path class="a-db2" d="M4.5 14.3c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
    code: '<path d="M8 7l-5 5 5 5"/><path d="M16 7l5 5-5 5"/><path class="a-blink" d="M13.5 5l-3 14"/>',
    file: '<path d="M6 2.5h8l4.5 4.5v14.5H6z"/><path d="M14 2.5V7h4.5"/><path class="a-m1" d="M9 12h6"/><path class="a-m2" d="M9 15.5h6"/><path class="a-m3" d="M9 19h4"/>',
    drive: '<path d="M8.5 3.5h7l6 10.5-3.5 6H6l-3.5-6z"/><path d="M8.5 3.5l6 10.5M15.5 3.5L9 14M2.5 14h19"/><circle class="a-bob" cx="12" cy="17" r="1.2" fill="currentColor"/>',
    browser: '<rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="M2.5 8.5h19"/><circle cx="5.5" cy="6.3" r=".6" fill="currentColor"/><circle cx="7.7" cy="6.3" r=".6" fill="currentColor"/><path class="a-draw" d="M6 17l3.5-3.5 2.5 2 5-5"/>',
    key: '<circle cx="8" cy="15" r="4.5"/><g class="a-key"><path d="M11.2 11.8L20 3M16.5 6.5l2.5 2.5M14.5 8.5l1.8 1.8"/></g>',
    shield: '<path d="M12 2.5l8 3v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z"/><path class="a-draw" d="M8.3 12.2l2.6 2.6 5-5"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><g class="a-look"><circle cx="12" cy="12" r="3"/></g>',
    robot: '<rect x="4" y="7.5" width="16" height="12" rx="3"/><path d="M12 7.5V4"/><circle class="a-bob" cx="12" cy="3.2" r="1.2"/><circle class="a-t1" cx="9" cy="13" r="1.2"/><circle class="a-t3" cx="15" cy="13" r="1.2"/><path d="M9.5 16.5h5M2 12.5v3M22 12.5v3"/>',
    alert: '<path d="M12 3l10 18H2z"/><g class="a-blink"><path d="M12 10v4.5"/><circle cx="12" cy="17.5" r=".7" fill="currentColor"/></g>',
  };
  const ic = (name, cls = "") => `<svg class="ic ic-${name} ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[name] || ""}</svg>`;
  const EP_ICON = { M: "menu", B: "navbar", N: "bell", Bn: "banner", WBn: "banner", WN: "bell" };


  const $ = id => document.getElementById(id);
  const esc = s => escapeHtml(s);
  const pct = (n, d) => d ? 100 * n / d : null;
  const num = (v, { dec = 0, suf = "", pre = "" } = {}) =>
    v == null || isNaN(v) ? "—" : `<span class="dk-count" data-v="${v}" data-dec="${dec}" data-pre="${esc(pre)}" data-suf="${esc(suf)}">${pre}${Number(v).toLocaleString("en-IN", { maximumFractionDigits: dec, minimumFractionDigits: dec })}${suf}</span>`;
  const rv = (i, html, cls = "") => `<div class="rv ${cls}" style="--i:${i}">${html}</div>`;
  const go = (tab, label) => `<button type="button" class="dk-go" data-go="${tab}">${esc(label || `Open ${TAB_NAME[tab]}`)} <span class="dk-arrow">→</span></button>`;
  const chg = (v, base, opts) => pill(v, base, opts);
  const longDate = d => { const x = parseYMD(d); return `${WEEKDAY[x.getDay()].slice(0, 3)} ${x.getDate()} ${MONTH[x.getMonth()].slice(0, 3)}`; };

  // ---------------------------------------------------------------- data
  function model() {
    const all = Object.keys(state.store.dates).sort();
    const latest = all[all.length - 1];
    const wk = all.filter(d => d > addDays(latest, -7));
    const prev = all.filter(d => d > addDays(latest, -14) && d <= addDays(latest, -7));
    const agg = aggregateSnaps(wk.map(D));
    const ss = agg.stats_sum, t = agg.totals;
    const conv = d => { const st = (D(d).yukti || {}).stats; return st ? Number(st.total_conversations) || 0 : null; };
    const m = { all, latest, wk, prev, agg };
    m.conv7 = ss.total_conversations;
    m.convAll = all.reduce((s, d) => s + (conv(d) || 0), 0);
    m.calls7 = t.app_calls + t.web_calls; m.chats7 = t.app_chats + t.web_chats;
    m.app7 = t.app_calls + t.app_chats; m.web7 = t.web_calls + t.web_chats;
    m.people7 = wk.length ? ss.total_users / wk.length : null;
    m.repeat7 = agg.repeat_rate.overall; m.dur7 = agg.duration.overall; m.installs7 = agg.installs;
    m.range = wk.length ? `${shortDate(wk[0])} – ${shortDate(latest)}` : "";

    // astrologers (calls + chats, both platforms)
    const by = {};
    for (const a of agg.astrologers) by[a.name] = (by[a.name] || 0) + a.calls + a.chats;
    const atot = Object.values(by).reduce((s, v) => s + v, 0);
    m.astros = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n, share: pct(n, atot) }));

    // daily check (latest full day vs last 4 same weekdays)
    const cdays = compareDays(latest, "wd4");
    const get = (mm) => [mm.get(D(latest), "all"), mean(cdays.map(d => mm.get(D(d), "all")).filter(v => v != null))];
    const V = k => PS_VOLUME.find(x => x.key === k), Q = k => PS_QUALITY.find(x => x.key === k);
    m.day = { d: latest, cdays, conv: get(V("conv")), users: get(V("users")), calls: get(V("calls")), chats: get(V("chats")), repeat: get(Q("repeat")), avgcall: get(Q("avgcall")) };
    m.strip = all.slice(-14).map(d => ({ d, v: conv(d), on: d === latest, same: parseYMD(d).getDay() === parseYMD(latest).getDay() }));

    // funnel, all entry points, last 7 days
    const sumEP = (ep, li, nli) => {
      const L = agg.pinot[`ep_${ep}_li`] || {}, N = agg.pinot[`ep_${ep}_nli`] || {};
      const g = (b, ks) => ks.reduce((s, k) => s + (Number(b[k.replace("{entry}", ENTRY_KEYS[ep])]) || 0), 0);
      return g(L, li) + g(N, nli);
    };
    m.eps = Object.keys(ENTRY_POINTS).map(ep => {
      const r = { ep, title: ENTRY_POINTS[ep].title, channel: ENTRY_POINTS[ep].channel, warn: ENTRY_POINTS[ep].warn,
        entry: sumEP(ep, ["s1_{entry}"], ["s1_{entry}"]),
        listing: sumEP(ep, ["s2_listing_view"], ["s2_listing_view"]),
        calls: sumEP(ep, ["s4_call_connected"], ["s6_call_connected"]),
        chats: sumEP(ep, ["s4_chat_connected"], ["s6_chat_connected"]),
        done: sumEP(ep, ["s5_call_completed", "s5_chat_completed"], ["s7_call_completed", "s7_chat_completed"]) };
      r.connected = r.calls + r.chats; r.e2e = pct(r.done, r.entry);
      return r;
    }).sort((a, b) => b.entry - a.entry);
    const S = k => m.eps.reduce((s, r) => s + r[k], 0);
    m.funnel = [
      { k: "Entered", v: S("entry"), hint: "tapped an entry point" },
      { k: "Saw astrologers", v: S("listing"), hint: "listing page" },
      { k: "Connected", v: S("connected"), hint: "call or chat started" },
      { k: "Completed", v: S("done"), hint: "used the full free time" },
    ];
    const ranked = m.eps.filter(r => r.entry >= 20 && r.e2e != null).sort((a, b) => b.e2e - a.e2e);
    m.bestEp = ranked[0] || null;

    // trend, up to 30 days
    m.trend = all.slice(-30).map(d => ({ d, v: conv(d) })).filter(p => p.v != null);
    m.trend.forEach((p, i, a) => { const w = a.slice(Math.max(0, i - 6), i + 1); p.ma = w.length >= 4 ? mean(w.map(x => x.v)) : null; });
    m.avg7 = mean(wk.map(conv).filter(v => v != null));
    m.avgPrev = prev.length >= 4 ? mean(prev.map(conv).filter(v => v != null)) : null;
    const pk = m.trend.reduce((b, p) => (!b || p.v > b.v ? p : b), null);
    m.peak = pk;

    // conversation insights (AI analysis, last 7 days, App + Web)
    const keep = state.channel; state.channel = "all";
    try { m.A = aggregateAnalysis(wk.map(d => ({ date: d, a: D(d).analysis || null }))); }
    finally { state.channel = keep; }
    // weekday rhythm (last 28 days) and per-entry-point daily entries (last 14 days)
    const w28 = all.slice(-28);
    m.weekday = [1, 2, 3, 4, 5, 6, 0].map(k => ({ k: WEEKDAY[k], v: mean(w28.filter(d => parseYMD(d).getDay() === k).map(conv).filter(v => v != null)) }));
    const d14 = all.slice(-14);
    for (const r of m.eps) r.daily = d14.map(d => {
      const p = D(d).pinot || {}, L = p[`ep_${r.ep}_li`] || {}, N = p[`ep_${r.ep}_nli`] || {}, k = `s1_${ENTRY_KEYS[r.ep]}`;
      return (Number(L[k]) || 0) + (Number(N[k]) || 0);
    });
    // a tiny real example of one day's stored JSON (counts only) for the pipeline slide
    const L = D(latest), st = (L.yukti || {}).stats || {}, yt = (L.yukti || {}).totals || {}, pm = (L.pinot || {}).ep_M_li || {};
    m.sample = { date: latest,
      yukti: { total_conversations: st.total_conversations, calls: yt.overall_calls, chats: yt.overall_chats, repeat_percentage: st.repeat_percentage },
      pinot: { installs: ((L.pinot || {}).installs || {}).installs, ep_M_li: Object.fromEntries(Object.entries(pm).slice(0, 3)) } };
    // AI analyser coverage over the last 30 days, and the model that labelled the latest day
    const a30 = all.filter(d => d > addDays(latest, -30));
    const hasA = d => !!D(d).analysis;
    const lastA = [...all].reverse().find(hasA);
    m.ai = { of: a30.length, done: a30.filter(hasA).length, missing: a30.filter(d => !hasA(d)).reverse(),
      model: lastA ? String(D(lastA).analysis.model || "") : "" };
    return m;
  }

  // How the Conversation Analyser works: Groq's free tier, three open models tried in order.
  // The model that labelled the latest day comes from the saved analysis.
  const GROQ_MODELS = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"];
  function aiInfo(model) {
    const used = String(model || "").split(",")[0].trim();
    return {
      provider: "Groq API · free tier", models: GROQ_MODELS.map(x => x.split("/")[1]).join(" → "), cost: "₹0", used,
      llm: `The job sends 10 conversations in one request to ${GROQ_MODELS[0]} on Groq's free tier, which keeps no inference data. When a model reaches its free daily limit, the next one takes over: ${GROQ_MODELS.slice(1).join(", then ")}. The answer must be strict JSON from a fixed list of labels.${used ? ` Latest day labelled by ${used}.` : ""}`,
      chips: [["3", "free models, in order"], ["10", "conversations per request"], ["₹0", "cost"]],
    };
  }
  const AI_RUN = {
    every: "2 hours",
    schedule: "An \"Analyser timer\" on GitHub Actions starts the job every 2 hours; GitHub's own schedule is only a backup. If a run's 40 minutes end with older days still missing, the next run starts straight away.",
    retry: "If the model says \"too many requests\", the job waits and tries again. If a model's free daily limit is used up, the next model takes over. If all three are used up or Groq is down, it stops and the next run carries on from there. A conversation the model can't read after 3 tries shows as \"could not be analysed\" and is never guessed into a topic. A day counts as done only when all its conversations are handled.",
  };

  // ---------------------------------------------------------------- slides
  // ---------------------------------------------------------------- shared pieces
  const head = (n, icn, eb, h, side = "") => `<div class="dk-head">
      ${rv(0, `<div class="dk-head-l"><p class="dk-eyebrow"><span class="dk-n">${n}</span>${ic(icn, "ic-eyebrow")} ${eb}</p><h2 class="dk-h">${h}</h2></div>`)}
      ${side ? `<div class="dk-badges">${side}</div>` : ""}
    </div>`;
  const badge = (i, v, k, cls = "") => rv(i, `<div class="dk-badge ${cls}"><b>${v}</b><span class="bk">${k}</span></div>`);
  const spark = (vals, cls = "") => {
    const v = vals.map(x => x == null ? null : Number(x)), ok = v.filter(x => x != null);
    if (ok.length < 2) return "";
    const lo = Math.min(...ok), hi = Math.max(...ok), rg = hi - lo || 1, n = v.length;
    const pts = v.map((x, i) => x == null ? null : [100 * i / (n - 1), 28 - 24 * (x - lo) / rg]).filter(Boolean);
    const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    const last = pts[pts.length - 1];
    return `<svg class="dk-spark ${cls}" viewBox="0 0 100 30" preserveAspectRatio="none"><path class="a" d="${d} L100,30 L0,30 Z"/><path class="l" d="${d}"/></svg><i class="dk-spark-dot" style="left:${last[0]}%;top:${(100 * last[1] / 30).toFixed(1)}%"></i>`;
  };
  const donut = (parts, center, sub) => {
    let acc = 0;
    const segs = parts.map((p, i) => { const s = `<circle class="seg" cx="21" cy="21" r="15.9" style="--p:${p.v.toFixed(2)};--o:${(25 - acc).toFixed(2)};--d:${i * 0.35}s;stroke:${p.c}"/>`; acc += p.v; return s; }).join("");
    return `<div class="dk-donut"><svg viewBox="0 0 42 42"><circle class="bg" cx="21" cy="21" r="15.9"/>${segs}</svg><div class="c"><b>${center}</b><small>${sub}</small></div></div>`;
  };

  // ---------------------------------------------------------------- interactive flowchart
  // A flow is a set of nodes on a fixed board, edges between them, and an ordered list of
  // steps. → (or a click on a node / the step dots) moves one step: the node lights up, the
  // edges into it carry a moving packet, and the side panel explains that step.
  const FLOWS = {};
  function flow(id, F) {
    FLOWS[id] = F;
    const edges = F.edges.map((e, i) => `<path class="fl-e" id="${id}-e${i}" data-e="${i}"/>
        <circle class="fl-pk" data-e="${i}" r="7"><animateMotion dur="1.6s" repeatCount="indefinite"><mpath href="#${id}-e${i}"/></animateMotion></circle>
        ${e[2] ? `<text class="fl-el" data-e="${i}">${esc(e[2])}</text>` : ""}`).join("");
    const nodes = F.nodes.map(n => {
      const k = F.steps.findIndex(s => s.n === n.id);
      return `<button type="button" class="fl-node t-${n.tone || "red"}" data-flow="${id}" data-step="${k}" data-node="${n.id}">
        <span class="fl-ic">${ic(n.icon)}</span><span class="fl-tx"><b>${esc(n.t).replace(/-/g, "\u2011")}</b><small>${esc(n.s || "")}</small></span>${k >= 0 ? `<span class="fl-num">${k + 1}</span>` : ""}</button>`;
    }).join("");
    const lanes = (F.lanes || []).map((l, i) => `<div class="fl-lane" data-lane="${i}"><span>${esc(l.t)}</span></div>`).join("");
    const dots = F.steps.map((s, k) => `<button type="button" class="fl-dot" data-flow="${id}" data-step="${k}" title="${esc(s.t.replace(/<[^>]+>/g, ""))}">${k + 1}</button>`).join("");
    return `<div class="fl-root" data-flow-root="${id}">
      <div class="fl-board">${lanes}<svg class="fl-edges">${edges}</svg>${nodes}</div>
      <aside class="fl-panel">
        <div class="fl-ctl"><button type="button" class="fl-play" data-flow="${id}">▶ Play</button><div class="fl-dots">${dots}</div></div>
        <div class="fl-detail" id="${id}-detail"></div>
        ${F.foot ? `<div class="fl-foot">${F.foot}</div>` : ""}
      </aside></div>`;
  }
  // Place nodes, lanes and edges for the board's real size, so the chart fills whatever
  // box it gets (wide, tall, full screen or a laptop window) instead of leaving gaps.
  function layoutFlow(id) {
    const F = FLOWS[id], root = document.querySelector(`[data-flow-root="${id}"]`); if (!F || !root) return;
    const board = root.querySelector(".fl-board"), bw = board.clientWidth, bh = board.clientHeight;
    if (!bw || !bh) return;
    const sx = bw / F.w, sy = bh / F.h, R = {};
    for (const n of F.nodes) R[n.id] = { x: n.x * sx, y: n.y * sy, w: n.w * sx, h: Math.max(n.h * sy, 84) };
    for (const n of F.nodes) { const r = R[n.id]; r.y = Math.min(r.y, bh - r.h); }
    root.querySelectorAll(".fl-node").forEach(b => { const r = R[b.dataset.node]; Object.assign(b.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` }); });
    root.querySelectorAll(".fl-lane").forEach(el => { const l = F.lanes[Number(el.dataset.lane)]; Object.assign(el.style, { left: `${l.x * sx}px`, top: `${l.y * sy}px`, width: `${l.w * sx}px`, height: `${l.h * sy}px` }); });
    const svg = root.querySelector(".fl-edges"); svg.setAttribute("viewBox", `0 0 ${bw} ${bh}`); svg.setAttribute("width", bw); svg.setAttribute("height", bh);
    F.edges.forEach((e, i) => {
      const a = R[e[0]], b = R[e[1]], ay = a.y + a.h / 2, by = b.y + b.h / 2, ax = a.x + a.w / 2, bx = b.x + b.w / 2;
      let x1, y1, x2, y2, d;
      if (b.x >= a.x + a.w - 4) { x1 = a.x + a.w; y1 = ay; x2 = b.x; y2 = by; }
      else if (b.x + b.w <= a.x + 4) { x1 = a.x; y1 = ay; x2 = b.x + b.w; y2 = by; }
      else { x1 = ax; x2 = bx; if (by > ay) { y1 = a.y + a.h; y2 = b.y; } else { y1 = a.y; y2 = b.y + b.h; } }
      if (y1 === ay) { const mx = (x1 + x2) / 2; d = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`; }
      else { const my = (y1 + y2) / 2; d = `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`; }
      const p = svg.querySelector(`#${id}-e${i}`); p.setAttribute("d", d);
      const t = svg.querySelector(`text[data-e="${i}"]`);
      if (t) { t.setAttribute("x", (x1 + x2) / 2); t.setAttribute("y", (y1 + y2) / 2 - 10); }
    });
  }
  const flowState = {};
  function setStep(id, k) {
    const F = FLOWS[id], root = document.querySelector(`[data-flow-root="${id}"]`); if (!F || !root) return;
    k = Math.max(0, Math.min(F.steps.length - 1, k)); flowState[id] = k;
    const seen = new Set(F.steps.slice(0, k + 1).map(s => s.n)), live = new Set(F.steps[k].e || []), done = new Set(F.steps.slice(0, k + 1).flatMap(s => s.e || []));
    root.querySelectorAll(".fl-node").forEach(b => { const n = b.dataset.node; b.classList.toggle("on", n === F.steps[k].n); b.classList.toggle("done", seen.has(n) && n !== F.steps[k].n); });
    root.querySelectorAll("[data-e]").forEach(el => { const e = Number(el.dataset.e); el.classList.toggle("live", live.has(e)); el.classList.toggle("done", done.has(e) && !live.has(e)); });
    root.querySelectorAll(".fl-dot").forEach(d => { const j = Number(d.dataset.step); d.classList.toggle("on", j === k); d.classList.toggle("done", j < k); });
    const s = F.steps[k];
    const det = document.getElementById(`${id}-detail`);
    det.innerHTML = `<p class="fl-k">Step ${k + 1} of ${F.steps.length}</p><h3>${s.t}</h3><p class="fl-d">${s.d}</p>
      ${s.ex ? `<div class="fl-ex">${s.ex}</div>` : ""}${s.viz || ""}
      ${s.tech ? `<p class="fl-tech"><b>For the tech team</b>${esc(s.tech)}</p>` : ""}
      <p class="fl-hint">${k < F.steps.length - 1 ? `→ next: ${esc(F.steps[k + 1].t.replace(/<[^>]+>/g, ""))}` : "→ next slide"}</p>`;
    det.classList.remove("pop"); void det.offsetWidth; det.classList.add("pop");
  }
  let playT = null;
  function play(id, btn) {
    if (playT) { clearInterval(playT); playT = null; document.querySelectorAll(".fl-play").forEach(b => b.textContent = "▶ Play"); if (btn && btn.dataset.playing === id) { btn.dataset.playing = ""; return; } }
    const F = FLOWS[id]; if (!F) return;
    if ((flowState[id] || 0) >= F.steps.length - 1) setStep(id, 0);
    btn.textContent = "❚❚ Pause"; btn.dataset.playing = id;
    playT = setInterval(() => { const k = (flowState[id] || 0) + 1; if (k >= F.steps.length) { clearInterval(playT); playT = null; btn.textContent = "▶ Play"; btn.dataset.playing = ""; return; } setStep(id, k); }, 3400);
  }
  const jsonViz = obj => { const body = Object.entries(obj).map(([k, v]) => ` "${k}": ${JSON.stringify(v).replace(/,"/g, ', "').replace(/":/g, '": ')}`).join(",\n"); return `<pre class="fl-json">${esc(`{\n${body}\n}`).replace(/&quot;([^&]+)&quot;:/g, '<i>"$1"</i>:')}</pre>`; };
  const chipsViz = (arr) => `<div class="fl-chips">${arr.map(([a, b]) => `<span><b>${a}</b>${b}</span>`).join("")}</div>`;
  const qaViz = rows => `<div class="fl-qa">${rows.map(([q, a]) => `<div><span>${q}</span><b>${a}</b></div>`).join("")}</div>`;
  const timeViz = rows => `<div class="fl-time">${rows.map(([t, l, on]) => `<span class="${on ? "on" : ""}"><b>${t}</b>${l ? `<small>${l}</small>` : ""}</span>`).join("")}</div>`;
  const listViz = rows => `<div class="fl-list">${rows.map(([k, n, d]) => `<div><i>${k}</i><code>${n}</code><span>${d}</span></div>`).join("")}</div>`;
  const logViz = lines => `<pre class="fl-json fl-log">${lines.map(l => esc(l)).join("\n")}</pre>`;
  const keepViz = (yes, no) => `<div class="fl-keep"><div><p>✓ Saved</p>${yes.map(x => `<span>${x}</span>`).join("")}</div><div class="no"><p>✕ Never saved</p>${no.map(x => `<span>${x}</span>`).join("")}</div></div>`;
  const gateViz = rows => `<div class="fl-gate">${rows.map(([m, a, b]) => `<div class="${m === "✕" ? "no" : m === "✓" ? "yes" : ""}"><i>${m}</i><span>${a}</span><b>${b}</b></div>`).join("")}</div>`;
  const convViz = (msgs, cap) => `<div class="fl-conv">${msgs.map(([w, t]) => `<p class="${w}"><i>${w === "u" ? "User" : "Astrologer"}</i>${esc(t)}</p>`).join("")}${cap ? `<p class="fl-cap">${cap}</p>` : ""}</div>`;
  const beforeAfter = (a, b) => `<div class="fl-ba"><div><i>Before</i>${esc(a)}</div><span>→</span><div class="after"><i>Sent</i>${esc(b)}</div></div>`;
  const kvViz = rows => `<div class="fl-kv">${rows.map(([k, v]) => `<div><b>${k}</b><span>${v}</span></div>`).join("")}</div>`;

  // ---------------------------------------------------------------- 1 overview
  function sCover(m) {
    const orbit = m.astros.slice(0, 4).map((a, i) =>
      `<div class="dk-planet p${i}" data-go="overview"><span class="dk-pl-dot"></span><span class="dk-pl-l"><b>${esc(a.name)}</b><small>${a.share == null ? "—" : a.share.toFixed(0) + "%"} · ${fmt(a.n)}</small></span></div>`).join("");
    const Z = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"];
    const zod = Z.map((g, i) => { const a = (i * 30 - 90) * Math.PI / 180; return `<text x="${(50 + 45.5 * Math.cos(a)).toFixed(2)}" y="${(50 + 45.5 * Math.sin(a)).toFixed(2)}">${g}︎</text>`; }).join("")
      + Z.map((_, i) => { const a = (i * 30 - 75) * Math.PI / 180; return `<line x1="${(50 + 41 * Math.cos(a)).toFixed(2)}" y1="${(50 + 41 * Math.sin(a)).toFixed(2)}" x2="${(50 + 49.5 * Math.cos(a)).toFixed(2)}" y2="${(50 + 49.5 * Math.sin(a)).toFixed(2)}"/>`; }).join("");
    const kpi = (i, icn, k, v) => rv(i, `<div class="dk-kpi" data-go="overview">${ic(icn, "ic-kpi")}<span class="k">${k}</span><span class="v">${v}</span></div>`);
    const cov = [["pulse", "sun", "Daily Check", "today vs a usual day"], ["overview", "users", "Overview", "totals & astrologers"], ["ranking", "funnel", "Funnel Ranking", "every step, every entry"],
      ["trends", "trend", "Day-wise Trends", "7-day averages"], ["ep-deep", "door", "Entry Points", "calls vs chats"], ["analyser", "spark", "Conversation Insights", "what people ask (AI)"], ["method", "lock", "How it's calculated", "queries & logic"]];
    return `
      <div class="dk-cover">
        <div class="dk-cover-l">
          ${rv(0, `<p class="dk-eyebrow">${ic("spark", "ic-eyebrow")} Amar Ujala · AI Astro Talk · App + Web</p>`)}
          ${rv(1, `<h1 class="dk-title">Four AI astrologers.<br><em>Talking to thousands.</em></h1>`)}
          ${rv(2, `<div class="dk-mega-row"><p class="dk-mega">${num(m.convAll)}</p><p class="dk-mega-cap">conversations since ${shortDate(m.all[0])}<br><b>${m.all.length}</b> days of data · refreshed daily</p></div>`)}
          ${rv(3, `<button type="button" class="dk-start" data-act="next">See how it works <span class="dk-chev"><i></i><i></i><i></i></span></button>`)}
        </div>
        <div class="dk-cover-r rv" style="--i:2">
          <div class="dk-orbit">
            <svg class="dk-zodiac" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49.5"/><circle cx="50" cy="50" r="41"/>${zod}</svg>
            <div class="dk-ring r2"><i></i></div><div class="dk-ring r3"><i></i></div>
            <div class="dk-ripple"></div><div class="dk-ripple d2"></div>
            <div class="dk-sun" data-go="overview"><b>${num(m.conv7)}</b><small>last 7 days</small></div>
            <div class="dk-spin">${orbit}</div>
          </div>
        </div>
      </div>
      <div class="dk-kpis">
        ${kpi(4, "calendar", "Per day", num(m.wk.length ? m.conv7 / m.wk.length : null))}
        ${kpi(5, "phone", "Calls", num(m.calls7))}
        ${kpi(6, "chat", "Chats", num(m.chats7))}
        ${kpi(7, "clock", "Avg call", m.dur7 ? `${num(Math.floor(m.dur7 / 60))}<small>m</small> ${num(Math.round(m.dur7 % 60))}<small>s</small>` : "—")}
        ${kpi(8, "repeat", "Came back", num(m.repeat7, { dec: 1, suf: "%" }))}
        ${kpi(9, "download", "App installs", num(m.installs7))}
      </div>
      ${rv(10, `<div class="dk-cov"><span class="dk-cov-k">What the dashboard covers</span>${cov.map(c => `<button type="button" class="dk-cov-i" data-go="${c[0]}">${ic(c[1])}<b>${c[2]}</b><small>${c[3]}</small></button>`).join("")}</div>`)}
      ${rv(11, `<div class="dk-foot"><span class="dk-range">Numbers: last 7 days · ${m.range} · App + Web</span></div>`)}`;
  }

  // ---------------------------------------------------------------- 2 pipeline
  // Each step: t = title, d = what happens in plain words, ex = a concrete example,
  // tech = one line for the tech team (file / function names).
  function sPipe(m) {
    const ex = m.sample, y = ex.yukti || {};
    const F = { w: 1020, h: 600,
      lanes: [{ x: 0, y: 0, w: 222, h: 600, t: "Company sources" }, { x: 238, y: 0, w: 494, h: 600, t: "The robot · GitHub Actions + Python" }, { x: 748, y: 0, w: 272, h: 600, t: "Storage & screen" }],
      nodes: [
        { id: "pinot", x: 11, y: 70, w: 200, h: 110, icon: "db", t: "Pinot", s: "every tap in the app & site", tone: "teal" },
        { id: "yukti", x: 11, y: 420, w: 200, h: 110, icon: "chat", t: "Yukti", s: "every call & chat saved", tone: "violet" },
        { id: "clock", x: 252, y: 245, w: 200, h: 110, icon: "clock", t: "Night timer", s: "starts at 2 AM", tone: "ink" },
        { id: "snap", x: 252, y: 70, w: 200, h: 110, icon: "code", t: "Ask Pinot", s: "20 questions a day" },
        { id: "yk", x: 252, y: 420, w: 200, h: 110, icon: "code", t: "Read Yukti", s: "the full day's list" },
        { id: "json", x: 518, y: 245, w: 200, h: 110, icon: "file", t: "Day file", s: "numbers only", tone: "amber" },
        { id: "drive", x: 762, y: 70, w: 244, h: 110, icon: "drive", t: "Private Drive", s: "one master file", tone: "teal" },
        { id: "dash", x: 762, y: 420, w: 244, h: 110, icon: "browser", t: "This dashboard", s: "adds the days up" },
      ],
      edges: [["clock", "snap"], ["clock", "yk"], ["pinot", "snap"], ["yukti", "yk"], ["snap", "json"], ["yk", "json"], ["json", "drive"], ["drive", "dash"]],
      steps: [
        { n: "clock", e: [], t: "A timer starts everything at night",
          d: "Every night at 2 AM a robot on GitHub starts the job by itself. Nobody presses a button. If GitHub skips that slot, it tries again at 4:45, 7:45 and 10:45 AM, and it always fills in any day that's missing.",
          ex: timeViz([["02:00", "main run", 1], ["04:45", "backup"], ["07:45", "backup"], ["10:45", "backup"]]),
          tech: "daily-snapshot.yml (4 cron slots) · drive_sync.py plan finds missing days" },
        { n: "snap", e: [0, 2], t: "It asks Pinot 20 questions",
          d: "Pinot is the company database where the app and website record every tap. For each day the job asks it 20 counting questions, such as “how many people tapped the Menu bar?” and “how many of them started a call?”. It gets back numbers only.",
          ex: qaViz([["How many tapped an AI Astro entry point?", fmt(m.funnel[0].v) + " (last 7 days)"], ["How many saw the astrologer list?", fmt(m.funnel[1].v)], ["How many started a call or chat?", fmt(m.funnel[2].v)]]),
          tech: "pinot_queries.build_queries() → pinot_client.run_query() · each query retried twice" },
        { n: "yk", e: [1, 3], t: "It reads the day's list from Yukti",
          d: "Yukti is the system that saves every call and chat with the AI astrologers. The job reads the whole list for the day, page by page, and leaves out test conversations, so its totals match Yukti's own screen.",
          ex: qaViz([["Conversations on " + shortDate(ex.date), fmt(y.total_conversations)], ["of which calls", fmt(y.calls)], ["of which chats", fmt(y.chats)], ["users who came back", y.repeat_percentage == null ? "—" : y.repeat_percentage + "%"]]),
          tech: "pull_yukti.fetch_yukti_day() · hide_test=1 · last 30 days re-read (repeat % keeps rising)" },
        { n: "json", e: [4, 5], t: "Both answers go into one small file",
          d: "The answers from Pinot and Yukti are written into one file for that day, like a filled-in form. It holds numbers only: no names, no phone numbers, nothing anyone said. This is a real piece of it:",
          ex: jsonViz(ex), tech: "daily_snapshot.py writes the JSON in a temporary folder on the robot" },
        { n: "drive", e: [6], t: "The file is saved in a private Drive",
          d: "The day is added to one master file, astro-data.json, in a private Google Drive. Only the robot account and people it is shared with can open it. The code on GitHub never holds the numbers.",
          ex: qaViz([["Days stored", fmt(m.all.length)], ["From", shortDate(m.all[0])], ["To", shortDate(m.latest)], ["Who can open it", "the robot + people you share it with"]]),
          tech: "drive_sync.py push merges the day into astro-data.json" },
        { n: "dash", e: [7], t: "Your screen adds the days up",
          d: "When someone opens this dashboard and signs in, their browser downloads that Drive file with their own access. It then adds up the days for the dates and filters they pick, right on their screen.",
          ex: qaViz([["You pick", m.range + " · App only"], ["The screen adds up", m.wk.length + " day files"], ["You see", fmt(m.app7) + " app conversations"]]),
          tech: "docs/app.js · loadStore() reads Drive · aggregateSnaps() adds the days" },
      ] };
    return `${head("02", "gear", "How it works · 1 of 3", `From the company database <span class="pos">to this screen</span>.`, badge(1, "20", "Pinot questions / day") + badge(2, "2 AM", "runs every night") + badge(3, num(m.all.length), "days stored"))}
      ${rv(4, flow("pipe", F), "dk-flow-wrap")}`;
  }

  // ---------------------------------------------------------------- 3 security
  function sSecure(m) {
    const F = { w: 1020, h: 600,
      lanes: [{ x: 0, y: 0, w: 1020, h: 270, t: "Behind the scenes · the robot" }, { x: 0, y: 300, w: 1020, h: 300, t: "When someone opens the dashboard" }],
      nodes: [
        { id: "gh", x: 20, y: 80, w: 200, h: 110, icon: "key", t: "GitHub", s: "keeps 1 robot key", tone: "ink" },
        { id: "cfg", x: 275, y: 80, w: 210, h: 110, icon: "lock", t: "Passwords file", s: "in a private Drive" },
        { id: "run", x: 540, y: 80, w: 200, h: 110, icon: "shield", t: "The robot runs", s: "passwords hidden", tone: "teal" },
        { id: "data", x: 795, y: 80, w: 205, h: 110, icon: "drive", t: "Numbers file", s: "counts only", tone: "amber" },
        { id: "site", x: 20, y: 405, w: 200, h: 110, icon: "browser", t: "The web page", s: "empty without sign-in" },
        { id: "sign", x: 275, y: 405, w: 210, h: 110, icon: "users", t: "Google sign-in", s: "approved people only", tone: "violet" },
        { id: "read", x: 540, y: 405, w: 200, h: 110, icon: "eye", t: "Drive checks", s: "is it shared with you?", tone: "teal" },
        { id: "calc", x: 795, y: 405, w: 205, h: 110, icon: "lock", t: "Formulas file", s: "a separate lock", tone: "amber" },
      ],
      edges: [["gh", "cfg"], ["cfg", "run"], ["run", "data"], ["site", "sign"], ["sign", "read"], ["data", "read", "shared?"], ["read", "calc"]],
      steps: [
        { n: "gh", e: [], t: "GitHub holds one key, nothing else",
          d: "GitHub is where the code lives, and the code is public. It keeps just one secret: the key of a robot Google account. That key can open two files in Drive and nothing else. It cannot open Pinot or Yukti by itself.",
          ex: listViz([["key", "GDRIVE_SA_KEY", "robot Google account"], ["file", "DRIVE_CONFIG_FILE_ID", "which passwords file"], ["file", "DRIVE_DATA_FILE_ID", "which numbers file"]]),
          tech: "GitHub → Settings → Secrets · values are never shown, not even to the owner" },
        { n: "cfg", e: [0], t: "The real passwords stay in your Drive",
          d: "The Pinot, Yukti and Groq passwords are in a file called astro-config.json in a private Google Drive, shared only with the robot account. To change a password you edit that file; the code does not change.",
          ex: jsonViz({ PINOT_URL: "••••••", PINOT_USER: "••••••", PINOT_PASSWORD: "••••••", YUKTI_COOKIE: "••••••", LLM_API_KEY: "gsk_••••••" }),
          tech: "drive_sync.py secrets loads the file into the job's memory" },
        { n: "run", e: [1], t: "Passwords are hidden while it runs",
          d: "The robot keeps the passwords in memory only. GitHub blanks them out in every log, so anyone reading the logs sees *** instead. Files are made in a temporary folder that is wiped when the job ends, so nothing can be saved into the code by mistake.",
          ex: logViz(["Loaded 5 settings from Drive", "PINOT_PASSWORD = ***", "Pinot: 20 / 20 queries OK", "Saved day to Drive"]),
          tech: "::add-mask:: on every value · SNAPSHOT_DIR=$RUNNER_TEMP" },
        { n: "data", e: [2], t: "Only counts are kept",
          d: "The numbers file holds daily totals and funnel counts. It never holds what users said, their names, phone numbers or user ids.",
          ex: keepViz([`${fmt(m.conv7)} conversations (last 7 days)`, `${fmt(m.funnel[0].v)} people entered the funnel`, `${num(m.repeat7, { dec: 1, suf: "%" })} came back`], ["what anyone said", "names", "phone numbers", "user ids"]),
          tech: "astro-data.json: dates[day].pinot / .yukti / .analysis (counts only)" },
        { n: "site", e: [], t: "The web page itself is empty",
          d: "Anyone can type the web address, but the page is only a shell: design and code, with no numbers inside. Without signing in, all you see is the sign-in screen.",
          ex: qaViz([["A stranger opens the link", "sees “Sign in with Google”"], ["Numbers inside the page", "none"]]),
          tech: "docs/ on GitHub Pages · data is fetched only after sign-in" },
        { n: "sign", e: [3], t: "Only approved people can sign in",
          d: "Sign-in uses Google. Only Google accounts that have been added to the approved list can get past it. Anyone else sees “Access blocked”.",
          ex: gateViz([["✓", "approved account", "goes on to the data check"], ["✕", "any other account", "“Access blocked”"]]),
          tech: "Google Auth Platform · Audience · Test users" },
        { n: "read", e: [4, 5], t: "Drive decides who sees the numbers",
          d: "After sign-in, the browser asks Google Drive for the numbers file using that person's own account. Drive checks whether the file is shared with them. If it isn't, nothing loads.",
          ex: gateViz([["✓", "file shared with you", "numbers load"], ["✕", "not shared", "no data, nothing shown"]]),
          tech: "drive.readonly scope · the viewer's own token" },
        { n: "calc", e: [6], t: "The formulas have their own lock",
          d: "The “How it's calculated” tab, with every query and rule, reads a second private file. You can share the numbers with someone without sharing how they are built.",
          ex: qaViz([["Numbers file shared", "can see the dashboard"], ["Formulas file shared", "can also see the queries"]]),
          tech: "METHOD_FILE_ID in docs/config.js" },
      ] };
    return `${head("03", "shield", "How it works · 2 of 3", `Where the data lives, and <span class="pos">who can see it</span>.`, badge(1, "1", "key on GitHub") + badge(2, "0", "conversation text stored") + badge(3, "2", "private Drive files"))}
      ${rv(4, flow("sec", F), "dk-flow-wrap")}`;
  }

  // ---------------------------------------------------------------- 4 AI analyser
  function sAI(m) {
    const A = m.A, ai = m.ai, info = aiInfo(ai.model);
    const C = [10, 280, 550, 800], R = [40, 250, 460], W = 210, H = 110;
    const F = { w: 1020, h: 600,
      nodes: [
        { id: "key", x: C[0], y: R[0], w: W, h: H, icon: "key", t: "Groq key", s: "from the private Drive", tone: "ink" },
        { id: "job", x: C[1], y: R[0], w: W, h: H, icon: "clock", t: "Timer", s: "every 2 hours", tone: "ink" },
        { id: "yukti", x: C[2], y: R[0], w: W, h: H, icon: "chat", t: "Yukti", s: "the day's conversations", tone: "violet" },
        { id: "prep", x: C[3], y: R[0], w: W, h: H, icon: "shield", t: "Clean up", s: "phones & emails hidden", tone: "teal" },
        { id: "send", x: C[3], y: R[1], w: W, h: H, icon: "code", t: "Send 10", s: "with the instructions" },
        { id: "groq", x: C[2], y: R[1], w: W, h: H, icon: "robot", t: "Groq AI", s: "3 free models, in order", tone: "violet" },
        { id: "reply", x: C[1], y: R[1], w: W, h: H, icon: "file", t: "JSON answer", s: "a filled form per conversation", tone: "amber" },
        { id: "check", x: C[0], y: R[1], w: W, h: H, icon: "repeat", t: "Check & remember", s: "never sent twice", tone: "teal" },
        { id: "limit", x: C[2], y: R[2], w: W, h: H, icon: "alert", t: "Busy or failed?", s: "retry, never guess", tone: "red" },
        { id: "store", x: C[0], y: R[2], w: W, h: H, icon: "drive", t: "Counts to Drive", s: "text thrown away", tone: "teal" },
        { id: "dash", x: C[1], y: R[2], w: W, h: H, icon: "spark", t: "Conversation Insights", s: "topics, problems, mood" },
      ],
      edges: [["key", "job"], ["job", "yukti"], ["yukti", "prep"], ["prep", "send"], ["send", "groq"], ["groq", "reply"], ["reply", "check"], ["check", "store"], ["store", "dash"], ["groq", "limit"], ["limit", "send", "retry"]],
      steps: [
        { n: "key", e: [], t: "First, the key to Groq",
          d: "Groq is the outside AI service that reads the conversations. To use it the job needs a key, which works like a password. The key is not in the code: it sits in the passwords file in the private Drive, and the job picks it up each time it starts.",
          ex: jsonViz({ LLM_API_KEY: "gsk_••••••••••" }), tech: "drive_sync.py secrets → env LLM_API_KEY → sent as “Authorization: Bearer …”" },
        { n: "job", e: [0], t: "A timer starts it every 2 hours",
          d: "Every 2 hours a timer on GitHub starts the analyser. Each run has up to 40 minutes. It does today first, then fills in older days that are still missing, newest first. If time runs out with work left, the next run starts straight away.",
          ex: timeViz([["00:00", "", 1], ["02:00", "", 1], ["04:00", "", 1], ["06:00", "…", 1], ["+", "missing days, newest first"]]),
          tech: "analyser-timer.yml · analyse_job.py (40 min per run)" },
        { n: "yukti", e: [1], t: "It reads the day's conversations",
          d: "It downloads the day's conversations from Yukti. One conversation = one whole call or chat session, start to end (3 minutes today and 4 tomorrow = 2 conversations). Calls are read from Yukti's written transcript.",
          ex: convViz([["u", "Meri shaadi kab hogi? Janam 12 March 1995, Lucknow."], ["a", "Agle saal shubh yog ban rahe hain…"], ["u", "Thank you, accha laga."]], "made-up example"),
          tech: "pull_yukti.fetch_yukti_day(collect=True) · text stays in memory only" },
        { n: "prep", e: [2], t: "It cleans each conversation first",
          d: "Before anything leaves, phone numbers become [phone] and emails become [email]. No name or user id is attached. A long conversation is cut to its start and end (first 500 and last 300 characters), where the question and the outcome usually are. If the user never said anything, it is marked “No real question” without asking the AI.",
          ex: beforeAfter("Mera number 9812345678 hai, call karna", "Mera number [phone] hai, call karna"),
          tech: "analyser.conversation_record() · _clean() masks phones and emails" },
        { n: "send", e: [3], t: "10 conversations go in one message",
          d: "The job puts 10 conversations into one message, numbered 1 to 10, together with the instructions: the list of topics and problems to choose from, and the rule “don't guess, say unknown if you're not sure”.",
          ex: `<pre class="fl-json">Instructions: label the USER in each conversation.
  topic → pick ONE of 12 · issues → any of 9
  mood · language · gender · age → or "unknown"
  Do not guess.
<i>### 1</i>  Summary: asks about marriage timing
    U: Meri shaadi kab hogi? …
<i>### 2</i>  …
<i>### 10</i> …</pre>`,
          tech: "POST /chat/completions with a strict JSON schema (analyser._label_batch)" },
        { n: "groq", e: [4], t: "Groq's AI reads them",
          d: `Groq runs the model ${GROQ_MODELS[0]}. It reads the 10 conversations and fills in a form for each one. Groq does not keep the text after it answers. If that model's free daily limit is used up, the next one takes over: ${GROQ_MODELS.slice(1).join(", then ")}.`,
          ex: chipsViz([["1st", GROQ_MODELS[0].split("/")[1]], ["2nd", GROQ_MODELS[1].split("/")[1]], ["3rd", GROQ_MODELS[2].split("/")[1]], ["₹0", "free tier"]]),
          tech: `analyser.LLM.json() · base URL api.groq.com${info.used ? ` · latest day: ${info.used}` : ""}` },
        { n: "reply", e: [5], t: "The answer comes back as JSON",
          d: "JSON is simply a neat, labelled list that a computer can read. Groq sends back one entry per conversation, using only words from the fixed lists. For the example conversation it would look like this:",
          ex: jsonViz({ n: 1, topic: "love_marriage", issues: [], sentiment: "positive", language: "hinglish", gender: "unknown", age_group: "25_34" }),
          tech: "response_format = json_schema (enum values only)" },
        { n: "reply", e: [5], t: "What each label means",
          d: "Six labels, all about the user:",
          ex: kvViz([["topic", "the one life area asked about: marriage, career, money, health, studies, family, property, travel, kundli, remedies, other, or no real question"],
            ["issues", "problems hit, if any: vague or repeated answers, misunderstood, language, call dropped, time ran out, asked price, frustrated, birth details"],
            ["mood", "by the end: positive, neutral or negative"],
            ["language", "Hindi, Hinglish, English or other"],
            ["gender", "only if their own words show it (“main jaata hoon”), else unknown"],
            ["age", "only from their own birth date or age, else unknown"]]),
          tech: "analyser.TOPICS (12) · ISSUES (9) · SENTIMENTS · LANGS · GENDERS · AGES" },
        { n: "check", e: [6], t: "Every answer is checked and remembered",
          d: "Each label is checked against the fixed lists, and anything outside them is thrown out. Good labels are stored against a fingerprint of the conversation id, so the same conversation is never sent to the AI again, even if the job runs twice.",
          ex: gateViz([["✓", "“love_marriage”", "on the list: kept"], ["✕", "“romance”", "not on the list: rejected"]]),
          tech: "_norm_label() · label_cache keyed by sha256(conversation id)" },
        { n: "limit", e: [9, 10], t: "If Groq is busy or a reply fails",
          d: "Nothing is ever guessed. The job waits, switches model, or stops and lets the next run carry on. A day counts as done only when all its conversations are handled.",
          ex: gateViz([["1", "“too many requests”", "wait, try again"], ["2", "daily limit used up", "next model"], ["3", "all 3 used up / down", "next run continues"], ["!", "fails 3 times", "“could not be analysed”"]]),
          tech: "analyse_job.py MAX_TRIES = 3 · nothing is guessed into “Other”" },
        { n: "store", e: [7], t: "Only counts are saved",
          d: "The labels are turned into counts per topic, platform and type, and only those counts go to Drive. The conversation text is thrown away when the job ends.",
          ex: jsonViz({ topic: "love_marriage", platform: "app", type: "call", count: 124, with_issue: 18, negative: 9 }) + `<p class="fl-cap">simplified example of one saved row</p>`,
          tech: "analyser.rollup() → dates[day].analysis in astro-data.json" },
        { n: "dash", e: [8], t: "You see the result",
          d: `Conversation Insights adds the counts up for the dates you pick: top topics, common problems, mood and a short read-out. So far ${ai.done} of the last ${ai.of} days are analysed${ai.missing.length ? `; still to fill: ${ai.missing.slice(0, 4).map(shortDate).join(", ")}${ai.missing.length > 4 ? "…" : ""}` : ""}.`,
          ex: A && A.total ? qaViz(A.ranked.slice(0, 3).map(([k, t]) => [A.tl(k), `${pct(t.n, A.real).toFixed(0)}% · ${fmt(t.n)}`])) : "",
          tech: "docs/app.js · aggregateAnalysis()" },
      ] };
    return `${head("04", "robot", "How it works · 3 of 3", `How AI reads <span class="vio">every conversation</span>.`,
        badge(1, `${ai.done}/${ai.of}`, "days analysed (30)") + badge(2, A && A.total ? num(A.total) : "—", "conversations read · 7 days") + badge(3, info.cost, "cost"))}
      ${rv(4, flow("ai", F), "dk-flow-wrap")}`;
  }

  // ---------------------------------------------------------------- 5 data: day + trend
  function sDay(m) {
    const x = m.day, [v, u] = x.conv, p = v != null && u ? 100 * (v - u) / u : null;
    const wd = WEEKDAY[parseYMD(x.d).getDay()];
    const word = p == null ? "" : Math.abs(p) < 0.5 ? "right on" : `${Math.abs(p).toFixed(0)}% ${p > 0 ? "above" : "below"}`;
    const cls = p == null || Math.abs(p) < 8 ? "" : p > 0 ? "pos" : "neg";
    const max = Math.max(1, ...m.strip.map(s => s.v || 0), u || 0);
    const bars = m.strip.map((s, i) => `<div class="dk-col ${s.on ? "on" : s.same ? "same" : ""}" style="--h:${(100 * (s.v || 0) / max).toFixed(1)}%;--j:${i}" data-tip="${longDate(s.d)} · ${fmt(s.v)}"><i><em>${fmt(s.v)}</em></i><small>${parseYMD(s.d).getDate()}</small></div>`).join("");
    const T = m.trend, n = T.length, tmax = Math.max(...T.map(q => q.v)) * 1.08, X = i => 100 * i / (n - 1), Y = q => 100 - 100 * q / tmax;
    const line = T.map((q, i) => `${i ? "L" : "M"}${X(i).toFixed(2)},${Y(q.v).toFixed(2)}`).join(" ");
    const ma = T.map((q, i) => q.ma == null ? null : [X(i), Y(q.ma)]).filter(Boolean).map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(2)},${q[1].toFixed(2)}`).join(" ");
    const ch = m.avgPrev ? 100 * (m.avg7 - m.avgPrev) / m.avgPrev : null;
    const days = m.strip.map(s => s.d), V = k => PS_VOLUME.find(q => q.key === k), Q = k => PS_QUALITY.find(q => q.key === k);
    const vit = [["users", "People", x.users, {}, V("users")], ["phone", "Calls", x.calls, {}, V("calls")], ["chat", "Chats", x.chats, {}, V("chats")], ["repeat", "Came back", x.repeat, { dec: 1, suf: "%", pts: true }, Q("repeat")]];
    return `${head("05", "sun", `The numbers · ${longDate(x.d)}`, `${num(v)} conversations, <span class="${cls}">${word}</span> a usual ${wd}.`,
        badge(1, p == null ? "—" : `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(0)}%`, `vs a usual ${wd}`, p == null ? "" : p >= 0 ? "up" : "down")
        + badge(2, num(m.avg7), "a day, this week") + badge(3, ch == null ? "—" : `${ch >= 0 ? "+" : "−"}${Math.abs(ch).toFixed(0)}%`, "vs the week before", ch == null ? "" : ch >= 0 ? "up" : "down"))}
      <div class="dk-body g-day">
        ${rv(4, `<div class="dk-panel" data-go="pulse"><p class="dk-ph">Last 14 days <span class="dk-legend"><b class="sw on"></b> the day · <b class="sw same"></b> same weekday · dashed = usual</span></p><div class="dk-strip">${u ? `<div class="dk-usual" style="--u:${(100 * u / max).toFixed(1)}"><span>usual ${fmt(Math.round(u))}</span></div>` : ""}${bars}</div></div>`)}
        ${rv(5, `<div class="dk-panel dk-chart" data-go="trends"><p class="dk-ph">Last ${n} days <span class="dk-legend"><b class="sw ln"></b> a day · <b class="sw ma"></b> 7-day average · hover to read</span></p>
          <div class="dk-plot" data-pts='${esc(JSON.stringify(T.map(q => [shortDate(q.d), q.v, q.ma == null ? null : Math.round(q.ma)])))}' data-max="${tmax}">
            <div class="dk-hover" hidden><i></i><span></span></div>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="dkg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--au-red)" stop-opacity=".26"/><stop offset="1" stop-color="var(--au-red)" stop-opacity="0"/></linearGradient></defs>
              <path class="area" d="${line} L100,100 L0,100 Z"/><path class="ln" d="${line}"/>${ma ? `<path class="ma" d="${ma}"/>` : ""}</svg>
          </div><div class="dk-axis"><span>${shortDate(T[0].d)}</span><span>${shortDate(T[n - 1].d)}</span></div></div>`)}
        <div class="dk-vitals">${vit.map(([icn, k, pair, o, met], i) => rv(6 + i, `<div class="dk-vital" data-go="pulse">${ic(icn, "ic-kpi")}<span class="k">${k}</span><span class="v">${num(pair[0], o)}</span>${chg(pair[0], pair[1], o)}<div class="dk-vs">${spark(days.map(d => met.get(D(d), "all")))}</div></div>`)).join("")}</div>
      </div>`;
  }

  // ---------------------------------------------------------------- 6 data: funnel + entry points
  function sFunnel(m) {
    const f = m.funnel, top = f[0].v || 1;
    const rows = f.map((s, i) => {
      const w = 28 + 72 * Math.sqrt((s.v || 0) / top), step = i ? pct(s.v, f[i - 1].v) : null;
      return `<div class="dk-fn-row rv" style="--i:${i + 4}"><div class="dk-fn-bar" style="--w:${w.toFixed(1)}%;--k:${i}" data-go="ranking"><b>${num(s.v)}</b></div>
        <div class="dk-fn-l"><b>${s.k}</b><small>${step == null ? s.hint : `${step.toFixed(step < 10 ? 1 : 0)}% of the step before`}</small></div></div>`;
    }).join("");
    const byE = (a, c) => (c.e2e || 0) - (a.e2e || 0), lb = [...m.eps.filter(r => r.entry >= 20).sort(byE), ...m.eps.filter(r => r.entry > 0 && r.entry < 20).sort(byE)];
    const emax = Math.max(1, ...m.eps.map(r => r.entry)), lmax = Math.max(1, ...lb.map(r => r.e2e || 0));
    const board = lb.map((r, i) => `<div class="dk-lb-row${r.entry < 20 ? " few" : ""}" data-go="ep-deep" style="--j:${i}">${ic(EP_ICON[r.ep] || "door", "ic-ep")}<span class="n">${esc(r.title)} <i class="ch-dot ${r.channel}">${r.channel}</i></span>
      <div class="tr in"><i style="--w:${(100 * r.entry / emax).toFixed(1)}%"></i></div><b class="c1">${fmt(r.entry)}</b><div class="tr"><i style="--w:${(100 * (r.e2e || 0) / lmax).toFixed(1)}%"></i></div><b>${r.e2e == null ? "—" : r.e2e.toFixed(1) + "%"}</b></div>`).join("");
    const tot = m.app7 + m.web7, appP = pct(m.app7, tot) || 0, callP = pct(m.calls7, m.calls7 + m.chats7) || 0;
    const last = f[f.length - 1].v, oneIn = last ? Math.round(f[0].v / last) : null;
    return `${head("06", "funnel", `The numbers · ${m.range}`, oneIn ? `1 in <span class="pos">${num(oneIn)}</span> people who tap in finish a full session.` : "From first tap to a finished session.",
        rv(1, `<div class="dk-badge dk-badge-d" data-go="overview">${donut([{ v: appP, c: "var(--accent)" }, { v: 100 - appP, c: "var(--warn)" }], `${appP.toFixed(0)}%`, "on app")}<span class="bk">App ${fmt(m.app7)}<br>Web ${fmt(m.web7)}</span></div>`)
        + rv(2, `<div class="dk-badge dk-badge-d" data-go="overview">${donut([{ v: callP, c: "var(--au-red)" }, { v: 100 - callP, c: "#6B4EFF" }], `${callP.toFixed(0)}%`, "calls")}<span class="bk">Calls ${fmt(m.calls7)}<br>Chats ${fmt(m.chats7)}</span></div>`))}
      <div class="dk-body g-fun">
        <div class="dk-panel dk-funnel"><p class="dk-ph">The funnel · all entry points</p><div class="dk-flow" aria-hidden="true">${"<i></i>".repeat(9)}</div>${rows}</div>
        ${rv(8, `<div class="dk-panel dk-lb"><p class="dk-ph">Entry points <span class="dk-legend">entries · end to end (entries → completed) · under 20 entries listed last</span></p>${board}</div>`)}
      </div>`;
  }


  // ---------------------------------------------------------------- 7 tour of the Conversation Insights tab
  // A miniature of the tab: click a part (or press →) to see what it shows, where the data
  // comes from and how it is worked out. Numbers are live: last 7 days, App + Web.
  function sTour(m) {
    const A = m.A, ai = m.ai, has = A && A.total;
    const P = (n, d) => d ? `${(100 * n / d).toFixed(0)}%` : "—";
    const g = has ? (A.facet.gender || {}) : {}, gk = (g.male || 0) + (g.female || 0), ga = gk + (g.unknown || 0);
    const ag = has ? (A.facet.age_group || {}) : {}, ak = ["under_25", "25_34", "35_44", "45_59", "60_plus"].reduce((s2, k) => s2 + (ag[k] || 0), 0), aa = ak + (ag.unknown || 0);
    const c = has ? A.type.call : { n: 0 }, h = has ? A.type.chat : { n: 0 };
    const F = { w: 1020, h: 600,
      nodes: [
        { id: "src", x: 0, y: 0, w: 300, h: 78, icon: "chat", t: "Where it comes from", s: "Yukti → AI labels → counts", tone: "violet" },
        { id: "cov", x: 320, y: 0, w: 700, h: 78, icon: "calendar", t: "What this tab is built from", s: "days analysed · could not be read · model", tone: "ink" },
        { id: "ro", x: 0, y: 96, w: 1020, h: 86, icon: "spark", t: "AI Read-out", s: "headline + 4 cards + suggested fixes", tone: "violet" },
        { id: "k1", x: 0, y: 200, w: 330, h: 80, icon: "users", t: "Conversations analysed", s: "real question or not", tone: "teal" },
        { id: "k2", x: 345, y: 200, w: 330, h: 80, icon: "clock", t: "Calls, chats & length", s: "straight from Yukti", tone: "teal" },
        { id: "k3", x: 690, y: 200, w: 330, h: 80, icon: "alert", t: "Problems & mood", s: "AI labels", tone: "red" },
        { id: "top", x: 0, y: 298, w: 600, h: 104, icon: "compass", t: "What Users Ask About", s: "chart + table of 12 topics", tone: "violet" },
        { id: "iss", x: 615, y: 298, w: 405, h: 104, icon: "alert", t: "What Goes Wrong", s: "9 problem types", tone: "red" },
        { id: "talk", x: 0, y: 420, w: 330, h: 84, icon: "phone", t: "How People Talk", s: "length, turns, language", tone: "teal" },
        { id: "who", x: 345, y: 420, w: 330, h: 84, icon: "users", t: "Who Is Asking", s: "gender & age, estimated", tone: "amber" },
        { id: "trd", x: 690, y: 420, w: 330, h: 84, icon: "trend", t: "Topic Trend", s: "top 6 topics, day by day", tone: "ink" },
        { id: "ast", x: 0, y: 522, w: 1020, h: 78, icon: "robot", t: "Topics by Astrologer", s: "how each AI astrologer's conversations split", tone: "ink" },
      ],
      edges: [],
      steps: [
        { n: "src", t: "Where every number comes from",
          d: "The conversations come from Yukti, the same records every other tab counts (test chats removed). Every 2 hours an AI model on Groq's free tier reads each conversation once and fills in 6 labels from fixed lists. The dashboard then simply adds those labels up for the dates you pick. Nobody types numbers in.",
          ex: chipsViz([[`${ai.done}/${ai.of}`, "days analysed (last 30)"], [has ? fmt(A.total) : "—", "conversations · last 7 days"], ["6", "labels each"], ["0", "conversation text saved"]]),
          tech: "pull_yukti.py (hide_test=1) → analyser.py → dates[day].analysis in astro-data.json → app.js aggregateAnalysis()" },
        { n: "cov", t: "“Analysed X of Y days”, and what “not read” means",
          d: "The top card says how much of your date range the AI has finished. A day counts only once every conversation in it is handled. Green day = analysed, dashed = still waiting, violet = today so far. “No real question” = the user said nothing, only greeted or was testing. “Could not be read” = the AI failed on it 3 times; it is left out, never guessed.",
          ex: has ? qaViz([["Analysed (7 days)", fmt(A.total)], ["With a real question", `${fmt(A.real)} · ${P(A.real, A.total)}`], ["No real question", fmt(A.noContent)], ["Could not be read", fmt(A.untagged)]]) : "",
          tech: "untagged = model failed 3 times (MAX_TRIES) · no_content = auto when the user never spoke, or the AI's pick" },
        { n: "ro", t: "The AI Read-out: who wrote it",
          d: "The badge tells you. “AI · day read-out” or “AI · 7-day / 30-day read-out”: written by the AI from the counts plus up to 25 random, anonymised Yukti summaries, and told never to name anyone. “From the numbers”: built by the dashboard itself with no AI, for any other date range. The AI can word things loosely, so the charts below hold the exact numbers.",
          ex: gateViz([["AI", "one analysed day", "AI day read-out"], ["AI", "latest 7 or 30 days", "AI range read-out"], ["=", "any other range", "From the numbers (no AI)"]]),
          tech: "analyser.day_digests() / write_digest() · app.js composeDigest() for other ranges" },
        { n: "k1", t: "Conversations analysed",
          d: "All conversations on the analysed days that got labels, then split in two. Every percentage on the tab is out of the ones with a real question, so empty calls don't water the numbers down.",
          ex: has ? qaViz([["Analysed", fmt(A.total)], ["With a real question", fmt(A.real)], ["Without", fmt(A.noContent)]]) : "",
          tech: "A.total, A.real = total − no_content" },
        { n: "k2", t: "Calls, chats and length: not AI",
          d: "Call or chat, call duration and the astrologer's name come straight from Yukti's record. The dashboard counts how many times the user spoke and how long their messages are. No AI is involved in these numbers.",
          ex: has ? qaViz([["Calls · chats (real questions)", `${fmt(c.n)} · ${fmt(h.n)}`], ["Avg call", fmtDuration(c.durN ? c.sec / c.durN : 0)], ["User messages per chat", (h.n ? h.turns / h.n : 0).toFixed(1)]]) : "",
          tech: "rows[].dur_total / dur_count / turns / user_chars from conversation_record()" },
        { n: "k3", t: "Problems and mood: AI labels",
          d: "“Hit a problem” = the AI flagged at least one of 9 problem types (vague or repeated answers, misunderstood, language, call dropped, time ran out, asked the price or for a human, frustrated, trouble with birth details). “Left unhappy” = the AI's read of the user's mood by the end.",
          ex: has ? qaViz([["Hit a problem", P(A.withIssue, A.real)], ["Most common", A.issues[0] ? A.il(A.issues[0][0]) : "—"], ["Left unhappy", P(A.neg, A.real)]]) : "",
          tech: "analyser.ISSUES (9) · SENTIMENTS positive / neutral / negative" },
        { n: "top", t: "What Users Ask About",
          d: "The AI picks ONE topic per conversation from 12 fixed ones. Bar = topic ÷ conversations with a real question. The table adds calls and chats, the app vs web split, average call length, how often users spoke, and the problem and unhappy rates per topic. Red cells are at least 30% above the range average (topics with 20+ conversations).",
          ex: has ? qaViz(A.ranked.slice(0, 4).map(([k, t]) => [A.tl(k), `${P(t.n, A.real)} · ${fmt(t.n)}`])) : "",
          tech: "analyser.TOPICS (12) · app.js anTopics()" },
        { n: "iss", t: "What Goes Wrong",
          d: "Each bar is one problem type as a share of conversations with a real question. One conversation can have several problems, so bars can add up to more than 100%. The list beside it shows which topics each problem shows up in most.",
          ex: has && A.issues.length ? qaViz(A.issues.slice(0, 3).map(([k, v]) => [A.il(k), `${P(v, A.real)} · ${fmt(v)}`])) : "",
          tech: "facets kind=issue · issueTopic" },
        { n: "talk", t: "How People Talk",
          d: "Average call length (from Yukti), how many times the user spoke, average chat length, which topics get the longest calls and the most back-and-forth, and the language mix (Hindi, Hinglish, English, other), which is an AI label.",
          ex: "", tech: "app.js anTalk() · facets kind=language" },
        { n: "who", t: "Who Is Asking: how gender and age are worked out",
          d: "Only from the user's own words. Gender: Hindi verb endings (“main jaata hoon” = man, “main jaati hoon” = woman) or the user saying it. Asking about a husband or wife does NOT count. Age group: only when users give their own birth date or age; the AI works out the group using the current year. Someone else's birth details don't count. Everything else is “unknown”, and the bars show only the conversations where it was clear.",
          ex: has ? qaViz([["Gender clear in", `${P(gk, ga)} of conversations`], ["Age clear in", `${P(ak, aa)} of conversations`], ["Rule", "if unsure → unknown"]]) : "",
          tech: "SYSTEM_PROMPT gender / age_group rules · GENDERS · AGES" },
        { n: "trd", t: "Topic Trend",
          d: "One line per top-6 topic: each point is that day's topic share out of that day's conversations with a real question. It appears once 3 or more days are analysed. Hover any day to read the values.",
          ex: "", tech: "app.js anTrend()" },
        { n: "ast", t: "Topics by Astrologer",
          d: "One column per AI astrologer (name from Yukti), showing how its conversations split across topics. Each column adds up to 100%, so you can compare astrologers of different sizes.",
          ex: has ? qaViz(m.astros.slice(0, 3).map(a => [a.name, `${fmt(a.n)} calls + chats · 7 days`])) : "",
          tech: "app.js anAstro()" },
        { n: "src", t: "What to keep in mind",
          d: "These are AI labels, and no person checks each one. The AI reads Yukti's summary plus the first 500 and last 300 characters of each conversation, not every word of very long ones. Free Groq limits mean three models share the work. Days still waiting are left out, never filled in. “Unknown” is used whenever a cue isn't clear.",
          ex: keepViz(["counts per topic / problem / mood", "the model's name"], ["conversation text", "names, phone numbers", "per-person labels"]),
          tech: "HEAD_CHARS 500 · TAIL_CHARS 300 · summary ≤ 400 chars · models gpt-oss-120b → qwen3.8-27b → gpt-oss-20b" },
      ] };
    return `${head("07", "spark", "Reading Conversation Insights", `What every number on the <span class="vio">Insights tab</span> means.`,
        badge(1, `${ai.done}/${ai.of}`, "days analysed (30)") + badge(2, has ? num(A.total) : "—", "conversations · 7 days") + badge(3, "6", "AI labels each"))}
      ${rv(4, flow("tour", F), "dk-flow-wrap")}`;
  }

  // ---------------------------------------------------------------- 8 data: conversations + hand-off
  function sAsk(m) {
    const A = m.A, tabs = [["pulse", "sun"], ["overview", "users"], ["ranking", "funnel"], ["trends", "trend"], ["ep-deep", "door"], ["analyser", "spark"], ["method", "lock"]];
    const tiles = `<div class="dk-tabs">${tabs.map((t, i) => `<button type="button" class="dk-tab rv" style="--i:${i + 8}" data-go="${t[0]}">${ic(t[1])}<b>${esc(TAB_NAME[t[0]])}</b><span class="dk-arrow">→</span></button>`).join("")}</div>`;
    let left;
    if (!A || !A.total) left = rv(4, `<div class="dk-panel dk-empty" data-go="analyser">${ic("spark", "ic-big")}<p>The AI reading of these days hasn't landed yet.</p></div>`);
    else {
      const top = A.ranked.slice(0, 8), tmax = top.length ? top[0][1].n : 1;
      const bars = top.map(([k, t], i) => `<div class="dk-tp rv" style="--i:${i + 4}" data-go="analyser"><span class="n">${esc(A.tl(k))}</span><div class="tr"><i style="--w:${(100 * t.n / tmax).toFixed(1)}%"></i></div><span class="p">${pct(t.n, A.real).toFixed(0)}%</span><em class="dk-tp-n">${fmt(t.n)} conversations</em></div>`).join("");
      const ring = (k, v, col) => `<div class="dk-ring-card" data-go="analyser"><svg viewBox="0 0 42 42"><circle class="bg" cx="21" cy="21" r="16"/><circle class="fg" cx="21" cy="21" r="16" style="--p:${(v || 0).toFixed(1)};stroke:${col}"/></svg><div><span class="v">${num(v, { suf: "%" })}</span><span class="k">${k}</span></div></div>`;
      left = `<div class="dk-panel dk-topics"><p class="dk-ph">What people ask · last 7 days <span class="dk-legend">${fmt(A.real)} conversations with a real question</span></p>${bars}</div>
        ${rv(5, `<div class="dk-rings">${ring("had a real question", pct(A.real, A.total), "#6B4EFF")}${ring("hit a problem", pct(A.withIssue, A.real), "#B45309")}${ring("left unhappy", pct(A.neg, A.real), "#C8102E")}</div>`)}`;
    }
    const t0 = A && A.ranked[0];
    return `${head("08", "compass", "The numbers · and over to the dashboard", t0 ? `Most asked: <span class="vio">${esc(A.tl(t0[0]))}</span>. Now, the live dashboard.` : "Now, the live dashboard.")}
      <div class="dk-body g-ask">
        <div class="dk-ask-l">${left}</div>
        <div class="dk-ask-r">${rv(7, `<p class="dk-ph">Jump straight to a view</p>`)}${tiles}${rv(15, `<button type="button" class="dk-enter" data-go="pulse">Enter the dashboard <span class="dk-chev"><i></i><i></i><i></i></span></button>`)}</div>
      </div>`;
  }



  const RENDER = { cover: sCover, pipe: sPipe, secure: sSecure, ai: sAI, day: sDay, funnel: sFunnel, tour: sTour, ask: sAsk };

  // ---------------------------------------------------------------- canvas: one layout, any screen
  // Slides are laid out on a 1600px-wide canvas whose height follows the screen's shape
  // (740-1000px), then scaled to fit. On phones the canvas is 760px wide and scrolls.
  const DW = 1600, NW = 760;
  let narrow = false;
  function fit() {
    const stage = $("deck-stage"), cv = $("deck-canvas"); if (!stage || !cv) return;
    const W = stage.clientWidth, H = stage.clientHeight; if (!W || !H) return;
    narrow = W < 720;
    $("deck").classList.toggle("dk-narrow", narrow);
    if (narrow) {
      const k = W / NW;
      cv.style.width = `${NW}px`;
      const act = cv.querySelector(".dk-slide.active");
      const ch = act ? act.scrollHeight : H / k;
      cv.style.height = `${ch}px`;
      cv.style.transform = `scale(${k})`; cv.style.left = "0px"; cv.style.top = "0px";
      $("deck-sizer").style.height = `${ch * k}px`;
    } else {
      const ch = Math.round(Math.max(740, Math.min(1000, DW * H / W)));
      const k = Math.min(W / DW, H / ch);
      cv.style.width = `${DW}px`; cv.style.height = `${ch}px`;
      cv.style.transform = `scale(${k})`;
      cv.style.left = `${(W - DW * k) / 2}px`; cv.style.top = `${(H - ch * k) / 2}px`;
      $("deck-sizer").style.height = "0px";
    }
    Object.keys(FLOWS).forEach(layoutFlow);
  }

  // ---------------------------------------------------------------- build + nav
  function build(force) {
    if (!state.store || !state.store.dates || !Object.keys(state.store.dates).length) return;
    const key = `${state.store.latest}|${Object.keys(state.store.dates).length}|${(state.store.live || {}).updated_at || ""}`;
    if (!force && key === builtFor) return;
    builtFor = key;
    let m;
    try { m = model(); } catch (e) { console.error("deck", e); return; }
    const slides = SLIDES.map((s, i) => {
      let html; try { html = RENDER[s.key](m); } catch (e) { console.error("deck slide", s.key, e); html = `<h2 class="dk-h">${esc(s.label)}</h2>`; }
      return `<article class="dk-slide dk-s-${s.key}" data-i="${i}" aria-roledescription="slide" aria-label="${i + 1} of ${SLIDES.length}: ${esc(s.label)}">${html}</article>`;
    }).join("");
    $("deck-stage").innerHTML = `<div class="dk-sizer" id="deck-sizer"></div><div class="dk-canvas" id="deck-canvas">${slides}</div>`;
    $("deck-dots").innerHTML = SLIDES.map((s, i) => `<button type="button" class="dk-dot" data-i="${i}" title="${i + 1}. ${esc(s.label)}"><span>${i + 1}</span><em>${esc(s.label)}</em></button>`).join("");
    stars();
    wire();
    show(cur, true);
  }

  function stars() {
    const sky = $("deck-sky"); if (!sky || sky.childElementCount) return;
    let h = "";
    for (let i = 0; i < 46; i++) {
      const r = Math.random;
      h += `<i style="left:${(r() * 100).toFixed(1)}%;top:${(r() * 100).toFixed(1)}%;--s:${(1 + r() * 2.2).toFixed(1)}px;--d:${(2 + r() * 4).toFixed(1)}s;--o:${(.25 + r() * .6).toFixed(2)};animation-delay:-${(r() * 5).toFixed(1)}s"></i>`;
    }
    for (let i = 0; i < 3; i++) h += `<b class="shoot" style="top:${8 + i * 22}%;left:${30 + i * 25}%;animation-delay:${i * 2.7}s"></b>`;
    sky.innerHTML = h;
  }

  function countUp(slide) {
    const els = slide.querySelectorAll(".dk-count");
    if (reduceMotion()) return;
    const t0 = performance.now(), dur = 1100;
    els.forEach(el => {
      const v = Number(el.dataset.v), dec = Number(el.dataset.dec) || 0, pre = el.dataset.pre || "", suf = el.dataset.suf || "";
      const f = x => `${pre}${x.toLocaleString("en-IN", { maximumFractionDigits: dec, minimumFractionDigits: dec })}${suf}`;
      const step = now => {
        const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        el.textContent = f(dec ? v * e : Math.round(v * e));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  const flowOf = i => { const s = document.querySelector(`.dk-slide[data-i="${i}"] [data-flow-root]`); return s ? s.dataset.flowRoot : null; };
  function stopPlay() { if (playT) { clearInterval(playT); playT = null; } document.querySelectorAll(".fl-play").forEach(b => { b.textContent = "▶ Play"; b.dataset.playing = ""; }); }

  function show(i, quiet, atEnd) {
    const n = SLIDES.length;
    i = Math.max(0, Math.min(n - 1, i));
    const dir = i >= cur ? "fwd" : "back";
    if (i !== cur) stopPlay();
    cur = i;
    document.querySelectorAll(".dk-slide").forEach(s => {
      const on = Number(s.dataset.i) === i;
      s.classList.toggle("active", on);
      s.classList.toggle("before", Number(s.dataset.i) < i);
      s.setAttribute("aria-hidden", on ? "false" : "true");
      if (on) { s.dataset.dir = dir; s.scrollTop = 0; countUp(s); }
    });
    fit();
    const f = flowOf(i);
    $("deck").classList.toggle("flow-on", !!f);
    if (f) setStep(f, atEnd ? FLOWS[f].steps.length - 1 : 0);
    document.querySelectorAll(".dk-dot").forEach(d => d.classList.toggle("on", Number(d.dataset.i) === i));
    $("deck-prev").disabled = i === 0;
    const last = i === n - 1;
    $("deck-next").innerHTML = last ? `Dashboard <span class="dk-arrow">→</span>` : `<em>Next</em> ${esc(SLIDES[i + 1].label)} <span class="dk-arrow">→</span>`;
    $("deck-next").classList.toggle("final", last);
    $("deck-bar").style.width = `${100 * (i + 1) / n}%`;
    $("deck-count").textContent = `${i + 1} / ${n}`;
    try { sessionStorage.setItem("astro_deck_slide", String(i)); } catch {}
    if (!quiet) $("deck").focus({ preventScroll: true });
  }
  // → first walks through the steps of a flowchart, then moves to the next slide.
  function next() {
    const f = flowOf(cur);
    if (f && (flowState[f] || 0) < FLOWS[f].steps.length - 1) { stopPlay(); setStep(f, (flowState[f] || 0) + 1); return; }
    return cur === SLIDES.length - 1 ? toDashboard("pulse") : show(cur + 1);
  }
  function prev() {
    const f = flowOf(cur);
    if (f && (flowState[f] || 0) > 0) { stopPlay(); setStep(f, flowState[f] - 1); return; }
    show(cur - 1, false, true);
  }

  function toDashboard(tab) {
    stopPlay();
    switchTab(tab || "pulse");
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  }
  function open(at) {
    switchTab("deck");
    if (at != null) show(at);
    window.scrollTo(0, 0);
  }

  const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  function toggleFs() {
    const el = document.documentElement;
    if (isFs()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
  }
  function syncFs() {
    const on = isFs();
    document.body.classList.toggle("is-fs", on);
    const b = $("deck-fs"); if (b) b.innerHTML = on ? "⤡ Exit full screen" : "⤢ Full screen";
    requestAnimationFrame(fit);
  }

  function wire() {
    if (wired) return; wired = true;
    try { const s = Number(sessionStorage.getItem("astro_deck_slide")); if (s >= 0 && s < SLIDES.length) cur = s; } catch {}
    $("deck-prev").addEventListener("click", prev);
    $("deck-next").addEventListener("click", next);
    $("deck-skip").addEventListener("click", () => toDashboard("pulse"));
    $("deck-fs").addEventListener("click", toggleFs);
    $("deck-return").addEventListener("click", () => open());
    $("deck-dots").addEventListener("click", e => { const b = e.target.closest(".dk-dot"); if (b) show(Number(b.dataset.i)); });
    document.getElementById("deck").addEventListener("click", e => {
      const pl = e.target.closest(".fl-play"); if (pl) { play(pl.dataset.flow, pl); return; }
      const st = e.target.closest(".fl-node,.fl-dot");
      if (st) { const k = Number(st.dataset.step); if (k >= 0) { stopPlay(); setStep(st.dataset.flow, k); } return; }
      if (e.target.closest("[data-act='next']")) { next(); return; }
      if (e.target.closest("[data-act='first']")) { show(0); return; }
      const g = e.target.closest("[data-go]"); if (g && g.dataset.go) toDashboard(g.dataset.go);
    });
    document.addEventListener("fullscreenchange", syncFs);
    document.addEventListener("webkitfullscreenchange", syncFs);
    if (window.ResizeObserver) new ResizeObserver(() => fit()).observe($("deck-stage"));
    else window.addEventListener("resize", fit);
    document.addEventListener("keydown", e => {
      if (e.target.closest && e.target.closest("input,select,textarea")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (state.tab !== "deck") {
        if ((k === "p" || k === "P") && !document.getElementById("app").classList.contains("hidden")) open();
        return;
      }
      if (["ArrowRight", "PageDown", " "].includes(k)) { e.preventDefault(); next(); }
      else if (["ArrowLeft", "PageUp"].includes(k)) { e.preventDefault(); prev(); }
      else if (k === "Home") show(0);
      else if (k === "End") show(SLIDES.length - 1);
      else if (/^[1-9]$/.test(k) && Number(k) <= SLIDES.length) show(Number(k) - 1);
      else if (k === "f" || k === "F") toggleFs();
      else if (k === "d" || k === "D") toDashboard("pulse");
    });
    // Hover the trend chart to read any day.
    $("deck-stage").addEventListener("mousemove", e => {
      const plot = e.target.closest(".dk-plot"); if (!plot) return;
      const pts = JSON.parse(plot.dataset.pts || "[]"), max = Number(plot.dataset.max); if (pts.length < 2) return;
      const r = plot.getBoundingClientRect(), k = Math.max(0, Math.min(pts.length - 1, Math.round((e.clientX - r.left) / r.width * (pts.length - 1))));
      const [d, v, ma] = pts[k], hv = plot.querySelector(".dk-hover");
      hv.hidden = false;
      hv.style.left = `${100 * k / (pts.length - 1)}%`;
      hv.style.setProperty("--y", `${100 - 100 * v / max}%`);
      hv.classList.toggle("flip", k > pts.length * 0.7);
      hv.querySelector("span").innerHTML = `<b>${fmt(v)}</b> ${esc(d)}${ma == null ? "" : `<small>7-day avg ${fmt(ma)}</small>`}`;
    });
    $("deck-stage").addEventListener("mouseout", e => { const p = e.target.closest(".dk-plot"); if (p && !p.contains(e.relatedTarget)) p.querySelector(".dk-hover").hidden = true; });
    // Mouse wheel / trackpad: one step or slide per gesture (phones scroll normally).
    $("deck-stage").addEventListener("wheel", e => {
      if (narrow) return;
      if (e.target.closest(".fl-detail")) return;
      if (Math.abs(e.deltaY) < 24 && Math.abs(e.deltaX) < 24) return;
      e.preventDefault();
      const now = Date.now(); if (now - wheelLock < 750) return; wheelLock = now;
      ((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? next : prev)();
    }, { passive: false });
    // Swipe on phones / tablets.
    let sx = null, sy = null;
    $("deck-stage").addEventListener("touchstart", e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    $("deck-stage").addEventListener("touchend", e => {
      if (sx == null) return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) (dx < 0 ? next : prev)();
    }, { passive: true });
  }

  return { build, show, open, toDashboard, onTab: tab => { document.body.classList.toggle("deck-on", tab === "deck"); if (tab === "deck") show(cur, true); else stopPlay(); } };
})();
