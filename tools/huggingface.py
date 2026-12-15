"""Start OriginStudy with server-side Hugging Face Inference Providers."""
import argparse
import getpass
import json
import os
from pathlib import Path
import sys
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from app import llm

MODELS = {"qwen": llm.HF_QWEN, "gemma": llm.HF_GEMMA}


def catalogue(model):
    with urllib.request.urlopen(llm.HF_ROUTER+"/models", timeout=12) as response:
        records = json.load(response)["data"]
    record = next((x for x in records if x["id"] == model), {})
    providers = [p for p in record.get("providers", []) if p.get("status") == "live"]
    if not providers:
        raise SystemExit("No live provider listed for "+model)
    print(f"{model} · {len(providers)} live providers · highest throughput routing")
    print("Reasoning options:", record.get("reasoning", {}).get("supported_efforts", "provider defaults"))
    print("Catalogue only. This does not test your token or measure response time.")


def probe():
    start = time.monotonic()
    first = None
    for chunk in llm.stream_chat("Reply briefly in English.", "What is photosynthesis?", "probe"):
        if not chunk and first is not None:
            print(f"Stream completed. First content in {first:.2f} s, total {time.monotonic()-start:.2f} s.")
            return
        if first is None and chunk.strip():
            first = time.monotonic()-start
    raise SystemExit("No complete stream. Check token permissions, inference credits and model availability.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", choices=MODELS, default="qwen")
    parser.add_argument("--port", default=3000, type=int)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--catalogue", action="store_true", help="Check public live listings without a token")
    group.add_argument("--probe", action="store_true", help="Send one synthetic request. Uses inference credits.")
    args = parser.parse_args()
    model = MODELS[args.model]
    if args.catalogue:
        return catalogue(model)
    token = os.getenv("HF_TOKEN","").strip()
    if not token and sys.stdin.isatty():
        token = getpass.getpass("Hugging Face Inference Providers token (hidden): ").strip()
    if not token:
        raise SystemExit("Set HF_TOKEN in the backend environment or run interactively for a hidden prompt.")
    os.environ.update(HF_TOKEN=token, LLM_MODEL=model, LLM_BASE_URL=llm.HF_ROUTER, LLM_STREAM="1")
    if args.probe:
        return probe()
    if not (ROOT / "frontend/dist/index.html").is_file():
        raise SystemExit("Build frontend first with npm ci and npm run build.")
    os.chdir(ROOT/"backend")
    import uvicorn
    print(f"OriginStudy · {model}:fastest · Hugging Face · streaming on")
    uvicorn.run("serve:app", host="127.0.0.1", port=args.port)


if __name__ == "__main__":
    main()
