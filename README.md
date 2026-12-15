# OriginStudy

**Smart Education · iQOO Builders Cup · Android**

A student predicts that doubling the period of a wave will double its frequency. The frequency actually halves. How can they see where their reasoning went wrong? OriginStudy lets them scan their working, hear the difference between pitch and volume, then try a new example. Their digital twin records the evidence. A teacher can see which prerequisite to revisit before the next class.

**[12-page PDF walkthrough](Judge-Guide.pdf)** · **[Install the signed APK](OriginStudy.apk)** · [Phone setup](#install-the-android-app) · [Demo in 90 seconds](#demo-in-90-seconds) · [Screenshot gallery](docs/GALLERY.md) · [Test results](docs/VERIFICATION.md)

| Student overview | Sound experiment | Class insights | Placement plan |
|:---:|:---:|:---:|:---:|
| [![Ravi's overview](docs/screens/overview.png)](docs/screens/overview.png) | [![Pocket Lab](docs/screens/pocket.png)](docs/screens/pocket.png) | [![Prerequisite group](docs/screens/insights.png)](docs/screens/insights.png) | [![Study time by skill](docs/screens/skills.png)](docs/screens/skills.png) |

OriginStudy is a **native Android app with a bundled React UI**. One install includes all three roles, Focus blocking, OCR, Pocket Lab and the offline revision pack. Connect to the OriginStudy server for the learner twin, classes, tests and AI. The APK does not download its interface from that server. On-device Gemma is a later phase.

[Student](#student-features) · [Teacher](#teacher-features) · [Interview candidate](#interview-candidate-features) · [Architecture and AI](#architecture-and-ai)

**Reviewing without a phone?** Open the [PDF guide](Judge-Guide.pdf) or [browse all 61 screenshots](docs/GALLERY.md). The main screenshots show the UI extracted from the APK in a mobile Chromium test with a simulated Android bridge and a real FastAPI test server. Additional examples come from the web regression tests of the same screens. These captures use fictional profiles and sample data. They do not establish hardware performance.

## Demo in 90 seconds

Once connected, start with **Ravi Kumar**, the preloaded student. The main demo works with built-in guidance, without a provider key.

| Time | What to do | What to observe |
|---|---|---|
| 0–20 s | Tap **Open Pocket Lab** on the overview. Make a prediction and double the amplitude of the 220 Hz example. | The wave grows taller while the spacing between peaks stays the same. Use the generated tone in a noisy venue. |
| 20–35 s | Tap **Try a new example**, answer, then open **My twin**. | Compare observed answers with the estimated recall and confidence. A small practice check can update the estimate without unlocking mastery. |
| 35–55 s | Open **Notes & tests**. Paste the [biology notes](docs/samples/biology.txt), summarise and select **10 marks**. | A single source yields short notes, a memory aid, practice questions and an answer guide. |
| 55–70 s | Tap the avatar → **New profile → Teacher → Start teaching → Teach It → Make card**. | The card explains the shortcut, when it fails and a five-minute class sequence. The teacher approves sharing. |
| 70–90 s | Create an **Interview** profile. In **Coach**, open **HR & technical interview**, choose a round and start. | The candidate can listen, dictate or type. The three-question round provides practice feedback. |

For a longer demo, pair a student and teacher with a class code. Give the student a two-question exit ticket and deliberately answer one question incorrectly with high confidence. Open **Class results** on the teacher profile, then **Daily recall** on the student's profile. The same mistake becomes a teaching prompt and a review opportunity.

## Install the Android app

**Only install [OriginStudy.apk](OriginStudy.apk) at the project root.** It is a release build signed for hackathon evaluation, with package ID `in.originstudy.app`. Android 8 or newer and a current Android System WebView are required. The older Focus companion under frontend/public is kept for existing web users. It is unnecessary for this build.

1. Extract the project ZIP. Start FastAPI on a laptop using [Quick start](#quick-start).
2. Connect the phone using USB debugging, authorize your computer and run the following commands from the extracted project root in another terminal.

```bash
adb devices
adb reverse tcp:3000 tcp:3000
adb install -r OriginStudy.apk
```

3. Open **OriginStudy**. This evaluation build uses `http://localhost:3000` through USB. The Android emulator can use `http://10.0.2.2:3000`. To select an endpoint, tap **Change server** or **More → Server → Test connection → Save & connect**. Hosted servers require HTTPS.
4. If the server is unavailable, try **Revision pack** or **Pocket Lab** offline. A connected first launch opens Ravi's Overview. Use the avatar to switch roles.

| Connection recovery | Tested server address | Profile switcher |
|:---:|:---:|:---:|
| [![Offline tools](docs/screens/offline.png)](docs/screens/offline.png) | [![Server settings](docs/screens/server.png)](docs/screens/server.png) | [![Profiles](docs/screens/profiles.png)](docs/screens/profiles.png) |

### Android permissions

| Permission or access | Reason and timing |
|---|---|
| Internet | Connect to the selected OriginStudy API. This is a normal install permission. |
| Microphone | Requested when measuring sound in Pocket Lab or dictating an answer. Typed input and generated tones remain available. |
| Camera | Requested when taking a photo of a question, notes or an attendance code. Files can also be selected with the system picker. |
| Notifications | On Android 13+, requested when the learner or teacher enables phone reminders. |
| Receive boot completed | Re-register the saved reminder queue after reboot. No exact-alarm permission is requested. |
| Accessibility, optional | Enable manually for Focus blocking. The service checks package IDs for selected apps and returns to Home. It cannot retrieve window contents. Timer-only mode requires no service. |

Calendar export uses Android's share sheet and a compatible calendar handler. Photos and ICS files use scoped file grants. There is no broad storage or calendar-write permission.

## Quick start

The ZIP includes the built UI and the APK. Running the supplied server needs Python 3.12. For a clean source checkout, run `npm ci && npm run build` inside frontend first. No Node installation is needed to run the supplied ZIP's prebuilt server UI.

```bash
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
cd backend
../.venv/bin/python -m uvicorn serve:app --host 0.0.0.0 --port 3000
```

On Windows, use `py -3.12 -m venv .venv` and the Python executable under `.venv\Scripts`. Keep the server running. Use a private test network and fictional data. For USB-only access, binding to 127.0.0.1 is sufficient. Check `http://localhost:3000/health` on the computer. A response with `status` equal to `ok` is enough. The optional model can be disabled.

To build your own debug APK, install JDK 17, Node 20 and Android SDK 35, then run the following from the project root.

```bash
cd android
./gradlew assembleDebug
```

Find the APK at `android/app/build/outputs/apk/debug/app-debug.apk`. Debug builds default to the emulator address. See [Android engineering guide](docs/ANDROID.md) for release signing, troubleshooting and bridge methods.

## Student features

| Scan working | Summary and short notes | Practice paper | Exam planner |
|:---:|:---:|:---:|:---:|
| [![OCR](docs/screens/ocr.png)](docs/screens/ocr.png) | [![Biology notes](docs/screens/notes.png)](docs/screens/notes.png) | [![50-mark test](docs/screens/paper.png)](docs/screens/paper.png) | [![Exam countdown](docs/screens/planner.png)](docs/screens/planner.png) |

| Feature | How it helps |
|---|---|
| [Overview and exam goals](docs/screens/overview.png) | Edit the target and date, check the IST countdown, study minutes, streak and recommended task. Exam Mentor includes a longer activity history. |
| [My twin and timeline](docs/screens/twin.png) | View evidence counts, uncertainty, mastery and predicted recall. The five core ECE concepts use a prerequisite graph. Library topics keep separate practice estimates. |
| [Trace, lessons and adaptive quizzes](docs/screens/lesson.png) | Find the missing prerequisite, read a micro-lesson, explain it back, correct the transcript and take an adaptive assessment. A failed explanation can lead to another explanation style. |
| [What-if simulator](docs/screens/whatif.png) | Compare daily study time, missed sessions, topic order and remaining days before adopting a plan. Forecasts are estimates. |
| [Pocket Lab](docs/screens/pocket.png) | Measure pitch from a short microphone input or use a generated tone. Change amplitude or sample rate and check the effect on pitch and [aliasing](docs/examples/alias.png). A transfer question tests understanding. |
| [Study library](docs/screens/library.png) | Search 42 additional lessons and 84 questions across 19 subjects. Engineering, computing, science, maths, commerce, humanities, language, aptitude and school material include worked examples and course links. |
| [Exam Mentor](docs/screens/mentor.png) | Plan for GATE, JEE, NEET, school, banking, SSC and railway tracks. Recommended resources change with the exam target. Check official dates before relying on a countdown. |
| [Snap & Learn](docs/screens/ocr.png) | Take a photo or use [this printed sample](docs/snap-test.png). English OCR runs locally. Correct the transcription before submitting it for step checking on supported problems. |
| [Notes & tests](docs/screens/notes.png) | Import PDF, DOCX, XLSX, TXT, MD or CSV up to 5 MB, scan a page or paste text. Check extracted content, save a summary, revise short notes and use the memory aid. |
| [Practice papers](docs/screens/paper.png) | Generate 10-, 50- or 100-mark papers from sufficient source material. Practice is self-checked. Class assignments use a separate submission and marking flow. [Mark breakdown](docs/STUDIO.md) |
| [Exam planner](docs/screens/planner.png) | Import the [sample timetable](docs/samples/planner.csv). Review proposed practice slots for school midterms, college internal assessments and finals. Edit dates before saving. Use future dates if the sample has expired. |
| [Daily recall](docs/examples/recall.png) | Try up to three spaced questions, report confidence, inspect a [mistake explanation](docs/examples/feedback.png) and see [the next review dates](docs/examples/summary.png). |
| [Lecture notes](docs/screens/lecture.png) and [flashcards](docs/screens/flashcards.png) | Dictate or paste a lecture and generate revision questions. Flip cards and rate recall to update the spaced review deck. |
| [Tutor](docs/examples/answer.png), [assistant](docs/screens/assistant.png) and [viva](docs/screens/viva.png) | Ask a topic question, inspect its source and answer a quick check. The assistant can launch relevant activities. A two-turn viva compares your explanation with a reference, then asks for a correction. |
| [Advisor](docs/examples/student-advice.png) and study agent | Choose a time budget and goal. Review the recommendation, evidence, alternatives and proposed next action. Inspect the study plan and device-routing simulation under More. |
| [Focus](docs/screens/focus.png) | Choose a stopwatch, countdown, custom duration up to 12 hours or a 15-minute extension. Select [distractions or study apps](docs/screens/picker.png). Pause or finish to release apps. Full minutes save directly to the profile. |
| [Classes](docs/examples/student.png) | Join by code, read posts, check attendance, complete exit tickets or assigned tests, review feedback and request help. The notification inbox records class updates. |
| [Languages](docs/examples/hindi.png) and [revision](docs/screens/revision.png) | Main student screens and short lessons support English, Hindi, Tamil, Telugu, Kannada, Malayalam, Bengali, Marathi and Gujarati. Some tests and library material remain English only. Offline revision covers 47 topics. |

## Teacher features

| Class home | Check understanding | Teaching plan | Approve a grade |
|:---:|:---:|:---:|:---:|
| [![Classes](docs/screens/teacher.png)](docs/screens/teacher.png) | [![Exit-ticket results](docs/examples/report.png)](docs/examples/report.png) | [![Reteach](docs/examples/lesson-plan.png)](docs/examples/lesson-plan.png) | [![Grading](docs/screens/grading.png)](docs/screens/grading.png) |

| Feature | How to demonstrate it |
|---|---|
| [Classroom and posts](docs/screens/teacher.png) | Create a class, share its join code and post notes, assignments or a test. Students join on the same server. |
| [Attendance](docs/screens/attendance.png) and [Pocket Classroom](docs/screens/room.png) | Present a rotating attendance QR code or six-digit fallback. Open a quiz room to view responses by choice. Rooms require the shared server and do not use peer-to-peer Bluetooth. |
| [Insights and targeted assignments](docs/screens/insights.png) | Inspect groups by earliest missing prerequisite, recurring wrong ideas and the mastery matrix. Assign a repair lesson to the affected group. |
| [Check-ins](docs/screens/checkins.png) | Look for inactivity, missed work, falling scores, attendance concerns or help requests. Send a nudge after review. These are prompts for a conversation. |
| [Teach It](docs/screens/teach.png) | Generate an editable card with shortcuts, use conditions, common mistakes, analogies, keywords, a five-minute class plan and three checks. Approve before sharing. |
| [Exit tickets](docs/examples/report.png) | Send a two-question check with confidence ratings. Review wrong choices and confident mistakes, print the worksheet or open a [three-minute reteaching plan](docs/examples/lesson-plan.png). |
| [Notes and assigned tests](docs/examples/graded.png) | Import notes for a teaching shortcut, review the generated paper and answer key, select a class and due date and assign. Mark each submitted answer and return feedback. |
| [Rubric grading](docs/screens/grading.png) | Scan or type an answer, inspect key points, adjust suggested marks and approve the final grade. Agreement history tracks how often suggestions match the teacher. |
| [Class dashboard and item analysis](docs/TEACHER_AND_INTERVIEW.md) | See study activity, assignments and attendance. For class tests, inspect difficulty, distractors, discrimination and KR-20 where the class size permits. Placement staff can review candidate skill gaps. |
| [Guardian report](docs/screens/guardian.png) | Review 30 days of progress, a next step and a home activity. Print or save a PDF. WhatsApp sending is simulated, even with consent. |
| [Planner](docs/screens/planner.png), [advisor](docs/examples/teacher-advice.png) and [chat](docs/examples/teacher-0.png) | Import teaching dates, schedule tasks and turn on reminders. Ask what to reteach or how to run a paired activity. |

## Interview candidate features

| Skill allocation | Technical round | Mock panel results | Practice history |
|:---:|:---:|:---:|:---:|
| [![Skill priorities](docs/screens/skills.png)](docs/screens/skills.png) | [![Interview](docs/screens/technical.png)](docs/screens/technical.png) | [![Feedback](docs/examples/panel.png)](docs/examples/panel.png) | [![Readiness](docs/screens/readiness.png)](docs/screens/readiness.png) |

| Feature | How it helps |
|---|---|
| [Coach and countdown](docs/screens/interview.png) | Set a target role, date and daily time. Import a job description to match available skill quizzes. Use phone reminders, calendar export and Focus mode during placement prep. |
| [Skill ratings](docs/screens/skills.png) and [daily plan](docs/examples/lesson.png) | Rate each skill from 1 to 5. Time is weighted by six minus the rating. Two skills rated 1 and 5 split 60 minutes into 50 and 10. Review beginner lessons, worked examples, free resources and optional paid searches. |
| [HR](docs/examples/HR.png) and [technical interviews](docs/screens/technical.png) | Take a three-question round with typed or dictated answers. A configured model can adapt the next question. Feedback from this room is separate from readiness scoring. |
| [Mock panel](docs/examples/panel.png) and skill practice | Rehearse timed questions, compare rubric coverage and repeat the weakest point. Mock and HR reviews can show pace, filler words, hedges and personal ownership. |
| [Résumé versus job](docs/screens/resume.png) | Distinguish demonstrated skills, listed skills and missing skills. Improve weak lines with specific actions and measurable outcomes. |
| [STAR stories](docs/screens/stories.png) and [HR practice](docs/screens/hr.png) | Save Situation, Task, Action and Result examples. Check competency coverage and rehearse seven common HR questions with suggested structures and pitfalls. |
| [Readiness](docs/screens/readiness.png) | Inspect the 0–100 practice score, history and recommended skill. Skills contribute 70%, story coverage 15% and HR answers 15%. This score describes practice performance only. |
| [Advisor](docs/examples/interview-advice.png), [chat](docs/examples/interview-0.png) and [answer workshop](docs/examples/revision.png) | Turn a time budget into a drill, ask a follow-up and compare a revised answer with the first attempt. Join a placement cell by class code when available. |

## Architecture and AI

| Layer | Responsibility |
|---|---|
| Android shell | Kotlin activity, WebViewAssetLoader, native speech input and output, scoped file and camera capture, notifications, inexact alarms, sharing, printing, navigation and Focus. |
| Bundled UI | React 18, TypeScript and Vite. The interface, fonts, English OCR and revision pack ship in the APK. The same source still builds the browser version. |
| FastAPI | Learner profiles, evidence, prerequisite graph, Bayesian knowledge estimates, forgetting model, class and interview APIs. SQLite by default or PostgreSQL via DATABASE_URL. |
| Optional server AI | [Gemma 4](docs/GEMMA.md) or [Hugging Face configuration](docs/HUGGINGFACE.md) for tutoring, AI suggestions, summaries, chat and interview drills. Provider access, model availability and charges vary. |

The demo uses built-in retrieval, rubric checks and rules when no model is configured. A model can generate explanations and suggestions. It cannot approve student grades. Keep provider tokens on the server. Only point the app at a trusted endpoint. See [architecture](docs/DIGITAL_TWIN_ARCHITECTURE.md), [Android bridge and signing](docs/ANDROID.md), [notes and scheduling](docs/STUDIO.md), [daily review](docs/DAILY_RECALL.md), [advisor](docs/AI_ADVISOR.md) and [assistant](docs/CHAT.md).

## Evidence and limitations

- [Build output and acceptance checklist](docs/VERIFICATION.md) distinguish automated checks from real-device checks. Android hardware performance, iQOO thermals and measurable learning outcomes remain unverified.
- This prototype uses local profile shortcuts without production authentication. Only use fictional information. Add authentication, class authorization, consent and retention controls before handling real student records.
- Camera OCR and the Pocket Lab waveform run locally. Text you submit, document uploads, saved answers and schedules use the server. Configured providers can process prompts. Android dictation may use a cloud speech service.
- Focus is a voluntary redirect for selected launchable apps. It does not block websites inside a permitted browser, prevent uninstall or guarantee enforcement on every Android build. Reminders are inexact and may be delayed by battery management.
- Historical evaluation notes and older feature guides describe earlier builds. Use [Android setup](docs/ANDROID.md) and [current test results](docs/VERIFICATION.md) for this ZIP.

[MIT licence](LICENSE) · [Third-party components](LICENSES.md) · [iQOO Builders Cup](https://iqoobuilderscup.reskilll.com/)
