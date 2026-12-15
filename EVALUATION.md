# Final submission check

A fresh clone was set up from a clean Git checkout, so ignored files such as `frontend/dist` and `node_modules` were absent, and the README quick start was followed as written. It passed with:

- 121 backend tests passing in a clean virtual environment (`backend/requirements-dev.txt`), with one Starlette deprecation warning.
- A clean TypeScript build, and `npm ci` reporting no vulnerabilities.
- All 8 Chromium suites in `tools/browser` (`npm test`) passing against both SQLite and **PostgreSQL 16**.
- The Android focus-policy JVM tests passing.
- `docker compose config` validating. The images were not built because no Docker daemon was available.

Fixes in this release:

- `serve.py` now exits with build instructions when `frontend/dist` is missing, instead of a stack trace.
- `requirements-dev.txt` adds the test dependencies.
- `npm test` now runs all 8 browser suites, and they share one default port.
- The OCR browser step waits longer on a cold first load.
- Six unused imports were removed.

Physical iQOO performance, real microphone and speech input, and authenticated cloud model quality were not measured.

# Hugging Face routing and streaming chat

The production build and 120 SQLite backend tests passed with one Starlette deprecation warning. Synthetic transport responses verified Hugging Face request formatting, fastest routing, Qwen reasoning settings, token isolation, per-role streaming, invalid and interrupted stream fallback, and catalogue handling. Live public catalogue checks showed Qwen/Qwen4-35B-A3B and google/gemma-4-31B-it with live providers. No authenticated Hugging Face generation, quality or latency measurement was available.

The actual streaming test used a private google/gemma-4-E4B-it CPU server. Chromium checked two turns each for student, teacher and interview profiles, including opening activities, cancellation, clearing the chat and changing profiles. Time to first visible text ranged from 0.6 to 18.8 seconds, with total times from 8.8 to 21.3 seconds. The slowest start occurred while another request was using the single model slot. Timing varies with load. See the [hosted guide](docs/HUGGINGFACE.md) to test your own provider.

# Notes, exam planning and placements

The production frontend built and 111 backend tests passed on isolated SQLite, with one Starlette deprecation warning. The new tests exercise import formats, mark totals, class boundaries, keys concealed until grading, date parsing, alerts, weighted minutes, role checks, skills and model contracts. Browser walkthroughs ran against an isolated server using built-in guidance. The studio test covers notes, a 100-mark practice paper, planner, calendar export, a 10-mark class assignment through returned grade, placement ratings and both interview modes. It checks page width at 320, 390, 768 and 1280 CSS pixels. Chat, advisor, classroom, library, OCR and earlier user flows passed.

Separate live Gemma 4 E4B API runs used sample notes, student and teacher timetables, a Data Analyst role and two complete three-question rounds. The first timetable prompt fell back. The revised prompt generated practice and preparation decisions for the sample schedules. A first skill lesson focused on interview advice. Supplying the skill reference produced a beginner SQL explanation and a short Python review on retest. The eight direct learning URLs responded successfully during this check. Pricing, full content, model correctness and real learning outcomes are unverified.

Physical iQOO performance, HackTracker, actual device notifications, microphone, calendar application import and PostgreSQL have not been tested for this release. See [the studio walkthrough](docs/STUDIO.md) for scope and setup.

# Chat assistant

The production frontend built successfully and 105 backend tests passed using an isolated SQLite database. The chat tests cover topic changes, context, profile roles, aggregate teacher evidence, no model cache, input limits and unusable responses. A live Chromium run using Gemma 4 E4B produced six replies across three roles in 9.7 to 21.4 seconds per reply on this workspace. It checked reopening and clearing conversations, context, activity links, and horizontal overflow from 320 to 1440 CSS pixels. See [chat guide](docs/CHAT.md). Inputs were synthetic and typed. Verification excludes physical phone, real speech, all language combinations, HackTracker and production authentication.

# Role-based AI advisor

The production build and 101 backend tests on isolated SQLite passed. Tests cover role checks, new profiles, time limits, invalid model choices and markup, class ownership, no cache for drafts, and unchanged interview readiness. The expanded mobile Chromium walkthrough in tools/browser/advisor.cjs tested all three roles with Gemma 4 E4B, both viva turns, the classroom plan and revision of a Python interview draft. The synthetic example’s keyword coverage rose from 35 to 100. That checks the rubric calculation only. On one run the interview revision used built-in guidance, and on one viva the model praised a correct detail without flagging a wrong one. Review the reference before relying on generated advice. Tests used typed answers. Physical microphone, phone thermals, HackTracker, classroom outcomes and PostgreSQL remain untested for this release.

# Daily recall release

The production build passed and 97 backend tests passed with an isolated SQLite database. The new tests check target selection, access roles, repeated submissions, successful spacing up to 14 days, question rotation, the classroom handoff, coach validation and separation from first-attempt scores.

The expanded tools/browser/roles.cjs walkthrough used a synthetic teacher, student and interview profile. It checked a confident biology mistake, the follow-up question, model explanation, reload after question one, all three answers, local calendar download, library estimate and interview comparison. The question view had no horizontal overflow at widths of 320, 360, 390, 768 and 1440 CSS pixels. An independent iCalendar parser read both expected dates from a sample export. Physical phone, importing into a specific calendar app, PostgreSQL and real classroom learning outcomes were not tested for this release.

# Exit tickets and mock panels

93 backend tests passed on isolated SQLite, with one Starlette deprecation warning. The production build passed. Chromium at 390 × 844 tested a synthetic teacher and student, printed a photosynthesis worksheet with the key expanded on screen, submitted a mixed-confidence response and verified the resulting breakdown. The one-page PDF contained the two questions and no answer key. The interview test completed two Python panels, compared attempts and checked history. The private server generated a drill using google/gemma-4-E4B-it.

Run `node roles.cjs` from tools/browser after installing dependencies against a disposable server. DEMO_URL defaults to http://127.0.0.1:3000/. Set REQUIRE_GEMMA=1 to require a generated drill. These tests used typed input and synthetic profiles. Physical phone, microphone and HackTracker behaviour remain unverified for this release.

# Multi-subject extension

The merged project passed 91 backend tests on an isolated SQLite database, including the supplied teacher and interview extension tests. Each of the 42 library prompts matched its intended topic. Tests cover first-attempt persistence, separate ECE results, per-profile isolation, links between quizzes and lecture notes, and multilingual keyword retrieval. PostgreSQL and native phone performance were not retested for this update.

The production TypeScript build and mobile Chromium walkthrough passed. The walkthrough opened a biology lesson, answered a question, viewed progress, obtained a live Gemma response in English, changed the target to NEET UG and checked all 47 entries in offline revision. The library was checked for horizontal overflow at six widths from 320 to 1440 CSS pixels. Third-party resource links can change.

From tools/browser, after installing the test dependencies described below, run `node library.cjs` against a disposable local server. Set REQUIRE_GEMMA=1 to require a generated response. The browser test creates a demo learner. The example NEET target is synthetic.

# Verification record

The original prototype checks below ran on 13 December 2026, using synthetic learners. They establish implementation behaviour. Learning efficacy and phone performance have yet to be measured.

| Check | Result |
|---|---|
| FastAPI, SQLite | 63 tests passed |
| FastAPI, PostgreSQL 16 | The same 63 passed with an isolated test database |
| TypeScript and production build | Passed, including preparation of local OCR and offline assets |
| Headless Chromium against both servers | OCR identified step three, exam time survived reload, and the focus timer, tutor, lecture quiz, Hindi lesson, what-if screen, teacher approval, interview and school planner flows passed |
| Pocket Lab | A 330 Hz synthetic sine fed into a virtual microphone registered 330 Hz. Both experiments, saved history, prerequisite routing, and microphone denial passed |
| Offline | Dropping all connections to a local test proxy left revision questions and an unscored experiment usable after initial service-worker installation |
| Dashboard width | No document overflow detected at 320, 360, 390, 768, 853, 1024 or 1440 CSS pixels across nine language selections |

Both database runs emitted a Starlette test-client deprecation warning. Docker verification used a workspace CA during dependency installation, local test ports, and the latest built frontend and Python source mounted read-only into the stack. The preview runs FastAPI with SQLite. The browser tests use Chromium on Linux. They do not validate real microphone accuracy, native Android, iQOO thermals, HackTracker, the new Gemma launcher or every speech and language combination.

## Cloud Gemma follow-up

The updated backend passed 68 tests on SQLite. The additional tests cover model discovery, separate learner caches, cache cleanup and fallback for invalid output. The PostgreSQL run above covers the earlier 63-test build.

On the private cloud host, the verified Q3_K_M weights ran through llama.cpp and FastAPI. The [live tutor check](tools/check_gemma.py) produced a fresh answer in 7.2 seconds and a cached response in 1 millisecond. Mobile Chromium generated separate English and Hindi answers in about 5.7 and 6.1 seconds. These are individual observations on a two-thread CPU setup. They exclude phone networking. A direct chat request without the internal key returned HTTP 401.

[Live response screenshot](docs/gemma-tutor.png) · [Setup and API reference](docs/GEMMA.md)

## Reproduce

**Use a disposable database.** Tests recreate their tables. From backend with the virtual environment active, unset any existing DATABASE_URL, install `python -m pip install -r requirements-dev.txt` and run `python -m pytest -q`. For PostgreSQL, set DATABASE_URL to a separate empty test database with the psycopg driver.

Start the production build on localhost port 3000 as described in the README. The following creates dummy profiles and prints temporary screenshot paths.

```sh
cd tools/browser
npm ci
npx playwright install chromium
npm test
```

Set CHROMIUM to an existing Chromium executable to skip the browser download. Set DEMO_URL to a disposable local HTTP instance with an explicit port and trailing slash, such as `http://127.0.0.1:8080/`, to test Docker. The lab test uses a local TCP proxy to interrupt all server connections. Its WAV fixture contains a generated sine wave.
