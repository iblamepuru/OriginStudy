# OriginStudy chat

Use **Chat** in the top bar, or the speech bubble on a narrow phone. You can also [open chat directly](http://localhost:3000/?open=chat) after starting the [Gemma server](GEMMA.md). Open the avatar menu and choose **New profile** to try a different role. Use synthetic data on this demo server.

## Three conversations to try

| Profile | First message | Follow-up | Activity |
|---|---|---|---|
| [Student](chat-student.png) | Explain photosynthesis in simple terms. | Where does the oxygen come from? | Open lesson or AI viva |
| [Teacher](chat-teacher.png) | What should I reteach next? | Give me a paired activity. | Open the class follow-up |
| [Interview](chat-interview.png) | Ask me a Python question. | Lists can be changed but tuples are immutable. How can I improve my answer? | Practise this answer |

For the class example, first prepare a Photosynthesis exit ticket and submit a sample response as a student. See the [classroom walkthrough](DAILY_RECALL.md). The teacher assistant uses the most recent published ticket with responses belonging to that teacher. With no responses it can still help with lesson ideas.

The student assistant uses study recommendations, recall evidence and matching content across 47 topics. Interview chat can use a recent mock panel or a measured skill gap and can open follow-up practice for eight skills and seven HR prompts. The app determines the available actions. The user decides whether to open one. Chat cannot post to a class, change grades or update interview scores.

## Using the conversation

Type up to 800 characters. Press Enter or tap the arrow to send. Shift+Enter starts a new line. Dictation and Listen depend on browser support, permissions and installed voices. The browser's speech service may process audio. Change the profile language in the top bar before chatting.

Expand **View context** to inspect the selected lesson, interview rubric or profile evidence. This shows material supplied to the model. Some replies can also use general knowledge. Check important claims independently. Each response names the source. Built-in guidance uses English lesson material, teacher activities and interview rubrics when generation is unavailable or fails validation. It cannot handle arbitrary questions. FastAPI must remain reachable for either mode.

Choose **Stop waiting** to restore your draft and discard a pending reply. The server may still finish processing that request. Close and reopen Chat to continue on another screen. **New chat → Clear chat** discards the conversation. Refreshing the page or switching profiles also clears it. The interface keeps the latest 20 exchanges in memory. The last three exchanges travel with the next message to FastAPI. It sends shortened excerpts, the current question and selected context to the configured model. The chat endpoint bypasses the response cache and does not write transcripts to the database. The model provider may have separate retention rules. Avoid personal data. The demo profile switcher does not authenticate users.

## Development

POST to `/api/learners/{learner_id}/chat` with a JSON object. For the first turn send `{"message":"Ask me a Python question."}`. For follow-ups pass `history` as up to three objects with string fields `question` and `answer`, plus the previous response's optional `topic`. The server resolves the role and available activities from the profile, independently of the supplied history.

Run `node chat.cjs` from tools/browser after installing the browser test dependencies. Point DEMO_URL to a disposable test instance. Set REQUIRE_GEMMA=1 for model checks or FALLBACK=1 for built-in guidance. The test creates and removes demo profiles.
