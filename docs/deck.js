// =============================================================================
// PRESENTATION (first tab): a 7-slide walk-through of the dashboard, built from the
// same Drive data as every other tab. It always uses App + Web and the latest days,
// so it reads the same whatever filters are set further down.
// Keys: ← → (or Space / PgUp / PgDn) move, 1-7 jump, F full screen, D dashboard.
// =============================================================================
const Deck = (() => {
  const SLIDES = [
    { key: "cover",   label: "At a glance",   tab: "overview" },
    { key: "pulse",   label: "Daily Check",   tab: "pulse" },
    { key: "funnel",  label: "Funnel",        tab: "ranking" },
    { key: "trends",  label: "Trends",        tab: "trends" },
    { key: "eps",     label: "Entry Points",  tab: "ep-deep" },
    { key: "insight", label: "Conversations", tab: "analyser" },
    { key: "map",     label: "Explore",       tab: null },
  ];
  const TAB_NAME = { pulse: "Daily Check", overview: "Overview", ranking: "Funnel Ranking", trends: "Day-wise Trends",
    "ep-deep": "Entry Points", analyser: "Conversation Insights", method: "How it's calculated" };
  let cur = 0, builtFor = null, wired = false, wheelLock = 0;

  const $ = id => document.getElementById(id);
  const esc = s => escapeHtml(s);
  const pct = (n, d) => d ? 100 * n / d : null;
  const num = (v, { dec = 0, suf = "", pre = "" } = {}) =>
    v == null || isNaN(v) ? "—" : `<span class="dk-count" data-v="${v}" data-dec="${dec}" data-pre="${esc(pre)}" data-suf="${esc(suf)}">${pre}${Number(v).toLocaleString("en-IN", { maximumFractionDigits: dec, minimumFractionDigits: dec })}${suf}</span>`;
  const rv = (i, html, cls = "") => `<div class="rv ${cls}" style="--i:${i}">${html}</div>`;
  const go = (tab, label) => `<button type="button" class="dk-go" data-go="${tab}">${esc(label || `Open ${TAB_NAME[tab]}`)} <span>→</span></button>`;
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
    return m;
  }

  // ---------------------------------------------------------------- slides
  function sCover(m) {
    const orbit = m.astros.slice(0, 4).map((a, i) =>
      `<div class="dk-planet p${i}" data-go="overview" title="${esc(a.name)}: ${fmt(a.n)} conversations in 7 days"><span class="dk-pl-dot"></span><span class="dk-pl-l"><b>${esc(a.name)}</b><small>${a.share == null ? "—" : a.share.toFixed(0) + "%"}</small></span></div>`).join("");
    const kpi = (i, k, v) => rv(i, `<div class="dk-kpi" data-go="overview"><span class="k">${k}</span><span class="v">${v}</span></div>`);
    return `
      <div class="dk-cover">
        <div class="dk-cover-l">
          ${rv(0, `<p class="dk-eyebrow">Amar Ujala · AI Astro Talk · App + Web</p>`)}
          ${rv(1, `<h1 class="dk-title">Four AI astrologers.<br><em>Talking to thousands.</em></h1>`)}
          ${rv(2, `<p class="dk-mega">${num(m.convAll)}</p><p class="dk-mega-cap">conversations since ${shortDate(m.all[0])} · ${m.all.length} days of data</p>`)}
        </div>
        <div class="dk-cover-r rv" style="--i:2">
          <div class="dk-orbit" aria-hidden="false">
            <div class="dk-ring r1"></div><div class="dk-ring r2"></div><div class="dk-ring r3"></div>
            <div class="dk-sun"><b>${num(m.conv7)}</b><small>last 7 days</small></div>
            <div class="dk-spin">${orbit}</div>
          </div>
        </div>
      </div>
      <div class="dk-kpis">
        ${kpi(3, "Per day", num(m.wk.length ? m.conv7 / m.wk.length : null))}
        ${kpi(4, "Calls", num(m.calls7))}
        ${kpi(5, "Chats", num(m.chats7))}
        ${kpi(6, "Avg call", m.dur7 ? `${num(Math.floor(m.dur7 / 60))}<small>m</small> ${num(Math.round(m.dur7 % 60))}<small>s</small>` : "—")}
        ${kpi(7, "Came back", num(m.repeat7, { dec: 1, suf: "%" }))}
        ${kpi(8, "App installs", num(m.installs7))}
      </div>
      ${rv(9, `<div class="dk-foot"><span class="dk-range">Last 7 days · ${m.range}</span>${go("overview")}</div>`)}`;
  }

  function sPulse(m) {
    const x = m.day, [v, u] = x.conv, p = v != null && u ? 100 * (v - u) / u : null;
    const word = p == null ? "" : Math.abs(p) < 0.5 ? "right on" : `${Math.abs(p).toFixed(0)}% ${p > 0 ? "above" : "below"}`;
    const cls = p == null || Math.abs(p) < 8 ? "" : p > 0 ? "pos" : "neg";
    const max = Math.max(1, ...m.strip.map(s => s.v || 0), u || 0);
    const bars = m.strip.map((s, i) =>
      `<div class="dk-col ${s.on ? "on" : s.same ? "same" : ""}" style="--h:${(100 * (s.v || 0) / max).toFixed(1)}%;--j:${i}" title="${longDate(s.d)}: ${fmt(s.v)}"><i></i><small>${parseYMD(s.d).getDate()}</small></div>`).join("");
    const vital = (i, k, pair, o = {}) => rv(i, `<div class="dk-vital" data-go="pulse"><span class="k">${k}</span><span class="v">${o.fmt ? o.fmt(pair[0]) : num(pair[0], o)}</span>${chg(pair[0], pair[1], o)}</div>`);
    const wd = WEEKDAY[parseYMD(x.d).getDay()];
    return `
      ${rv(0, `<p class="dk-eyebrow"><span class="dk-n">02</span> Daily Check · ${longDate(x.d)}</p>`)}
      ${rv(1, `<h2 class="dk-h">${num(v)} conversations,<br><span class="${cls}">${word}</span> a usual ${wd}.</h2>`)}
      <div class="dk-split">
        ${rv(2, `<div class="dk-strip" data-go="pulse">${u ? `<div class="dk-usual" style="--u:${(100 * u / max).toFixed(1)}%"><span>usual ${fmt(Math.round(u))}</span></div>` : ""}${bars}</div><p class="dk-cap">Last 14 days · <b class="sw on"></b> the day · <b class="sw same"></b> same weekday</p>`)}
        <div class="dk-vitals">
          ${vital(3, "People", x.users)}
          ${vital(4, "Calls", x.calls)}
          ${vital(5, "Chats", x.chats)}
          ${vital(6, "Came back", x.repeat, { dec: 1, suf: "%", pts: true })}
        </div>
      </div>
      ${rv(7, `<div class="dk-foot"><span class="dk-range">Compared with ${x.cdays.length ? x.cdays.map(shortDate).join(", ") : "no earlier days yet"}</span>${go("pulse")}</div>`)}`;
  }

  function sFunnel(m) {
    const f = m.funnel, top = f[0].v || 1;
    const rows = f.map((s, i) => {
      const w = 22 + 78 * Math.sqrt((s.v || 0) / top);
      const step = i ? pct(s.v, f[i - 1].v) : null;
      return `<div class="dk-fn-row rv" style="--i:${i + 2}">
        <div class="dk-fn-bar" style="--w:${w.toFixed(1)}%;--k:${i}" data-go="ranking"><b>${num(s.v)}</b></div>
        <div class="dk-fn-l"><b>${s.k}</b><small>${s.hint}</small></div>
        <div class="dk-fn-s">${step == null ? "" : `${step.toFixed(step < 10 ? 1 : 0)}%<small>of the step before</small>`}</div>
      </div>`;
    }).join("");
    const last = f[f.length - 1].v, oneIn = last ? Math.round(f[0].v / last) : null;
    const b = m.bestEp;
    return `
      ${rv(0, `<p class="dk-eyebrow"><span class="dk-n">03</span> Funnel Ranking · ${m.range}</p>`)}
      ${rv(1, `<h2 class="dk-h">${oneIn ? `1 in <span class="pos">${num(oneIn)}</span> people who tap in finish a full session.` : "From first tap to a finished session."}</h2>`)}
      <div class="dk-split wide">
        <div class="dk-funnel">${rows}</div>
        ${rv(6, `<div class="dk-callout" data-go="ranking">
          <span class="k">Converts best</span>
          <span class="v">${b ? esc(b.title) : "—"}</span>
          <span class="big">${b ? num(b.e2e, { dec: 1, suf: "%" }) : ""}</span>
          <small>${b ? `of entries end in a completed call or chat · ${b.channel}` : "Not enough entries yet"}</small>
        </div>`)}
      </div>
      ${rv(7, `<div class="dk-foot"><span class="dk-range">All 6 entry points · App + Web · Banner (Story+Listing) over-counts entries</span>${go("ranking")}</div>`)}`;
  }

  function sTrends(m) {
    const T = m.trend, n = T.length;
    if (n < 2) return `<h2 class="dk-h">Not enough days yet.</h2>`;
    const max = Math.max(...T.map(p => p.v)) * 1.08, X = i => 100 * i / (n - 1), Y = v => 100 - 100 * v / max;
    const line = T.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(2)},${Y(p.v).toFixed(2)}`).join(" ");
    const ma = T.map((p, i) => p.ma == null ? null : [X(i), Y(p.ma)]).filter(Boolean).map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(2)},${q[1].toFixed(2)}`).join(" ");
    const pi = T.indexOf(m.peak), li = n - 1;
    const ch = m.avgPrev ? 100 * (m.avg7 - m.avgPrev) / m.avgPrev : null;
    const mid = Math.floor((n - 1) / 2);
    return `
      ${rv(0, `<p class="dk-eyebrow"><span class="dk-n">04</span> Day-wise Trends · last ${n} days</p>`)}
      ${rv(1, `<h2 class="dk-h">${num(m.avg7)} a day this week${ch == null ? "." : `, <span class="${ch >= 0 ? "pos" : "neg"}">${ch >= 0 ? "up" : "down"} ${Math.abs(ch).toFixed(0)}%</span> on the week before.`}</h2>`)}
      <div class="dk-split wide">
        ${rv(2, `<div class="dk-chart" data-go="trends">
          <div class="dk-plot">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
              <defs><linearGradient id="dkg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--au-red)" stop-opacity=".28"/><stop offset="1" stop-color="var(--au-red)" stop-opacity="0"/></linearGradient></defs>
              <path class="area" d="${line} L100,100 L0,100 Z"/>
              <path class="ln" d="${line}"/>
              ${ma ? `<path class="ma" d="${ma}"/>` : ""}
            </svg>
            <span class="dk-pt peak" style="left:${X(pi)}%;top:${Y(T[pi].v)}%"><em>Peak ${fmt(T[pi].v)} · ${shortDate(T[pi].d)}</em></span>
            ${pi !== li ? `<span class="dk-pt last${Math.abs(pi - li) < 5 ? " below" : ""}" style="left:${X(li)}%;top:${Y(T[li].v)}%"><em>${fmt(T[li].v)}</em></span>` : ""}
          </div>
          <div class="dk-axis"><span>${shortDate(T[0].d)}</span><span>${shortDate(T[mid].d)}</span><span>${shortDate(T[li].d)}</span></div>
          <p class="dk-cap"><b class="sw ln"></b> conversations a day · <b class="sw ma"></b> 7-day average</p>
        </div>`)}
        <div class="dk-facts">
          ${rv(3, `<div class="dk-fact"><span class="k">This week</span><span class="v">${num(m.avg7)}</span><small>a day on average</small></div>`)}
          ${rv(4, `<div class="dk-fact"><span class="k">Week before</span><span class="v">${num(m.avgPrev)}</span><small>a day on average</small></div>`)}
          ${rv(5, `<div class="dk-fact"><span class="k">Best day</span><span class="v">${num(m.peak.v)}</span><small>${longDate(m.peak.d)}</small></div>`)}
        </div>
      </div>
      ${rv(6, `<div class="dk-foot"><span class="dk-range">Conversations from Yukti, App + Web</span>${go("trends")}</div>`)}`;
  }

  function sEps(m) {
    const max = Math.max(1, ...m.eps.map(r => r.entry));
    const cards = m.eps.map((r, i) => `
      <div class="dk-ep rv" style="--i:${i + 2}" data-go="ep-deep">
        <div class="dk-ep-h"><b>${esc(r.title)}</b><span class="ch-dot ${r.channel}">${r.channel}</span></div>
        <span class="dk-ep-v">${num(r.entry)}</span><small>entries${r.warn ? " · over-counts" : ""}</small>
        <div class="dk-ep-bar"><i style="--w:${(100 * r.entry / max).toFixed(1)}%"></i></div>
        <div class="dk-ep-s"><span><b>${fmt(r.calls)}</b> calls</span><span><b>${fmt(r.chats)}</b> chats</span><span><b>${r.e2e == null ? "—" : r.e2e.toFixed(1) + "%"}</b> end to end</span></div>
      </div>`).join("");
    const tot = m.app7 + m.web7, appP = pct(m.app7, tot), callP = pct(m.calls7, m.calls7 + m.chats7);
    const top = m.eps[0];
    return `
      ${rv(0, `<p class="dk-eyebrow"><span class="dk-n">05</span> Entry Points · ${m.range}</p>`)}
      ${rv(1, `<h2 class="dk-h">${top ? `<span class="pos">${esc(top.title)}</span> brings the most people in.` : "Where people come in from."}</h2>`)}
      <div class="dk-eps">${cards}</div>
      ${rv(8, `<div class="dk-mix">
        <div class="dk-mix-row" data-go="overview"><span class="k">App vs Web</span><div class="dk-mix-bar"><i class="a" style="--w:${(appP || 0).toFixed(1)}%">${appP == null ? "" : `App ${appP.toFixed(0)}%`}</i><i class="b" title="Web ${appP == null ? "" : (100 - appP).toFixed(1)}%">${appP == null || appP > 92 ? "" : `Web ${(100 - appP).toFixed(0)}%`}</i></div></div>
        <div class="dk-mix-row" data-go="overview"><span class="k">Call vs Chat</span><div class="dk-mix-bar"><i class="c" style="--w:${(callP || 0).toFixed(1)}%">${callP == null ? "" : `Call ${callP.toFixed(0)}%`}</i><i class="d">${callP == null || callP > 92 ? "" : `Chat ${(100 - callP).toFixed(0)}%`}</i></div></div>
      </div>`)}
      ${rv(9, `<div class="dk-foot"><span class="dk-range">Entries and connects from Pinot · conversation mix from Yukti</span>${go("ep-deep")}</div>`)}`;
  }

  function sInsight(m) {
    const A = m.A;
    const head = rv(0, `<p class="dk-eyebrow"><span class="dk-n">06</span> Conversation Insights · ${m.range}</p>`);
    if (!A || !A.total) return `${head}${rv(1, `<h2 class="dk-h">What people ask, read by AI every 4 hours.</h2>`)}
      ${rv(2, `<div class="dk-empty" data-go="analyser">The reading of these days hasn't landed yet. Open the tab to see the latest.</div>`)}
      ${rv(3, `<div class="dk-foot"><span class="dk-range"></span>${go("analyser")}</div>`)}`;
    const top = A.ranked.slice(0, 6), tmax = top.length ? top[0][1].n : 1;
    const bars = top.map(([k, t], i) => `<div class="dk-tp rv" style="--i:${i + 2}" data-go="analyser"><span class="n">${esc(A.tl(k))}</span><div class="tr"><i style="--w:${(100 * t.n / tmax).toFixed(1)}%"></i></div><span class="p">${pct(t.n, A.real).toFixed(0)}%</span></div>`).join("");
    const ring = (i, k, v, col, sub) => rv(i, `<div class="dk-ring-card" data-go="analyser">
      <svg viewBox="0 0 42 42"><circle class="bg" cx="21" cy="21" r="16"/><circle class="fg" cx="21" cy="21" r="16" style="--p:${(v || 0).toFixed(1)};stroke:${col}"/></svg>
      <div><span class="v">${num(v, { dec: 0, suf: "%" })}</span><span class="k">${k}</span><small>${sub}</small></div></div>`);
    const t0 = top[0];
    return `${head}
      ${rv(1, `<h2 class="dk-h">${t0 ? `Most asked: <span class="vio">${esc(A.tl(t0[0]))}</span>, ${pct(t0[1].n, A.real).toFixed(0)}% of real questions.` : "What people ask."}</h2>`)}
      <div class="dk-split wide">
        <div class="dk-topics">${bars}</div>
        <div class="dk-rings">
          ${ring(8, "had a real question", pct(A.real, A.total), "#6B4EFF", `${fmt(A.real)} of ${fmt(A.total)} read`)}
          ${ring(9, "hit a problem", pct(A.withIssue, A.real), "#B45309", "AI read of the chat")}
          ${ring(10, "left unhappy", pct(A.neg, A.real), "#C8102E", "AI read of the chat")}
        </div>
      </div>
      ${rv(11, `<div class="dk-foot"><span class="dk-range">Read by free AI models · ${A.daysWith} of ${m.wk.length} days analysed</span>${go("analyser")}</div>`)}`;
  }

  function sMap(m) {
    const A = m.A, t0 = A && A.ranked[0];
    const ch = m.avgPrev ? 100 * (m.avg7 - m.avgPrev) / m.avgPrev : null;
    const fn = m.funnel, e2e = pct(fn[fn.length - 1].v, fn[0].v);
    const tiles = [
      ["pulse", "☀", "Is today normal?", m.day.conv[0] != null ? `${fmt(m.day.conv[0])} on ${shortDate(m.day.d)}` : ""],
      ["overview", "◎", "Totals, astrologers, call length", `${fmt(m.conv7)} in 7 days`],
      ["ranking", "▽", "Every funnel step, by entry point", e2e == null ? "" : `${e2e.toFixed(1)}% end to end`],
      ["trends", "∿", "Day by day, with 7-day averages", ch == null ? "" : `${ch >= 0 ? "+" : "−"}${Math.abs(ch).toFixed(0)}% week on week`],
      ["ep-deep", "⇥", "Calls vs chats per entry point", `${m.eps.length} entry points`],
      ["analyser", "✦", "Topics, issues, who is asking", t0 ? `Top: ${A.tl(t0[0])}` : "AI read-out"],
      ["method", "🔒", "Queries and logic (private)", "Shared accounts only"],
    ];
    return `
      ${rv(0, `<p class="dk-eyebrow"><span class="dk-n">07</span> Explore the dashboard</p>`)}
      ${rv(1, `<h2 class="dk-h">Seven views. <span class="pos">One source of truth.</span></h2>`)}
      <div class="dk-map">${tiles.map((t, i) => `<button type="button" class="dk-tile rv" style="--i:${i + 2}" data-go="${t[0]}">
        <span class="ic">${t[1]}</span><b>${esc(TAB_NAME[t[0]])}</b><small>${esc(t[2])}</small><em>${esc(t[3])}</em></button>`).join("")}</div>
      ${rv(9, `<div class="dk-foot center"><button type="button" class="dk-enter" data-go="pulse">Enter the dashboard <span>→</span></button></div>`)}`;
  }

  const RENDER = { cover: sCover, pulse: sPulse, funnel: sFunnel, trends: sTrends, eps: sEps, insight: sInsight, map: sMap };

  // ---------------------------------------------------------------- build + nav
  function build(force) {
    if (!state.store || !state.store.dates || !Object.keys(state.store.dates).length) return;
    const key = `${state.store.latest}|${Object.keys(state.store.dates).length}|${(state.store.live || {}).updated_at || ""}`;
    if (!force && key === builtFor) return;
    builtFor = key;
    let m;
    try { m = model(); } catch (e) { console.error("deck", e); return; }
    $("deck-stage").innerHTML = SLIDES.map((s, i) => {
      let html; try { html = RENDER[s.key](m); } catch (e) { console.error("deck slide", s.key, e); html = `<h2 class="dk-h">${esc(s.label)}</h2>`; }
      return `<article class="dk-slide dk-s-${s.key}" data-i="${i}" aria-roledescription="slide" aria-label="${i + 1} of ${SLIDES.length}: ${esc(s.label)}">${html}</article>`;
    }).join("");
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

  function show(i, quiet) {
    const n = SLIDES.length;
    i = Math.max(0, Math.min(n - 1, i));
    const dir = i >= cur ? "fwd" : "back";
    cur = i;
    document.querySelectorAll(".dk-slide").forEach(s => {
      const on = Number(s.dataset.i) === i;
      s.classList.toggle("active", on);
      s.classList.toggle("before", Number(s.dataset.i) < i);
      s.setAttribute("aria-hidden", on ? "false" : "true");
      if (on) { s.dataset.dir = dir; s.scrollTop = 0; countUp(s); }
    });
    document.querySelectorAll(".dk-dot").forEach(d => d.classList.toggle("on", Number(d.dataset.i) === i));
    $("deck-prev").disabled = i === 0;
    const last = i === n - 1;
    $("deck-next").innerHTML = last ? `Dashboard <span>→</span>` : `<em>Next</em> ${esc(SLIDES[i + 1].label)} <span>→</span>`;
    $("deck-next").classList.toggle("final", last);
    $("deck-bar").style.width = `${100 * (i + 1) / n}%`;
    $("deck-count").textContent = `${i + 1} / ${n}`;
    try { sessionStorage.setItem("astro_deck_slide", String(i)); } catch {}
    if (!quiet) $("deck").focus({ preventScroll: true });
  }
  const next = () => cur === SLIDES.length - 1 ? toDashboard("pulse") : show(cur + 1);
  const prev = () => show(cur - 1);

  function toDashboard(tab) {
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
    // Any element with data-go (links, cards, charts) jumps to that tab.
    document.getElementById("deck").addEventListener("click", e => {
      const g = e.target.closest("[data-go]"); if (g && g.dataset.go) toDashboard(g.dataset.go);
    });
    document.addEventListener("fullscreenchange", syncFs);
    document.addEventListener("webkitfullscreenchange", syncFs);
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
    // Mouse wheel / trackpad: one slide per gesture.
    $("deck-stage").addEventListener("wheel", e => {
      const s = e.target.closest(".dk-slide");
      if (s && s.scrollHeight > s.clientHeight + 4) return;   // let a tall slide scroll on small screens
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

  return { build, show, open, toDashboard, onTab: tab => { document.body.classList.toggle("deck-on", tab === "deck"); if (tab === "deck") show(cur, true); } };
})();
