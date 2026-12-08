"""
Alerts: compare each day with the average of the 7 days before it and flag big
moves. Results are saved in the Drive data file (store["alerts"]) for the
dashboard, and optionally emailed once per day.

Optional email env (from astro-config.json in Drive):
  ALERT_SMTP_USER, ALERT_SMTP_PASSWORD   e.g. a Gmail address + Gmail app password
  ALERT_EMAIL_TO                         comma-separated recipients
  ALERT_SMTP_HOST (default smtp.gmail.com), ALERT_SMTP_PORT (default 465)
"""
import os
import smtplib
import ssl
from email.message import EmailMessage

WINDOW = 7
MIN_BASE_DAYS = 5
KEEP_DAYS = 45


def _g(d, *path, default=None):
    for p in path:
        if not isinstance(d, dict):
            return default
        d = d.get(p)
    return default if d is None else d


def _ratio(a, b):
    return a / b if b else None


def day_metrics(snap: dict) -> dict:
    """Numbers we watch for one day. None = not available that day."""
    y, p, a = snap.get("yukti") or {}, snap.get("pinot") or {}, snap.get("analysis") or {}
    st, tot, dur = y.get("stats") or {}, y.get("totals") or {}, y.get("avg_duration") or {}
    m = {
        "conversations":     st.get("total_conversations"),
        "conversations_app": st.get("total_conversations_app"),
        "conversations_web": st.get("total_conversations_web"),
        "users":             st.get("total_users"),
        "calls":             (tot.get("app_calls") or 0) + (tot.get("web_calls") or 0) if tot else None,
        "chats":             (tot.get("app_chats") or 0) + (tot.get("web_chats") or 0) if tot else None,
        "avg_call_app_sec":  _ratio(dur.get("app_call_duration_total") or 0, dur.get("app_call_duration_count") or 0),
        "avg_call_web_sec":  _ratio(dur.get("web_call_duration_total") or 0, dur.get("web_call_duration_count") or 0),
        "installs":          _g(p, "installs", "installs"),
    }
    for ep in ("M", "B", "N", "Bn", "WBn", "WN"):
        m[f"entries_{ep}"] = _g(p, f"ep_{ep}_id", "entries")
    rows = a.get("rows") or []
    n = sum(r["count"] for r in rows if r["topic"] != "no_content")
    if n:
        m["negative_pct"] = 100 * sum(r["negative"] for r in rows) / n
        m["with_issue_pct"] = 100 * sum(r["with_issue"] for r in rows if r["topic"] != "no_content") / n
    return m


LABELS = {
    "conversations": "Conversations", "conversations_app": "App conversations", "conversations_web": "Web conversations",
    "users": "Unique users", "calls": "Calls", "chats": "Chats",
    "avg_call_app_sec": "Avg call time (App)", "avg_call_web_sec": "Avg call time (Web)", "installs": "App installs",
    "entries_M": "Menu entries", "entries_B": "Bottom-nav entries", "entries_N": "Notification entries (App)",
    "entries_Bn": "Banner entries (App)", "entries_WBn": "Banner entries (Web)", "entries_WN": "Notification entries (Web)",
    "negative_pct": "Unhappy users %", "with_issue_pct": "Chats with an issue %",
}
RATE_METRICS = {"negative_pct", "with_issue_pct"}   # compared in points, rising is bad
MIN_BASE = 20                                       # ignore tiny counts (noise)


def check_day(date: str, dates: dict) -> list:
    days = sorted(d for d in dates if d < date)[-WINDOW:]
    if len(days) < MIN_BASE_DAYS:
        return []
    today = day_metrics(dates[date])
    base = [day_metrics(dates[d]) for d in days]
    out = []
    for k, v in today.items():
        hist = [b[k] for b in base if b.get(k) is not None]
        if v is None or len(hist) < MIN_BASE_DAYS:
            continue
        avg = sum(hist) / len(hist)
        if k in RATE_METRICS:
            diff = v - avg
            if diff >= 5:
                out.append({"metric": k, "label": LABELS[k], "value": round(v, 1), "avg7": round(avg, 1),
                            "change": round(diff, 1), "unit": "pts", "kind": "worse",
                            "severity": "high" if diff >= 10 else "medium"})
            continue
        if avg < MIN_BASE and not k.startswith("avg_call"):
            continue
        if not avg:
            continue
        pct = 100 * (v - avg) / avg
        if pct <= -25:
            out.append({"metric": k, "label": LABELS[k], "value": round(v, 1), "avg7": round(avg, 1),
                        "change": round(pct, 1), "unit": "%", "kind": "drop",
                        "severity": "high" if pct <= -40 else "medium"})
        elif pct >= 50:
            out.append({"metric": k, "label": LABELS[k], "value": round(v, 1), "avg7": round(avg, 1),
                        "change": round(pct, 1), "unit": "%", "kind": "spike", "severity": "info"})
    order = {"high": 0, "medium": 1, "info": 2}
    return sorted(out, key=lambda a: (order[a["severity"]], -abs(a["change"])))


def update_alerts(store: dict) -> None:
    dates = store.get("dates") or {}
    keep = sorted(dates)[-KEEP_DAYS:]
    store["alerts"] = {d: check_day(d, dates) for d in keep}
    latest = keep[-1] if keep else None
    if latest:
        print(f"Alerts for {latest}: {len(store['alerts'][latest])}")
        maybe_email(store, latest)


def _fmt(a):
    if a["metric"].startswith("avg_call"):
        v, b = f"{int(a['value']) // 60}m {int(a['value']) % 60}s", f"{int(a['avg7']) // 60}m {int(a['avg7']) % 60}s"
    else:
        v, b = f"{a['value']:,}", f"{a['avg7']:,}"
    sign = "+" if a["change"] > 0 else ""
    return f"{a['label']}: {v} vs 7-day avg {b} ({sign}{a['change']}{'%' if a['unit'] == '%' else ' pts'})"


def maybe_email(store: dict, date: str) -> None:
    user, pw, to = (os.environ.get(k) for k in ("ALERT_SMTP_USER", "ALERT_SMTP_PASSWORD", "ALERT_EMAIL_TO"))
    alerts = [a for a in store["alerts"].get(date, []) if a["severity"] in ("high", "medium")]
    if not (user and pw and to) or not alerts or store.get("alerts_emailed") == date:
        return
    digest = _g(store, "dates", date, "analysis", "digest", "all", "headline", default="")
    body = [f"AI Astro: {len(alerts)} alert(s) for {date} (UTC day)", ""]
    body += [("! " if a["severity"] == "high" else "- ") + _fmt(a) for a in alerts]
    if digest:
        body += ["", f"Conversation read-out: {digest}"]
    body += ["", "Dashboard: https://770navyasharma.github.io/au-astro-lookup/"]
    msg = EmailMessage()
    msg["Subject"] = f"AI Astro alerts {date}: " + "; ".join(a["label"] for a in alerts[:3])
    msg["From"], msg["To"] = user, to
    msg.set_content("\n".join(body))
    host, port = os.environ.get("ALERT_SMTP_HOST", "smtp.gmail.com"), int(os.environ.get("ALERT_SMTP_PORT", "465"))
    try:
        with smtplib.SMTP_SSL(host, port, context=ssl.create_default_context(), timeout=30) as s:
            s.login(user, pw)
            s.send_message(msg)
        store["alerts_emailed"] = date
        print(f"Alert email sent for {date}")
    except Exception as e:
        print(f"warning: alert email failed: {type(e).__name__}: {e}")
