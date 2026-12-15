import { useState, useEffect } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ClipboardList,
  FileUp,
  GraduationCap,
  NotebookPen,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { api, call, type ClassInfo } from "./api";
import { Scanner } from "./Scanner";
import { ErrorBox, ListenButton, Loading } from "./ui";
import { request, ist, type Props, type Guide, type Exam, type Shelf, type HandIn } from "./studioApi";
import { Upcoming } from "./Schedule";
import "./studio.css";

export function Tools({ learner, nav }: Props) {
  const teacher = learner.role === "teacher";
  return (
    <section className="st-tools">
      <div>
        <button onClick={() => nav.go({ name: "studio" })}>
          <NotebookPen />
          <span>
            <b>Notes & tests</b>
            <small>{teacher ? "Teach and assign" : "Summarise and practise"}</small>
          </span>
          <ArrowRight />
        </button>
        <button onClick={() => nav.go({ name: "schedule" })}>
          <CalendarDays />
          <span>
            <b>Exam planner</b>
            <small>{teacher ? "Dates and reminders" : "Plan practice tests"}</small>
          </span>
          <ArrowRight />
        </button>
      </div>
      <Upcoming learner={learner} nav={nav} />
    </section>
  );
}
export function Upload({
  id,
  text,
  set,
  planner = false,
}: {
  id: string;
  text: string;
  set: (s: string) => void;
  planner?: boolean;
}) {
  const [status, show] = useState("");
  const [busy, wait] = useState(false);
  async function read(f: File) {
    if (f.size > 5 * 1024 * 1024) {
      show("Use a file up to 5 MB.");
      return;
    }
    wait(true);
    show("Reading document…");
    try {
      const ext = f.name.split(".").pop()?.toLowerCase();
      const r = await call<{ text: string; truncated: boolean }>(
        "/api/learners/" + id + "/studio/extract?ext=" + ext,
        { method: "POST", body: f, headers: { "Content-Type": "application/octet-stream" } },
      );
      set(r.text);
      show(
        f.name + (r.truncated ? " · First 30,000 characters only" : " · Check the text before continuing."),
      );
    } catch (e) {
      show((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <label className="st-drop">
        <FileUp size={24} />
        <b>{planner ? "Upload planner" : "Upload notes"}</b>
        <span>PDF, DOCX, TXT, MD, CSV or XLSX · 5 MB</span>
        <input
          type="file"
          disabled={busy}
          aria-label={planner ? "Upload planner" : "Upload notes"}
          accept=".pdf,.docx,.txt,.md,.csv,.xlsx"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void read(f);
            e.target.value = "";
          }}
        />
      </label>
      {status && <small role="status">{status}</small>}
      <details>
        <summary>Scan a photo or use the camera</summary>
        <Scanner onRead={(s) => set((text + "\n" + s).trim().slice(0, 30000))} />
      </details>
      <label>
        {planner ? "Planner text" : "Notes text"}
        <textarea
          maxLength={30000}
          rows={6}
          value={text}
          placeholder={
            planner
              ? "One exam per line · Maths IA, 21/03/2027, 10:00"
              : "Paste your notes or check the extracted text here…"
          }
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <small>
        {text.length.toLocaleString()} / 30,000 · Files go to FastAPI for extraction. Use sample data. The
        configured AI receives text after you continue.
      </small>
    </>
  );
}
function Grading({
  r,
  p,
  submit,
}: {
  r: HandIn;
  p: Exam;
  submit?: (grades: number[], comment: string) => void;
}) {
  const [marks, mark] = useState<string[]>(r.grades?.map(String) || p.questions.map(() => ""));
  const [feedback, write] = useState(r.feedback);
  const total = marks.reduce((n, v) => n + Number(v), 0);
  return (
    <section className="card">
      <h2>
        {r.name} · {marks.some((v) => v === "") ? "Awaiting marks" : total + " / " + p.marks}
      </h2>
      {p.questions.map((q, i) => (
        <div className="st-question" key={i}>
          <b>
            {i + 1}. {q.q}
          </b>
          <p>{r.answers[i]}</p>
          {q.key && <div className="st-key">{q.key}</div>}
          {submit ? (
            <label>
              Marks out of {q.marks}
              <input
                type="number"
                min={0}
                max={q.marks}
                value={marks[i]}
                onChange={(e) => mark(marks.map((v, j) => (j === i ? e.target.value : v)))}
              />
            </label>
          ) : (
            r.grades && (
              <b>
                {r.grades[i]} / {q.marks}
              </b>
            )
          )}
        </div>
      ))}
      {submit ? (
        <>
          <label>
            Feedback
            <textarea maxLength={1200} value={feedback} onChange={(e) => write(e.target.value)} />
          </label>
          <button
            className="btn"
            disabled={marks.some(
              (v, i) =>
                v === "" || Number(v) < 0 || Number(v) > p.questions[i].marks || !Number.isInteger(+v),
            )}
            onClick={() => submit(marks.map(Number), feedback)}
          >
            Return marks
          </button>
        </>
      ) : (
        <p>{r.feedback}</p>
      )}
    </section>
  );
}
export function Studio({
  learner,
  nav,
  preset = 10,
  subject = "",
}: Props & { preset?: number; subject?: string }) {
  const id = learner.id,
    teacher = learner.role === "teacher";
  const [shelf, load] = useState<Shelf>(),
    [classes, rooms] = useState<ClassInfo[]>([]),
    [room, choose] = useState(0);
  const [title, name] = useState(subject),
    [text, set] = useState(""),
    [note, view] = useState<Guide>(),
    [paper, open] = useState<Exam>();
  const [marks, select] = useState(preset),
    [busy, wait] = useState(""),
    [error, fail] = useState(""),
    [notice, show] = useState("");
  const [answers, answer] = useState<string[]>([]),
    [review, reveal] = useState(false),
    [due, date] = useState("");
  const path = "studio";
  async function reload() {
    load(await request<Shelf>(id, path));
    if (teacher) {
      const r = await api.classes(id);
      rooms(r.items);
      choose(r.items[0]?.id || 0);
    }
  }
  async function run(label: string, fn: () => Promise<void>) {
    if (busy) return;
    wait(label);
    fail("");
    show("");
    try {
      await fn();
      window.scrollTo(0, 0);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait("");
    }
  }
  useEffect(() => {
    void run("Loading…", reload);
  }, [id]);
  function start(p: Exam) {
    open(p);
    answer(p.questions.map(() => ""));
    reveal(false);
  }
  function getPaper(pid: number) {
    return request<Exam>(id, path + "/papers/" + pid).then(start);
  }
  const state = (
    <>
      {error && <ErrorBox error={error} />}
      {busy && (
        <div role="status" className="st-status">
          {busy}
        </div>
      )}
    </>
  );
  const closed = !!paper?.due && paper.due < ist().slice(0, 10);
  if (!shelf) return error ? <ErrorBox error={error} /> : <Loading />;
  if (paper) {
    const p = paper,
      submitted = !!p.responses?.length;
    return (
      <div className="screen studio">
        <div className="st-top">
          <button
            className="btn outline"
            onClick={() => {
              open(undefined);
              fail("");
              show("");
            }}
          >
            Back to notes
          </button>
          <strong>{p.marks} marks</strong>
        </div>
        <section className="card">
          <h2>{p.title}</h2>
          <small>
            {p.questions.length} questions ·{" "}
            {p.due
              ? "Due " + p.due + " IST"
              : teacher
                ? "Check and edit before assigning"
                : "Self-assessed practice"}
          </small>
          {notice && <b role="status">{notice}</b>}
          {teacher && !p.id && (
            <label>
              Test title
              <input
                value={p.title}
                maxLength={120}
                onChange={(e) => open({ ...p, title: e.target.value })}
              />
            </label>
          )}
          {teacher && p.id && !submitted && <p>No submissions yet.</p>}
          {closed && !submitted && <p>This paper has closed.</p>}
        </section>
        {submitted
          ? p.responses?.map((r) => (
              <Grading
                key={r.id + JSON.stringify(r.grades)}
                p={p}
                r={r}
                submit={
                  teacher
                    ? (grades, feedback) =>
                        run("Returning marks…", async () => {
                          await request(
                            id,
                            path + "/papers/" + p.id + "/" + r.id,
                            { grades, feedback },
                            "PUT",
                          );
                          await getPaper(p.id!);
                          show("Marks returned.");
                        })
                    : undefined
                }
              />
            ))
          : p.questions.map((q, i) => {
              const edit = (field: "q" | "key", v: string) =>
                open({ ...p, questions: p.questions.map((x, j) => (i === j ? { ...x, [field]: v } : x)) });
              return (
                <section className="card" key={i}>
                  <small>
                    QUESTION {i + 1} · {q.marks} MARKS
                  </small>
                  {teacher && !p.id ? (
                    <>
                      <label>
                        Question
                        <textarea rows={3} value={q.q} onChange={(e) => edit("q", e.target.value)} />
                      </label>
                      <label>
                        Answer guide
                        <textarea rows={3} value={q.key} onChange={(e) => edit("key", e.target.value)} />
                      </label>
                    </>
                  ) : (
                    <>
                      <b>{q.q}</b>
                      {!teacher && !closed && (
                        <textarea
                          rows={3}
                          disabled={review}
                          maxLength={3000}
                          aria-label={"Answer " + (i + 1)}
                          value={answers[i]}
                          placeholder="Your answer…"
                          onChange={(e) => answer(answers.map((v, j) => (j === i ? e.target.value : v)))}
                        />
                      )}
                      {(teacher || review) && <div className="st-key">{q.key}</div>}
                    </>
                  )}
                </section>
              );
            })}
        {teacher && !p.id && (
          <section className="card">
            {classes.length ? (
              <>
                <label>
                  Assign to
                  <select value={room} onChange={(e) => choose(+e.target.value)}>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Due by end of day · IST
                  <input
                    type="date"
                    min={ist().slice(0, 10)}
                    value={due}
                    onChange={(e) => date(e.target.value)}
                  />
                </label>
                <button
                  className="btn"
                  disabled={!due || !!busy || !p.title.trim()}
                  onClick={() =>
                    run("Assigning…", async () => {
                      const r = await request<{ id: number }>(id, path + "/assign", {
                        ...p,
                        due,
                        class_id: room,
                      });
                      await reload();
                      open(undefined);
                      view(undefined);
                      show("Test assigned. Open it below to review submissions.");
                    })
                  }
                >
                  Assign test to class
                </button>
              </>
            ) : (
              <button className="btn" onClick={() => nav.go({ name: "classes" })}>
                Create a class first
              </button>
            )}
          </section>
        )}
        {!teacher &&
          !submitted &&
          !closed &&
          (p.id ? (
            <button
              className="btn"
              disabled={!!busy || answers.some((a) => !a.trim())}
              onClick={() =>
                run("Submitting…", async () => {
                  await request(id, path + "/papers/" + p.id, { answers });
                  await reload();
                  await getPaper(p.id!);
                  show("Submitted for teacher review.");
                })
              }
            >
              Submit once for grading
            </button>
          ) : (
            <button
              className="btn"
              onClick={() => {
                reveal(!review);
                window.scrollTo(0, 0);
              }}
            >
              {review ? "Try again" : "Check against answer guide"}
            </button>
          ))}
        {state}
      </div>
    );
  }
  if (note)
    return (
      <div className="screen studio">
        <div className="st-top">
          <button
            className="btn outline"
            onClick={() => {
              view(undefined);
              fail("");
            }}
          >
            All notes
          </button>
          <small>{note.source}</small>
        </div>
        <section className="card">
          <small>SUMMARY</small>
          <h2>{note.title}</h2>
          <p>{note.summary}</p>
          <ListenButton text={note.summary} lang="en" />
          {note.sampled && <small>The guide uses selected excerpts from this long document.</small>}
          <h3>Short notes</h3>
          <ul>
            {note.points.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
          <div className="st-key">
            <b>{teacher ? "Teaching shortcut" : "Memory aid"}</b>
            <p>{note.tip}</p>
          </div>
          <details>
            <summary>Check original notes</summary>
            <p>{note.text}</p>
          </details>
        </section>
        <section className="card">
          <h2>{teacher ? "Prepare a class test" : "Create a practice test"}</h2>
          <div className="st-options">
            {[10, 50, 100].map((m) => (
              <button key={m} aria-pressed={marks === m} onClick={() => select(m)}>
                {m} marks
              </button>
            ))}
          </div>
          <small>
            {marks === 10
              ? "5 short questions"
              : marks === 50
                ? "5 short, 4 medium and 2 long questions"
                : "10 short, 6 medium and 5 long questions"}{" "}
            · Based on your notes
          </small>
          <button
            className="btn"
            disabled={!!busy}
            onClick={() =>
              run("Preparing test…", async () =>
                start(await request<Exam>(id, path + "/notes/" + note.id + "/paper?marks=" + marks)),
              )
            }
          >
            {teacher ? "Review test" : "Start practice test"}
          </button>
          {state}
        </section>
        <button className="btn outline" onClick={() => nav.go({ name: "schedule", subject: note.title })}>
          <CalendarDays size={17} />
          {teacher ? "Set a teaching reminder" : "Plan a revision session"}
        </button>
        <button
          className="bare"
          onClick={() => {
            if (confirm("Delete this notebook? Assigned papers will stay available."))
              void run("Removing…", async () => {
                await request(id, path + "/notes/" + note.id, undefined, "DELETE");
                await reload();
                view(undefined);
              });
          }}
        >
          <Trash2 size={15} />
          Delete notes
        </button>
      </div>
    );
  return (
    <div className="screen studio">
      {notice && (
        <div className="st-key" role="status">
          {notice}
        </div>
      )}
      {subject && (
        <div className="st-key">
          {subject} · {marks} marks. Choose saved notes or upload a document.
        </div>
      )}
      {shelf.papers.length > 0 && (
        <section className="card">
          <h2>Class tests</h2>
          {shelf.papers.map((p) => (
            <button key={p.id} className="st-row" onClick={() => run("Opening…", () => getPaper(p.id))}>
              <ClipboardList />
              <span>
                <b>{p.title}</b>
                <small>
                  {p.className} · {p.marks} marks · {p.due}
                </small>
              </span>
              <strong>{p.status}</strong>
            </button>
          ))}
        </section>
      )}
      {shelf.notes.length > 0 && (
        <section className="card">
          <h2>Saved notes</h2>
          {shelf.notes.map((n) => (
            <button
              className="st-row"
              key={n.id}
              onClick={() => {
                view(n);
                fail("");
                window.scrollTo(0, 0);
              }}
            >
              <BookOpen />
              <span>
                <b>{n.title}</b>
                <small>{n.source}</small>
              </span>
              <ArrowRight />
            </button>
          ))}
        </section>
      )}
      <section className="card">
        <h2>{teacher ? "Create a teaching guide" : "Turn notes into revision"}</h2>
        <label>
          Topic
          <input
            maxLength={120}
            value={title}
            placeholder="e.g. Photosynthesis"
            onChange={(e) => name(e.target.value)}
          />
        </label>
        <Upload id={id} text={text} set={set} />
        <button
          className="btn"
          disabled={!!busy || !title.trim() || text.trim().length < 45}
          onClick={() =>
            run("Preparing your guide…", async () => {
              const n = await request<Guide>(id, path + "/notes", { title, text });
              await reload();
              view(n);
              name("");
              set("");
            })
          }
        >
          <Sparkles size={17} />
          Summarise and save
        </button>
        <small>
          Enter a topic and at least two sentences (45 characters). Review generated content before use.
        </small>
        {state}
      </section>
    </div>
  );
}
