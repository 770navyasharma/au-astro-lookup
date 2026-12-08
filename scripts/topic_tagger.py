"""
Topic tagging for Yukti conversations.

Each conversation gets ONE primary topic from a fixed list, decided by Claude from
what the user actually asked about. Input is Yukti's English `summary` when it has
one, else the user's own messages (Hindi/Hinglish is fine). No phone numbers,
names or ids are sent, and only the topic label is kept: no conversation text is
ever saved to Drive or the repo.

Needs env:
  ANTHROPIC_API_KEY   (loaded from astro-config.json in Drive by drive_sync.py secrets)
  TOPIC_MODEL         optional, default claude-haiku-5-5
"""
import json
import os
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor

TOPIC_MODEL = os.environ.get("TOPIC_MODEL", "claude-haiku-5-5")
BATCH_SIZE = 25
WORKERS = int(os.environ.get("TOPIC_WORKERS", "4"))
MAX_CHARS = 1200

# key -> (label shown on the dashboard, guidance for the model)
TOPICS = {
    "love_marriage":   ("Love & marriage",       "marriage timing, rishta/match, kundli milan, love life, partner, divorce, relationship problems"),
    "career_job":      ("Career & job",          "job, promotion, transfer, government job, interview, career choice, workplace issues"),
    "business_money":  ("Business & money",      "business, profit/loss, investment, debt/loan, financial condition, wealth"),
    "health":          ("Health",                "own or a family member's illness, recovery, surgery, mental health, pregnancy health"),
    "education":       ("Education & exams",     "studies, exams, competitive exams, admission, which subject or course"),
    "family_children": ("Family & children",     "children, childbirth/santan, parents, in-laws, family disputes, family peace"),
    "property_legal":  ("Property & legal",      "house, land, vehicle purchase, court case, legal dispute"),
    "foreign_travel":  ("Foreign & travel",      "going abroad, visa, settling outside, travel"),
    "kundli_general":  ("Kundli & future",       "general kundli reading, rashi/horoscope, 'how will my future/year be', dasha, sade sati, no single life area"),
    "remedies_puja":   ("Remedies & puja",       "upay, puja, mantra, vrat, gemstones, vastu, muhurat, religious questions"),
    "other":           ("Other",                 "a real question that fits none of the above"),
    "no_content":      ("No real question",      "only greetings, testing, silence, or the user never said what they wanted"),
}
TOPIC_KEYS = list(TOPICS)

SYSTEM_PROMPT = (
    "You classify conversations between users and an AI astrologer on a Hindi news app. "
    "For each numbered conversation, choose the ONE topic that best matches what the user "
    "wanted to know about their life. If the user asks about several areas, pick the one "
    "they spent the most time on. Judge the user's need, not the astrologer's replies.\n\n"
    "Topics:\n"
    + "\n".join(f"- {k}: {desc}" for k, (_, desc) in TOPICS.items())
    + "\n\nReturn one item per conversation, using its number."
)

SCHEMA = {
    "type": "object",
    "properties": {
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "n": {"type": "integer"},
                    "topic": {"type": "string", "enum": TOPIC_KEYS},
                },
                "required": ["n", "topic"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["items"],
    "additionalProperties": False,
}

_PHONE = re.compile(r"\+?\d[\d\s-]{8,}\d")


def conversation_text(conv: dict) -> str:
    """What we send to the model: Yukti's summary, else the user's own messages.
    Long digit runs (phone numbers, dates of birth written as numbers) are masked."""
    summary = (conv.get("summary") or "").strip()
    if len(summary) > 20:
        text = summary
    else:
        parts = [(m.get("text") or "").strip() for m in (conv.get("messages") or []) if m.get("role") == "user"]
        text = " | ".join(p for p in parts if p)
    return _PHONE.sub("[num]", text)[:MAX_CHARS]


def enabled() -> bool:
    return bool(os.environ.get("ANTHROPIC_API_KEY"))


def _client():
    import anthropic  # imported lazily so the rest of the job runs without it
    return anthropic.Anthropic()


def _tag_batch(client, texts: list) -> list:
    """Returns a topic key per text, or None where the model gave no answer."""
    body = "\n\n".join(f"### {i + 1}\n{t}" for i, t in enumerate(texts))
    try:
        resp = client.messages.create(
            model=TOPIC_MODEL,
            max_tokens=4000,
            system=SYSTEM_PROMPT,
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": SCHEMA}},
            messages=[{"role": "user", "content": body}],
        )
    except Exception as e:  # network / API errors: leave this batch untagged, keep the job going
        print(f"  warning topic batch: {type(e).__name__}: {e}")
        return [None] * len(texts)
    if resp.stop_reason not in ("end_turn", "stop_sequence"):
        print(f"  warning topic batch stopped: {resp.stop_reason}")
        return [None] * len(texts)
    text = next((b.text for b in resp.content if b.type == "text"), "{}")
    out = [None] * len(texts)
    for item in json.loads(text).get("items", []):
        n = item.get("n", 0) - 1
        if 0 <= n < len(texts) and item.get("topic") in TOPICS:
            out[n] = item["topic"]
    return out


def tag_conversations(convs: list) -> list:
    """convs: list of {"text": str, ...}. Returns a topic key (or None) per conversation."""
    topics = [None] * len(convs)
    todo = []
    for i, c in enumerate(convs):
        if len(c["text"]) < 3:
            topics[i] = "no_content"  # nothing said: no need to ask the model
        else:
            todo.append(i)
    if not todo:
        return topics
    client = _client()
    batches = [todo[k:k + BATCH_SIZE] for k in range(0, len(todo), BATCH_SIZE)]
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        results = pool.map(lambda b: _tag_batch(client, [convs[i]["text"] for i in b]), batches)
        for b, res in zip(batches, results):
            for i, t in zip(b, res):
                topics[i] = t
    return topics


def topics_block(convs: list) -> dict:
    """Tag a day's conversations and roll them up. Only counts are kept."""
    tags = tag_conversations(convs)
    rows = defaultdict(lambda: {"count": 0, "dur_total": 0, "dur_count": 0})
    untagged = 0
    for c, t in zip(convs, tags):
        if t is None:
            untagged += 1
            continue
        r = rows[(t, c["platform"], c["astrologer"], c["type"])]
        r["count"] += 1
        if c.get("duration"):
            r["dur_total"] += int(c["duration"])
            r["dur_count"] += 1
    print(f"  topics: tagged {len(convs) - untagged}/{len(convs)} with {TOPIC_MODEL}")
    return {
        "model": TOPIC_MODEL,
        "total": len(convs),
        "untagged": untagged,
        "labels": {k: v[0] for k, v in TOPICS.items()},
        "rows": [
            {"topic": t, "platform": p, "astrologer": a, "type": ty, **v}
            for (t, p, a, ty), v in sorted(rows.items())
        ],
    }
