"""
Conversation Analyser.

For every Yukti conversation, Claude reads the chat and returns labels only:
topic, mood, issues the user ran into, language style, and an estimate of gender
and age group (only from what the user says, e.g. a date of birth for kundli or
Hindi verb forms; "unknown" otherwise). The code adds talk stats (duration, turns).

Then everything is rolled up into counts. No conversation text, names, phone
numbers or ids are saved anywhere; the per-day AI digest is written from the
counts plus Yukti's short summaries and is told to leave out personal details.

Env:
  ANTHROPIC_API_KEY   from astro-config.json in Drive (drive_sync.py secrets)
  TOPIC_MODEL         per-conversation labels, default claude-haiku-5-5
  DIGEST_MODEL        day / range summaries, default claude-sonnet-5-5
"""
import json
import os
import random
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

TOPIC_MODEL = os.environ.get("TOPIC_MODEL", "claude-haiku-5-5")
DIGEST_MODEL = os.environ.get("DIGEST_MODEL", "claude-sonnet-5-5")
BATCH_SIZE = 15
WORKERS = int(os.environ.get("TOPIC_WORKERS", "4"))
HEAD_CHARS, TAIL_CHARS = 1800, 600

TOPICS = {
    "love_marriage":   ("Love & marriage",   "marriage timing, rishta/match, kundli milan, love life, partner, divorce, relationship problems"),
    "career_job":      ("Career & job",      "job, promotion, transfer, government job, interview, career choice, workplace issues"),
    "business_money":  ("Business & money",  "business, profit/loss, investment, debt/loan, financial condition, wealth"),
    "health":          ("Health",            "own or a family member's illness, recovery, surgery, mental health, pregnancy health"),
    "education":       ("Education & exams", "studies, exams, competitive exams, admission, which subject or course"),
    "family_children": ("Family & children", "children, childbirth/santan, parents, in-laws, family disputes, family peace"),
    "property_legal":  ("Property & legal",  "house, land, vehicle purchase, court case, legal dispute"),
    "foreign_travel":  ("Foreign & travel",  "going abroad, visa, settling outside, travel"),
    "kundli_general":  ("Kundli & future",   "general kundli reading, rashi/horoscope, 'how will my future/year be', dasha, sade sati, no single life area"),
    "remedies_puja":   ("Remedies & puja",   "upay, puja, mantra, vrat, gemstones, vastu, muhurat, religious questions"),
    "other":           ("Other",             "a real question that fits none of the above"),
    "no_content":      ("No real question",  "only greetings, testing, silence, or the user never said what they wanted"),
}
ISSUES = {
    "repetitive_answer": ("Repetitive answers",       "astrologer repeats itself or loops"),
    "generic_answer":    ("Vague / generic answer",   "user's actual question not answered specifically, or user says so"),
    "misunderstood":     ("Misunderstood user",       "astrologer misheard or misread what the user said"),
    "language_trouble":  ("Language trouble",         "user wanted another language/script, or replies mismatch the user's language"),
    "audio_or_drop":     ("Audio / call dropped",     "can't hear, silence, call cut abruptly mid-conversation"),
    "time_limit":        ("Hit the time limit",       "conversation ended because free time/quota ran out while user still wanted more"),
    "asked_price_human": ("Asked about price / human","user asks cost, payment, recharge, or for a real/human astrologer"),
    "frustrated":        ("User frustrated",          "user is annoyed, rude, distrustful, or says it is useless"),
    "details_friction":  ("Birth-details friction",   "trouble or reluctance giving date/time/place of birth"),
}
SENTIMENTS = ["positive", "neutral", "negative"]
GENDERS = ["male", "female", "unknown"]
AGES = ["under_25", "25_34", "35_44", "45_59", "60_plus", "unknown"]
LANGS = ["hindi", "hinglish", "english", "other"]

SYSTEM_PROMPT = (
    "You review conversations between users and an AI astrologer on a Hindi news app. "
    "For each numbered conversation return labels about the USER only.\n\n"
    "topic: the ONE life area the user most wanted to know about.\n"
    + "\n".join(f"- {k}: {d}" for k, (_, d) in TOPICS.items())
    + "\n\nissues: every problem the user ran into (empty list if none).\n"
    + "\n".join(f"- {k}: {d}" for k, (_, d) in ISSUES.items())
    + "\n\nsentiment: how the user seemed by the end (positive, neutral, negative).\n"
    "language: how the user wrote or spoke (hindi = Devanagari or pure Hindi, hinglish = Hindi in Latin "
    "letters or mixed, english, other).\n"
    "gender: only from clear first-person cues, such as Hindi verb endings (main jaata hoon = male, "
    "main jaati hoon = female) or the user saying it. A question about a husband, wife or child does "
    "NOT tell you the user's gender. Otherwise unknown.\n"
    "age_group: only if the user gives their own date of birth or age (current year is 2026). "
    "Birth details given for someone else do not count. Otherwise unknown.\n"
    "Do not guess. 'unknown' is the right answer whenever the cue is not clear."
)

ITEM_SCHEMA = {
    "type": "object",
    "properties": {
        "n": {"type": "integer"},
        "topic": {"type": "string", "enum": list(TOPICS)},
        "issues": {"type": "array", "items": {"type": "string", "enum": list(ISSUES)}},
        "sentiment": {"type": "string", "enum": SENTIMENTS},
        "language": {"type": "string", "enum": LANGS},
        "gender": {"type": "string", "enum": GENDERS},
        "age_group": {"type": "string", "enum": AGES},
    },
    "required": ["n", "topic", "issues", "sentiment", "language", "gender", "age_group"],
    "additionalProperties": False,
}
SCHEMA = {"type": "object", "properties": {"items": {"type": "array", "items": ITEM_SCHEMA}},
          "required": ["items"], "additionalProperties": False}

_PHONE = re.compile(r"(?<!\d)(?:\+?91[\s-]?)?\d{10}(?!\d)")
_EMAIL = re.compile(r"\S+@\S+\.\S+")


def _clean(s: str) -> str:
    return _EMAIL.sub("[email]", _PHONE.sub("[phone]", s or ""))


def conversation_record(c: dict, platform: str, astrologer: str, ctype: str, duration) -> dict:
    """Built in pull_yukti while paginating. Text stays in memory for this job only."""
    msgs = [m for m in (c.get("messages") or []) if m.get("role") in ("user", "assistant")]
    user_msgs = [(m.get("text") or "").strip() for m in msgs if m.get("role") == "user"]
    user_msgs = [u for u in user_msgs if u]
    transcript = "\n".join(f"{'U' if m['role'] == 'user' else 'A'}: {(m.get('text') or '').strip()}" for m in msgs)
    if len(transcript) > HEAD_CHARS + TAIL_CHARS:
        transcript = transcript[:HEAD_CHARS] + "\n[...]\n" + transcript[-TAIL_CHARS:]
    summary = (c.get("summary") or "").strip()
    return {
        "id": c.get("conv_id") or "",
        "platform": platform,
        "astrologer": astrologer,
        "type": ctype or "unknown",
        "duration": int(duration or 0),
        "turns": len(user_msgs),
        "user_chars": sum(len(u) for u in user_msgs),
        "summary": _clean(summary)[:600],
        "text": _clean(transcript),
    }


def enabled() -> bool:
    return bool(os.environ.get("ANTHROPIC_API_KEY"))


def _client():
    import anthropic
    return anthropic.Anthropic()


def _call_json(client, model, system, user, schema, max_tokens=8000, effort="low"):
    resp = client.messages.create(
        model=model, max_tokens=max_tokens, system=system,
        output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}},
        messages=[{"role": "user", "content": user}],
    )
    if resp.stop_reason not in ("end_turn", "stop_sequence"):
        raise RuntimeError(f"stopped: {resp.stop_reason}")
    return json.loads(next((b.text for b in resp.content if b.type == "text"), "{}"))


def _label_batch(client, recs: list) -> list:
    body = "\n\n".join(
        f"### {i + 1}\n" + (f"Summary: {r['summary']}\n" if r["summary"] else "") + r["text"]
        for i, r in enumerate(recs))
    try:
        data = _call_json(client, TOPIC_MODEL, SYSTEM_PROMPT, body, SCHEMA)
    except Exception as e:
        print(f"  warning label batch: {type(e).__name__}: {e}")
        return [None] * len(recs)
    out = [None] * len(recs)
    for item in data.get("items", []):
        n = item.get("n", 0) - 1
        if 0 <= n < len(recs) and item.get("topic") in TOPICS:
            item.pop("n")
            out[n] = item
    return out


EMPTY_LABEL = {"topic": "no_content", "issues": [], "sentiment": "neutral", "language": "other",
               "gender": "unknown", "age_group": "unknown"}


def label_conversations(recs: list) -> list:
    """A label dict (or None when the model gave no answer) per record."""
    labels = [None] * len(recs)
    todo = []
    for i, r in enumerate(recs):
        if r["turns"] == 0 and len(r["summary"]) < 20:
            labels[i] = dict(EMPTY_LABEL)  # user never said anything: no model call
        else:
            todo.append(i)
    if todo:
        client = _client()
        batches = [todo[k:k + BATCH_SIZE] for k in range(0, len(todo), BATCH_SIZE)]
        with ThreadPoolExecutor(max_workers=WORKERS) as pool:
            for b, res in zip(batches, pool.map(lambda b: _label_batch(client, [recs[i] for i in b]), batches)):
                for i, lab in zip(b, res):
                    labels[i] = lab
    return labels


def rollup(recs: list, labels: list) -> dict:
    """Counts only. rows: per topic x platform x astrologer x type. facets: per platform x type x topic."""
    rows = defaultdict(lambda: {"count": 0, "dur_total": 0, "dur_count": 0, "turns": 0, "user_chars": 0,
                                "positive": 0, "negative": 0, "with_issue": 0})
    facets = defaultdict(int)
    untagged = 0
    for r, lab in zip(recs, labels):
        if lab is None:
            untagged += 1
            continue
        t = lab["topic"]
        row = rows[(t, r["platform"], r["astrologer"], r["type"])]
        row["count"] += 1
        if r["duration"]:
            row["dur_total"] += r["duration"]
            row["dur_count"] += 1
        row["turns"] += r["turns"]
        row["user_chars"] += r["user_chars"]
        if lab["sentiment"] in ("positive", "negative"):
            row[lab["sentiment"]] += 1
        if lab["issues"]:
            row["with_issue"] += 1
        base = (r["platform"], r["type"], t)
        for iss in set(lab["issues"]):
            facets[base + ("issue", iss)] += 1
        for kind in ("sentiment", "language", "gender", "age_group"):
            facets[base + (kind, lab[kind])] += 1
    return {
        "total": len(recs),
        "untagged": untagged,
        "rows": [{"topic": t, "platform": p, "astrologer": a, "type": ty, **v}
                 for (t, p, a, ty), v in sorted(rows.items())],
        "facets": [{"platform": p, "type": ty, "topic": t, "kind": k, "key": key, "count": n}
                   for (p, ty, t, k, key), n in sorted(facets.items())],
    }


def labels_meta() -> dict:
    return {"topics": {k: v[0] for k, v in TOPICS.items()}, "issues": {k: v[0] for k, v in ISSUES.items()}}


# ---------------------------------------------------------------------------
# Digests (AI-written summaries)
# ---------------------------------------------------------------------------
DIGEST_SYSTEM = (
    "You are an analyst for Amar Ujala's AI astrologer product, writing for the product manager. "
    "From the aggregate numbers (and sample summaries, if given) write a short, specific read-out: "
    "what people talk about, how they talk (calls vs chats, length, language), what goes wrong, "
    "and who the users seem to be. Use numbers. Gender and age are estimates from what users said, "
    "with a large unknown share: say so when you use them. Never include names, phone numbers, "
    "places, dates of birth or any detail that could identify a person. Plain English, no hype."
)
DIGEST_SCHEMA = {
    "type": "object",
    "properties": {
        "headline": {"type": "string", "description": "one sentence, the single most useful takeaway"},
        "sections": {"type": "array", "items": {
            "type": "object",
            "properties": {"title": {"type": "string"}, "points": {"type": "array", "items": {"type": "string"}}},
            "required": ["title", "points"], "additionalProperties": False}},
        "actions": {"type": "array", "items": {"type": "string"}, "description": "2-3 concrete product fixes"},
    },
    "required": ["headline", "sections", "actions"],
    "additionalProperties": False,
}
DIGEST_SHAPE = ("Use these sections in order: 'What people ask', 'How they talk', 'What goes wrong', "
                "'Who is asking'. 2-4 points each, each point one sentence.")


def compact_stats(blocks: list, channel: str = "all") -> dict:
    """Turn one or more rollups into a small dict the digest model can read."""
    tm, im = labels_meta()["topics"], labels_meta()["issues"]
    topic = defaultdict(lambda: {"conversations": 0, "calls": 0, "chats": 0, "call_sec": 0, "call_n": 0,
                                 "user_turns": 0, "negative": 0, "with_issue": 0})
    facet = defaultdict(lambda: defaultdict(int))
    issue_topic = defaultdict(lambda: defaultdict(int))
    for b in blocks:
        for r in b.get("rows", []):
            if channel != "all" and r["platform"] != channel:
                continue
            t = topic[tm.get(r["topic"], r["topic"])]
            t["conversations"] += r["count"]
            t["calls" if r["type"] == "call" else "chats"] += r["count"]
            if r["type"] == "call":
                t["call_sec"] += r["dur_total"]
                t["call_n"] += r["dur_count"]
            t["user_turns"] += r["turns"]
            t["negative"] += r["negative"]
            t["with_issue"] += r["with_issue"]
        for f in b.get("facets", []):
            if channel != "all" and f["platform"] != channel:
                continue
            key = im.get(f["key"], f["key"]) if f["kind"] == "issue" else f["key"]
            facet[f"{f['kind']}|{f['type']}"][key] += f["count"]
            if f["kind"] == "issue":
                issue_topic[key][tm.get(f["topic"], f["topic"])] += f["count"]
    out_topics = {}
    for k, v in sorted(topic.items(), key=lambda kv: -kv[1]["conversations"]):
        out_topics[k] = {"conversations": v["conversations"], "calls": v["calls"], "chats": v["chats"],
                         "avg_call_sec": round(v["call_sec"] / v["call_n"]) if v["call_n"] else None,
                         "avg_user_turns": round(v["user_turns"] / v["conversations"], 1) if v["conversations"] else None,
                         "negative_pct": round(100 * v["negative"] / v["conversations"], 1) if v["conversations"] else None,
                         "with_issue_pct": round(100 * v["with_issue"] / v["conversations"], 1) if v["conversations"] else None}
    return {"channel": channel, "topics": out_topics,
            "facets_by_kind_and_type": {k: dict(v) for k, v in facet.items()},
            "issues_by_topic": {k: dict(v) for k, v in issue_topic.items()}}


def write_digest(stats: dict, context: str, samples: list = None) -> dict:
    """Returns {headline, sections, actions, model} or None on failure."""
    user = f"{context}\n{DIGEST_SHAPE}\n\nNumbers:\n{json.dumps(stats, ensure_ascii=False)}"
    if samples:
        user += "\n\nSample conversation summaries (anonymised):\n" + "\n".join(f"- {s}" for s in samples)
    try:
        d = _call_json(_client(), DIGEST_MODEL, DIGEST_SYSTEM, user, DIGEST_SCHEMA, max_tokens=8000, effort="medium")
        d["model"] = DIGEST_MODEL
        return d
    except Exception as e:
        print(f"  warning digest: {type(e).__name__}: {e}")
        return None


def analyse_day(recs: list, date: str, with_digest: bool = True) -> dict:
    """Label and roll up one day's conversations, plus AI digests for all/app/web."""
    labels = label_conversations(recs)
    block = rollup(recs, labels)
    block.update({"model": TOPIC_MODEL, "labels": labels_meta()})
    print(f"  analysis: labelled {block['total'] - block['untagged']}/{block['total']} with {TOPIC_MODEL}")
    if with_digest and block["total"]:
        block["digest"] = day_digests(block, recs, date)
    return block


def day_digests(block: dict, recs: list, date: str) -> dict:
    rng = random.Random(date)
    out = {}
    for ch in ("all", "app", "web"):
        pool = [r["summary"] for r in recs if r["summary"] and (ch == "all" or r["platform"] == ch)]
        if not pool and ch != "all":
            continue
        samples = rng.sample(pool, min(40, len(pool)))
        d = write_digest(compact_stats([block], ch), f"Conversations on {date} (UTC day), channel: {ch}.", samples)
        if d:
            out[ch] = d
    return out
