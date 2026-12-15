# AI advisor and guided practice

Open **Ask advisor** on Overview, Classes or Coach. Choose a goal, pick a time budget and tap **Recommend a next step**. The first card shows one suggestion, evidence and a self-check. Each alternative opens a different activity. Recommendations never publish material or change scores.

After launching the app locally, [open the advisor](http://localhost:3000/?open=advisor). Change roles from the profile menu. Use fictitious names and practice answers.

## Student demo

1. Open **AI viva** on Overview or in a library lesson. Pick Biology → Photosynthesis. Try explaining the process in a sentence. For a test answer, try “Plants use sunlight and water. I think the oxygen comes from carbon dioxide.”
2. Tap **Get feedback**. Read the coaching and follow-up. Expand **View lesson reference** to check the facts. The lesson explains that oxygen comes from splitting water. Model feedback can miss an error.
3. Choose **Answer follow-up** and answer the question in your own words. Compare both answers. **Start over** clears them. Voice input depends on browser support.

The 47 topics include five ECE concepts and all 42 library lessons. The advisor looks at today's missed and uncertain recall answers, upcoming practice and the exam target. The student can also enter a viva from the feedback on a recall question. Viva practice has no effect on the knowledge estimate or course grades.

[Student suggestion](ai-student.png) · [Viva feedback](ai-viva.png)

## Teacher demo

Create a class, prepare a Photosynthesis exit ticket and have a sample student submit it. The [classroom walkthrough](DAILY_RECALL.md) includes example answers. A confident wrong answer gives a useful demonstration.

Open **Classes → Exit tickets → Class results → Plan a 3-minute follow-up**. The app picks the question with the most errors. Ties prioritise confident errors, then correct but uncertain responses. Inspect the most common wrong choice and the official key. The plan provides one minute each for explanation, paired practice and an oral check. Use **Copy plan** after reviewing the text. It copies only the three steps. Nothing is published.

The teacher advisor uses the newest published ticket with responses across the teacher’s own classes. With no responses, the teacher can still plan a check or consult a teaching card. For a specific class or ticket, go to its report directly. Only aggregate counts and teaching material go to the model.

[Teacher plan](ai-teacher.png)

## Interview demo

In **Coach → Answer workshop**, select Python. First try “A list is mutable.” Use the coaching question to revise. For example, explain when you would append to a list and when fixed coordinates would fit a tuple. The app compares English keyword coverage across drafts. The number is a practice aid. A keyword match can miss negation or accept an incomplete answer.

There are eight skill prompts and seven HR questions. The advisor can use a measured job skill gap, the weakest question in the most recent mock panel and time remaining before the interview. Without prior scores, it offers introductory practice. Drafts do not update readiness, job matches or panel history.

[Interview revision](ai-interview.png)

## How decisions work

FastAPI computes the eligible tasks, supporting evidence, destinations and estimated minutes. It filters tasks by the chosen time budget and orders them by goal. Gemma receives a short menu with the role and relevant summaries. It selects a menu entry and suggests a self-check. The server maps the letter to a known screen and displays the app’s evidence directly. Unknown choices and malformed responses trigger built-in guidance. The user decides which page to open.

The model label, generation or cache status and server response time appear under each result. Without a configured model, the server uses built-in choices, lesson material and interview rubrics. Server connectivity is still required. The advisor and class plans can use the existing per-profile cache. Free-text viva and interview drafts bypass that cache. The application stores no draft transcripts in the database. Drafts are held in page state and clear on leaving or changing prompts. Submitting sends text to FastAPI and the configured model when available. A speech provider may process dictation. Check the provider’s retention terms and use sample data with the demo profile switcher.

The JSON contract and language checks cannot verify factual accuracy. Review outputs against the displayed reference. The recommendation is limited to a short list of actions and this system does not assess hiring prospects.

## API and tests

The endpoints are relative to /api/learners/{learner_id}/advisor.

| Request | Behaviour |
|---|---|
| POST at the base path | Select a task for minutes (5, 10 or 20) and goal (priority, practice or check) |
| GET /practice | Fetch student topics or interview prompts and a suggested starting point |
| POST /practice | Review a topic and text, with optional previous answer and followup |
| POST /reteach/{class_id}/{ticket_id} | Generate a follow-up for an owned class ticket with responses |

See [Gemma setup](GEMMA.md). Run the backend tests on a disposable database. The browser checks in tools/browser/advisor.cjs create and remove synthetic profiles. Set REQUIRE_GEMMA=1 for live inference or FALLBACK=1 for a server running without model credentials.
