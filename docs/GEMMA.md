# Gemma 4 E4B on a private cloud host

The phone sends a question to FastAPI. FastAPI searches 42 study library lessons and the five GATE ECE concepts, then asks Gemma to answer with the matching excerpts in the student's language. The browser receives the answer, lesson labels, a practice question and an inference record. A question outside this material can return a request to rephrase without calling Gemma. The model can make mistakes even when it cites a relevant lesson.

The cloud workspace runs the instruction-tuned **Gemma 4 E4B** text model, quantized as Q3_K_M by Unsloth, with llama.cpp on CPU. It uses the OpenAI-compatible chat completions protocol. The browser never receives a model key. The phone simulation is separate.

For Qwen4 35B or Gemma 4 31B on Hugging Face, see [hosted inference](HUGGINGFACE.md). Set `LLM_STREAM=1` in the private launcher environment to enable streaming chat with E4B.

## Start on a Linux server

Use an x86-64 Linux host with Python 3.12, at least 8 GiB RAM for a single demonstration and 6 GiB of free storage. Allow more RAM if running other services. The first run downloads approximately 4.06 GB of model weights plus a pinned llama.cpp release. Both downloads are checked against SHA-256 digests. The ZIP includes the built web app. Run from the extracted project folder.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
.venv/bin/python tools/cloud_gemma.py --threads 2
```

Open [AI tutor](http://127.0.0.1:3000/?open=tutor) on the host. For a remote server, use a private HTTPS proxy or forward port 3000 over SSH. For an Android USB demo, see the [README](../README.md). The launcher listens on localhost by default. Only use `--host 0.0.0.0` behind private access controls. The learning app uses demo profiles without sign-in. Never expose it as an unrestricted public API.

The launcher keeps the downloaded files in `~/.cache/originstudy`. Use `--cache-dir` for another persistent directory or `--weights` for a matching GGUF already on the machine. The preview uses temporary RAM storage for weights. A workspace shutdown can require relaunching and downloading them again. The launcher starts a single model slot with a 4096-token context, disables reasoning mode and creates an internal random key on every start. Only the application port should be reachable. Stop with Ctrl+C.

## Verify and integrate

In a second terminal run the included smoke test. It creates a temporary synthetic student, makes a real request, repeats the question to check caching and removes that profile.

```sh
.venv/bin/python tools/check_gemma.py
```

| Endpoint | What it tells you |
|---|---|
| GET `/api/ai/status` | Whether the configured model appears in the server's model list. A ready state checks discovery. The smoke test checks generation. |
| GET `/health` | FastAPI health and whether the model URL is configured |
| POST `/api/learners` | Create a demo student with `{"role":"student","name":"Demo","language":"en"}`. The response contains the learner ID. |
| POST `/api/learners/{id}/tutor` | Send `{"question":"Why does aliasing happen?"}`. Use the learner ID above. Read `answer`, `sources` and `inference`. |
| GET `/docs` | Interactive FastAPI reference on the combined Python server |

A fresh answer reports `inference.source = generation`. A repeat can return `cache`. A lesson answer or unsupported question reports `pack`. The elapsed time includes retrieval and model work inside the tutor endpoint, excluding the phone's network round trip. The tutor checks for empty, truncated, excessively long, HTML-like and wrong-script replies. Those checks cannot guarantee factual accuracy. If the model is busy, unreachable, rate limited or too slow, the tutor can use the pack. Repeated requests may queue on CPU.

The same connection can support lesson rewrites, lecture summaries, teacher cards and interview skill extraction. Each has separate validation and fallback behaviour. Other features such as knowledge tracing, OCR and sound analysis have their own implementations. FastAPI stores submitted content in the app database. Use synthetic examples until authentication, retention and consent are implemented.

## Other deployment options

To use a separately hosted OpenAI-compatible model, set the server-side variables in the root `.env` for Docker Compose. Supply the provider's API prefix as `LLM_BASE_URL`, the exact model ID as `LLM_MODEL` and a private token as `LLM_API_KEY`. A direct uvicorn run reads these from the process environment. A Docker backend uses its own network namespace, so use a reachable private service address. The cloud launcher supplies its own values and needs no external model account.

[Google model card](https://huggingface.co/google/gemma-4-E4B-it) · [Quantized weights](https://huggingface.co/unsloth/gemma-4-E4B-it-GGUF) · [llama.cpp release](https://github.com/ggml-org/llama.cpp/releases/tag/b13171)
