"""The hosted integration uses synthetic transport responses. No paid calls."""
import io
import json
import pytest
from fastapi.testclient import TestClient
from app import llm
from app.main import app
from app.db import Base, engine


@pytest.fixture
def hosted(monkeypatch):
    monkeypatch.setenv("LLM_BASE_URL",llm.HF_ROUTER+"/")
    monkeypatch.setenv("HF_TOKEN","synthetic-test-credential")
    for name in ("LLM_MODEL","LLM_API_KEY","LLM_STREAM"):
        monkeypatch.delenv(name, raising=False)
    Base.metadata.drop_all(engine)
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(engine)


def test_hosted_catalogue(hosted,monkeypatch):
    monkeypatch.setenv("LLM_MODEL",llm.HF_QWEN+":fastest")
    def listing(path,timeout):
        assert path=="/models"
        return {"data":[{"id":llm.HF_QWEN,"providers":[{"status":"live"}]}]}
    monkeypatch.setattr(llm,"_request",listing)
    result=hosted.get("/api/ai/status").json()
    assert result["state"]=="ready" and result["model"]==llm.HF_QWEN and result["routing"]=="fastest"
    monkeypatch.delenv("HF_TOKEN")
    assert not llm.configured()
    assert hosted.get("/api/ai/status").json()["state"]=="disabled"


def test_hosted_token_isolation(hosted,monkeypatch):
    calls=[]
    class Opener:
        def open(self,req,timeout):
            calls.append((req.full_url,req.headers.get("Authorization"),json.loads(req.data)))
            return io.BytesIO(b'{"choices":[{"message":{"content":"Synthetic answer"}}]}')
    monkeypatch.setattr(llm.urllib.request,"build_opener",lambda *a:Opener())
    for i,model in enumerate([llm.HF_QWEN,llm.HF_GEMMA]):
        monkeypatch.setenv("LLM_MODEL",model)
        assert llm.chat("notes","rules","text",240,learner_id="test-hosted")=="Synthetic answer"
        url,auth,body=calls[i]
        assert url==llm.HF_ROUTER+"/chat/completions" and auth=="Bearer synthetic-test-credential"
        assert body["model"]==model+":fastest"
        assert body.get("reasoning_effort")==("none" if i==0 else None)
    monkeypatch.setenv("LLM_BASE_URL","https://model.invalid/v1")
    llm.chat("notes","rules","text",240,learner_id="test-hosted")
    assert calls[-1][1] is None and calls[-1][2]["model"]==llm.HF_GEMMA


def event(delta, stop=None):
    return ("data: "+json.dumps({"choices":[{"delta":delta,"finish_reason":stop}]})+"\n\n").encode()


def ask(c,role="student"):
    profile=c.post("/api/learners",json={"name":"Demo","language":"en","role":role}).json()
    r=c.post("/api/learners/"+profile["id"]+"/chat",json={"message":"What should I practise next?"},
             headers={"Accept":"application/x-ndjson"})
    assert r.status_code==200 and r.headers["content-type"].startswith("application/x-ndjson")
    return [json.loads(line) for line in r.text.splitlines()]


@pytest.mark.parametrize("role",["student","teacher","interview"])
def test_stream(hosted,monkeypatch,role):
    def stream(path,timeout,body):
        assert body["model"]==llm.HF_QWEN+":fastest" and body["stream"]
        assert body["reasoning_effort"]=="none"
        return io.BytesIO(event({"reasoning_content":"private"})+event({"content":"Study "})+
                          event({"content":"one idea."})+event({},"stop")+b"data: [DONE]\n")
    monkeypatch.setattr(llm,"_open",stream)
    frames=ask(hosted,role)
    assert "private" not in str(frames)
    assert frames[0]=={"delta":"Study "}
    result=frames[-1]["result"]
    assert result["answer"]=="Study one idea." and result["source"]==llm.HF_QWEN
    assert result["generated"] and 0<=result["first_ms"]<=result["ms"]


@pytest.mark.parametrize("end",[b"",event({},"length"),event({"content":"<script>unsafe</script>"}),b"data: {broken}\n"])
def test_failed_stream_never_becomes_history(hosted,monkeypatch,end):
    monkeypatch.setattr(llm,"_open",lambda *a:io.BytesIO(event({"content":"Unfinished "})+end))
    frames=ask(hosted)
    assert "unsafe" not in str(frames)
    result=frames[-1]["result"]
    assert result["generated"] is False and "Unfinished" not in result["answer"]
