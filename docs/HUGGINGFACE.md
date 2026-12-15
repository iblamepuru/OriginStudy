# Run OriginStudy with Hugging Face

The hosted launcher defaults to [Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B). Its mixture of experts activates about 3 billion of the main model's 35 billion parameters per token. For a larger Gemma option, choose [Gemma 4 31B](https://huggingface.co/google/gemma-4-31B-it). Neither requires a GPU on the phone or a local model download. The previous [private Gemma 4 E4B launcher](GEMMA.md) remains available.

## Start the built app

Use Python 3.12 from the extracted project directory. The ZIP contains the compiled frontend. The cloud provider requires an [Inference Providers token](https://huggingface.co/settings/tokens/new?ownUserPermissions=inference.serverless.write&tokenType=fineGrained) and available [inference credits](https://huggingface.co/docs/inference-providers/pricing). Create a fine-grained token with the permission to make calls to Inference Providers. Keep it on the backend. Avoid entering it into the app, sharing it in chat or committing it to the project.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
.venv/bin/python tools/huggingface.py
```

Enter the token at the hidden prompt. The launcher binds to localhost on port 3000. If another instance is running, use `--port 3001`. Open [chat](http://127.0.0.1:3000/?open=chat) and ask a question. The model name and generation time appear with the answer. Switch profiles via the avatar. For a phone connected by USB, run `adb reverse tcp:3000 tcp:3000` and open the same URL on the phone.

To use **Gemma 4 31B**, stop the launcher and start it again with `.venv/bin/python tools/huggingface.py --model gemma`. For a noninteractive backend use a protected environment variable called `HF_TOKEN`. Never pass a token as a command line argument. The launcher does not persist the prompted token.

## Verify the service

- Run `.venv/bin/python tools/huggingface.py --catalogue` to check the public model listing without a token. Add `--model gemma` to check Gemma.
- Run `.venv/bin/python tools/huggingface.py --probe` for a real, potentially billable one-question streaming test. It measures time to first content and completion. This test uses a fixed sample question and no user profile data.
- The app's `/api/ai/status` reports catalogue availability. A ready listing does not confirm account credits, permission or successful generation. A real reply with the model name verifies inference.
- Chat accepts the original JSON API. Requests with `Accept: application/x-ndjson` get progressive plain-text deltas and a final result when streaming is enabled. The frontend accepts either format. Only the final response enters history. It discards an incomplete draft and uses built-in guidance if the model stream fails validation. Failed requests are never automatically sent to a second model.
- Streaming applies to chat across all three roles. Summaries, tests, skill lessons, interview feedback and planner decisions use the same configured model but wait for complete responses so the server can validate the structure. The app still calculates scores, dates, time allocation and access permissions.

## Docker or custom FastAPI deployment

For Docker Compose copy `.env.example` to `.env`, replace the database password and configure your backend secret. For a direct FastAPI deployment supply these settings through the host's environment.

| Setting | Value |
|---|---|
| LLM_BASE_URL | https://router.huggingface.co/v1 |
| LLM_MODEL | Qwen/Qwen4-35B-A3B or google/gemma-4-31B-it |
| HF_TOKEN | Backend secret with Inference Providers permission |
| LLM_TIMEOUT | 20 seconds by default |
| LLM_STREAM | 1 on Hugging Face by default. Use 0 for buffered chat on a direct deployment. |

The FastAPI client adds the [fastest routing policy](https://huggingface.co/docs/inference-providers/index) to either supported hosted model. This prefers high throughput. Time to first words also depends on queueing, network and prompt length. Qwen uses the router's `reasoning_effort=none` option to reduce overhead for short requests. Compare latency on your actual network. The [example screenshot](streaming.png) uses private Gemma E4B. Its timing is specific to that run.

The model provider receives submitted prompts and relevant context, which can include note excerpts, exam metadata, interview answers and conversation history. The selected inference provider can vary with routing. Use sample material and check the providers' terms. Restrict access to the demo backend before allowing remote clients. Profiles do not authenticate users. Provider calls may cost money even when the app discards an invalid answer or the user stops waiting.
