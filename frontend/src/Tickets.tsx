import { printStudyPage } from "./platform";
import { useEffect, useState } from "react";
import { TicketCheck, MessagesSquare, ChevronRight, RefreshCw, Printer, Lightbulb } from "lucide-react";
import { api, type ClassInfo, type Learner, type ExitTopic, type Ticket } from "./api";
import { ErrorBox, Loading } from "./ui";
import type { Nav } from "./screens";

export function RoundLink({
  panel,
  student,
  onClick,
}: {
  panel?: boolean;
  student?: boolean;
  onClick: () => void;
}) {
  const Icon = panel ? MessagesSquare : TicketCheck;
  return (
    <button className={"bare round-launch" + (panel ? " mint" : "")} onClick={onClick}>
      <span className="round-icon">
        <Icon size={23} />
      </span>
      <span className="grow">
        <b>{panel ? "Mock panel" : "Exit tickets"}</b>
        <small>
          {panel
            ? "Three timed answers and a personal practice drill"
            : student
              ? "Answer a short check and review your answers"
              : "Plan a quick check and see what to reteach"}
        </small>
      </span>
      <ChevronRight size={19} />
    </button>
  );
}

function Report({ ticket: t, students }: { ticket: Ticket; students: number }) {
  if (!t.count)
    return <p className="muted small">No responses yet. Students can open this ticket from their class.</p>;
  const misses = (i: number) => t.count - t.questions[i].counts[t.questions[i].answer];
  const tough = misses(0) >= misses(1) ? 0 : 1;
  return (
    <>
      <div className="round-numbers">
        <div>
          <b>
            {t.count}/{students}
          </b>
          Responded
        </div>
        <div>
          <b>{Math.round(100 * (1 - (misses(0) + misses(1)) / (2 * t.count)))}%</b>Correct
        </div>
        <div>
          <b>{t.questions.reduce((s, q) => s + q.confident_misses, 0)}</b>Confident misses
        </div>
      </div>
      <div className="round-note">
        <Lightbulb size={19} />
        <span>
          {misses(tough) ? (
            <>
              Revisit question {tough + 1}. {t.questions[tough].why}
            </>
          ) : (
            "Both answers were correct for everyone who responded. Ask for a new example."
          )}
        </span>
      </div>
      {t.questions.map((q, i) => (
        <div className="ticket-results" key={q.id}>
          <b>
            {i + 1}. {q.q}
          </b>
          {q.options.map((o, k) => (
            <div className={"ticket-bar " + (k === q.answer ? "key" : "")} key={k}>
              <span style={{ width: (100 * q.counts[k]) / t.count + "%" }} />
              <div>
                {k === q.answer ? "✓ " : ""}
                {o}
              </div>
              <b>{q.counts[k]}</b>
            </div>
          ))}
          <small>
            {q.confident_misses} confident but incorrect · {q.unsure_correct} correct but unsure
          </small>
        </div>
      ))}
    </>
  );
}

function Respond({
  ticket: t,
  submit,
  busy,
}: {
  ticket: Ticket;
  submit: (answers: number[], confidence: boolean[]) => void;
  busy: boolean;
}) {
  const [answers, pick] = useState([-1, -1]);
  const [confidence, set] = useState<number[]>([-1, -1]);
  if (!t.review && t.closed) return <span className="muted">This check has ended.</span>;
  return (
    <>
      {t.questions.map((q, i) => {
        const result = t.review?.[i];
        return (
          <div key={q.id} className="check-q">
            <strong>
              {i + 1}. {q.q}
            </strong>
            {q.options.map((option, k) => (
              <button
                key={k}
                disabled={!!result || busy}
                aria-pressed={(result?.chosen ?? answers[i]) === k}
                className={
                  "option " +
                  (result
                    ? k === result.answer
                      ? "right"
                      : result.chosen === k
                        ? "wrong"
                        : ""
                    : answers[i] === k
                      ? "marked"
                      : "")
                }
                onClick={() => pick(answers.map((n, j) => (i === j ? k : n)))}
              >
                {option}
              </button>
            ))}
            {result ? (
              <span>
                {result.chosen === result.answer ? "Correct. " : "Review this one. "}
                {result.why}
              </span>
            ) : (
              <div className="round-actions">
                {["Unsure", "Confident"].map((label, k) => (
                  <button
                    disabled={busy}
                    key={label}
                    className={"btn small " + (confidence[i] === k ? "" : "outline")}
                    aria-pressed={confidence[i] === k}
                    onClick={() => set(confidence.map((n, j) => (i === j ? k : n)))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {!t.review && (
        <>
          <small>
            Choose a confidence level for each answer. You can submit once. These results stay separate from course
            scores.
          </small>
          <button
            className="btn"
            disabled={busy || [...answers, ...confidence].includes(-1)}
            onClick={() =>
              submit(
                answers,
                confidence.map((n) => n === 1),
              )
            }
          >
            Submit ticket
          </button>
        </>
      )}
    </>
  );
}

export function Tickets({ learner, classId, nav, focus }: { learner: Learner; classId?: number; nav: Nav; focus?: number }) {
  const id = learner.id,
    owner = learner.role === "teacher";
  const [classes, setClasses] = useState<ClassInfo[]>(),
    [cls, choose] = useState(classId || 0);
  const [topics, loadTopics] = useState<ExitTopic[]>([]),
    [topic, setTopic] = useState("photosynthesis");
  const [report, setReport] = useState<{ items: Ticket[]; students: number }>();
  const [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [version, reload] = useState(0);
  const [view, setView] = useState(owner && !classId ? "create" : "results");
  const active = topics.find((t) => t.id === topic);
  useEffect(() => {
    api
      .classes(id)
      .then((r) => {
        setClasses(r.items);
        choose(classId || r.items[0]?.id || 0);
      })
      .catch((e) => fail(e.message));
    if (owner)
      api
        .exitTopics(id)
        .then((r) => loadTopics(r.topics))
        .catch((e) => fail(e.message));
  }, [id, owner, classId]);
  useEffect(() => {
    if (!cls) return;
    let live = true;
    api
      .tickets(id, cls)
      .then((r) => {
        if (live) setReport(r);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [cls, id, version]);
  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    fail("");
    wait(true);
    try {
      await fn();
      setReport(undefined);
      reload((v) => v + 1);
      setView("results");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (!classes) return error ? <ErrorBox error={error} /> : <Loading />;
  return (
    <section className="screen rounds">
      <ErrorBox error={error} />
      {classes.length > 0 && (
        <label className="field">
          Class
          <select
            disabled={busy}
            value={cls}
            onChange={(e) => {
              setReport(undefined);
              choose(+e.target.value);
              fail("");
            }}
          >
            {classes.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {owner && (
        <div className="segmented">
          <button className={view === "create" ? "on" : ""} onClick={() => setView("create")}>
            Prepare ticket
          </button>
          <button className={view === "results" ? "on" : ""} onClick={() => setView("results")}>
            Class results
          </button>
        </div>
      )}
      {view === "create" && owner && active && (
        <>
          <section className="card">
            <div className="row between">
              <b>Two-minute check</b>
              <small>{topics.length} topics</small>
            </div>
            <label className="field">
              Subject
              <select
                value={active.subject}
                onChange={(e) => setTopic(topics.find((t) => t.subject === e.target.value)!.id)}
              >
                {[...new Set(topics.map((t) => t.subject))].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Lesson
              <select value={topic} onChange={(e) => setTopic(e.target.value)}>
                {topics
                  .filter((t) => t.subject === active.subject)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </label>
            <details>
              <summary>Teaching notes</summary>
              <p>{active.lesson}</p>
              <p>{active.example}</p>
            </details>
          </section>
          <div className="card worksheet">
            <h2>{active.title}</h2>
            <div className="print-student">Name __________________________　 Date ______________</div>
            <span>Pick one answer per question and mark how sure you are.</span>
            {active.questions.map((q, i) => (
              <div className="paper-question" key={q.id}>
                <b>
                  {i + 1}. {q.q}
                </b>
                {q.options.map((opt, k) => (
                  <span key={k}>
                    {"ABCD"[k]}. {opt}
                  </span>
                ))}
                <small>□ Unsure　 □ Confident</small>
                <details>
                  <summary>Answer key</summary>
                  <p>
                    {q.options[q.answer]} · {q.why}
                  </p>
                </details>
              </div>
            ))}
          </div>
          <div className="round-actions">
            <button className="btn outline" onClick={() => printStudyPage()}>
              <Printer size={16} />
              Print worksheet
            </button>
            {cls > 0 ? (
              <button className="btn" disabled={busy} onClick={() => run(() => api.launchTicket(id, cls, topic))}>
                Open for class
              </button>
            ) : (
              <button className="btn" onClick={() => nav.go({ name: "classes" })}>
                Create a class first
              </button>
            )}
          </div>
          <small>
            Printing hides the answer keys. Opening a ticket makes it visible to students in the selected class.
          </small>
        </>
      )}
      {view === "results" && (
        <>
          <div className="row between">
            <b>{owner ? "Response overview" : "Your tickets"}</b>
            <button
              className="bare text-link"
              onClick={() => {
                fail("");
                reload((v) => v + 1);
              }}
            >
              <RefreshCw size={15} />
              Refresh
            </button>
          </div>
          {!cls ? (
            <p>Create a class to collect responses.</p>
          ) : !report ? (
            !error && <Loading />
          ) : report.items.length === 0 ? (
            <div className="card">
              No tickets for this class yet.{" "}
              {owner ? "Choose Prepare ticket to start." : "Refresh after your teacher opens a ticket."}
            </div>
          ) : (
            [...report.items].sort((a,b)=>Number(b.id===focus)-Number(a.id===focus)).map((t, i) => (
              <details key={t.id} className="card ticket-view" open={i === 0}>
                <summary>
                  {t.title} · {t.closed ? "Closed" : t.review ? "Submitted" : "Open"}
                </summary>
                <div className="screen">
                  <small>
                    {t.subject} · Ticket #{t.id}
                  </small>
                  {owner ? (
                    <>
                      <Report ticket={t} students={report.students} />
                      {t.count>0&&<button className="btn" onClick={()=>nav.go({name:"reteach",classId:cls,ticket:t.id})}><Lightbulb size={17}/>Plan a 3-minute follow-up</button>}
                      {!t.closed && (
                        <button
                          className="btn outline"
                          disabled={busy}
                          onClick={() => run(() => api.closeTicket(id, cls, t.id))}
                        >
                          Close ticket
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                    <Respond
                      ticket={t}
                      busy={busy}
                      submit={(answers, confidence) =>
                        run(() => api.answerTicket(id, cls, t.id, answers, confidence))
                      }
                    />
                    {t.review && <button className="btn outline" onClick={()=>nav.go({name:"recall"})}>Open daily recall</button>}
                    </>
                  )}
                </div>
              </details>
            ))
          )}
        </>
      )}
    </section>
  );
}
