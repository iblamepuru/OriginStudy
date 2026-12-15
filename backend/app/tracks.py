"""Exam tracks and track suggestion.

On the phone, Gemma suggests a track from what the student writes about their goal
and the student accepts or picks another. The twin uses transparent keyword rules
for the suggestion and says so. Only the GATE ECE OriginPack is installed here.
"""

TRACKS = [
    {"id": "gate-ece", "name": "GATE ECE", "group": "GATE", "installed": True,
     "keywords": ["gate", "ece", "electronics", "communication", "signal", "signals", "vlsi", "embedded", "psu", "mtech", "m.tech"]},
    {"id": "gate-cse", "name": "GATE CSE", "group": "GATE", "installed": False,
     "keywords": ["gate", "cse", "computer science", "algorithms", "programming", "software"]},
    {"id": "ssc-cgl", "name": "SSC CGL", "group": "SSC", "installed": False,
     "keywords": ["ssc", "cgl", "central government", "government job", "staff selection"]},
    {"id": "ibps-po", "name": "Banking (IBPS PO)", "group": "Banking", "installed": False,
     "keywords": ["bank", "banking", "ibps", "sbi", "po", "clerk"]},
    {"id": "rrb-ntpc", "name": "Railways (RRB NTPC)", "group": "Railways", "installed": False,
     "keywords": ["railway", "railways", "rrb", "ntpc", "loco pilot"]},
    {"id": "jee-main", "name": "JEE Main", "group": "JEE", "installed": False,
     "keywords": ["jee", "iit", "nit", "engineering entrance", "btech", "b.tech"]},
    {"id": "neet-ug", "name": "NEET UG", "group": "NEET", "installed": False,
     "keywords": ["neet", "doctor", "medical", "mbbs", "biology"]},
    {"id": "class-10", "name": "Class 10 boards", "group": "Boards", "installed": False,
     "keywords": ["grade 10", "standard 10", "class 10", "10th", "sslc", "board exam", "cbse 10"]},
    {"id": "class-12", "name": "Class 12 boards", "group": "Boards", "installed": False,
     "keywords": ["grade 12", "standard 12", "class 12", "12th", "plus two", "hsc", "cbse 12"]},
]
TRACKS += [
    {"id": f"class-{n}", "name": f"Class {n}", "group": "School", "installed": False,
     "keywords": [f"class {n}", f"standard {n}", f"grade {n}"]}
    for n in range(1, 13) if n not in (10, 12)
]
for code, label, terms in [
    ("gate-da", "GATE Data Science & AI", ["data science", "artificial intelligence", "machine learning", "gate da"]),
    ("gate-ee", "GATE Electrical", ["electrical", "ee", "gate ee"]),
    ("gate-me", "GATE Mechanical", ["mechanical", "thermodynamics", "gate me"]),
    ("gate-ce", "GATE Civil", ["civil", "structures", "gate ce"]),
    ("upsc", "UPSC Civil Services", ["upsc", "civil services", "ias", "polity"]),
    ("commerce", "Commerce", ["commerce", "economics", "accountancy", "accounting", "bcom"]),
    ("humanities", "Arts & Humanities", ["humanities", "arts", "history", "geography"]),
]:
    TRACKS.append({"id": code, "name": label, "group": "GATE" if code.startswith("gate-") else "General",
                   "installed": False, "keywords": terms + (["gate"] if code.startswith("gate-") else [])})


def subjects(target: str) -> list[str]:
    if target.startswith("class-"):
        year = int(target.split("-")[1])
        if year <= 5:
            return ["basics", "evs", "english"]
        if year <= 8:
            return ["math", "evs", "english", "geo", "history", "basics"]
        return ["math", "physics", "chem", "bio", "english", "history", "geo", "civics", "eco", "accounts"]
    return {
        "gate-ece": ["ee", "math", "cs"], "gate-cse": ["cs", "ai", "math"],
        "gate-da": ["ai", "math", "cs"], "gate-ee": ["ee", "physics", "math"],
        "gate-me": ["me", "physics", "math"], "gate-ce": ["ce", "physics", "math"],
        "jee-main": ["math", "physics", "chem"], "neet-ug": ["bio", "chem", "physics"],
        "upsc": ["civics", "geo", "history", "eco", "quant", "logic"],
        "commerce": ["accounts", "eco", "quant", "english"],
        "humanities": ["history", "geo", "civics", "english", "eco"],
    }.get(target, ["quant", "logic", "english", "civics", "eco"])


BY_ID = {t["id"]: t for t in TRACKS}


def suggest(goal: str) -> dict:
    """Rank tracks by keyword hits in the goal text. Ties keep catalogue order."""
    import re
    text = " " + re.sub(r"[^\w.]+", " ", goal.casefold()).strip(". ") + " "
    scored = []
    for t in TRACKS:
        hits = [k for k in t["keywords"] if f" {k} " in text]
        if hits:
            scored.append((len(hits), t, hits))
    scored.sort(key=lambda x: -x[0])
    return {
        "suggestions": [{"id": t["id"], "name": t["name"], "installed": t["installed"], "matched": hits}
                        for _, t, hits in scored[:3]],
        "method": "Suggested from your goal. You can choose another track.",
    }
