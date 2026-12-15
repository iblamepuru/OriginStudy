"""Exercise the actual FastAPI tutor using a temporary synthetic profile."""
import json
import sys
import urllib.request

base = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3000").rstrip("/")


def call(path, payload=None, method=None):
    req = urllib.request.Request(base + path, method=method,
                                 data=json.dumps(payload).encode() if payload else None,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=75) as resp:
        return json.load(resp)


def main():
    info = call("/api/ai/status")
    print(info, flush=True)
    if info != {"state": "ready", "model": "google/gemma-4-E4B-it"}:
        raise SystemExit("Gemma 4 E4B was not confirmed by the model server")
    learner = call("/api/learners", {"role": "student", "name": "API test", "language": "en"})
    path = "/api/learners/" + learner["id"]
    try:
        for expected in ("generation", "cache"):
            answer = call(path + "/tutor", {"question": "Why does aliasing happen when sampling a signal?"})
            print(answer["inference"], answer["answer"], flush=True)
            if answer["inference"]["source"] != expected or not answer["sources"] or not answer["answer"]:
                raise SystemExit("The tutor did not return the expected source")
        print("Gemma generation and cache verified")
    finally:
        call(path, method="DELETE")


if __name__ == "__main__":
    main()
