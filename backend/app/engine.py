"""Deterministic learning engine: the parts that run on the phone's CPU with no AI.

Origin Trace, explain-back scoring, adaptive question choice and mastery are all
plain code, so they give the same answer every time and work offline.
"""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

MASTERY_THRESHOLD = 80
PACK_DIR = Path(__file__).resolve().parent.parent / "packs"


# --------------------------------------------------------------------------- #
# OriginPack
# --------------------------------------------------------------------------- #
class PackIntegrityError(RuntimeError):
    """The pack file does not match the checksum in manifest.json, so it is refused."""


def verified_bytes(filename: str, pack_dir: Path = PACK_DIR) -> bytes:
    """Read a pack file and check its SHA-256 against manifest.json (written by tools/pack-builder)."""
    manifest = json.loads((pack_dir / "manifest.json").read_text(encoding="utf-8"))
    entry = next((p for p in manifest["packs"] if p["file"] == filename), None)
    raw = (pack_dir / filename).read_bytes()
    if entry is None:
        raise PackIntegrityError(f"{filename} is not listed in the pack manifest")
    if hashlib.sha256(raw).hexdigest() != entry["sha256"]:
        raise PackIntegrityError(f"{filename} checksum does not match the manifest; rebuild and review the pack")
    return raw


def manifest(pack_dir: Path = PACK_DIR) -> dict:
    return json.loads((pack_dir / "manifest.json").read_text(encoding="utf-8"))


@lru_cache
def load_hr() -> dict:
    data = json.loads(verified_bytes("hr-questions.json"))
    data["by_id"] = {q["id"]: q for q in data["questions"]}
    return data


@lru_cache
def load_skills() -> dict:
    data = json.loads(verified_bytes("interview-skills.json"))
    data["by_id"] = {s["id"]: s for s in data["skills"]}
    return data


@lru_cache
def load_pack(track: str = "gate-ece") -> dict:
    data = json.loads(verified_bytes(f"{track}.json"))
    concepts = {c["id"]: c for c in data["concepts"]}
    validate_graph(concepts)
    data["by_id"] = concepts
    return data


@lru_cache
def study_pack() -> dict:
    """Combined reference index. Course progression still uses its own prerequisite graph."""
    items = load_pack()["concepts"] + load_pack("library")["concepts"]
    return {"by_id": {c["id"]: c for c in items}, "concepts": items}


def validate_graph(concepts: dict) -> None:
    """Every prerequisite must exist and the graph must have no cycles."""
    for cid, c in concepts.items():
        for p in c["prerequisites"]:
            if p not in concepts:
                raise ValueError(f"{cid} needs unknown prerequisite {p}")
    seen, stack = set(), set()

    def visit(n):
        if n in stack:
            raise ValueError(f"cycle at {n}")
        if n in seen:
            return
        stack.add(n)
        for p in concepts[n]["prerequisites"]:
            visit(p)
        stack.discard(n)
        seen.add(n)

    for cid in concepts:
        visit(cid)


def public_concept(c: dict) -> dict:
    return {"id": c["id"], "title": c["title"], "prerequisites": c["prerequisites"],
            "simulation": c.get("simulation"),
            "key_points": [{"id": k["id"], "text": k["text"], "weight": k["weight"]} for k in c["key_points"]]}


def public_question(q: dict) -> dict:
    return {"id": q["id"], "q": q["q"], "options": q["options"], "difficulty": q["difficulty"]}


def find_question(pack: dict, qid: str) -> tuple[dict, dict]:
    for c in pack["concepts"]:
        for q in c["questions"]:
            if q["id"] == qid:
                return c, q
    raise KeyError(qid)


# --------------------------------------------------------------------------- #
# Status and Origin Trace
# --------------------------------------------------------------------------- #
def status_of(concept: dict, mastery: dict[str, dict]) -> str:
    m = mastery.get(concept["id"])
    if m and m["mastered"]:
        return "mastered"
    if any(not mastery.get(p, {}).get("mastered") for p in concept["prerequisites"]):
        return "locked"
    if not m or m["score"] is None:
        return "new"
    return "building" if m["score"] >= 50 else "weak"


def origin_trace(pack: dict, target: str, mastery: dict[str, dict]) -> dict:
    """Walk down the prerequisite graph from `target`; return the unmastered
    concepts in teach order (deepest first) and the full chain for display."""
    concepts = pack["by_id"]
    if target not in concepts:
        raise KeyError(target)
    order, seen = [], set()

    def visit(n):
        if n in seen:
            return
        seen.add(n)
        for p in concepts[n]["prerequisites"]:
            visit(p)
        order.append(n)          # post-order: prerequisites before the concept

    visit(target)
    chain = [{"id": n, "title": concepts[n]["title"],
              "mastery": (mastery.get(n) or {}).get("score"),
              "mastered": bool((mastery.get(n) or {}).get("mastered")),
              "status": status_of(concepts[n], mastery)} for n in order]
    gaps = [c for c in chain if not c["mastered"]]
    return {"target": target, "chain": chain, "teach_order": [g["id"] for g in gaps],
            "first_gap": gaps[0]["id"] if gaps else None}


def dependents(pack: dict, concept_id: str) -> list[str]:
    return [c["id"] for c in pack["concepts"] if concept_id in c["prerequisites"]]


# --------------------------------------------------------------------------- #
# Explain-back scoring (rubric mode)
# --------------------------------------------------------------------------- #
def fold(text: str) -> str:
    text = unicodedata.normalize("NFC", text).replace("’", "'").casefold()
    return re.sub(r"\s+", " ", text)


def sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?।])\s+|\n+", text) if s.strip()]


def score_explanation(concept: dict, transcript: str) -> dict:
    """Score each key point as covered / partial / missing, with the sentence that
    shows it. Covered = every synonym group found; partial = at least one."""
    folded = fold(transcript)
    parts = sentences(transcript)
    points = []
    for kp in concept["key_points"]:
        hits = [any(term in folded for term in group) for group in kp["groups"]]
        matched = sum(hits)
        status = "covered" if matched == len(hits) else "partial" if matched else "missing"
        quote = None
        if status != "missing":
            terms = [t for g, h in zip(kp["groups"], hits) if h for t in g]
            quote = next((s for s in parts if any(t in fold(s) for t in terms)), None)
        points.append({"id": kp["id"], "point": kp["text"], "weight": kp["weight"], "status": status, "quote": quote})
    score = sum(p["weight"] for p in points if p["status"] == "covered") + \
        sum(p["weight"] // 2 for p in points if p["status"] == "partial")
    misconceptions = [m["label"] for m in concept.get("misconceptions", [])
                      if any(pat in folded for pat in m["patterns"])]
    open_points = [p for p in points if p["status"] != "covered"]
    weakest = max(open_points, key=lambda p: (p["status"] == "missing", p["weight"]), default=None)
    reteach = None
    if weakest:
        reteach = next(k["reteach"] for k in concept["key_points"] if k["id"] == weakest["id"])
    return {"score": min(score, 100), "points": points, "misconceptions": misconceptions,
            "weakest": weakest["point"] if weakest else None, "reteach": reteach,
            "weakest_covered": weakest is None or weakest["status"] == "covered"}


# --------------------------------------------------------------------------- #
# Adaptive questions
# --------------------------------------------------------------------------- #
QUIZ_LENGTH = 5


def pick_question(concept: dict, level: int, asked: set[str], target_tag: str | None) -> dict | None:
    pool = [q for q in concept["questions"] if q["id"] not in asked]
    if not pool:
        return None
    if target_tag:
        tagged = [q for q in pool if q["tag"] == target_tag]
        if tagged:
            return min(tagged, key=lambda q: abs(q["difficulty"] - level))
    return min(pool, key=lambda q: (abs(q["difficulty"] - level), q["id"]))


def next_level(level: int, streak: int, correct: bool) -> tuple[int, int]:
    """Two correct answers in a row raise the level; a wrong answer lowers it."""
    if correct:
        streak += 1
        if streak >= 2:
            return min(3, level + 1), 0
        return level, streak
    return max(1, level - 1), 0


def quiz_score(answers: list[dict]) -> int:
    total = sum(a["difficulty"] for a in answers)
    got = sum(a["difficulty"] for a in answers if a["correct"])
    return round(100 * got / total) if total else 0


# --------------------------------------------------------------------------- #
# Mastery
# --------------------------------------------------------------------------- #
def combine_mastery(diagnostic: int | None, explain: int | None, quiz: int | None) -> int:
    if explain is not None and quiz is not None:
        return round(0.6 * explain + 0.4 * quiz)
    if explain is not None:
        return explain
    if quiz is not None:
        return quiz
    return diagnostic or 0


def is_mastered(score: int, hard_correct: bool, weakest_covered: bool, diagnostic_only: bool) -> bool:
    if diagnostic_only:
        return score >= MASTERY_THRESHOLD
    return score >= MASTERY_THRESHOLD and hard_correct and weakest_covered
