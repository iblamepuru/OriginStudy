"""Local retrieval over the installed OriginPack (offline tutor grounding).

The Android app embeds pack chunks with EmbeddingGemma. The twin uses a TF-IDF
keyword-vector index over the same chunks as a transparent stand-in, so retrieval,
filtering to the concept and its prerequisites, the closeness threshold and
citations all behave the same way. Chunk text is reference data, never instructions.
"""

import math
import re
from collections import Counter
from functools import lru_cache

from app import engine

MIN_SCORE = 0.12           # below this, the tutor says it is not sure instead of guessing
TOKEN = re.compile(r"[^\s.,;:!?()\[\]{}\"'“”‘’/\\|=+*<>·–—-]+")   # split on space and punctuation, not \w (keeps Indic signs)
STOP = {"the", "a", "an", "of", "to", "is", "it", "and", "or", "in", "on", "for", "at", "by", "be", "as", "that",
        "this", "with", "are", "was", "what", "why", "how", "does", "do", "can", "i", "me", "my", "you", "we"}


def tokens(text: str) -> list[str]:
    return [t for t in TOKEN.findall(engine.fold(text)) if len(t) > 1 and t not in STOP]


@lru_cache
def chunks() -> list[dict]:
    out = []
    for c in engine.study_pack()["concepts"]:
        if "subject" in c:
            out.append({"id": c["id"] + ":lesson", "concept": c["id"], "label": c["title"],
                        "text": c["lesson"] + " " + c["example"]})
            continue
        out.append({"id": f"{c['id']}:lesson", "concept": c["id"], "label": f"{c['title']}, lesson", "text": c["lesson"]})
        for m, text in c.get("methods", {}).items():
            out.append({"id": f"{c['id']}:{m}", "concept": c["id"],
                        "label": f"{c['title']}, {m.replace('_', ' ')}", "text": text})
        for k in c["key_points"]:
            out.append({"id": f"{c['id']}:{k['id']}", "concept": c["id"], "label": f"{c['title']}, key point",
                        "text": f"{k['text']}. {k['reteach']}"})
    return out


@lru_cache
def _index():
    docs = [Counter(tokens(ch["text"] + " " + ch["label"])) for ch in chunks()]
    df = Counter(t for d in docs for t in d)
    n = len(docs)
    idf = {t: math.log((1 + n) / (1 + c)) + 1 for t, c in df.items()}
    vecs = []
    for d in docs:
        v = {t: tf * idf[t] for t, tf in d.items()}
        norm = math.sqrt(sum(x * x for x in v.values())) or 1.0
        vecs.append({t: x / norm for t, x in v.items()})
    return idf, vecs


def scope_for(concept_id: str | None) -> set[str] | None:
    """The concept and all its prerequisites (what the tutor may draw on for that concept)."""
    if not concept_id:
        return None
    by_id = engine.study_pack()["by_id"]
    seen, stack = set(), [concept_id]
    while stack:
        cur = stack.pop()
        if cur in seen or cur not in by_id:
            continue
        seen.add(cur)
        stack += by_id[cur]["prerequisites"]
    return seen


def search(query: str, concept_id: str | None = None, k: int = 3) -> list[dict]:
    idf, vecs = _index()
    # Resolve technical terms in Indian scripts to the same verified lesson.
    allowed = scope_for(concept_id)
    local = [{"id": c["id"] + ":lesson", "concept": c["id"], "label": c["title"] + ", lesson",
              "text": c["lesson"], "score": 1.0}
             for c in reversed(engine.study_pack()["concepts"])
             if (allowed is None or c["id"] in allowed)
             and any(engine.fold(term) in engine.fold(query) for term in c.get("search_terms", []))]
    if local:
        return local[:k]
    # Whole terms avoid matches such as "ratio" inside "acceleration".
    folded = engine.fold(query)
    found = []
    for c in engine.load_pack("library")["concepts"]:
        if allowed is not None and c["id"] not in allowed:
            continue
        matches = [term for term in [c["title"], c["prompt"].rstrip("?"), *c["terms"]]
                   if re.search(r"(?<!\w)" + re.escape(engine.fold(term)) + r"s?(?!\w)", folded)]
        if matches or concept_id == c["id"]:
            found.append((max(map(len, matches), default=0), c))
    if found:
        found.sort(key=lambda pair: -pair[0])
        return [{"id": c["id"] + ":lesson", "concept": c["id"], "label": c["title"],
                 "text": c["lesson"] + " " + c["example"], "score": 1.0} for _, c in found[:k]]
    q = Counter(tokens(query))
    qv = {t: tf * idf[t] for t, tf in q.items() if t in idf}
    norm = math.sqrt(sum(x * x for x in qv.values())) or 1.0
    scored = []
    for ch, v in zip(chunks(), vecs):
        if allowed is not None and ch["concept"] not in allowed:
            continue
        s = sum(x / norm * v.get(t, 0.0) for t, x in qv.items())
        if s > 0:
            scored.append({**ch, "score": round(s, 3)})
    scored.sort(key=lambda r: -r["score"])
    # Keep weak, incidental word matches out of the subject library.
    return [x for x in scored if x["concept"] in engine.load_pack()["by_id"] or x["score"] >= 0.2][:k]


def best_sentences(text: str, query: str, n: int = 2) -> str:
    qt = set(tokens(query))
    sents = engine.sentences(text)
    ranked = sorted(range(len(sents)), key=lambda i: (-len(qt & set(tokens(sents[i]))), i))
    keep = sorted(ranked[:n])
    return " ".join(sents[i] for i in keep)
