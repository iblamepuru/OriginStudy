"""Deterministic study tools: SM-2 flashcards, the Snap & Learn step checker and extractive lecture notes.

All of these run on the phone CPU. Where the Android app adds a model (Gemma reading a
photo, or summarising a lecture), the twin's version is the offline fallback, and the
model output goes through the validator before it replaces it.
"""

import math
import re
from collections import Counter
from datetime import date, timedelta

from app import engine
from app.retrieval import STOP, tokens

# --------------------------------------------------------------------------- #
# Flashcards: SM-2 (SuperMemo 2)
# --------------------------------------------------------------------------- #
def sm2(ef: float, interval: int, reps: int, grade: int, today: date) -> tuple[float, int, int, date]:
    """grade 0-5. Below 3 the card restarts; otherwise the interval grows 1 -> 6 -> interval x EF."""
    if not 0 <= grade <= 5:
        raise ValueError("grade must be 0-5")
    if grade < 3:
        reps, interval = 0, 1
    else:
        reps += 1
        interval = 1 if reps == 1 else 6 if reps == 2 else round(interval * ef)
    ef = max(1.3, ef + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)))
    return round(ef, 3), interval, reps, today + timedelta(days=interval)


def all_cards() -> list[dict]:
    return [dict(card, concept=c["id"], concept_title=c["title"])
            for c in engine.load_pack()["concepts"] for card in c.get("flashcards", [])]


# --------------------------------------------------------------------------- #
# Snap & Learn: find the first wrong step in a worked solution
# --------------------------------------------------------------------------- #
NUM = re.compile(r"(\d+(?:\.\d+)?)\s*(mhz|khz|hz|ms|µs|us|k\b|s\b|v\b)?", re.I)
SCALE = {"mhz": 1e6, "khz": 1e3, "k": 1e3, "hz": 1.0, "ms": 1e-3, "µs": 1e-6, "us": 1e-6, "s": 1.0, "v": 1.0}


def values(line: str) -> list[float]:
    """Every number in a line, scaled by its unit. Bare numbers also count in the line's main unit
    (so '2 × 4 = 8 kHz' yields 8000 for the 8)."""
    low = line.casefold()
    line_unit = next((u for u in ("mhz", "khz", "ms", "µs", "us") if u in low), None)
    out = []
    for num, unit in NUM.findall(low):
        n = float(num)
        if unit:
            out.append(n * SCALE[unit.casefold()])
        else:
            out.append(n)
            if line_unit:
                out.append(n * SCALE[line_unit])
    return out


def close(a: float, b: float) -> bool:
    return math.isclose(a, b, rel_tol=0.01, abs_tol=1e-12)


def problems() -> dict:
    return {wp["id"]: dict(wp, concept=c["id"], concept_title=c["title"])
            for c in engine.load_pack()["concepts"] for wp in c.get("worked_problems", [])}


def check_working(problem: dict, working: str) -> dict:
    lines = [l.strip() for l in working.splitlines() if l.strip()]
    found, pointer = [], 0
    for step in problem["steps"]:
        hit = next((i for i in range(pointer, len(lines)) if any(close(v, step["value"]) for v in values(lines[i]))), None)
        if hit is None:
            break
        found.append({"n": step["n"], "line": hit + 1})
        pointer = hit                      # one line may hold several steps
    solved = len(found) == len(problem["steps"])
    if solved:
        return {"solved": True, "matched": found, "wrong_step": None}
    step = problem["steps"][len(found)]
    after = (found[-1]["line"] if found else 0)
    wrong_line = next((i + 1 for i in range(after, len(lines)) if values(lines[i])), None)
    trap = None
    if wrong_line:
        vals = values(lines[wrong_line - 1])
        trap = next((t["message"] for t in step.get("traps", []) if any(close(v, t["value"]) for v in vals)), None)
    return {"solved": False, "matched": found, "wrong_step": step["n"], "wrong_line": wrong_line,
            "wrong_line_text": lines[wrong_line - 1] if wrong_line else None, "hint": step["hint"], "trap": trap}


# --------------------------------------------------------------------------- #
# Lecture companion: extractive notes (no model needed)
# --------------------------------------------------------------------------- #
def lecture_notes(transcript: str) -> dict:
    sents = engine.sentences(transcript)
    tf = Counter(t for t in tokens(transcript) if t not in STOP and len(t) > 2)
    def score(s):
        toks = [t for t in tokens(s) if t in tf]
        return sum(tf[t] for t in toks) / math.sqrt(len(toks) + 1)
    top = sorted(sorted(range(len(sents)), key=lambda i: -score(sents[i]))[:5])
    folded = engine.fold(transcript)
    concepts, terms = [], []
    for c in engine.load_pack()["concepts"]:
        hits = sum(any(term in folded for term in g) for kp in c["key_points"] for g in kp["groups"])
        if hits >= 2:
            concepts.append({"id": c["id"], "title": c["title"], "matches": hits})
        for kw in c.get("teach", {}).get("keywords", []):
            if engine.fold(kw) in folded and kw not in terms:
                terms.append(kw)
    from app import retrieval
    for hit in retrieval.search(transcript):
        if hit["concept"] in engine.load_pack("library")["by_id"] and hit["score"] >= 0.3:
            concepts.append({"id": hit["concept"], "title": hit["label"], "matches": 3})
    for word, _ in tf.most_common(12):
        if len(terms) >= 10:
            break
        if len(word) >= 5 and word not in [engine.fold(t) for t in terms]:
            terms.append(word)
    concepts.sort(key=lambda c: -c["matches"])
    by_id = engine.study_pack()["by_id"]
    quiz = [dict(engine.public_question(q), concept=cid["id"])
            for cid in concepts[:3] for q in by_id[cid["id"]]["questions"] if q["difficulty"] in (1, 2)][:5]
    return {"summary": [sents[i] for i in top], "key_terms": terms, "concepts": concepts[:3], "quiz": quiz,
            "words": len(transcript.split()), "method": "extractive (CPU)"}
