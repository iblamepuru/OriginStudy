import { device, stopVoice } from "./platform";
import { useState, useEffect } from "react";
import {
  ArrowRight,
  CalendarPlus,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { api, type RecallReview, type RecallSession } from "./api";
import type { Nav } from "./screens";
import { ErrorBox, Loading, ListenButton } from "./ui";
import "./recall.css";

type Props = { id: string; nav: Nav };
const dateText = (iso: string, dayOnly = false) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    ...(dayOnly ? { weekday: "short" } : { day: "numeric", month: "short" }),
  });
const percent = (p: number) => Math.round(p * 100) + "%";

function useSession(id: string) {
  const [data, set] = useState<RecallSession>();
  const [error, fail] = useState("");
  const [version, bump] = useState(0);
  useEffect(() => {
    let live = true;
    api
      .recall(id)
      .then((s) => {
        if (live) set(s);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [id, version]);
  useEffect(() => {
    if (!data) return;
    // Refresh after the server's IST date boundary, including a suspended phone tab.
    const midnight = Date.parse(data.day + "T00:00:00+05:30") + 86400000;
    const check = () => {
      if (Date.now() >= midnight) bump((v) => v + 1);
    };
    const timer = window.setTimeout(check, Math.max(60000, midnight - Date.now() + 1000));
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [data]);
  return {
    data,
    set,
    error,
    fail,
    reload: () => {
      fail("");
      set(undefined);
      bump((v) => v + 1);
    },
  };
}

export function RecallLink({ id, nav }: Props) {
  const { data } = useSession(id);
  const count = data?.done.length || 0;
  return (
    <button className="bare panel recall-link" onClick={() => nav.go({ name: "recall" })}>
      <span className="recall-icon">
        <Target size={24} />
      </span>
      <span className="grow">
        <b>Daily recall</b>
        <small>
          {!data
            ? "Three quick questions"
            : data.next
              ? "Up next · " + data.next.title
              : "See today’s results"}
        </small>
      </span>
      <span className="recall-count">{count} / 3</span>
      <ChevronRight size={19} />
    </button>
  );
}

function Week({ s }: { s: RecallSession }) {
  const count = s.week.reduce((n, d) => n + d.count, 0);
  return (
    <section className="card recall-week">
      <div className="row between">
        <b>Last seven days</b>
        <small>
          {count} {count === 1 ? "answer" : "answers"}
        </small>
      </div>
      <div className="recall-bars">
        {s.week.map((d) => (
          <div
            key={d.day}
            className={d.day === s.day ? "today" : ""}
            aria-label={dateText(d.day) + " · " + d.count + " answers"}
          >
            <span>{d.count}</span>
            {[3, 2, 1].map((n) => (
              <i key={n} className={n <= d.count ? "filled" : ""} />
            ))}
            <small>{d.day === s.day ? "Today" : dateText(d.day, true)}</small>
          </div>
        ))}
      </div>
      <small>Up to three questions a day. Resets at midnight in India.</small>
    </section>
  );
}

function Coach({ r, id, day }: { r: RecallReview; id: string; day: string }) {
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [tip, show] = useState<{ text: string; source: string; lang: string }>();
  async function explain() {
    wait(true);
    fail("");
    try {
      show(await api.recallCoach(id, day, r.topic));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return tip ? (
    <div className="recall-coach" role="status">
      <b>
        <Sparkles size={16} /> {tip.source === "Study notes" ? "From the lesson" : "AI coach"}
      </b>
      <p lang={tip.lang}>{tip.text}</p>
      <div className="row between">
        <small>{tip.source}</small>
        <ListenButton text={tip.text} lang={tip.lang} />
      </div>
    </div>
  ) : (
    <>
      <ErrorBox error={error} />
      <button className="btn outline" disabled={busy} onClick={explain}>
        <Sparkles size={17} />
        {busy ? "Preparing an explanation…" : r.correct ? "Explain another way" : "Explain my mistake"}
      </button>
    </>
  );
}

function Review({ r, id, day, nav }: { r: RecallReview; day: string } & Props) {
  const q = r.question;
  const heading = r.correct
    ? r.confident
      ? "Correct and confident"
      : "Correct, but unsure"
    : r.confident
      ? "Confident miss"
      : "Let’s review this";
  return (
    <>
      <section className="card recall-feedback">
        <div className={"recall-status " + (r.correct ? "yes" : "no")} role="status">
          {r.correct ? <CircleCheck size={19} /> : <RotateCcw size={18} />}
          {heading}
        </div>
        <b>{q.q}</b>
        {!r.correct && (
          <div className="recall-miss">
            <X size={17} /> Your choice · {q.options[r.choice]}
          </div>
        )}
        <div className="recall-answer">
          <Check size={18} />
          {q.options[r.answer]}
        </div>
        <p>{r.why}</p>
        <Coach id={id} r={r} day={day} />
        <button className="bare text-link" onClick={()=>nav.go({name:"workshop",topic:r.topic})}>Explain it in an AI viva <ChevronRight size={16}/></button>
      </section>
      <section className="card recall-change">
        <div className="row between">
          <b>Knowledge estimate</b>
          <small>
            {r.observations} {r.observations === 1 ? "answer" : "answers"}
          </small>
        </div>
        {[r.before, r.after].map((value, i) => (
          <div key={i} className="recall-meter">
            <span>{i ? "Now" : "Before"}</span>
            <div>
              <i style={{ width: percent(value) }} />
            </div>
            <b>{percent(value)}</b>
          </div>
        ))}
        <small>
          {r.confidence === "insufficient evidence"
            ? "Too few answers for a reliable estimate."
            : "Model confidence is " + r.confidence + "."}{" "}
          Course marks stay unchanged.
        </small>
        <div className="row between">
          <span className="row">
            <Clock3 size={16} />
            Next review
          </span>
          <b>{dateText(r.due)}</b>
        </div>
        <button
          className="bare text-link"
          onClick={() =>
            nav.go(
              r.subject === "GATE ECE"
                ? { name: "concept", id: r.topic }
                : { name: "library", topic: r.topic },
            )
          }
        >
          Revisit {r.title}
          <ChevronRight size={16} />
        </button>
      </section>
    </>
  );
}

function calendar(s: RecallSession) {
  // An explicit local download. No profile name, token, subject history or remote calendar access.
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z/, "Z");
  const days = [...new Set(s.upcoming.map((u) => u.due))].slice(0, 7);
  const events = days.flatMap((day) => {
    const d = day.replace(/-/g, "");
    return [
      "BEGIN:VEVENT",
      "UID:originstudy-recall-" + d + "@originstudy.local",
      "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + d,
      "SUMMARY:OriginStudy daily recall",
      "DESCRIPTION:Open Daily recall in OriginStudy to review due topics.",
      "END:VEVENT",
    ];
  });
  const text = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//OriginStudy//Recall//EN",
    ...events,
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  if(device){device.shareCalendar(text);return}
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "OriginStudy-reviews.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export function Recall({ id, nav }: Props) {
  const { data: s, set, error, fail, reload } = useSession(id);
  const [review, show] = useState<RecallReview>();
  const [choice, pick] = useState(-1);
  const [sure, mark] = useState<boolean>();
  const [busy, wait] = useState(false);
  useEffect(() => {
    window.scrollTo(0, 0);
    stopVoice();
  }, [review]);
  useEffect(() => {
    pick(-1);
    mark(undefined);
    show(undefined);
  }, [s?.day]);
  if (!s)
    return error ? (
      <div className="card">
        <ErrorBox error={error} />
        <button className="btn" onClick={reload}>
          Retry
        </button>
      </div>
    ) : (
      <Loading />
    );
  const n = s.next,
    done = s.done;
  const active = review || n;
  const summary = !active;
  const reset = () => {
    pick(-1);
    mark(undefined);
    show(undefined);
    fail("");
  };
  async function submit() {
    if (!s || !n || busy || choice < 0 || sure === undefined) return;
    wait(true);
    fail("");
    try {
      const out = await api.saveRecall(id, s.day, n, choice, sure);
      set(out.session);
      show(out.review);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="screen recall">
      <div className="recall-hero">
        <div className="row between">
          <span>
            <Target size={17} />
            {active?.subject || "Daily results"}
          </span>
          <small>
            {dateText(s.day)} · {done.length}/{s.goal} done
          </small>
        </div>
        <h2>{active?.title || done.filter((r) => r.correct).length + " of " + done.length + " correct"}</h2>
        <div className="recall-segments">
          {Array.from({ length: s.goal }, (_, i) => (
            <i key={i} className={done[i] ? "complete" : i === done.length && n ? "active" : ""} />
          ))}
        </div>
        <p>
          {active
            ? active.reason
            : done.length === s.goal
              ? "You’ve finished today’s questions. Review your answers below."
              : "No more questions are due today."}
        </p>
      </div>
      {error && (
        <div className="card">
          <ErrorBox error={error} />
          <button
            className="btn outline"
            onClick={() => {
              reset();
              reload();
            }}
          >
            Reload session
          </button>
        </div>
      )}
      {review ? (
        <>
          <Review key={review.topic} id={id} nav={nav} r={review} day={s.day} />
          <button className="btn recall-forward" onClick={reset}>
            {n ? "Next question" : "See daily results"}
            <ArrowRight size={18} />
          </button>
        </>
      ) : n ? (
        <section className="card recall-question" key={n.question.id}>
          <div className="row between">
            <small>
              Question {done.length + 1} of {s.goal}
            </small>
            <ListenButton text={[n.question.q, ...n.question.options].join(". ")} lang="en" />
          </div>
          <h2>{n.question.q}</h2>
          <div className="recall-options">
            {n.question.options.map((opt, i) => (
              <button key={i} disabled={busy} aria-pressed={choice === i} onClick={() => pick(i)}>
                <span>{"ABCD"[i]}</span>
                {opt}
              </button>
            ))}
          </div>
          <b>How sure are you?</b>
          <div className="recall-sure">
            {[false, true].map((v) => (
              <button key={String(v)} disabled={busy} aria-pressed={sure === v} onClick={() => mark(v)}>
                {v ? "Confident" : "Unsure"}
              </button>
            ))}
          </div>
          <button className="btn" disabled={busy || sure === undefined || choice < 0} onClick={submit}>
            {busy ? "Checking…" : "Check answer"}
            <ArrowRight size={18} />
          </button>
        </section>
      ) : null}
      {!review && done.length > 0 && (
        <section className="card recall-list">
          <b>Today’s answers</b>
          {done.map((r) => (
            <button className="bare" key={r.topic} onClick={() => show(r)}>
              {r.correct ? (
                <CircleCheck color="#098162" size={21} />
              ) : (
                <RotateCcw size={19} color="#b85517" />
              )}
              <span className="grow">
                {r.title}
                <small>
                  {r.correct ? "Correct" : "Incorrect"} · {r.confident ? "Confident" : "Unsure"}
                </small>
              </span>
              <ChevronRight size={17} />
            </button>
          ))}
        </section>
      )}
      {!review && <Week s={s} />}
      {!review && s.upcoming.length > 0 && (
        <section className="card">
          <b>Upcoming reviews</b>
          {s.upcoming.slice(0, 7).map((item) => (
            <div key={item.title} className="row between">
              <span>{item.title}</span>
              <b style={{ whiteSpace: "nowrap" }}>{dateText(item.due)}</b>
            </div>
          ))}
          <button className="btn outline" onClick={() => calendar(s)}>
            <CalendarPlus size={17} />
            Download calendar file
          </button>
          <small>
            Import the .ics file into your calendar for the next seven review dates. This is a snapshot of
            your current schedule.
          </small>
        </section>
      )}
      {!review && (
        <details className="card">
          <summary>
            <Lightbulb size={16} /> How does my twin choose?
          </summary>
          <p>
            Daily recall prioritises class mistakes, scheduled reviews and practice history. New topics follow
            your exam target ({s.target}). Class responses guide selection without changing your knowledge
            estimate.
          </p>
          <p>
            Each recall answer updates the estimate. A miss or unsure answer puts a topic back in the queue
            tomorrow. Confident correct answers space reviews by 3, 7 and then 14 days. Questions rotate and
            may repeat. These are separate from course revision dates.
          </p>
        </details>
      )}
      {summary && (
        <button className="btn" onClick={nav.home}>
          Back to overview
        </button>
      )}
    </div>
  );
}
