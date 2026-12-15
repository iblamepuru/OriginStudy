"""Interview helpers that run on the phone CPU: delivery analysis, resume-to-job matching,
STAR story checks and a practice-readiness score.

All rules here are transparent word lists and counts. They describe how an answer was said
or written, never the person: no personality, confidence or "fit" judgements.
"""

import re

from app import engine

# --------------------------------------------------------------------------- #
# Delivery analysis
# --------------------------------------------------------------------------- #
FILLERS = ["um", "umm", "uh", "uhh", "er", "hmm", "you know", "i mean", "basically", "actually", "literally",
           "kind of", "sort of", "so yeah", "matlab", "yaar"]          # last two: common in Indian English / Hinglish
HEDGES = ["i think", "i guess", "maybe", "probably", "i'm not sure", "not sure", "i feel like", "hopefully"]
PACE = (110, 170)                                   # words per minute that most listeners follow comfortably
WORD = re.compile(r"[^\s.,;:!?()\"]+")


def _count(phrase: str, text: str) -> int:
    return len(re.findall(rf"(?<![\w']){re.escape(phrase)}(?![\w'])", text))


def delivery(transcript: str, seconds: float | None = None, behavioural: bool = False) -> dict:
    folded = engine.fold(transcript)
    words = WORD.findall(folded)
    n = len(words)
    fillers = [{"word": f, "count": c} for f in FILLERS if (c := _count(f, folded))]
    # "like" is only a filler between commas or before um/uh ("I like Python" is fine)
    like = len(re.findall(r",\s*like\s*,|\blike\s+(um|uh)\b", folded))
    if like:
        fillers.append({"word": "like", "count": like})
    hedges = [{"phrase": h, "count": c} for h, c in ((h, _count(h, folded)) for h in HEDGES) if c]
    sents = [s for s in engine.sentences(transcript) if s.strip()]
    lengths = [len(WORD.findall(s)) for s in sents] or [0]
    i_count, we_count = _count("i", folded), _count("we", folded)
    filler_total = sum(f["count"] for f in fillers)
    wpm = round(n / seconds * 60) if seconds and seconds >= 5 else None
    tips = []
    if n < 40:
        tips.append("Your answer is short. Aim for about 45 to 90 seconds: context, what you did, and the result.")
    elif n > 260:
        tips.append("Your answer is long. Lead with the main point, then give one example.")
    if n and filler_total / n > 0.04:
        tips.append(f"{filler_total} filler words. Pausing silently sounds more confident than filling the gap.")
    if sum(h["count"] for h in hedges) >= 2:
        tips.append("Several hedges (\"I think\", \"maybe\"). State what you know plainly, and say what you would check.")
    if max(lengths) > 40:
        tips.append("One sentence runs over 40 words. Break it up so the listener can follow.")
    if wpm and wpm > PACE[1]:
        tips.append(f"{wpm} words a minute is fast. Slow down a little at the key points.")
    elif wpm and wpm < PACE[0]:
        tips.append(f"{wpm} words a minute is slow. Practise the opening line until it flows.")
    if behavioural and we_count > i_count and we_count >= 3:
        tips.append("You said \"we\" more than \"I\". Interviewers want to hear what you did yourself.")
    return {"words": n, "seconds": round(seconds, 1) if seconds else None, "wpm": wpm,
            "pace": None if wpm is None else "fast" if wpm > PACE[1] else "slow" if wpm < PACE[0] else "comfortable",
            "fillers": fillers, "filler_per_100_words": round(100 * filler_total / n, 1) if n else 0,
            "hedges": hedges, "longest_sentence_words": max(lengths),
            "i_vs_we": {"i": i_count, "we": we_count}, "tips": tips or ["Clear delivery. Keep the same structure next time."],
            "note": "Counts words in your transcript. It measures how the answer was said, not you."}


# --------------------------------------------------------------------------- #
# Resume vs job description
# --------------------------------------------------------------------------- #
STRONG_VERBS = ["built", "designed", "developed", "implemented", "led", "launched", "reduced", "improved", "increased",
                "automated", "optimised", "optimized", "created", "delivered", "migrated", "trained", "analysed",
                "analyzed", "debugged", "deployed", "wrote", "tested", "integrated", "fixed", "won", "published"]
WEAK_PHRASES = ["responsible for", "worked on", "helped with", "involved in", "assisted in", "part of", "exposure to",
                "familiar with", "knowledge of"]


def bullet_lines(text: str) -> list[str]:
    lines = [re.sub(r"^[\s•\-*·▪●◦]+", "", l).strip() for l in text.splitlines()]
    return [l for l in lines if len(l.split()) >= 4]


def review_bullet(line: str) -> dict:
    low = engine.fold(line)
    first = WORD.findall(low)[:1]
    issues = []
    if not re.search(r"\d", line):
        issues.append("Add a number: how much, how many, how fast or how big.")
    weak = next((w for w in WEAK_PHRASES if w in low), None)
    if weak:
        issues.append(f"\"{weak}\" hides what you did. Start with what you did: built, fixed, led, reduced…")
    elif first and first[0] not in STRONG_VERBS:
        issues.append("Start with an action verb.")
    return {"line": line, "issues": issues, "ok": not issues}


def resume_match(resume: str, job: str, extract) -> dict:
    """extract(text) -> [{id, name, matched}] using the skill catalogue's aliases."""
    jd = {s["id"]: s for s in extract(job)}
    cv = {s["id"]: s for s in extract(resume)}
    lines = bullet_lines(resume)
    folded_lines = [engine.fold(l) for l in lines]
    matched = []
    for sid, s in jd.items():
        if sid not in cv:
            continue
        aliases = cv[sid]["matched"]
        proof = next((lines[i] for i, fl in enumerate(folded_lines)
                      if any(a in fl for a in aliases) and (re.search(r"\d", fl) or any(v in fl for v in STRONG_VERBS))), None)
        matched.append({"id": sid, "name": s["name"], "evidence": "shown" if proof else "listed only", "proof": proof})
    reviewed = [review_bullet(l) for l in lines]
    covered = len(matched) / len(jd) if jd else 0
    return {
        "job_skills": [{"id": k, "name": v["name"]} for k, v in jd.items()],
        "matched": matched,
        "missing": [{"id": k, "name": v["name"]} for k, v in jd.items() if k not in cv],
        "extra": [{"id": k, "name": v["name"]} for k, v in cv.items() if k not in jd],
        "coverage": round(100 * covered),
        "bullets": reviewed,
        "bullets_ok": sum(b["ok"] for b in reviewed),
        "note": "A skill is \"shown\" when a line uses it with a number or an action verb; \"listed only\" means it appears "
                "without proof. Interviewers usually ask about anything you list.",
    }


# --------------------------------------------------------------------------- #
# STAR stories
# --------------------------------------------------------------------------- #
COMPETENCIES = {
    "teamwork": ["team", "together", "colleague", "teammate", "collaborat", "group project"],
    "leadership": ["led ", "lead ", "mentor", "organis", "organiz", "coordinat", "took charge", "captain"],
    "conflict": ["disagree", "conflict", "argument", "convinc", "persuad", "different opinion"],
    "failure": ["fail", "mistake", "went wrong", "learned", "lesson"],
    "problem_solving": ["debug", "fixed", "solved", "root cause", "analys", "analyz", "bug", "troubleshoot"],
    "ownership": ["initiative", "on my own", "volunteer", "took ownership", "responsib", "without being asked"],
    "deadline": ["deadline", "pressure", "last minute", "on time", "urgent", "within a week", "overnight"],
    "communication": ["explained", "presented", "presentation", "wrote a", "documentation", "client", "stakeholder"],
}
CORE = ["teamwork", "problem_solving", "leadership", "failure", "conflict"]
RESULT_WORDS = ["result", "so that", "which", "improved", "reduced", "increased", "finished", "won", "saved", "passed",
                "selected", "learned"]


def competencies(text: str) -> list[str]:
    low = f" {engine.fold(text)} "
    return [c for c, words in COMPETENCIES.items() if any(w in low for w in words)]


def star_check(s: dict) -> dict:
    parts = {k: len(WORD.findall(s.get(k) or "")) for k in ("situation", "task", "action", "result")}
    action_low = f" {engine.fold(s.get('action') or '')} "
    result_low = engine.fold(s.get("result") or "")
    issues = []
    for k, minimum in (("situation", 8), ("task", 5), ("action", 15), ("result", 6)):
        if parts[k] < minimum:
            issues.append(f"{k.title()} is thin: add a little more detail.")
    if parts["action"] and " i " not in action_low:
        issues.append("Say what you did with \"I\", not only \"we\".")
    if parts["result"] and not (re.search(r"\d", result_low) or any(w in result_low for w in RESULT_WORDS)):
        issues.append("End with a concrete result, ideally a number.")
    total = sum(parts.values())
    return {"words": parts, "issues": issues, "complete": not issues,
            "spoken_seconds": round(total / 140 * 60)}          # at about 140 words a minute


def coverage(stories: list[dict]) -> dict:
    have = {c for s in stories for c in s["competencies"]}
    return {"covered": [c for c in CORE if c in have], "missing": [c for c in CORE if c not in have],
            "all": sorted(have)}


# --------------------------------------------------------------------------- #
# Practice readiness
# --------------------------------------------------------------------------- #
def readiness(skill_rows: list[dict], stories: list[dict], hr_scores: dict[str, int], hr_total: int) -> dict:
    per_skill = []
    for s in skill_rows:
        known = [v for v in (s.get("quiz_score"), s.get("mock_score")) if v is not None]
        per_skill.append(round(sum(known) / len(known)) if known else 0)
    skills_part = sum(per_skill) / len(per_skill) if per_skill else 0
    stories_part = 100 * len(coverage(stories)["covered"]) / len(CORE)
    hr_part = 100 * sum(1 for v in hr_scores.values() if v >= 60) / hr_total if hr_total else 0
    value = round(0.7 * skills_part + 0.15 * stories_part + 0.15 * hr_part)
    return {"value": value,
            "parts": {"skills": round(skills_part), "stories": round(stories_part), "hr": round(hr_part)},
            "rule": "70% average of your skill quiz and mock scores (untested skills count as 0), 15% STAR stories covering "
                    "teamwork, problem solving, leadership, failure and conflict, 15% HR answers scoring 60 or more.",
            "note": "Practice readiness from your own attempts. It is not a prediction of the interview result."}
