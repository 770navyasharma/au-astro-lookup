"""
Conversation Analyser, on FREE open models.

For every Yukti conversation an open model reads the chat and returns labels only:
topic, mood, issues the user ran into, language style, and an estimate of gender
and age group (only from what the user says; "unknown" otherwise). The code adds
talk stats (duration, turns). Everything is rolled up into counts: no conversation
text, names, phone numbers or ids are saved anywhere.

Works with any OpenAI-compatible chat endpoint:
  - Gemini API, paid tier (supported, not used: needs billing; free-tier prompts are used by Google):
    LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
    LLM_MODELS=gemini-3.5-flash-lite, LLM_API_KEY from aistudio.google.com
  - Private model inside the job (default, in use): the workflow starts Ollama on the
    GitHub runner itself and loads an open model (AI_MODEL repo variable, default gemma3:4b).
    Conversation text never leaves the job: no outside AI company receives it, no key needed.
    LLM_BASE_URL=http://localhost:11434/v1
  - Groq free tier (old setup, fallback only): LLM_API_KEY from console.groq.com.
  - The same local setup works on a company server: point LLM_BASE_URL at it.
Env (set by the workflow, or from astro-config.json in Drive):
  LLM_API_KEY     Groq key (not needed for a local model)
  LLM_BASE_URL    default https://api.groq.com/openai/v1
  LLM_MODELS      comma-separated, tried in order; when one uses up its daily free
                  allowance the next is used.
"""
import json
import os
import random
import re
import time
from collections import defaultdict

import requests

LLM_BASE_URL = os.environ.get("LLM_BASE_URL", "https://api.groq.com/openai/v1").rstrip("/")
LLM_MODELS = [m.strip() for m in os.environ.get(
    "LLM_MODELS", "openai/gpt-oss-120b,qwen/qwen3.8-27b,openai/gpt-oss-20b").split(",") if m.strip()]
_PAID = "googleapis.com" in LLM_BASE_URL   # Gemini paid tier: high per-minute limits, reads more of each chat
# A model running on this machine (Ollama): no limits to pace for, but slow on CPU, so calls
# get a long timeout. JSON schema is enforced by Ollama itself.
LOCAL = any(h in LLM_BASE_URL for h in ("localhost", "127.0.0.1")) or os.environ.get("LLM_LOCAL") == "1"
MIN_GAP_SEC = float(os.environ.get("LLM_MIN_GAP_SEC", "1" if _PAID else "0" if LOCAL else "8"))   # pacing per model (free tokens/minute)
BATCH_SIZE = int(os.environ.get("LLM_BATCH", "5" if LOCAL else "10"))
TIMEOUT_SEC = float(os.environ.get("LLM_TIMEOUT_SEC", "900" if LOCAL else "180"))
# Free tiers cap tokens per day, so each chat is kept short: Yukti's summary plus the
# start and end of the chat (where the question and any problem usually show).
# With a paid model set LLM_HEAD_CHARS / LLM_TAIL_CHARS higher so it reads (nearly) the whole chat.
HEAD_CHARS = int(os.environ.get("LLM_HEAD_CHARS", "1500" if _PAID else "500"))
TAIL_CHARS = int(os.environ.get("LLM_TAIL_CHARS", "700" if _PAID else "300"))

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
        "summary": _clean(summary)[:400],
        "text": _clean(transcript),
    }


def enabled() -> bool:
    return bool(os.environ.get("LLM_API_KEY") or os.environ.get("LLM_BASE_URL"))


class OutOfFreeQuota(Exception):
    """Every model has used up its free allowance for now. Work resumes next run."""


class LLM:
    """OpenAI-compatible JSON chat with model fallback and free-tier pacing."""

    def __init__(self):
        self.s = requests.Session()
        key = os.environ.get("LLM_API_KEY")
        if key:
            self.s.headers["Authorization"] = f"Bearer {key}"
        self.exhausted = set()
        self.no_reasoning_params = set()
        self.last_call = {}
        self.no_schema = set()
        self.calls = 0
        self.tokens_in = self.tokens_out = 0
        self.used_model = None

    def _model(self) -> str:
        left = [m for m in LLM_MODELS if m not in self.exhausted]
        if not left:
            raise OutOfFreeQuota()
        return left[0]

    def _payload(self, model: str, prompt: str, user: str, max_tokens: int, schema: dict = None) -> dict:
        m = model.lower()
        fmt = {"type": "json_object"}
        if ("gemini" in m or LOCAL) and schema and model not in self.no_schema:
            # Gemini and Ollama enforce the schema themselves, so answers can't drift outside the allowed labels
            fmt = {"type": "json_schema", "json_schema": {"name": "answer", "schema": schema}}
        p = {"model": model, "temperature": 0, "max_tokens": max_tokens, "response_format": fmt,
             "messages": [{"role": "system", "content": prompt}, {"role": "user", "content": user}]}
        # Thinking models spend output tokens on reasoning first, which cut the JSON short (400
        # json_validate_failed on Groq). Labelling needs little thought, so keep it short and hidden.
        if LOCAL:
            pass   # context size is set on the Ollama server (OLLAMA_CONTEXT_LENGTH in the workflow)
        elif model not in self.no_reasoning_params:
            if "gemini" in m:
                p.update(reasoning_effort="low")   # thinking is billed as output; labelling needs little
            elif "gpt-oss" in m:
                p.update(reasoning_effort="low", include_reasoning=False)
            elif "qwen3" in m:
                p.update(reasoning_effort="none", reasoning_format="hidden")
        return p

    def json(self, system: str, user: str, schema: dict, max_tokens: int = 3000) -> dict:
        prompt = system + "\n\nReply with JSON only, matching this JSON schema:\n" + json.dumps(schema)
        budget = max_tokens
        transient = False   # last failure was a limit / server / network error, not a bad answer
        for _ in range(len(LLM_MODELS) * 3 + 2):
            model = self._model()
            gap = MIN_GAP_SEC - (time.time() - self.last_call.get(model, 0))
            if gap > 0:
                time.sleep(gap)
            self.last_call[model] = time.time()
            try:
                r = self.s.post(f"{LLM_BASE_URL}/chat/completions", timeout=TIMEOUT_SEC,
                                json=self._payload(model, prompt, user, budget, schema))
            except requests.RequestException as e:
                print(f"  {model}: {type(e).__name__}, retrying")
                transient = True
                time.sleep(5)
                continue
            transient = r.status_code == 429 or r.status_code >= 500
            if r.status_code == 429:
                wait = float(r.headers.get("retry-after") or 60)
                if wait > 90:  # daily allowance used up: move to the next model
                    print(f"  {model}: free limit reached (resets in ~{int(wait / 60)} min), switching model")
                    self.exhausted.add(model)
                else:
                    time.sleep(wait + 1)
                continue
            if r.status_code in (400, 404):
                try:
                    err = r.json().get("error") or {}
                except (ValueError, AttributeError):
                    err = {}
                if not isinstance(err, dict):
                    err = {"message": str(err)}
                code, msg = str(err.get("code") or ""), str(err.get("message") or "")[:160]
                if r.status_code == 404 or "model" in code or "decommission" in msg.lower() or "does not exist" in msg.lower():
                    print(f"  {model}: not available ({r.status_code} {code}), skipping")
                    self.exhausted.add(model)
                    continue
                if code == "json_validate_failed" or "max_tokens" in msg or "max completion" in msg.lower():
                    # usually the answer was cut off: give it more room once, then try again
                    budget = min(budget * 2, 8000)
                    print(f"  {model}: {code or 'bad JSON'}, retrying with {budget} tokens")
                    continue
                if model not in self.no_schema and ("response_format" in msg or "json_schema" in msg or "schema" in msg.lower()):
                    self.no_schema.add(model)
                    print(f"  {model}: schema not accepted ({msg[:80]}), retrying with plain JSON")
                    continue
                if any(k in msg for k in ("reasoning_effort", "include_reasoning", "reasoning_format", "thinking")):
                    self.no_reasoning_params.add(model)
                    print(f"  {model}: reasoning options not accepted, retrying without them")
                    continue
                print(f"  {model}: 400 {code}: {msg}")
            if r.status_code >= 500:
                time.sleep(5)
                continue
            r.raise_for_status()
            self.calls += 1
            self.used_model = model
            usage = r.json().get("usage") or {}
            self.tokens_in += usage.get("prompt_tokens") or 0
            self.tokens_out += usage.get("completion_tokens") or 0
            text = r.json()["choices"][0]["message"].get("content") or "{}"
            text = text[text.find("{"): text.rfind("}") + 1] or "{}"
            return json.loads(text)
        if transient:
            # the service kept refusing (limits or outage): stop this run and carry on next run,
            # without counting it against the chats as a failed read
            self.exhausted.update(LLM_MODELS)
            raise OutOfFreeQuota()
        raise RuntimeError("no usable model response")


_llm = None


def _client() -> LLM:
    global _llm
    if _llm is None:
        _llm = LLM()
    return _llm


def model_name() -> str:
    return (_llm and _llm.used_model) or (LLM_MODELS[0] if LLM_MODELS else "")


def _norm_label(item: dict):
    """Open models sometimes bend the schema; keep only valid values."""
    t = item.get("topic")
    if t not in TOPICS:
        return None
    pick = lambda v, ok, d: v if v in ok else d  # noqa: E731
    return {"topic": t, "issues": sorted({i for i in (item.get("issues") or []) if i in ISSUES}),
            "sentiment": pick(item.get("sentiment"), SENTIMENTS, "neutral"),
            "language": pick(item.get("language"), LANGS, "other"),
            "gender": pick(item.get("gender"), GENDERS, "unknown"),
            "age_group": pick(item.get("age_group"), AGES, "unknown")}


def _label_batch(client, recs: list) -> list:
    body = "\n\n".join(
        f"### {i + 1}\n" + (f"Summary: {r['summary']}\n" if r["summary"] else "") + r["text"]
        for i, r in enumerate(recs))
    try:
        data = client.json(SYSTEM_PROMPT, body, SCHEMA, max_tokens=1200 + 150 * len(recs))
    except OutOfFreeQuota:
        raise
    except Exception as e:
        print(f"  warning label batch: {type(e).__name__}: {e}")
        return [None] * len(recs)
    out = [None] * len(recs)
    for item in (data.get("items") or []) if isinstance(data, dict) else []:
        try:
            n = int(item.get("n", 0)) - 1
        except (TypeError, ValueError, AttributeError):
            continue
        if 0 <= n < len(recs):
            out[n] = _norm_label(item)
    return out


EMPTY_LABEL = {"topic": "no_content", "issues": [], "sentiment": "neutral", "language": "other",
               "gender": "unknown", "age_group": "unknown"}


_attempted = set()


def last_attempted(rec: dict) -> bool:
    """True if the model was actually asked about this record in this run (not skipped
    because the allowance or time ran out)."""
    return id(rec) in _attempted


def label_conversations(recs: list, deadline: float = None) -> list:
    """A label (or None when not done) per record. Stops quietly when the free allowance
    runs out or the deadline (time.time()) passes; the rest wait for the next run."""
    labels = [None] * len(recs)
    todo = []
    for i, r in enumerate(recs):
        if r["turns"] == 0 and len(r["summary"]) < 20:
            labels[i] = dict(EMPTY_LABEL)  # user never said anything: no model call
        else:
            todo.append(i)
    for k in range(0, len(todo), BATCH_SIZE):
        if deadline and time.time() > deadline:
            print("  run time budget reached, continuing next run")
            break
        b = todo[k:k + BATCH_SIZE]
        try:
            res = _label_batch(_client(), [recs[i] for i in b])
        except OutOfFreeQuota:
            print("  every model used its free allowance, continuing next run")
            break
        for i, lab in zip(b, res):
            labels[i] = lab
            _attempted.add(id(recs[i]))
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


DIGEST_SYSTEM = (
    "You are an analyst for Amar Ujala's AI astrologer product, writing for the product manager. "
    "From the aggregate numbers (and sample summaries, if given) write a short, specific read-out: "
    "what people talk about, how they talk (calls vs chats, length, language), what goes wrong, "
    "and who the users seem to be. Use numbers. Gender and age are estimates from what users said, "
    "with a large unknown share: say so when you use them. Never include names, phone numbers, "
    "places, dates of birth or any detail that could identify a person. Plain English, no hype. "
    "Conversations where the user said nothing are counted separately: mention their share once, "
    "under 'How they talk', and work out every other percentage over the real conversations only."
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
    empty = {"calls": 0, "chats": 0}
    for b in blocks:
        for r in b.get("rows", []):
            if channel != "all" and r["platform"] != channel:
                continue
            if r["topic"] == "no_content":
                # the user never said anything: count it, but keep it out of the
                # topic, language, gender and age read-outs, where it only adds "unknown"
                empty["calls" if r["type"] == "call" else "chats"] += r["count"]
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
            if f["topic"] == "no_content":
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
    return {"channel": channel,
            "empty_conversations_user_said_nothing": empty,
            "note": "topics and facets cover only conversations where the user actually asked something",
            "topics": out_topics,
            "facets_by_kind_and_type": {k: dict(v) for k, v in facet.items()},
            "issues_by_topic": {k: dict(v) for k, v in issue_topic.items()}}


def write_digest(stats: dict, context: str, samples: list = None):
    """Returns {headline, sections, actions, model} or None."""
    user = f"{context}\n{DIGEST_SHAPE}\n\nNumbers:\n{json.dumps(stats, ensure_ascii=False)}"
    if samples:
        user += "\n\nSample conversation summaries (anonymised):\n" + "\n".join(f"- {s}" for s in samples)
    try:
        d = _client().json(DIGEST_SYSTEM, user, DIGEST_SCHEMA, max_tokens=2500)
    except OutOfFreeQuota:
        raise
    except Exception as e:
        print(f"  warning digest: {type(e).__name__}: {e}")
        return None
    if not isinstance(d, dict) or not d.get("headline"):
        return None
    return {"headline": str(d["headline"]),
            "sections": [{"title": str(x.get("title", "")), "points": [str(p) for p in (x.get("points") or [])][:4]}
                         for x in (d.get("sections") or []) if isinstance(x, dict)][:4],
            "actions": [str(a) for a in (d.get("actions") or [])][:3],
            "model": model_name()}


def day_digests(block: dict, recs: list, date: str) -> dict:
    rng = random.Random(date)
    out = {}
    for ch in ("all", "app", "web"):
        pool = [r["summary"] for r in recs if r["summary"] and (ch == "all" or r["platform"] == ch)]
        if not pool and ch != "all":
            continue
        d = write_digest(compact_stats([block], ch), f"Conversations on {date} (UTC day), channel: {ch}.",
                         rng.sample(pool, min(25, len(pool))))
        if d:
            out[ch] = d
    return out


def finish_day(recs: list, labels: list, date: str, with_digest: bool = True) -> dict:
    """Roll up a day's labelled conversations, plus AI read-outs for all/app/web."""
    block = rollup(recs, labels)
    block.update({"model": model_name(), "labels": labels_meta()})
    if with_digest and block["total"]:
        try:
            block["digest"] = day_digests(block, recs, date)
        except OutOfFreeQuota:
            block["digest"] = {}
    return block
