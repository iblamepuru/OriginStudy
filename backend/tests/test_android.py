from fastapi.testclient import TestClient

from app.main import app, cors_origins


def test_android_cors(monkeypatch):
    origin = "https://appassets.androidplatform.net"
    monkeypatch.setenv("CORS_ORIGINS", " https://one.example, ,https://two.example ")
    assert cors_origins() == [origin, "https://one.example", "https://two.example"]
    with TestClient(app) as client:
        res = client.get("/health", headers={"Origin": origin})
        assert res.headers["access-control-allow-origin"] == origin
        headers = {"Origin": origin, "Access-Control-Request-Method": "PATCH",
                   "Access-Control-Request-Headers": "content-type"}
        assert client.options("/api/learners/demo", headers=headers).status_code == 200
        headers["Origin"] = "https://unexpected.invalid"
        rejected = client.options("/api/learners/demo", headers=headers)
        assert rejected.status_code == 400 and "access-control-allow-origin" not in rejected.headers
