import json
import re
from typing import Generator, Optional, Tuple
import warnings

from app.core.config import settings


GENERIC_OVERVIEW_PATTERNS = (
    "tell me about",
    "what says",
    "what is this",
    "what is in this",
    "explain this",
    "describe this",
    "overview",
    "about this pdf",
    "about this document",
    "summarize",
)


def _call_groq(prompt: str, stream: bool = False):  # pragma: no cover
    if not settings.GROQ_API_KEY:
        return None
    try:
        from openai import OpenAI

        client = OpenAI(
            api_key=settings.GROQ_API_KEY,
            base_url="https://api.groq.com/openai/v1",
        )
        response = client.chat.completions.create(
            model=settings.GROQ_MODEL,
            messages=[
                {"role": "system", "content": "You are a precise document and media analysis assistant."},
                {"role": "user", "content": prompt},
            ],
            temperature=0.2,
            stream=stream,
        )
        if stream:
            return response
        return response.choices[0].message.content
    except Exception:
        return None


def _call_openai(prompt: str) -> Optional[str]:  # pragma: no cover
    if not settings.OPENAI_API_KEY:
        return None
    try:
        from openai import OpenAI

        client = OpenAI(api_key=settings.OPENAI_API_KEY)
        response = client.responses.create(
            model="gpt-4o-mini",
            input=prompt,
            temperature=0.2,
        )
        return response.output_text
    except Exception:
        return None


def _call_gemini(prompt: str) -> Optional[str]:  # pragma: no cover
    if not settings.GEMINI_API_KEY:
        return None
    try:
        with warnings.catch_warnings():
            warnings.filterwarnings("ignore", category=FutureWarning)
            import google.generativeai as genai

        genai.configure(api_key=settings.GEMINI_API_KEY)
        model = genai.GenerativeModel("gemini-1.5-flash")
        response = model.generate_content(prompt)
        return response.text
    except Exception:
        return None


def _call_llm(prompt: str) -> Optional[str]:
    return _call_groq(prompt) or _call_openai(prompt) or _call_gemini(prompt)


def _extractive_answer(context: str, question: str) -> str:
    terms = {term.strip(".,?!:;").lower() for term in question.split() if len(term) > 3}
    sentences = [part.strip() for part in context.replace("\n", " ").split(".") if part.strip()]
    scored = []
    for sentence in sentences:
        score = sum(1 for term in terms if term in sentence.lower())
        if score:
            scored.append((score, sentence))
    if not scored:
        return "I could not find that in the document."
    scored.sort(reverse=True, key=lambda item: item[0])
    return ". ".join(sentence for _, sentence in scored[:8]) + "."


def _is_generic_overview_question(question: str) -> bool:
    normalized = " ".join(question.lower().split())
    return any(pattern in normalized for pattern in GENERIC_OVERVIEW_PATTERNS)


def build_answer_prompt(context: str, question: str) -> str:
    return f"""Answer the user's question using only the provided context.
If the answer is not present, say: I could not find that in the document.
Give a detailed, helpful answer with the important explanation, steps, examples, or implications from the context.
For audio/video transcripts, mention the relevant topic/moment when useful.
Prefer 2-5 short paragraphs or concise bullets, not a one-line answer.

Context:
{context[:10000]}

Question: {question}
"""


def answer_question(context: str, question: str) -> str:
    if _is_generic_overview_question(question):
        return summarize_text(context)

    prompt = build_answer_prompt(context, question)
    return _call_llm(prompt) or _extractive_answer(context, question)


def stream_answer(context: str, question: str) -> Generator[str, None, None]:
    if _is_generic_overview_question(question):
        yield summarize_text(context)
        return

    prompt = build_answer_prompt(context, question)
    groq_stream = _call_groq(prompt, stream=True)
    if groq_stream:
        for chunk in groq_stream:
            token = chunk.choices[0].delta.content
            if token:
                yield token
        return

    yield answer_question(context, question)


def summarize_text(context: str) -> str:
    prompt = f"""Create a polished executive summary of this uploaded content.
Include:
- Main topic
- Key points
- Important requirements, decisions, or moments
- A short practical takeaway

Content:
{context[:10000]}
"""
    llm_summary = _call_llm(prompt)
    if llm_summary:
        return llm_summary

    sentences = [part.strip() for part in context.replace("\n", " ").split(".") if part.strip()]
    preview = ". ".join(sentences[:6])
    return preview + ("." if preview else "No readable content was found to summarize.")


def extract_key_moments(timestamps: list, max_moments: int = 8) -> list:
    if not timestamps:
        return []

    transcript = "\n".join(
        f"[{float(item.get('start_time', 0)):.1f}s - {float(item.get('end_time') or item.get('start_time') or 0):.1f}s] {item.get('text', '')}"
        for item in timestamps
        if item.get("text")
    )
    if not transcript:
        return []

    prompt = f"""Select the most important key moments from this audio/video transcript.
Choose moments from anywhere in the transcript, not line by line and not simply from the beginning.
Each moment should cover one meaningful topic, explanation, example, formula, decision, or takeaway.
Return ONLY valid JSON as an array of objects with these keys:
- topic: short title
- start_time: number in seconds
- end_time: number in seconds
- text: one concise sentence explaining the moment

Rules:
- Return at most {max_moments} moments.
- Prefer 20 to 90 second ranges when possible.
- Use exact times from the provided transcript ranges.
- Do not include every chunk.

Transcript:
{transcript[:14000]}
"""
    response = _call_llm(prompt)
    parsed = _parse_key_moment_json(response) if response else []
    if parsed:
        return _normalize_key_moments(parsed, timestamps, max_moments)
    return _fallback_key_moments(timestamps, max_moments)


def _parse_key_moment_json(response: str) -> list:
    try:
        return json.loads(response)
    except Exception:
        match = re.search(r"\[[\s\S]*\]", response or "")
        if not match:
            return []
        try:
            return json.loads(match.group(0))
        except Exception:
            return []


def _normalize_key_moments(moments: list, timestamps: list, max_moments: int) -> list:
    last_time = max(float(item.get("end_time") or item.get("start_time") or 0) for item in timestamps)
    normalized = []
    for moment in moments:
        try:
            start = max(0.0, min(float(moment.get("start_time", 0)), last_time))
            end = max(start + 1.0, min(float(moment.get("end_time", start + 30)), last_time))
        except Exception:
            continue
        text = str(moment.get("text") or moment.get("topic") or "").strip()
        topic = str(moment.get("topic") or text[:60] or "Key moment").strip()
        if not text:
            text = _text_for_range(timestamps, start, end)
        normalized.append({
            "topic": topic[:80],
            "start_time": start,
            "end_time": end,
            "text": text[:280],
        })
    normalized.sort(key=lambda item: item["start_time"])
    return normalized[:max_moments]


def _fallback_key_moments(timestamps: list, max_moments: int) -> list:
    if len(timestamps) <= max_moments:
        return timestamps

    total_end = float(timestamps[-1].get("end_time") or timestamps[-1].get("start_time") or 0)
    if total_end <= 0:
        return timestamps[:max_moments]

    step = total_end / (max_moments + 1)
    moments = []
    used = set()
    for index in range(1, max_moments + 1):
        target = step * index
        closest_index, closest = min(
            enumerate(timestamps),
            key=lambda item: abs(float(item[1].get("start_time", 0)) - target),
        )
        if closest_index in used:
            continue
        used.add(closest_index)
        start = float(closest.get("start_time", 0))
        end = float(closest.get("end_time") or start + 30)
        moments.append({
            "topic": _compact_text(closest.get("text", ""), 70),
            "start_time": start,
            "end_time": end,
            "text": _compact_text(_text_for_range(timestamps, start, end + 25), 260),
        })
    return moments


def _text_for_range(timestamps: list, start: float, end: float) -> str:
    text = " ".join(
        item.get("text", "")
        for item in timestamps
        if float(item.get("start_time", 0)) >= start and float(item.get("start_time", 0)) <= end
    )
    return _compact_text(text, 260)


def _compact_text(text: str, limit: int) -> str:
    clean = re.sub(r"\s+", " ", text or "").strip()
    if len(clean) <= limit:
        return clean
    return clean[: max(0, limit - 3)].rstrip() + "..."


def find_timestamp_for_answer(question: str, timestamps: list) -> Tuple[Optional[float], Optional[float]]:
    if not timestamps:
        return None, None

    timestamp_text = "\n".join(
        f"[{t['start_time']:.1f}s - {t.get('end_time', t['start_time']):.1f}s]: {t['text']}"
        for t in timestamps
    )
    prompt = f"""Given a question and transcript segments with timestamps,
return ONLY the start time number of the most relevant segment.

Question: {question}

Segments:
{timestamp_text[:8000]}
"""
    response = _call_llm(prompt)
    try:
        if response:
            chosen = float(response.strip())
            closest = min(timestamps, key=lambda t: abs(float(t["start_time"]) - chosen))
            return closest.get("start_time"), closest.get("end_time")
    except Exception:
        pass

    terms = {term.strip(".,?!:;").lower() for term in question.split() if len(term) > 3}
    best = None
    best_score = 0
    for item in timestamps:
        text = item.get("text", "").lower()
        score = sum(1 for term in terms if term in text)
        if score > best_score:
            best = item
            best_score = score
    if not best:
        return None, None
    return best.get("start_time"), best.get("end_time")
