"""Serve the built React app and API together for a local or private preview."""
from pathlib import Path

from fastapi.staticfiles import StaticFiles

from app.main import app

DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if not (DIST / "index.html").is_file():
    raise SystemExit(
        f"Frontend build not found at {DIST}.\n"
        "Build it first: cd frontend && npm ci && npm run build\n"
        "(For the API alone, run: uvicorn app.main:app --port 8000)"
    )

app.mount("/", StaticFiles(directory=DIST, html=True), name="web")
