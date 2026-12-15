# OriginStudy screenshot gallery

[Feature guide](../README.md) · [12-page PDF](../Judge-Guide.pdf) · [Android setup](ANDROID.md) · [Verification](VERIFICATION.md)

Select a screenshot to enlarge it. All profiles and classroom records are examples. The dates, scores and recommendations reflect the test sessions.

## Inside the APK

These 36 screenshots show the assets extracted from the signed APK, rendered in mobile Chromium at 390 × 844 CSS pixels. The UI used a real FastAPI server with built-in guidance. The tests simulated the Android bridge, permissions and system services. See the [capture script](../tools/browser/android.cjs) for the full sequence.

### Connect and choose a profile

Try an offline activity, test the server address, then switch between the three roles.

| Connection recovery | USB and emulator settings | Profile switcher |
|:---:|:---:|:---:|
| [![Connection recovery](screens/offline.png)](screens/offline.png) | [![USB and emulator settings](screens/server.png)](screens/server.png) | [![Profile switcher](screens/profiles.png)](screens/profiles.png) |

### Plan a study day

Compare what the learner has demonstrated with the forecast. Change the time budget to see how the plan changes.

| Ravi’s overview | Evidence and estimates | What-if simulator |
|:---:|:---:|:---:|
| [![Ravi’s overview](screens/overview.png)](screens/overview.png) | [![Evidence and estimates](screens/twin.png)](screens/twin.png) | [![What-if simulator](screens/whatif.png)](screens/whatif.png) |

| Exam mentor | Search by subject | Biology lesson |
|:---:|:---:|:---:|
| [![Exam mentor](screens/mentor.png)](screens/mentor.png) | [![Search by subject](screens/library.png)](screens/library.png) | [![Biology lesson](screens/lesson.png)](screens/lesson.png) |

### Learn from a mistake

Change a waveform, check a photographed solution or explain a concept aloud. The student can revisit the same material through recall practice.

| Pocket Lab | Snap & Learn | Oral explanation |
|:---:|:---:|:---:|
| [![Pocket Lab](screens/pocket.png)](screens/pocket.png) | [![Snap & Learn](screens/ocr.png)](screens/ocr.png) | [![Oral explanation](screens/viva.png)](screens/viva.png) |

| Study assistant | Lecture to notes | Recall rating |
|:---:|:---:|:---:|
| [![Study assistant](screens/assistant.png)](screens/assistant.png) | [![Lecture to notes](screens/lecture.png)](screens/lecture.png) | [![Recall rating](screens/flashcards.png)](screens/flashcards.png) |

### Prepare for the next assessment

Summarise a file, practise a paper and review the schedule. Focus is optional. The sample app picker uses fictional installed apps.

| Notes and memory aid | 50-mark paper | Midterm countdown |
|:---:|:---:|:---:|
| [![Notes and memory aid](screens/notes.png)](screens/notes.png) | [![50-mark paper](screens/paper.png)](screens/paper.png) | [![Midterm countdown](screens/planner.png)](screens/planner.png) |

| Choose study apps | Two-hour timer | Offline revision pack |
|:---:|:---:|:---:|
| [![Choose study apps](screens/picker.png)](screens/picker.png) | [![Two-hour timer](screens/focus.png)](screens/focus.png) | [![Offline revision pack](screens/revision.png)](screens/revision.png) |

### Teach a class

Create a group and run a live check. Follow up on a missing prerequisite, decide who needs help and edit the suggested lesson.

| Class home | Rotating QR code | Live quiz room |
|:---:|:---:|:---:|
| [![Class home](screens/teacher.png)](screens/teacher.png) | [![Rotating QR code](screens/attendance.png)](screens/attendance.png) | [![Live quiz room](screens/room.png)](screens/room.png) |

| Prerequisite groups | Learner check-ins | Teaching shortcut |
|:---:|:---:|:---:|
| [![Prerequisite groups](screens/insights.png)](screens/insights.png) | [![Learner check-ins](screens/checkins.png)](screens/checkins.png) | [![Teaching shortcut](screens/teach.png)](screens/teach.png) |

### Review individual progress

Keep the teacher responsible for the approved mark. Review the guardian report before printing.

| Approve a mark | Guardian report |
|:---:|:---:|
| [![Approve a mark](screens/grading.png)](screens/grading.png) | [![Guardian report](screens/guardian.png)](screens/guardian.png) |

### Prepare for an interview

Compare a résumé with a job description, choose where to spend practice time and rehearse answers. The readiness screen shows the initial state before graded attempts.

| Placement coach | Time by skill | Evidence in a résumé |
|:---:|:---:|:---:|
| [![Placement coach](screens/interview.png)](screens/interview.png) | [![Time by skill](screens/skills.png)](screens/skills.png) | [![Evidence in a résumé](screens/resume.png)](screens/resume.png) |

| STAR story bank | HR answer structure |
|:---:|:---:|
| [![STAR story bank](screens/stories.png)](screens/stories.png) | [![HR answer structure](screens/hr.png)](screens/hr.png) |

| Technical interview | Practice readiness |
|:---:|:---:|
| [![Technical interview](screens/technical.png)](screens/technical.png) | [![Practice readiness](screens/readiness.png)](screens/readiness.png) |

## Additional examples from the shared interface

The following 25 screenshots come from the browser regression suites. They show the same React activities in the web build. The lab used a synthetic tone. No live AI provider was required.

### Set the goal and test an idea

Change the target exam or language. Compare the first prediction with the transfer question and see what the twin recorded.

| NEET track | Hindi overview | Review imported dates |
|:---:|:---:|:---:|
| [![NEET track](examples/neet.png)](examples/neet.png) | [![Hindi overview](examples/hindi.png)](examples/hindi.png) | [![Review imported dates](examples/preview.png)](examples/preview.png) |

| Pitch and volume | Sampling and aliasing |
|:---:|:---:|
| [![Pitch and volume](examples/experiment.png)](examples/experiment.png) | [![Sampling and aliasing](examples/alias.png)](examples/alias.png) |

| Lab result | Experiment history |
|:---:|:---:|
| [![Lab result](examples/result.png)](examples/result.png) | [![Experiment history](examples/history.png)](examples/history.png) |

### Ask, explain and recall

Follow up with the tutor, revise the spoken explanation and watch an error turn into a review task.

| Student recommendation | Tutor and quick check | Second attempt |
|:---:|:---:|:---:|
| [![Student recommendation](examples/student-advice.png)](examples/student-advice.png) | [![Tutor and quick check](examples/answer.png)](examples/answer.png) | [![Second attempt](examples/viva-second.png)](examples/viva-second.png) |

| Recall question | Mistake feedback | Next review |
|:---:|:---:|:---:|
| [![Recall question](examples/recall.png)](examples/recall.png) | [![Mistake feedback](examples/feedback.png)](examples/feedback.png) | [![Next review](examples/summary.png)](examples/summary.png) |

### Follow a classroom response

Compare the student’s confidence with the teacher’s results. Open a reteaching plan or review returned marks.

| Student exit ticket | Confidence analysis | Three-minute reteach |
|:---:|:---:|:---:|
| [![Student exit ticket](examples/student.png)](examples/student.png) | [![Confidence analysis](examples/report.png)](examples/report.png) | [![Three-minute reteach](examples/lesson-plan.png)](examples/lesson-plan.png) |

| Teacher assistant | Teacher recommendation | Returned assessment |
|:---:|:---:|:---:|
| [![Teacher assistant](examples/teacher-0.png)](examples/teacher-0.png) | [![Teacher recommendation](examples/teacher-advice.png)](examples/teacher-advice.png) | [![Returned assessment](examples/graded.png)](examples/graded.png) |

### Review interview practice

Compare the coaching recommendation with a completed mock round. Revise the answer and try it again.

| Placement study plan | Interview assistant | Interview recommendation |
|:---:|:---:|:---:|
| [![Placement study plan](examples/lesson.png)](examples/lesson.png) | [![Interview assistant](examples/interview-0.png)](examples/interview-0.png) | [![Interview recommendation](examples/interview-advice.png)](examples/interview-advice.png) |

| HR feedback | Mock panel | Revised answer |
|:---:|:---:|:---:|
| [![HR feedback](examples/HR.png)](examples/HR.png) | [![Mock panel](examples/panel.png)](examples/panel.png) | [![Revised answer](examples/revision.png)](examples/revision.png) |
