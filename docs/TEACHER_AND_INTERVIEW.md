# Teacher and interview extensions

This document describes the features added for the teacher and interview profiles. Each feature fills a gap that is common in classroom and interview-practice apps. The table names the gap each one addresses.

All analysis is rule-based and runs on the server CPU, so a model is not required. Results are hints for a teacher or candidate to check. They are not judgements about a person.

## Teacher

| Feature | Where | Gap it addresses | How it works |
|---|---|---|---|
| Root-cause map | Class → Insights → Root causes | Class dashboards report scores per topic but do not say which earlier topic is the real cause. | For each student, the prerequisite graph is walked down from the deepest concept they have not mastered (`origin_trace`). Students are grouped at their first missing prerequisite, and the busiest group is highlighted. |
| Group assignment | "Assign to this group" on the map | Assignments usually go to the whole class, including students who don't need them. | Creates a class post visible only to the chosen students (`post_targets` table). The teacher sees an "Only for" label on the post. |
| Recurring wrong ideas | Insights → Root causes | Wrong answers are marked wrong, but nobody counts which misconception repeats. | Error tags from tests and explain-back are aggregated per concept, with the students who share each one. |
| Mastery matrix | Insights → Root causes | — | Every student against every concept, coloured and labelled (mastered, building, weak, locked). |
| Early-warning check-ins | Insights → Check-ins | Teachers find out a student has drifted away only after results arrive. | Six signals: inactive 3+ days (watch) or 5+ (act), lost streak, falling scores, attendance below 60%, overdue assignments, and help requests. "Send a nudge" puts a notification in the student's app; one nudge per student per day. |
| Test item analysis | Class → test post → Item analysis | Test tools give totals, not question quality. | Classical test theory: difficulty (share correct), discrimination (top vs bottom 27%, needs 4+ students), distractor counts, most-chosen wrong answer, and KR-20 reliability (needs 5+ students). Very hard or negative-discrimination questions are flagged. |
| Guardian report | Dashboard → student name | Parents get marks only, with nothing on what to do at home. | A plain 30-day report: study days, mastered topics, next focus, test results, and one thing a parent can do. It can be printed or saved as PDF. Sending needs a phone number and a ticked consent box, and is **simulated** (WhatsApp outbox, `simulated_sent`). |
| Grading agreement | Grading | Rubric AI suggestions are not checked against the teacher. | Shows how many approved grades were within 10% of the suggestion and the average change, so the teacher can see how far to trust it. |
| Placement cell | Insights → Placement | School and college tools stop at exams. | Interview-profile members of the class appear with their practice readiness and weakest skills, plus a cohort skill summary. |

## Interview

| Feature | Where | Gap it addresses | How it works |
|---|---|---|---|
| Delivery analysis | Mock and HR answers | Practice tools score content but not how it was said. | Words per minute (comfortable 110–170, measured while the mic is on), filler words including Indian English and Hinglish ("basically", "actually", "matlab", "yaar"), hedges, longest sentence, and "I" vs "we". Measures the answer, not the person. |
| Follow-up question | After each mock answer | Mock tools ask one question and stop. Real interviewers probe the weakest point. | Each key point in the pack has a follow-up. The app asks the one for the weakest point and scores the reply against that point alone. |
| Résumé vs job | Coach → Résumé vs job | Keyword matchers say a skill is "present" even when it is only listed. | Skills from the job description are split into *shown* (a line proves it with a number or action verb), *listed only*, and *missing*. Each line is checked for a number, a strong verb, and phrases like "responsible for". |
| STAR story bank | Coach → STAR stories | Candidates rewrite the same story for every question. | Stories are saved as Situation / Task / Action / Result and checked for length, use of "I", and a measurable result. They are tagged by competency, with coverage of the five core ones (teamwork, problem solving, leadership, failure, conflict). "Which story fits this question?" matches a question to the best stories. |
| HR round | Coach → HR round | Technical practice ignores the HR round Indian freshers face. | 7 questions (introduce yourself, expected CTC, notice period, relocation, gap year, why this company, weakness), each with a frame, pitfalls and weighted key points in a checksummed pack (`hr-questions.json`). |
| Readiness | Coach → Readiness, More | Progress is scattered across screens. | 70% skill scores + 15% STAR coverage + 15% HR answers scoring 60+, with the rule shown. Includes a score history and what to practise next. Labelled "not a prediction". |
| Join a placement cell | More → Placement cell | — | Interview candidates can join a class with its code, so a teacher or placement officer can follow their readiness. |

## API

All routes are under `/api/learners/{learner_id}`.

- Teacher, under `/classes/{class_id}`: `GET insights`, `POST groups/assign`, `GET early-warning`, `POST students/{sid}/nudge`, `GET tests/{post}/analysis`, `GET students/{sid}/report`, `POST students/{sid}/report/send`, `GET placement`
- Interview, under `/interview`: `POST mock/{skill}` (now returns `delivery` and `follow_up`), `POST mock/{skill}/follow-up`, `POST resume`, `GET|POST stories`, `PUT|DELETE stories/{id}`, `POST stories/match`, `GET hr`, `POST hr/{qid}`, `GET readiness`

## Tests

`backend/tests/test_extensions.py` adds 15 tests, giving 83 in total. A browser walkthrough of every new screen was done at 1280 px and 390 px widths.

## Limits

- Filler and pace counts depend on the transcript. Browser dictation often drops fillers, so typed answers are more accurate.
- Discrimination and KR-20 are unstable in classes smaller than about 20. The screen says so.
- Guardian messages are not really sent. Connect a WhatsApp Business provider and record consent before any real use.
- Early-warning signals are prompts to talk to a student. They are not a risk score.

## Exit tickets

A teacher can prepare a two-question check even before creating a class. Pick **Classes → Exit tickets → Prepare ticket**, choose a subject and lesson, then expand teaching notes or an answer key. **Print worksheet** hides all solutions. See [the biology worksheet](biology-worksheet.pdf).

For an interactive demo, create a class and use **Open for class**. Switch to a sample student, go to **More → My classes and attendance**, join with the class code, open the class and select **Exit tickets**. Mark each answer as confident or unsure and submit. Students see feedback after their one submission. Use the same server for both profiles.

Switch back to the teacher. Open **Class results** and use **Refresh**. The report shows the number of respondents, accuracy and counts by answer. A confident wrong answer can signal a misconception. An unsure correct answer can be a good prompt to ask for an explanation. The suggestion uses the question with the most errors, choosing the first on ties. **Close ticket** stops new submissions. Responses are linked to profiles in the database even though this report only displays totals. Course scores stay separate.

![Sample classroom with one response](exit-tickets.png)

## Mock panel

In an Interview profile, open **Coach → Mock panel**. Choose a skill or try the suggestion. The coach prioritises the largest measured job skill gap, then the first listed job skill, and defaults to Communication when no job skill is available. Give an introduction, answer a skill question and discuss a weakness. Each timer starts when the question opens and allows overtime. Answers are in English. Dictation depends on browser support and may send audio to a speech service.

The server checks the submitted text against weighted keyword groups. The score averages all three results. Keywords can miss equivalent wording and cannot verify truth or predict hiring decisions. Word counts, elapsed time and filler counts are shown separately. **Repeat panel** compares with the previous attempt for the same skill. The selector shows the latest five results per skill. Scores stay separate from interview readiness.

Panel history saves feedback and delivery counts without audio or answer transcripts. **Get a 30-second drill** sends the catalogue question and practice guidance for the lowest score to the configured model. A built-in practice tip appears if generation is unavailable or fails validation. Use sample data because the demo profile switcher has no authentication.

![Sample panel review with a Gemma exercise](mock-panel.png)
