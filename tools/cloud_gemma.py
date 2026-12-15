"""Run the private Gemma 4 E4B service and the built OriginStudy app on one Linux host."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import secrets
import shutil
import signal
import subprocess
import sys
import tarfile
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
MODEL = "google/gemma-4-E4B-it"
QUANT = "gemma-4-E4B-it-Q3_K_M.gguf"
WEIGHTS = "https://huggingface.co/unsloth/gemma-4-E4B-it-GGUF/resolve/main/" + QUANT
MODEL_DIGEST = "0980898d0e7d9c75cea05141bf4010393312101ef6cf5b31f8197e0de18655f4"
BUILD = "b13171"
BINARY = f"https://github.com/ggml-org/llama.cpp/releases/download/{BUILD}/llama-{BUILD}-bin-ubuntu-x64.tar.gz"
BINARY_DIGEST = "9dfd06783e12d2d03db426fa77497f380acea847b8b3ce1c24b9d6b11b401e9b"


def verify(path, expected):
    with path.open("rb") as src:
        actual = hashlib.file_digest(src, "sha256").hexdigest()
    if actual != expected:
        raise SystemExit(f"Checksum mismatch for {path}. Check this file before restarting.")


def fetch(url, target, digest):
    if target.exists():
        verify(target, digest)
        return
    partial = target.with_suffix(target.suffix + ".part")
    print("Downloading", target.name, flush=True)
    # If interrupted, resume only when the host confirms the requested byte range.
    offset = partial.stat().st_size if partial.exists() else 0
    headers = {"Range": f"bytes={offset}-"} if offset else {}
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=120) as resp:
        append = resp.status == 206 and resp.headers.get("Content-Range", "").startswith(f"bytes {offset}-")
        if resp.status != 200 and not append:
            raise SystemExit("Unexpected model download range")
        with partial.open("ab" if append else "wb") as out:
            shutil.copyfileobj(resp, out, length=1024 * 1024)
    verify(partial, digest)
    partial.replace(target)


def ready(endpoint, key):
    request = urllib.request.Request(endpoint + "/models", headers={"Authorization": "Bearer " + key})
    try:
        with urllib.request.urlopen(request, timeout=2) as response:
            return MODEL in {entry["id"] for entry in json.load(response)["data"]}
    except (OSError, ValueError, KeyError):
        return False


def stop(process):
    if process is not None and process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=8)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--host", default="127.0.0.1", help="FastAPI bind address. Use a private network.")
    cli.add_argument("--port", type=int, default=3000)
    cli.add_argument("--model-port", type=int, default=18081)
    cli.add_argument("--threads", type=int, default=min(4, os.cpu_count() or 2))
    cli.add_argument("--cache-dir", type=Path, default=Path.home() / ".cache" / "originstudy")
    cli.add_argument("--weights", type=Path, help="Optional path to a previously downloaded Q3_K_M file")
    args = cli.parse_args()
    if (platform.system(), platform.machine()) != ("Linux", "x86_64") or sys.version_info < (3, 12):
        cli.error("Use a Linux x86-64 VM with Python 3.12+ for this launcher.")
    if not (ROOT / "frontend/dist/index.html").exists():
        cli.error("Run npm ci and npm run build in frontend first.")
    os.umask(0o077)
    cache = args.cache_dir.resolve()
    cache.mkdir(parents=True, exist_ok=True)
    archive = cache / "llama.tar.gz"
    fetch(BINARY, archive, BINARY_DIGEST)
    with tarfile.open(archive) as bundle:
        bundle.extractall(cache, filter="data")
    weights = args.weights.resolve() if args.weights else cache / QUANT
    if args.weights:
        verify(weights, MODEL_DIGEST)
    else:
        fetch(WEIGHTS, weights, MODEL_DIGEST)
    key = secrets.token_urlsafe(32)
    endpoint = f"http://127.0.0.1:{args.model_port}/v1"
    cmd = [str(cache / f"llama-{BUILD}/llama-server"), "--model", str(weights),
           "--host", "127.0.0.1", "--port", str(args.model_port), "--alias", MODEL,
           "--threads", str(args.threads), "--ctx-size", "4096", "--parallel", "1",
           "--cache-ram", "0", "--reasoning", "off", "--no-webui", "--no-slots", "--log-disable"]
    model = web = None
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    try:
        print("Starting private Gemma 4 E4B inference", flush=True)
        model = subprocess.Popen(cmd, env={"PATH": os.environ["PATH"], "LLAMA_API_KEY": key})
        for _ in range(120):
            if model.poll() is not None:
                raise SystemExit("Inference server stopped during startup")
            if ready(endpoint, key):
                break
            time.sleep(1)
        else:
            raise SystemExit("Gemma did not start within the startup window")
        print("Gemma is loaded. Starting OriginStudy.", flush=True)
        web = subprocess.Popen([sys.executable, "-m", "uvicorn", "serve:app", "--host", args.host,
                                "--port", str(args.port)], cwd=ROOT / "backend",
                               env=dict(os.environ, LLM_BASE_URL=endpoint, LLM_API_KEY=key,
                                        LLM_MODEL=MODEL, LLM_TIMEOUT="50"))
        while web.poll() is None:
            if model.poll() is not None:
                print("Model stopped. OriginStudy will use the lesson pack until restart.", flush=True)
                break
            time.sleep(1)
        return web.wait()
    finally:
        stop(web)
        stop(model)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        pass
