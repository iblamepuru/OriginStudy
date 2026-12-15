import { stopVoice } from "./platform";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarClock,
  Check,
  Mic,
  Plus,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import { ErrorBox, ListenButton, Loading } from "./ui";
import { Countdown, ReminderOptions } from "./Schedule";
import { useSpeech } from "./speech";
import { request, ist, when, type Props, type Prep, type Turn, type Result } from "./studioApi";

export function TargetCard({ learner, nav }: Props) {
  const [data, show] = useState<Prep>();
  useEffect(() => {
    request<Prep>(learner.id, "placement")
      .then(show)
      .catch(() => {});
  }, [learner.id]);
  return (
    <div className="studio screen">
      <section className="st-hero">
        <small>
          <BriefcaseBusiness size={16} /> PLACEMENT PREP
        </small>
        <h2>{data?.role || "Plan your interview"}</h2>
        {data?.start ? (
          <>
            <span>{when(data.start)}</span>
            <Countdown start={data.start} />
          </>
        ) : (
          <p>Choose a role and rate the skills you want to practise.</p>
        )}
        {data?.ratings.length ? (
          <p>
            First priority · {data.ratings[0].name} · {data.ratings[0].minutes} min/day
          </p>
        ) : null}
        <button className="btn" onClick={() => nav.go({ name: "placement" })}>
          {data?.ratings.length ? "View skill plan & courses" : "Set role & rate skills"}
          <ArrowRight size={17} />
        </button>
      </section>
      <button className="btn outline" onClick={() => nav.go({ name: "liveRound" })}>
        <Mic size={17} />
        HR & technical interview
      </button>
    </div>
  );
}

export function Placement({ learner, nav }: Props) {
  const id = learner.id;
  const [data, set] = useState<Prep>(),
    [edit, toggle] = useState(true),
    [busy, wait] = useState(""),
    [error, fail] = useState(""),
    [source, show] = useState("");
  const [custom, type] = useState("");
  useEffect(() => {
    request<Prep>(id, "placement")
      .then((r) => {
        set(r);
        toggle(!r.ratings.length);
      })
      .catch((e) => fail(e.message));
  }, [id]);
  if (!data) return error ? <ErrorBox error={error} /> : <Loading />;
  const d = data;
  async function run(save: boolean) {
    wait(save ? "Saving…" : "Finding skills…");
    fail("");
    try {
      if (save) {
        const r = await request<Prep>(
          id,
          "placement",
          { ...d, ratings: d.ratings.map(({ name, rating }) => ({ name, rating })) },
          "PUT",
        );
        set(r);
        toggle(false);
        window.dispatchEvent(new Event("planner-change"));
        window.scrollTo(0, 0);
      } else {
        const r = await request<{ skills: string[]; source: string }>(id, "placement/suggest", {
          role: d.role,
        });
        set({
          ...d,
          ratings: r.skills.map((name) => ({
            name,
            rating: d.ratings.find((x) => x.name === name)?.rating || 3,
          })),
        });
        show(r.source);
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait("");
    }
  }
  if (!edit)
    return (
      <div className="screen studio">
        <section className="st-hero">
          <small>INTERVIEW COUNTDOWN</small>
          <h2>{d.role}</h2>
          <span>{when(d.start)}</span>
          <Countdown start={d.start} />
          <button className="btn" onClick={() => toggle(true)}>
            Edit role, ratings or date
          </button>
        </section>
        <ReminderOptions id={id} events={[{ title: d.role, kind: "Interview", start: d.start, marks: 0 }]} />
        <div className="st-top">
          <h2>Daily plan</h2>
          <b>{d.minutes} minutes</b>
        </div>
        <small>
          Each skill gets a weight of 6 minus your rating. Time is rounded to whole minutes with a one-minute
          minimum. Ratings are separate from quiz results.
        </small>
        {d.ratings.map((r, i) => (
          <section className="card" key={r.name}>
            <div className="st-top">
              <b>
                {i + 1}. {r.name}
              </b>
              <strong>{r.minutes} min</strong>
            </div>
            <div className="st-bar">
              <span style={{ width: (100 * (r.minutes || 0)) / d.minutes + "%" }} />
            </div>
            <small>
              Self-rating {r.rating}/5 ·{" "}
              {r.rating < 3
                ? "Study the basics, then solve a worked example."
                : r.rating === 3
                  ? "Practise applying this to a job task."
                  : "Review briefly and rehearse an explanation."}
            </small>
            <SkillLesson id={id} skill={r.name} rating={r.rating} />
            <a target="_blank" rel="noreferrer" href={r.free?.[1]}>
              Free · {r.free?.[0]} ↗
            </a>
            <details>
              <summary>Need another course?</summary>
              <a href={r.paid} target="_blank" rel="noreferrer">
                Compare paid options on Udemy ↗
              </a>
            </details>
            <button className="btn outline" onClick={() => nav.go({ name: "liveRound", skill: r.name })}>
              Practise {r.name}
            </button>
          </section>
        ))}
        <small>
          Course availability, language and prices may change. Check any charges with the provider.
        </small>
      </div>
    );
  return (
    <div className="screen studio">
      <section className="card">
        <h2>Target interview</h2>
        <label>
          Job role
          <input
            maxLength={120}
            value={d.role}
            placeholder="Data analyst"
            onChange={(e) => set({ ...d, role: e.target.value })}
          />
        </label>
        <label>
          Interview date and time · IST
          <input
            type="datetime-local"
            value={d.start}
            min={ist()}
            onChange={(e) => set({ ...d, start: e.target.value })}
          />
        </label>
        <label>
          Daily preparation (minutes)
          <input
            type="number"
            min={15}
            max={600}
            value={d.minutes || ""}
            onChange={(e) => set({ ...d, minutes: +e.target.value })}
          />
        </label>
        <button className="btn" disabled={!!busy || !d.role.trim()} onClick={() => run(false)}>
          <Sparkles size={16} />
          Suggest skills for this role
        </button>
        <small>
          Suggestions replace this draft list. Review them against the actual job description before saving.
        </small>
      </section>
      <section className="card">
        <h2>Rate your skills</h2>
        <small>{source && source + " · "}1 = learning the basics · 5 = confident</small>
        {d.ratings.map((r, i) => (
          <div className="st-event" key={r.name}>
            <div className="st-top">
              <b>{r.name}</b>
              <button
                className="bare circle"
                aria-label={"Remove " + r.name}
                onClick={() => set({ ...d, ratings: d.ratings.filter((_, j) => i !== j) })}
              >
                <Trash2 size={16} />
              </button>
            </div>
            <div className="st-options">
              {[1, 2, 3, 4, 5].map((v) => (
                <button
                  key={v}
                  aria-label={r.name + " " + v}
                  aria-pressed={v === r.rating}
                  onClick={() =>
                    set({ ...d, ratings: d.ratings.map((x, j) => (i === j ? { ...x, rating: v } : x)) })
                  }
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="row">
          <input
            maxLength={120}
            className="grow"
            placeholder="Add a skill"
            value={custom}
            onChange={(e) => type(e.target.value)}
          />
          <button
            className="btn outline"
            disabled={
              !!busy ||
              !custom.trim() ||
              d.ratings.length >= 10 ||
              d.ratings.some((x) => x.name.toLowerCase() === custom.trim().toLowerCase())
            }
            onClick={() => {
              set({ ...d, ratings: [...d.ratings, { name: custom.trim(), rating: 3 }] });
              type("");
            }}
          >
            Add
          </button>
        </div>
        <small>
          Save to update the countdown, interview reminders and matching quiz skills. Past scores stay on your
          profile.
        </small>
        <button
          className="btn"
          disabled={
            !!busy || !d.start || !d.role.trim() || !d.ratings.length || d.minutes < 15 || d.minutes > 600
          }
          onClick={() => run(true)}
        >
          Save placement plan
        </button>
      </section>
      {busy && (
        <div role="status" className="st-status">
          {busy}
        </div>
      )}
      <ErrorBox error={error} />
    </div>
  );
}

export function LiveRound({ learner, initial }: { learner: Props["learner"]; initial?: string }) {
  const [data, load] = useState<Prep>(),
    [mode, pick] = useState(initial ? "Technical" : "HR"),
    [skill, select] = useState(initial || "");
  const [answer, write] = useState(""),
    [turns, add] = useState<Turn[]>([]),
    [result, show] = useState<Result>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const mic = useSpeech(learner.language, (t) => write((a) => (a + " " + t).trim().slice(0, 1200)));
  useEffect(() => {
    request<Prep>(learner.id, "placement")
      .then((r) => {
        load(r);
        if (!initial) select(r.ratings[0]?.name || "");
      })
      .catch((e) => fail(e.message));
  }, [learner.id]);
  async function send() {
    mic.stop();
    stopVoice();
    wait(true);
    fail("");
    const next = result ? [...turns, { question: result.question, answer }] : [];
    try {
      const r = await request<Result>(learner.id, "placement/round", { mode, skill, turns: next });
      add(next);
      show(r);
      write("");
      window.scrollTo(0, 0);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="screen studio">
      <section className="st-hero">
        <small>INTERVIEW PRACTICE</small>
        <h2>{data?.role || "Graduate trainee"}</h2>
        <span>
          {result
            ? mode + " · " + (result.done ? "Complete" : "Question " + (turns.length + 1) + " of 3")
            : "Three questions with adaptive follow-ups"}
        </span>
      </section>
      {!result ? (
        <section className="card">
          <h2>Choose your round</h2>
          <div className="st-options">
            {["HR", "Technical"].map((m) => (
              <button disabled={busy} key={m} aria-pressed={mode === m} onClick={() => pick(m)}>
                {m}
              </button>
            ))}
          </div>
          {mode === "Technical" && (
            <>
              <label>
                Skill to test
                <input
                  value={skill}
                  maxLength={120}
                  list="job-options"
                  placeholder="e.g. SQL"
                  onChange={(e) => select(e.target.value)}
                />
              </label>
              <datalist id="job-options">
                {data?.ratings.map((r) => <option key={r.name} value={r.name} />)}
              </datalist>
            </>
          )}
          <small>
            Use sample answers. Your replies are sent to the server and configured model. Leaving ends this
            round.
          </small>
          <button
            className="btn"
            disabled={!data || busy || (mode === "Technical" && !skill.trim())}
            onClick={send}
          >
            Start interview
          </button>
        </section>
      ) : (
        <>
          {result.feedback && (
            <section className="card">
              <small>{result.done ? "ROUND FEEDBACK" : "COACH FEEDBACK"}</small>
              <p>{result.feedback}</p>
              <small>{result.source}</small>
            </section>
          )}
          {!result.done ? (
            <section className="card">
              <h2>{result.question}</h2>
              <ListenButton text={result.question} lang="en" />
              <label>
                Your answer
                <textarea
                  rows={6}
                  disabled={busy}
                  value={answer}
                  maxLength={1200}
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              {mic.supported && (
                <button
                  className="btn outline"
                  disabled={busy}
                  onClick={mic.listening ? mic.stop : mic.start}
                >
                  {mic.listening ? (
                    <>
                      <Square size={15} />
                      Stop dictation
                    </>
                  ) : (
                    <>
                      <Mic size={16} />
                      Dictate answer
                    </>
                  )}
                </button>
              )}
              {mic.interim}
              <button className="btn" disabled={busy || answer.trim().length < 2} onClick={send}>
                {turns.length === 2 ? "Finish interview" : "Submit answer"}
              </button>
              <small>{result.source} · Feedback is for practice only.</small>
            </section>
          ) : (
            <button
              className="btn"
              onClick={() => {
                show(undefined);
                add([]);
              }}
            >
              New interview
            </button>
          )}
          {turns.length > 0 && (
            <details className="card" open={result.done}>
              <summary>Review answers · {turns.length}</summary>
              {turns.map((t, i) => (
                <div className="st-event" key={i}>
                  <b>{t.question}</b>
                  <p>{t.answer}</p>
                </div>
              ))}
            </details>
          )}
        </>
      )}
      {busy && (
        <div role="status" className="st-status">
          Interviewer is preparing a reply…
        </div>
      )}
      <ErrorBox error={error} />
    </div>
  );
}

function SkillLesson({ id, skill, rating }: { id: string; skill: string; rating: number }) {
  const [result, show] = useState<{
    level: string;
    source: string;
    idea: string;
    example: string;
    exercise: string;
  }>();
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function learn() {
    wait(true);
    fail("");
    try {
      show(
        await request<{ level: string; source: string; idea: string; example: string; exercise: string }>(
          id,
          "placement/lesson",
          { skill },
        ),
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return result ? (
    <div className="st-key">
      <b>{result.level}</b>
      <p>{result.idea}</p>
      <p>{result.example}</p>
      <b>Try it</b>
      <p>{result.exercise}</p>
      <small>{result.source}</small>
    </div>
  ) : (
    <>
      <button className="btn" disabled={busy} onClick={learn}>
        <Sparkles size={16} />
        {busy
          ? "Preparing lesson…"
          : rating <= 2
            ? "Teach me the basics"
            : rating === 3
              ? "Show a worked example"
              : "Quick review"}
      </button>
      <ErrorBox error={error} />
    </>
  );
}
