# From a classroom mistake to tomorrow’s review

A correct answer can be a lucky guess. A wrong answer given with confidence can signal a misconception. OriginStudy asks how sure the learner is before showing the key. It uses the answer for the knowledge estimate and the confidence rating to plan the next check.

## One-minute student demo

1. Start the app and open **Daily recall** from Overview or [use the local shortcut](http://localhost:3000/?open=recall). A fresh browser gets Ravi’s illustrative history.
2. On the 250 samples per second question, choose 250 ms and mark **Confident**. The app explains why the gap is 4 ms. Select **Explain my mistake**. Check the source beneath the explanation.
3. Show the change in estimated knowledge, the evidence count and the next review date. Course marks remain unchanged. Try another question and reload to demonstrate saved progress.
4. Finish the three questions. Reopen any of today’s answers, then download the calendar file. It contains all-day review dates without names, marks, topics or profile IDs. Importing the file is optional. The dates do not sync automatically.

## Two-profile classroom demo

Use sample data. Create a teacher and a class. Choose **Classes → Exit tickets → Biology → Photosynthesis** and open the ticket. As a student with an unfinished daily session, join that class in **More → My classes and attendance**. On the first question select Haemoglobin and **Confident**. On the second select Water and **Unsure**. Submit, then open Daily recall. The first recall question on this topic asks what happens when stomata close. The teacher can refresh the original class report. Recall results stay in the student view.

[Question](recall.png) · [Gemma explanation](recall-coach.png) · [Results](recall-summary.png)

## How it works

- Each student can submit up to three different topics per India calendar day. A database constraint protects each daily slot. Duplicate submissions return the first saved response. A stale card can be reloaded.
- The newest published ticket answered for each topic supplies a selection signal. Confident misses have highest priority, followed by other class misses, due reviews, unsure correct class answers, previous mistakes and prior practice. New topics come from the current exam target. A full queue can defer a review. Changing tracks keeps prior work.
- The first recall prompt for every topic is one of 47 new English questions. Later checks rotate through that topic’s bank and can repeat. Rebuild and validate checksums using python tools/pack-builder/build_pack.py after editing lesson content.
- Correctness contributes one observation to Bayesian knowledge tracing. Self-reported confidence changes spacing only. A miss or unsure answer sets the next due date one day ahead. Consecutive confident correct responses schedule reviews 3, 7 and then 14 days ahead. A new ticket gap may bring one forward. This schedule is separate from the ECE course retention estimate. Recall affects neither lesson first-attempt totals nor course unlocking. No study minutes are inferred.
- The optional coach uses the catalogue question, chosen option, answer key, explanation, lesson and selected language. The quiz is scored by the server. Basic language and format checks cannot guarantee model accuracy. Without a suitable response the app shows study notes. The server is required to save progress and to access Daily recall.
- This is a web prototype with a profile switcher and no identity verification. Use fictitious names and sample answers. The calendar export saves a local file and does not contact a calendar service. Review timings and model estimates have not been validated in a classroom.

## API

Under /api/learners/{learner_id}/recall, GET returns today’s results, the next public question, seven activity counts and upcoming review dates. POST accepts day, topic, question ID in the question field, zero-based choice and a confident boolean. POST /{day}/{topic}/coach explains a completed question for that profile. The service creates a new recall_attempts table at startup.
