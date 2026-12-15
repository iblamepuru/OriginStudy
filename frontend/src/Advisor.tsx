import { stopVoice } from "./platform";
import {Tools} from "./Studio";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Clock3,
  Compass,
  Copy,
  Lightbulb,
  Mic,
  NotebookPen,
  RefreshCw,
  Sparkles,
  Square,
} from "lucide-react";
import {
  api,
  type Advice,
  type Feedback,
  type Learner,
  type PracticeTopic,
  type Receipt,
  type TeachingPlan,
} from "./api";
import type { Nav } from "./screens";
import { useSpeech } from "./speech";
import { ErrorBox, ListenButton, Loading } from "./ui";
import "./advisor.css";

type Props = { learner: Learner; nav: Nav };
const prompts = {
  student: "What should I study next?",
  teacher: "What should I teach next?",
  interview: "What should I practise next?",
};
export function AdvisorLink({ learner, nav }: Props) {
  const r = learner.role;
  return (
    <>
    {r!=="interview"&&<Tools learner={learner} nav={nav}/>}
    <section className="advisor-banner">
      <div className="ad-motif" aria-hidden="true">
        <Sparkles size={24} />
      </div>
      <div className="grow">
        <small>AI advisor</small>
        <strong>{prompts[r]}</strong>
      </div>
      <div className="ad-actions">
        <button className="btn" onClick={() => nav.go({ name: "advisor" })}>
          Ask advisor
          <ArrowRight size={16} />
        </button>
        {r !== "teacher" && (
          <button className="btn ad-alt" onClick={() => nav.go({ name: "workshop" })}>
            {r === "student" ? (
              <>
                <Mic size={16} />
                AI viva
              </>
            ) : (
              <>
                <NotebookPen size={16} />
                Answer workshop
              </>
            )}
          </button>
        )}
      </div>
    </section></>
  );
}

function Source({ r }: { r: Receipt }) {
  return (
    <small className="ad-source">
      <span>{r.source}</span>
      <span>
        {r.generated ? (r.cached ? "Cached" : "Generated") : "Model fallback"} · {(r.ms / 1000).toFixed(1)} s
      </span>
    </small>
  );
}

function ModelHint() {
  const [state, status] = useState<string>();
  useEffect(() => {
    api
      .modelStatus()
      .then((r) => status(r.state === "ready" ? r.model || "Model connected" : "Built-in guidance"))
      .catch(() => status("Model status unavailable"));
  }, []);
  return (
    <small className="ad-model">
      <Sparkles size={15} />
      {state || "Checking model…"}
    </small>
  );
}

export function Advisor({ learner, nav }: Props) {
  const [goal, setGoal] = useState("priority"),
    [minutes, setMinutes] = useState(10);
  const [result, show] = useState<Advice>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const role = learner.role;
  async function ask() {
    wait(true);
    fail("");
    try {
      show(await api.advise(learner.id, minutes, goal));
      window.scrollTo(0, 0);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const labels =
    role === "teacher" ? ["Top priority", "Teach", "Assess"] : ["Top priority", "Practise", "Check gaps"];
  return (
    <div className="screen advice">
      {!result ? (
        <section className="card">
          <ModelHint />
          <h2>{prompts[role]}</h2>
          <p>
            {role === "student"
              ? "Use my daily recall, class checks and exam target to suggest a study task."
              : role === "teacher"
                ? "Use results from my latest answered exit ticket. Without responses, suggest a way to check understanding."
                : "Use my job skills, measured gaps and last mock panel to choose a rehearsal."}
          </p>
          <b>What’s your goal?</b>
          <div className="ad-choices">
            {["priority", "practice", "check"].map((g, i) => (
              <button key={g} disabled={busy} aria-pressed={goal === g} onClick={() => setGoal(g)}>
                {labels[i]}
              </button>
            ))}
          </div>
          <b>Time available</b>
          <div className="ad-choices">
            {[5, 10, 20].map((n) => (
              <button key={n} disabled={busy} aria-pressed={minutes === n} onClick={() => setMinutes(n)}>
                {n} min
              </button>
            ))}
          </div>
          <ErrorBox error={error} />
          <button className="btn" disabled={busy} onClick={ask}>
            <Sparkles size={18} />
            {busy ? "Comparing options…" : "Recommend a next step"}
          </button>
          <small>
            Uses activity summaries. No names or answer transcripts go into this recommendation. You choose
            which task to open.
          </small>
        </section>
      ) : (
        <>
          <section className="card ad-decision">
            <div className="row between">
              <b className="ad-caption">
                <Compass size={18} />
                Suggested next step
              </b>
              <span className="ad-duration">
                <Clock3 size={14} /> {result.selected.minutes} min
              </span>
            </div>
            <h2>{result.selected.title}</h2>
            <div className="ad-fact">
              <b>Why this task?</b>
              <p>{result.selected.evidence}</p>
            </div>
            <div>
              <b>Check your progress</b>
              <p lang={result.lang}>{result.finish}</p>
            </div>
            <button className="btn" onClick={() => nav.go(result.selected.route)}>
              Open suggested task
              <ArrowRight size={18} />
            </button>
            <Source r={result} />
          </section>
          <section className="card">
            <b>Other options within {minutes} minutes</b>
            {result.alternatives.map((a) => (
              <button key={a.title} className="bare ad-option" onClick={() => nav.go(a.route)}>
                <span className="grow">
                  {a.title}
                  <small>{a.evidence}</small>
                </span>
                <small>{a.minutes} min</small>
                <ChevronRight size={18} />
              </button>
            ))}
          </section>
          <button className="btn outline" onClick={() => show(undefined)}>
            <RefreshCw size={16} />
            Change goal or time
          </button>
        </>
      )}
    </div>
  );
}

function DraftFeedback({ report, student, first }: { report: Feedback; student: boolean; first?: Feedback }) {
  const points = report.metrics;
  return (
    <section className="card ad-response">
      <b className="ad-caption">
        <Sparkles size={17} />
        {report.generated
          ? first
            ? "Revision feedback"
            : "Coach feedback"
          : student
            ? "Study notes"
            : "Interview rubric"}
      </b>
      <p lang={report.lang}>{report.feedback}</p>
      <div className="ad-fact">
        <b>{first ? "Practise next" : student ? "Follow-up question" : "Before you revise"}</b>
        <p lang={report.lang}>{report.next}</p>
      </div>
      {points && (
        <div className="ad-metrics">
          <div className="row between">
            <b>Keyword coverage</b>
            <strong>
              {first?.metrics && first.metrics.coverage + " → "}
              {points.coverage}/100
            </strong>
          </div>
          {points.points.map((p) => (
            <div className="row between" key={p.label}>
              <span>{p.label}</span>
              <small data-status={p.status}>{p.status}</small>
            </div>
          ))}
          <small>
            Calculated from English keywords. Coverage cannot verify accuracy or predict hiring outcomes.
          </small>
        </div>
      )}
      <details>
        <summary>{student ? "View lesson reference" : "See interview criteria"}</summary>
        <p>{report.reference}</p>
      </details>
      <ListenButton text={report.feedback + " " + report.next} lang={report.lang} />
      <Source r={report} />
    </section>
  );
}
type Attempt = { text: string; report: Feedback };

function Session({ item, learner }: { item: PracticeTopic; learner: Learner }) {
  const student = learner.role === "student";
  const [draft, write] = useState(""),
    [history, save] = useState<Attempt[]>([]);
  const [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [editing, edit] = useState(true);
  const speech = useSpeech(student ? learner.language : "en", (t) =>
    write((s) => (s + " " + t).trim().slice(0, 1000)),
  );
  const first = history[0],
    last = history[history.length - 1];
  function reset() {
    write("");
    save([]);
    edit(true);
    fail("");
    stopVoice();
    window.scrollTo(0, 0);
  }
  async function submit() {
    if (!draft.trim() || busy) return;
    wait(true);
    fail("");
    try {
      const report = await api.assessDraft(
        learner.id,
        item.id,
        draft.trim(),
        first?.text,
        first?.report.next,
      );
      save((h) => [...h, { text: draft.trim(), report }]);
      edit(false);
      window.scrollTo(0, 0);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <section className="ad-question">
        <small>
          {student ? item.title : item.group} ·{" "}
          {history.length === 2
            ? "Review"
            : history.length === 1 && editing
              ? "Second attempt"
              : "First attempt"}
        </small>
        <h2>{item.prompt}</h2>
        <ListenButton text={item.prompt} lang="en" />
      </section>
      {editing ? (
        <section className="card">
          {first && (
            <div className="ad-fact">
              <b>{student ? "Answer the follow-up" : "Strengthen your original answer"}</b>
              <p lang={first.report.lang}>{first.report.next}</p>
              <p>{first.report.feedback}</p>
            </div>
          )}
          <label className="field">
            {student ? "Explain in your own words" : "Your draft in English"}
            <textarea
              rows={5}
              maxLength={1000}
              value={draft}
              disabled={busy}
              onChange={(e) => write(e.target.value)}
              placeholder={student ? "Start with what you know…" : "Describe a real example…"}
            />
          </label>
          {speech.interim && <span className="muted">{speech.interim}</span>}
          <div className="row between">
            <small>{draft.length}/1000</small>
            {speech.supported && (
              <button
                className="btn small outline"
                disabled={busy}
                onClick={speech.listening ? speech.stop : speech.start}
              >
                {speech.listening ? (
                  <>
                    <Square size={16} />
                    Stop
                  </>
                ) : (
                  <>
                    <Mic size={16} />
                    Dictate
                  </>
                )}
              </button>
            )}
          </div>
          <ErrorBox error={error} />
          <button
            className="btn"
            disabled={busy || speech.listening || draft.trim().length < 5 || first?.text === draft.trim()}
            onClick={submit}
          >
            <Sparkles size={18} />
            {busy ? "Reviewing…" : first ? "Review second attempt" : "Get feedback"}
          </button>
          {first && (
            <button
              className="bare text-link"
              disabled={busy || speech.listening}
              onClick={() => edit(false)}
            >
              Back to feedback
            </button>
          )}
          <small>
            Use sample details. Submitting sends your text to the server and configured model. Dictation may
            use browser speech services. The app keeps drafts on this screen only. Scores and progress stay
            unchanged.
          </small>
        </section>
      ) : (
        <>
          <DraftFeedback
            report={last.report}
            student={student}
            first={history.length > 1 ? first.report : undefined}
          />
          {history.length === 1 && (
            <button
              className="btn"
              onClick={() => {
                write(student ? "" : first.text);
                edit(true);
                window.scrollTo(0, 0);
              }}
            >
              {student ? "Answer follow-up" : "Revise my answer"}
              <ArrowRight size={17} />
            </button>
          )}
          <section className="card">
            {history.map((a, i) => (
              <div key={i}>
                <b>{i === 0 ? "First answer" : "Second answer"}</b>
                <p className="ad-draft">{a.text}</p>
              </div>
            ))}
            <button className="btn outline" onClick={reset}>
              <RefreshCw size={16} />
              Start over
            </button>
          </section>
        </>
      )}
    </>
  );
}

export function Workshop({ learner, initial }: { learner: Learner; initial?: string }) {
  const [items, setItems] = useState<PracticeTopic[]>([]),
    [id, choose] = useState(""),
    [error, fail] = useState("");
  useEffect(() => {
    api
      .practiceTopics(learner.id)
      .then((d) => {
        setItems(d.items);
        choose(d.items.some((x) => x.id === initial) ? initial! : d.suggested);
      })
      .catch((e) => fail(e.message));
  }, [learner.id, initial]);
  const active = items.find((x) => x.id === id);
  if (!active) return error ? <ErrorBox error={error} /> : <Loading />;
  return (
    <div className="screen advice">
      <div className="card ad-picker">
        <div className="row between">
          <ModelHint />
          <small>{items.length} prompts</small>
        </div>
        <label className="field">
          {learner.role === "student" ? "Topic" : "Question"}
          <select
            value={id}
            onChange={(e) => {
              stopVoice();
              choose(e.target.value);
            }}
          >
            {Array.from(new Set(items.map((x) => x.group))).map((g) => (
              <optgroup key={g} label={g}>
                {items
                  .filter((x) => x.group === g)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.title}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <small>Changing the prompt clears this session.</small>
      </div>
      <Session key={id} learner={learner} item={active} />
    </div>
  );
}

export function Reteach({ learner, classId, ticket }: { learner: Learner; classId: number; ticket: number }) {
  const [plan, show] = useState<TeachingPlan>(),
    [error, fail] = useState(""),
    [retry, again] = useState(0),
    [copied, copy] = useState("");
  useEffect(() => {
    let live = true;
    api
      .reteach(learner.id, classId, ticket)
      .then((d) => {
        if (live) show(d);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [learner.id, classId, ticket, retry]);
  if (!plan)
    return (
      <section className="card" role="status">
        {error ? (
          <>
            <ErrorBox error={error} />
            <button
              className="btn outline"
              onClick={() => {
                fail("");
                again((n) => n + 1);
              }}
            >
              Retry
            </button>
          </>
        ) : (
          <>
            <b className="ad-caption">
              <Sparkles size={18} />
              Preparing your three-minute plan…
            </b>
            <small>Using the lesson and class totals. Student names stay out of the request.</small>
          </>
        )}
      </section>
    );
  const f = plan.focus;
  const steps = [
    ["Explain", plan.explain],
    ["Pair up", plan.pair],
    ["Check understanding", plan.check],
  ];
  const text = steps.map(([k, v], i) => i + 1 + ". " + k + "\n" + v).join("\n\n");
  return (
    <div className="screen advice">
      <section className="ad-question">
        <small>
          {plan.className} · Ticket #{ticket}
        </small>
        <h2>
          {plan.mode} {plan.title}
        </h2>
        <p>
          Question {f.index} · {f.missed} of {f.count} incorrect · {f.confident} confident{" "}
          {f.confident === 1 ? "error" : "errors"}
        </p>
      </section>
      <section className="card">
        <b className="ad-caption">
          <Lightbulb size={18} />
          Three-minute teaching plan
        </b>
        {steps.map(([label, value], i) => (
          <div className="ad-step" key={i}>
            <span>{i + 1}</span>
            <div>
              <div className="row between">
                <b>{label}</b>
                <small>1 min</small>
              </div>
              <p lang={plan.lang}>{value}</p>
            </div>
          </div>
        ))}
        <Source r={plan} />
        <div className="ad-actions">
          <button
            className="btn"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                copy("Copied");
              } catch {
                copy("Select the plan text to copy it.");
              }
            }}
          >
            {copied === "Copied" ? <Check size={16} /> : <Copy size={16} />}Copy plan
          </button>
          <ListenButton text={steps.map((x) => x[1]).join(". ")} lang={plan.lang} />
        </div>
        {copied && <small role="status">{copied}</small>}
        <small>Review before teaching. Nothing is sent to your class.</small>
      </section>
      <section className="card">
        <b>What the class answered</b>
        <p>{f.q}</p>
        {f.distractor && <p>Most common wrong answer · {f.distractor}</p>}
        <div className="ad-fact">
          <b>Answer key · {f.key}</b>
          <p>{f.why}</p>
        </div>
      </section>
    </div>
  );
}
