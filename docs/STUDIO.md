# Notes, exams and placement practice

Run the project with the updated backend dependencies. The release includes the built frontend. The [Gemma launcher](GEMMA.md) downloads model weights separately. For a quick local run with built-in guidance, use Python 3.12 in the extracted project directory.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
cd backend
../.venv/bin/python -m uvicorn serve:app --port 3000
```

Use the avatar menu to create demo profiles and switch between them. Records are linked to the current profile. The demo has no production sign-in. Use fictitious names, original practice material and sample schedules.

## Student

1. Open [Notes & tests](http://localhost:3000/?open=studio), enter Biology and upload [sample notes](samples/biology.txt). Check the text before choosing **Summarise and save**.
2. Review the summary, short notes and memory aid against the original. Select 10, 50 or 100 marks. Answer the prompts and reveal the guide for self-assessment. Personal practice answers are temporary. Teacher assignments have their own submission and marking process.
3. Open [Exam planner](http://localhost:3000/?open=schedule) and import [the sample timetable](samples/planner.csv). Use future dates. Choose school Midterm or college IA as the default. The planner reads explicit dates and proposes practice dates, paper sizes and reminders. Check and edit every entry, remove unwanted rows and save. When you are ready, select **Prepare test** on a practice event and choose the matching notes.

| Paper | Recall · 2 marks | Explanation · 5 marks | Application · 10 marks | Minimum source facts |
|---|---:|---:|---:|---:|
| 10 | 5 | 0 | 0 | 2 |
| 50 | 5 | 4 | 2 | 5 |
| 100 | 10 | 6 | 5 | 10 |

Gemma can supply short questions with keys as part of the guide. A fixed mark scheme fills out each section with prompts based on the supplied text. The longer questions ask for reasoning, diagrams, case studies and examples. The teacher should check correctness and edit questions before assigning. These are practice formats, with no claim of alignment to any particular board or university pattern.

[Student dashboard](studio-home.png) · [Notes](studio-notes.png) · [Countdown](studio-schedule.png)

## Teacher

1. Open Classes, create a class and note its code. Switch to a sample student and join from Classes. Switch back to the teacher.
2. Use **Notes & tests** to upload the sample notes. Check the teaching shortcut. Select a paper size, review questions and expected answers, choose a class and due date, then tap **Assign test to class**.
3. The student opens the paper from Notes & tests or Assigned tests. The student must answer all questions before submitting once. The deadline is the end of the selected date in India. The teacher opens the paper, enters marks and feedback and chooses **Return marks**. The student can then see marks, feedback and the guide. The teacher controls the grade.
4. Import a timetable in Exam planner. With a valid Gemma response, the app can also propose paper-preparation reminders before exams. Add a teaching task from a saved guide or directly from the planner.

[Returned paper](studio-graded.png)

## Interview candidate

Open [Placement plan](http://localhost:3000/?open=placement) from Coach. Enter a job title, date, time and daily minutes. Choose **Suggest skills for this role**. Add or remove skills, rate each from 1 to 5 and save. Review the suggestions against the actual job description. The job-description tool below the countdown remains available for matching existing quizzes.

Ratings set each skill's share of daily study time. The weight is six minus the rating, with whole-minute rounding and a minimum of one minute per skill. For example, SQL rated 1 and Python rated 5 split 60 minutes into 50 and 10. These ratings do not change test scores. The study plan offers beginner explanations, worked examples or short reviews. Known skills link to free resources first. Other skills have a free lecture search. Paid alternatives are available through course search. Check current access and pricing with each provider.

Open [Interview room](http://localhost:3000/?open=liveRound). Choose HR or Technical, and select or type a technical skill. Answer three questions by typing or supported dictation. Gemma can adapt the next question to the previous response. The final feedback is practice guidance. Leaving the screen ends the round. The interview room keeps answers in page memory and does not change readiness scores.

[Interview countdown](studio-coach.png) · [Study plan](studio-skills.png) · [Technical round](studio-technical.png)

## Import, privacy and alerts

- The server extracts text from PDF, DOCX, UTF-8 TXT, MD, CSV and XLSX files up to 5 MB. PDFs are limited to 40 pages. For workbook imports, use the first five sheets, 300 rows and 24 columns. The app shows up to 30,000 characters. For scanned pages use camera or image OCR, which currently reads English in the browser. Tables in PDFs can lose their layout.
- Put one exam per line, with a full date such as 15/03/2027 or 2027-03-15. Use 24-hour time or AM/PM. Undated and unrecognised rows are omitted. Missing times default to 09:00 IST. Check the preview before saving, especially if the timetable has multiple columns. Up to 24 upcoming exams can be imported at once. Gemma considers the first ten. Built-in rules cover remaining rows. The app avoids identical start times for suggested practice where possible. Check for overlapping sessions and revise before saving. Exams less than three hours away may have no suggested practice.
- Profile reminders run while the app is active and the server is reachable. Allow browser notifications if desired. Missed thresholds collapse to the most recent reminder. To receive alerts outside the app, download the calendar file and import it into a calendar that supports alarms. The file uses one-hour events and requests one-day and one-hour alarms. Changes after export require updating the calendar manually.
- Original files are processed in memory. Saving notes stores the extracted text and guide on the server. Deleting notes leaves previously assigned tests intact. Submissions, marks, schedules and saved placement plans persist in the database. Selected text, exam metadata, job roles, skills or interview answers go to the configured model when applicable. Long inputs can be sampled. Speech services may process audio. The model may make mistakes. In the absence of a suitable model response, the app labels the result as built-in guidance. FastAPI must remain reachable.
