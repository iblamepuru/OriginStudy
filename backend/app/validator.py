"""AI Output Validator: every model output is checked here before it is shown, scored or stored.

Each task has its own rules. A failed check returns the reason, and the caller uses
the stated fallback (pack content, the question bank, or a downgrade). Every result
is written to validation_log so the hardware dashboard can show the pass rate.
"""

import json
import re

from app.models import ValidationLog

SCRIPT_RANGES = {
    "hi": (0x0900, 0x097F), "mr": (0x0900, 0x097F), "bn": (0x0980, 0x09FF), "gu": (0x0A80, 0x0AFF),
    "ta": (0x0B80, 0x0BFF), "te": (0x0C00, 0x0C7F), "kn": (0x0C80, 0x0CFF), "ml": (0x0D00, 0x0D7F),
}
ALLOWED_AGENT_TOOLS = {"analyze_assessment", "schedule_revision", "change_method", "easy_practice", "origin_trace_plan",
                       "teacher_help", "verify_improvement", "update_mastery_score", "suggest_next", "recovery_plan",
                       "reschedule"}
MAJOR_AGENT_TOOLS = {"origin_trace_plan", "teacher_help", "suggest_next", "recovery_plan"}
HTML = re.compile(r"<\s*/?\s*[a-zA-Z][^>]*>")


def log(db, task: str, result: str, reason: str = "", learner_id: str | None = None) -> None:
    db.add(ValidationLog(learner_id=learner_id, task=task, result=result, reason=reason[:300]))


def script_ok(text: str, language: str) -> bool:
    """Text in an Indic language must be mostly in that script (Latin letters allowed for code-mixed terms)."""
    rng = SCRIPT_RANGES.get(language)
    if rng is None:
        return True
    letters = [ch for ch in text if ch.isalpha()]
    if not letters:
        return False
    native = sum(1 for ch in letters if rng[0] <= ord(ch) <= rng[1])
    return native / len(letters) >= 0.4


def basic(text: str | None, max_len: int, language: str = "en") -> str | None:
    """Checks for any output. Returns a failure reason, or None when it passes."""
    if not text or not text.strip():
        return "empty output"
    if len(text) > max_len:
        return f"longer than {max_len} characters"
    if HTML.search(text) or "<script" in text.casefold():
        return "contains HTML or script"
    if not script_ok(text, language):
        return f"not in the requested language ({language})"
    return None


def parse_json(text: str | None) -> tuple[dict | None, str | None]:
    if not text:
        return None, "empty output"
    t = text.strip()
    if t.startswith("```"):
        t = t.strip("`")
        t = t[t.find("{"):] if "{" in t else t
    try:
        obj = json.loads(t[t.find("{"): t.rfind("}") + 1]) if "{" in t else None
    except json.JSONDecodeError:
        return None, "not valid JSON"
    return (obj, None) if isinstance(obj, dict) else (None, "not a JSON object")


def question(q: dict, bank_texts: set[str] | None = None) -> str | None:
    opts = q.get("options")
    if not isinstance(opts, list) or len(opts) != 4:
        return "needs exactly 4 options"
    if len({str(o).strip().casefold() for o in opts}) != 4:
        return "options are not distinct"
    if not isinstance(q.get("answer"), int) or not 0 <= q["answer"] <= 3:
        return "answer index must be 0-3"
    if not q.get("tag"):
        return "missing concept tag"
    if not q.get("q") or len(q["q"]) > 400:
        return "question text missing or too long"
    if bank_texts and q["q"].strip().casefold() in bank_texts:
        return "duplicate of a bank question"
    return None


def lesson(text: str | None, concept: dict, language: str = "en") -> str | None:
    why = basic(text, 1500, language)
    if why:
        return why
    if len(text) < 200:
        return "shorter than 200 characters"
    folded = text.casefold()
    groups = [g for kp in concept["key_points"] for g in kp["groups"]]
    if sum(any(t in folded for t in g) for g in groups) < max(1, len(groups) // 3):
        return "does not mention the concept's key terms"
    return None


def quote_supported(quote: str, transcript: str) -> bool:
    """A quote counts only if at least 80% of its words are in the transcript (split on space and punctuation)."""
    from app.retrieval import TOKEN
    q = [w for w in TOKEN.findall(quote.casefold())]
    t = set(TOKEN.findall(transcript.casefold()))
    return bool(q) and sum(w in t for w in q) / len(q) >= 0.8


def grading(points: list[dict], transcript: str) -> tuple[list[dict], list[str]]:
    """Model grading of key points: downgrade any covered/partial point whose quote is not in the transcript.
    The score itself is always added up by the app, never taken from the model."""
    fixed, notes = [], []
    for p in points:
        p = dict(p)
        if p.get("status") in ("covered", "partial") and not quote_supported(p.get("quote") or "", transcript):
            notes.append(f"{p.get('id')}: quote not found in transcript")
            p["status"] = "partial" if p["status"] == "covered" else "missing"
        fixed.append(p)
    return fixed, notes


def agent_action(tool: str, status: str) -> str | None:
    if tool not in ALLOWED_AGENT_TOOLS:
        return f"tool {tool} is not on the allowed list"
    if tool in MAJOR_AGENT_TOOLS and status != "pending_approval":
        return f"{tool} needs human approval"
    return None


def teach_card(card: dict) -> str | None:
    if not card.get("core_idea"):
        return "missing core idea"
    if not 5 <= len(card.get("keywords", [])) <= 8:
        return "needs 5-8 keywords"
    for s in card.get("shortcuts", []):
        if not (s.get("applies_when") and s.get("fails_when")):
            return "every shortcut needs 'applies when' and 'fails when'"
    if not card.get("shortcuts"):
        return "no shortcuts"
    return None


def snap_steps(steps: list[dict], marked_step: int | None) -> str | None:
    if not steps or [s.get("n") for s in steps] != list(range(1, len(steps) + 1)):
        return "step numbers missing or out of order"
    if marked_step is not None and not 1 <= marked_step <= len(steps):
        return "marked step does not exist in the working"
    return None
