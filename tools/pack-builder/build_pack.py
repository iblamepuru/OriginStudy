"""OriginPack builder: validate every pack and write packs/manifest.json with SHA-256 checksums.

Run from the repository root after editing any pack:

    python tools/pack-builder/build_pack.py

The app refuses to load a pack whose checksum does not match the manifest, so an
edited pack must be rebuilt (and reviewed) before it ships.
"""

import hashlib
import json
import sys
from datetime import date
from pathlib import Path

PACKS = Path(__file__).resolve().parents[2] / "backend" / "packs"
FILES = {"gate-ece.json": "learning", "interview-skills.json": "interview", "hr-questions.json": "hr"}


def fail(msg: str) -> None:
    sys.exit(f"Pack validation failed: {msg}")


def check_question(q: dict, where: str) -> None:
    opts = q.get("options", [])
    if len(opts) != 4 or len(set(opts)) != 4:
        fail(f"{where} {q.get('id')}: needs exactly 4 distinct options")
    if not isinstance(q.get("answer"), int) or not 0 <= q["answer"] <= 3:
        fail(f"{where} {q.get('id')}: answer index must be 0-3")
    if q.get("difficulty") not in (1, 2, 3):
        fail(f"{where} {q.get('id')}: difficulty must be 1, 2 or 3")


def check_key_points(kps: list, where: str) -> None:
    if not kps:
        fail(f"{where}: no key points")
    for k in kps:
        if not k.get("groups") or not all(k["groups"]):
            fail(f"{where} {k.get('id')}: every key point needs non-empty keyword groups")
        if not k.get("reteach"):
            fail(f"{where} {k.get('id')}: missing reteach text")


def validate_learning(p: dict) -> int:
    concepts = {c["id"]: c for c in p["concepts"]}
    for cid, c in concepts.items():
        for pre in c["prerequisites"]:
            if pre not in concepts:
                fail(f"{cid}: unknown prerequisite {pre}")
        if not c.get("lesson"):
            fail(f"{cid}: no lesson")
        check_key_points(c["key_points"], cid)
        tags = {q["tag"] for q in c["questions"]}
        for q in c["questions"]:
            check_question(q, cid)
            if not q.get("tag"):
                fail(f"{cid} {q['id']}: question needs a concept tag")
        if not any(q["difficulty"] == 3 for q in c["questions"]):
            fail(f"{cid}: needs at least one hard question (mastery requires one)")
        t = c.get("teach")
        if t:
            if not 5 <= len(t["keywords"]) <= 8:
                fail(f"{cid}: Teach It card needs 5-8 keywords")
            for s in t["shortcuts"]:
                if not (s.get("applies_when") and s.get("fails_when")):
                    fail(f"{cid}: every shortcut needs 'applies when' and 'fails when'")
            qids = {q["id"] for q in c["questions"]}
            if not set(t["check_questions"]) <= qids or len(t["check_questions"]) != 3:
                fail(f"{cid}: Teach It needs 3 check questions from the bank")
        for wp in c.get("worked_problems", []):
            if [s["n"] for s in wp["steps"]] != list(range(1, len(wp["steps"]) + 1)):
                fail(f"{wp['id']}: steps must be numbered 1..n")
        _ = tags
    seen, stack = set(), set()

    def visit(n):
        if n in stack:
            fail(f"cycle at {n}")
        if n in seen:
            return
        stack.add(n)
        for pre in concepts[n]["prerequisites"]:
            visit(pre)
        stack.discard(n)
        seen.add(n)

    for cid in concepts:
        visit(cid)
    return sum(1 + len(c.get("methods", {})) + len(c["key_points"]) for c in concepts.values())


def validate_hr(p: dict) -> int:
    for q in p["questions"]:
        check_key_points(q["key_points"], q["id"])
        if sum(k["weight"] for k in q["key_points"]) != 100:
            fail(f"{q['id']}: key point weights must add to 100")
        if not (q.get("frame") and q.get("pitfalls")):
            fail(f"{q['id']}: needs an answer frame and pitfalls")
    return len(p["questions"])


def validate_interview(p: dict) -> int:
    for s in p["skills"]:
        for q in s["questions"]:
            check_question(q, s["id"])
        check_key_points(s["mock"]["key_points"], s["id"] + " mock")
        if not all(k.get("follow_up") for k in s["mock"]["key_points"]):
            fail(f"{s['id']}: every mock key point needs a follow-up question")
        if sum(k["weight"] for k in s["mock"]["key_points"]) != 100:
            fail(f"{s['id']}: mock key point weights must add to 100")
    return len(p["skills"])


def main() -> None:
    entries = []
    for name, kind in FILES.items():
        raw = (PACKS / name).read_bytes()
        data = json.loads(raw)
        items = (validate_learning(data) if kind == "learning" else validate_interview(data) if kind == "interview"
                 else validate_hr(data))
        entries.append({"file": name, "kind": kind, "track": data.get("track"), "version": data.get("version"),
                        "languages": data.get("explain_back_keywords", ["en"]), "items": items,
                        "sha256": hashlib.sha256(raw).hexdigest(),
                        "source": "Original content written for OriginStudy; reviewed by the team before release."})
        print(f"ok  {name}  v{data.get('version')}  {items} items")
    raw = (PACKS / "library.json").read_bytes()
    library = json.loads(raw)
    ece = json.loads((PACKS / "gate-ece.json").read_text(encoding="utf8"))
    subjects = {s["id"]: s for s in library["subjects"]}
    if len(subjects) != len(library["subjects"]) or not all(s["url"].startswith("https://") for s in subjects.values()):
        fail("Every subject needs a unique id and an HTTPS resource")
    ids = {c["id"] for c in ece["concepts"]}
    questions = {q["id"] for c in ece["concepts"] for q in c["questions"]}
    for c in library["concepts"]:
        if c["id"] in ids or c["subject"] not in subjects or not c["example"] or not c["lesson"]:
            fail("Check lesson " + c["id"])
        ids.add(c["id"])
        if len(c["questions"]) < 2 or c["questions"][0]["difficulty"] != 1:
            fail("Each lesson needs a starter question and a follow-up")
        for q in c["questions"]:
            check_question(q, c["id"])
            if q["id"] in questions or not q["why"]:
                fail("Duplicate or incomplete question " + q["id"])
            questions.add(q["id"])
    entries.append({"file":"library.json", "kind":"library", "track":"library", "version":library["version"],
                    "languages":["en"], "items":len(library["concepts"]), "sha256":hashlib.sha256(raw).hexdigest(),
                    "source":"OriginStudy introductory lessons and practice questions."})
    raw = (PACKS / "recall.json").read_bytes()
    recall = json.loads(raw)
    if set(recall["items"]) != ids:
        fail("Every topic needs a recall question")
    for cid, q in recall["items"].items():
        check_question(q, cid)
        if q["id"] in questions or not q["why"].strip() or not q["q"].strip():
            fail("Duplicate or incomplete recall item " + cid)
        questions.add(q["id"])
    entries.append({"file":"recall.json", "kind":"recall", "track":None, "version":recall["version"],
                    "languages":["en"], "items":len(ids), "sha256":hashlib.sha256(raw).hexdigest(),
                    "source":"Original follow-up questions for Daily recall."})
    # Standalone practice contains only public lesson text and self-checks.
    subset = [{k: c[k] for k in ("title", "lesson", "briefs", "questions")} for c in ece["concepts"]]
    subset.extend({"title": subjects[c["subject"]]["title"] + " · " + c["title"],
                   "lesson": c["lesson"] + " " + c["example"], "briefs": {}, "questions": c["questions"]}
                  for c in library["concepts"])
    template = Path(__file__).with_name("revision.template.html").read_text(encoding="utf8")
    html = template.replace("__PACK__", json.dumps(subset, ensure_ascii=False).replace("<", r"\u003c"))
    (PACKS.parents[1] / "frontend/public/revision.html").write_text(html, encoding="utf8")
    manifest = {"built": date.today().isoformat(), "builder": "tools/pack-builder/build_pack.py", "packs": entries}
    (PACKS / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"wrote {PACKS / 'manifest.json'}")


if __name__ == "__main__":
    main()
