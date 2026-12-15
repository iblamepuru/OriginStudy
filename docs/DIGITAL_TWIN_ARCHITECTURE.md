# OriginStudy digital twin architecture

## Delivered prototype

This build is a React PWA backed by FastAPI and SQLite or PostgreSQL. OriginTwin replays learning evidence to estimate knowledge and retention, find prerequisite gaps and compare study plans. Pocket Lab estimates the pitch of a steady note in the browser. It sends only two choices and the experiment and input type to the learner API. The server checks the answers, records a version and schedules a review. Standalone practice runs without a learner record.

EdgeSense simulates CPU, GPU and NPU routing. References to Kotlin, Room, native scheduling and phone-only model execution describe the proposed Android port. The web demo stores learner records on its server. For test coverage see [verification](../EVALUATION.md).

![Current dashboard](dashboard.png)

## 1. Two digital twins

OriginStudy keeps two twins. They answer different questions and must not be confused.

| | OriginTwin (learner twin) | EdgeSense (device twin) |
|---|---|---|
| Represents | The student's evolving learning state | The phone's runtime state |
| Inputs | Answers, explain-backs, quizzes, lessons used, simulations used | Battery, thermal status, free memory, network, NPU check |
| Simulates | Learning strategies and study plans ("what if…") | Where each AI task should run (NPU, GPU, CPU, cloud, queued) |
| Output | What to learn next, and how | How the phone should run the work |
| Main user | Student and teacher | The app itself (and the developer) |
| In this repository | Real code: `learner_twin.py` and four algorithm modules | Simulated readings, real routing rules: `edgesense.py` |
| Planned Android port | Same rules in Kotlin, stored in Room | Reads Android APIs, logs the backend each call actually used |

```mermaid
flowchart LR
    subgraph Physical
        S[Student]
        P[iQOO smartphone]
    end
    subgraph Digital
        LT[OriginTwin<br/>learner twin]
        DT[EdgeSense<br/>device twin]
    end
    S -- learning events --> LT
    S -- assessment results --> LT
    P -- battery, memory, thermal, network --> DT
    LT --> A[EduPath agent<br/>what to teach]
    A --> R[Hardware-aware router]
    DT --> R
    R -- how to run it --> E[Local AI engine<br/>Gemma on NPU / GPU / CPU]
    E -- runtime telemetry --> DT
    E -- personalized lesson, feedback --> S
```

How the parts fit:

| Component | Question it answers |
|---|---|
| OriginTwin | What does this student know, and what should they learn next? |
| Origin Trace | Why is the student struggling (which prerequisite is missing)? |
| EduPath agent | Which intervention should run now, within what limits? |
| EdgeSense | Where should each AI task run on this phone right now? |
| LangBridge | How should the student learn and communicate (language, voice)? |
| OriginPacks | Which reviewed educational content should the AI use? |

## 2. OriginTwin pipeline

```mermaid
flowchart TD
    subgraph Activity
        D[Diagnostic and adaptive tests]
        V[Voice explain-back]
        L[Lessons and simulations]
    end
    D & V & L --> EP[Learning Event Processor<br/>record_event]
    EP --> DB[(twin_events<br/>Room on the phone)]
    DB --> K[Knowledge state<br/>BKT P known]
    DB --> M[Misconception history]
    DB --> RT[Retention estimator]
    DB --> IH[Intervention history]
    K & M & RT & IH --> TW[OriginTwin<br/>build + versioned snapshot]
    TW --> SIM[What-if simulator]
    TW --> EV[Intervention evaluator]
    EV --> AG[EduPath agent]
    AG --> TR[Origin Trace]
    AG --> PR[Prediction stored]
    PR -. compared with next assessment .-> TW
    TW --> UI[Twin dashboard, timeline, what-if]
```

The twin is rebuilt by replaying events, so every number on the dashboard can be traced back to what the student actually did. A new version is stored only when the state changes.

### Files

| File | Responsibility |
|---|---|
| `backend/app/learner_twin.py` | Event processor, twin build, versioned snapshots, predictions, timeline |
| `backend/app/knowledge_tracing.py` | Bayesian Knowledge Tracing: P(known) and confidence labels |
| `backend/app/retention.py` | Forgetting-curve retention estimate and next revision time |
| `backend/app/learning_simulator.py` | Topological planning and the what-if scenarios |
| `backend/app/intervention_evaluator.py` | Strategy comparison, observed method effectiveness |
| `backend/app/models.py` | `twin_events`, `twin_snapshots`, `twin_predictions` tables |
| `frontend/src/LearnerTwin.tsx` | Twin dashboard and strategy comparison |
| `frontend/src/TwinTimeline.tsx` | Predictions vs observed results, versions, events |
| `frontend/src/WhatIfSimulator.tsx` | Five what-if scenarios |
| `backend/tests/test_origintwin.py` | Tests for the twin's algorithms and API (56 backend tests in total) |

### Every feature feeds the twin

OriginTwin is not only fed by the learning loop. Each of these writes learning events that the twin replays:

| Feature | Event written | Effect on the twin |
|---|---|---|
| Diagnostic, adaptive quiz | `answer` per question | Knowledge tracing evidence, retention, misconception tags |
| Explain It Back | `explain` with score and misconceptions | Evidence (clear passes and fails only), misconception history, prediction check |
| Lessons and the simulation | `lesson`, `simulation` with the mastery at the start | Measures which teaching method helps this learner |
| Flashcards (SM-2) | `answer`, source `flashcard` | Spaced recall evidence for retention |
| Pocket Lab | Two answers per first completed experiment each IST day | Records an intermediate estimate and a follow-up review |
| Snap & Learn | `answer`, source `snap` | Evidence from worked problems |
| Class tests and Pocket Classroom | `answer`, sources `test` and `pocket` | Evidence from the classroom |

Study minutes from the same activities drive the Exam Mentor streak and heatmap and the teacher's class dashboard.

## 3. What OriginTwin tracks

| Signal | Source | Kind |
|---|---|---|
| Concept mastery (validated) | Diagnostic, explain-back, adaptive quiz (`engine.py` rules) | Observed |
| P(known) per concept | Bayesian Knowledge Tracing over answers and clear explain-backs | Estimate + confidence |
| Retention and next revision | Forgetting curve over successful and failed recalls | Estimate |
| Misconceptions | Explain-back misconception matches, wrong-answer tags | Observed |
| Prerequisite gaps | Origin Trace over the knowledge graph | Observed (from mastery) |
| Teaching-method effectiveness | Score change after a lesson style or simulation | Observed, with count |
| Learning speed | Assessments needed per mastered concept | Observed |
| Study consistency | Active days in the last 14 | Observed |
| Syllabus coverage | Mastered concepts / total | Observed |
| Estimated recall | Mean of P(known) × retention across concepts | Estimate + confidence |
| Preferred language, exam date, daily study time | Student settings | Stated |

**Excluded by design.** OriginTwin never estimates intelligence or ability rank, personality, mood or emotional state, or a predicted exam rank or mark. The list is returned by the API (`excluded_by_design`) and shown on the dashboard.

## 4. Algorithms

All run on the phone CPU in milliseconds; none needs the NPU.

| Algorithm | Purpose | Module |
|---|---|---|
| Depth-first search (post-order) | Origin Trace: walk prerequisites to the first gap | `engine.py` |
| Topological sort (Kahn) | Correct learning order for plans; cycle detection | `learning_simulator.py` |
| Bayesian Knowledge Tracing | P(known) per concept | `knowledge_tracing.py` |
| Forgetting curve with spaced stability | Retention and revision timing | `retention.py` |
| Rule-based planning | Schedules and what-if comparisons | `learning_simulator.py` |
| Prior + evidence blending | Expected gain of each strategy | `intervention_evaluator.py` |

### Bayesian Knowledge Tracing

Parameters (defaults in `BKTParams`): P(L0) = 0.30, P(T) = 0.15, P(G) = 0.25 (four options), P(S) = 0.10.

After a right answer: `P(L|right) = P(L)(1−S) / (P(L)(1−S) + (1−P(L))G)`
After a wrong answer: `P(L|wrong) = P(L)S / (P(L)S + (1−P(L))(1−G))`
Then the learning transition: `P(L_next) = P(L|obs) + (1 − P(L|obs)) T`

Evidence: every answered question (diagnostic and quiz). An explain-back counts as right at 80 or more and as wrong below 50; the middle band is not counted.

Confidence labels by number of observations: 0 no evidence, 1–2 insufficient evidence, 3–5 low, 6–9 medium, 10+ high.

P(known) is kept **separate** from validated mastery. Mastery (score ≥ 80, a hard question right, every key point explained) decides unlocking. P(known) only feeds predictions.

### Retention

`R(t) = exp(−t / S)`, where t is the number of days since the last successful recall and S is stability in days. S starts at 1 day, grows ×2.5 after each success at least 12 hours after the previous one (so cramming does not count), halves after a failed recall, and is capped at 180 days. A revision is due when R falls to 0.80, i.e. after `S · ln(1/0.8)` days. Revision is only scheduled for mastered concepts.

### What-if simulator

Study time per unmastered concept = `10 + 40 × (0.95 − P(known))` minutes, rounded to 5. 20% of each day is kept for revision. Concepts are planned in topological order.

| Student question | Scenario | Output |
|---|---|---|
| What if I study 30 minutes every day? | `daily_minutes` | Finish date and day-by-day schedule, compared with the current plan |
| What if I skip Signals fundamentals? | `skip` | Concepts that can no longer unlock, minutes saved |
| What if I have only 10 days? | `days_left` | Priority plan that fits (prerequisites first), what is left out, minutes/day needed for everything |
| What if I miss two sessions? | `missed_sessions` | New finish date and the catch-up minutes/day that keeps the original one |
| Which topic should I study first? | `order` | Ranked list with the reason for each position |
| Which teaching method works best for me? | dashboard, "What works for you" | Observed mean gain per method, with counts |

Every result has `"kind": "prediction"` and lists its assumptions. The app labels it "Predictions, not results".

### Intervention evaluator

Strategies: direct explanation (10 min), prerequisite learning (20), interactive simulation (15, only if the concept has one), voice explain-back (15), combined (30, or 40 with a prerequisite gap).

`expected gain = (K × prior + Σ observed gains) / (K + n)`, with K = 3.

The prior is a rule that depends on whether Origin Trace found a missing prerequisite. Observed gains are this learner's own score changes after that kind of activity. With no history the row says "rule-based estimate"; with history it says "personalized from n observations".

If there is a prerequisite gap, only plans that rebuild it can be recommended. Otherwise the recommendation is the highest expected gain per 10 minutes.

### Predictions are checked

When the student picks a strategy, the twin stores `baseline → predicted`. The next explain-back or quiz on that concept fills in the observed mastery and the error (observed − predicted). The timeline shows all three side by side. From then on the twin uses the observed result.

The EduPath agent uses the twin in two places. When changing the teaching method it picks the method with the best observed gain, if there are at least two observations, and otherwise rotates. Its Origin Trace plan includes the evaluator's recommended strategy. Both still go through the supervisor: at most 5 actions per trigger, and plan changes wait for approval.

## 5. Example: GATE ECE, Signals and Sampling

The demo profile is illustrative (sine waves 95, frequency and amplitude 85, signals fundamentals 40, sampling 30, Nyquist 20), with a four-answer illustrative history per concept tagged `source = "demo"`.

1. **Create the twin.** Version 1 is stored, with P(known) from BKT and confidence "low" (4 observations each).
2. **Find the gap.** The focus is Nyquist. Origin Trace gives Signals fundamentals → Sampling → Nyquist, so the weakest prerequisite is Signals fundamentals.
3. **Compare strategies.** For Signals fundamentals: direct explanation 40 → 60, voice explain-back 40 → 58, combined 40 → 72, all rule-based.
4. **Choose and act.** The student picks one; the prediction is saved and a plan item is added.
5. **Compare with reality.** The student's explain-back scores 100. The timeline shows predicted 60, observed 100, error +40, and version 2 records the change. Sampling and Nyquist keep their own scores: they are not raised without their own assessments.

## 6. Hardware use

| Hardware | OriginStudy use |
|---|---|
| CPU | Twin updates, knowledge tracing, graph algorithms, what-if planning, agent rules |
| NPU | Supported neural models through EdgeSense (Gemma, embeddings), when verified on the device |
| GPU | Local model fallback, waveform simulation and graph drawing |
| Microphone | Consented voice explain-back |
| Camera | Snap-and-learn, handwritten work |
| Storage | Twin events and snapshots, OriginPacks, model files |
| Network | Optional sync and cloud help; the twin works fully offline |

The learner twin does not need the NPU. EdgeSense manages neural inference; the CPU maintains the learner state.

## 7. API

All routes are under `/api/learners/{id}`.

| Method | Path | Purpose |
|---|---|---|
| GET, POST | `/lab` | Recent results and first completed experiment of the day |
| GET | `/twin` | Current twin: summary, per-concept state, methods, version |
| GET | `/twin/timeline` | Events, versions with changes, predictions vs observed |
| GET | `/twin/interventions/{concept}` | Strategy comparison |
| POST | `/twin/interventions/{concept}` | Choose a strategy; stores a prediction and a plan item |
| POST | `/twin/simulate` | What-if scenario: `daily_minutes`, `skip`, `days_left`, `missed_sessions`, `order` |
| PUT | `/twin/settings` | Planned study minutes per day |
| POST | `/twin/activity` | Record use of a simulation |

## 8. Proposed Android implementation

| Twin piece | Android implementation |
|---|---|
| Events, snapshots, predictions | Room tables with the same columns |
| Twin build, BKT, retention, simulator, evaluator | Kotlin ports of the pure functions here, on `Dispatchers.Default` |
| Revision reminders | WorkManager job at the next-review time, respecting quiet hours |
| Sync | Optional upload of events when online; the phone stays the source of truth |
| Privacy | Events stay on the phone unless the student opts in to sync or teacher sharing |

## 9. Limits

- BKT parameters are defaults, not fitted to data. With enough real responses they can be fitted per concept (for example with pyBKT).
- The retention model is a simple heuristic; delayed revision tests are what correct it.
- Strategy priors are hand-set rules. They are labelled as such until personal evidence replaces them.
- Deep Knowledge Tracing needs a large training set and evaluation, so it is left for a later version.

## 10. References

Knowledge tracing and learner models

- Corbett, A. T., & Anderson, J. R. (1994). Knowledge tracing: Modeling the acquisition of procedural knowledge. *User Modeling and User-Adapted Interaction*, 4, 253–278.
- Badrinath, A., Wang, F., & Pardos, Z. A. (2021). pyBKT: An accessible Python library of Bayesian Knowledge Tracing models. *Proceedings of the 14th International Conference on Educational Data Mining*, 468–474. https://arxiv.org/abs/2105.00385
- Bulut, O., Shin, J., Yildirim-Erbasli, S. N., Gorgun, G., & Pardos, Z. A. (2023). An introduction to Bayesian Knowledge Tracing with pyBKT. *Psych*, 5(3), 770–786. https://doi.org/10.3390/psych5030050
- Piech, C., Bassen, J., Huang, J., Ganguli, S., Sahami, M., Guibas, L., & Sohl-Dickstein, J. (2015). Deep Knowledge Tracing. *Advances in Neural Information Processing Systems 28*.
- Zhou, X., Zhang, Z., Xie, X., & Zhang, J. (2025). Deep learning based knowledge tracing in intelligent tutoring systems. *Scientific Reports*, 15, 21395. https://doi.org/10.1038/s41598-025-07422-7
- Böck, F., Ochs, M., Henrich, A., Landes, D., Leidner, J. L., & Sedelmaier, Y. (2025). Learner models: design, components, structure, and modelling. A systematic literature review. *User Modeling and User-Adapted Interaction*, 35, 15. https://doi.org/10.1007/s11257-025-09434-4

Digital twins

- Aboulsafa, E. I., El Khayat, G. A., & Elmorsy, S. A. (2023). An educational human digital twin proposed model for personalized e-learning. *2023 IEEE Afro-Mediterranean Conference on Artificial Intelligence (AMCAI)*, 1–8. https://doi.org/10.1109/AMCAI59331.2023.10431503
- Voas, J., Mell, P., & Piroumian, V. (2021). *Considerations for Digital Twin Technology and Emerging Standards* (NISTIR 8356). National Institute of Standards and Technology.

Memory and revision

- Ebbinghaus, H. (1885). *Über das Gedächtnis* (Memory: A Contribution to Experimental Psychology).
- Wozniak, P. A. (1990). SuperMemo SM-2 algorithm.
