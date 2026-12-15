import { useState, useEffect } from "react";
import { Mic, Square, Timer, ChevronRight, Sparkles, Check, Minus } from "lucide-react";
import { api, newRequestId, type PanelAnswer, type PanelSetup, type PanelResult, type Learner } from "./api";
import { ErrorBox, Loading, ListenButton } from "./ui";
import { useSpeech } from "./speech";

function Prompt({
  question,
  index,
  send,
  back,
  busy,
}: {
  question: { label: string; q: string };
  index: number;
  send: (a: PanelAnswer) => void;
  back: () => void;
  busy: boolean;
}) {
  const [started] = useState(Date.now);
  const [elapsed, set] = useState(0);
  const [text, write] = useState("");
  const speech = useSpeech("en", (chunk) => write((t) => (t + " " + chunk).trim().slice(0, 4000)));
  const age = () => Math.max(0, Math.floor((Date.now() - started) / 1000));
  useEffect(() => {
    const timer = setInterval(() => set(age()), 250);
    return () => clearInterval(timer);
  }, [started]);
  return (
    <div className="screen">
      <div className="round-stage">
        <div className="row between">
          <span>Question {index + 1} of 3</span>
          <strong className="round-clock">
            <Timer size={17} />
            {elapsed > 60 ? "+" + (elapsed - 60) : 60 - elapsed} s
          </strong>
        </div>
        <div className="round-track">
          <i style={{ width: Math.min(100, (elapsed * 100) / 60) + "%" }} />
        </div>
        <small>{question.label}</small>
        <h2>{question.q}</h2>
        <ListenButton text={question.q} lang="en" />
        {elapsed >= 60 && <small>Time target reached. Finish your thought when ready.</small>}
      </div>
      <div className="card">
        <label className="field">
          Your answer
          <textarea
            value={text}
            disabled={busy}
            maxLength={4000}
            onChange={(e) => write(e.target.value)}
            rows={6}
            placeholder="Type your answer in English…"
          />
        </label>
        {speech.interim && <span className="muted small">{speech.interim}</span>}
        <div className="row between">
          <small>{text.trim().split(/\s+/).filter(Boolean).length} words</small>
          {speech.supported && (
            <button
              className="btn small outline"
              disabled={busy}
              onClick={speech.listening ? speech.stop : speech.start}
            >
              {speech.listening ? (
                <>
                  <Square size={16} />
                  Stop dictation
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
        <button
          className="btn"
          disabled={!text.trim() || speech.listening || busy}
          onClick={() => send({ text: text.trim(), elapsed: Math.min(age(), 86400) })}
        >
          {busy ? "Scoring…" : index === 2 ? "Finish and review" : "Next question"}
          <ChevronRight size={16} />
        </button>
        <button className="bare text-link" disabled={busy} onClick={back}>
          End without saving
        </button>
      </div>
    </div>
  );
}

function Review({
  id,
  round,
  prior,
  retry,
  done,
}: {
  id: string;
  round: PanelResult;
  prior?: PanelResult;
  retry: () => void;
  done: () => void;
}) {
  const [drill, set] = useState<{ text: string; source: string }>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const weakest = round.review.reduce((a, b) => (a.score <= b.score ? a : b));
  const change = round.score - (prior?.score || 0);
  async function request() {
    wait(true);
    fail("");
    try {
      set(await api.drill(id, round.id));
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="round-stage">
        <span>Practice score · {round.review[1].label}</span>
        <div className="row between">
          <strong className="round-total">
            {round.score}
            <small> / 100</small>
          </strong>
          {prior && (
            <span>
              {change > 0 ? "+" : ""}
              {change} vs previous
            </span>
          )}
        </div>
        <small>Average keyword coverage across three answers. Timing and fillers do not affect your score.</small>
      </div>
      <div className="card">
        <b>Practise next · {weakest.label}</b>
        <span>{weakest.tip || "Try a different example and explain the impact."}</span>
        <ErrorBox error={error} />
        {drill ? (
          <div className="round-note">
            <Sparkles size={18} />
            <span>
              {drill.text}
              <small>{drill.source}</small>
            </span>
          </div>
        ) : (
          <button className="btn outline" disabled={busy} onClick={request}>
            <Sparkles size={17} />
            {busy ? "Preparing exercise…" : "Get a 30-second drill"}
          </button>
        )}
      </div>
      {round.review.map((r, i) => (
        <div className="card" key={r.label}>
          <div className="row between">
            <b>
              {i + 1}. {r.label}
            </b>
            <strong>{r.score}/100</strong>
          </div>
          <span>{r.q}</span>
          <small>
            {r.elapsed} s elapsed · {r.words} words · {r.fillers} fillers
          </small>
          {r.points.map((p) => (
            <span key={p.point} className="round-point">
              {p.status === "covered" ? <Check size={16} /> : <Minus size={16} />}
              <span className="grow">{p.point}</span>
              <small>{p.status}</small>
            </span>
          ))}
          {r.tip && <span className="round-note">{r.tip}</span>}
        </div>
      ))}
      <div className="round-actions">
        <button className="btn" onClick={retry}>
          Repeat panel
        </button>
        <button className="btn outline" onClick={done}>
          Skill selection
        </button>
      </div>
    </>
  );
}

export function Panel({ learner }: { learner: Learner }) {
  const [data, setData] = useState<PanelSetup>(),
    [skill, choose] = useState("");
  const [running, start] = useState(false),
    [busy, wait] = useState(false);
  const [answers, record] = useState<PanelAnswer[]>([]),
    [key, setKey] = useState("");
  const [result, show] = useState<PanelResult>(),
    [error, fail] = useState("");
  useEffect(() => {
    api
      .setupPanel(learner.id)
      .then((d) => {
        setData(d);
        choose(d.suggested);
      })
      .catch((e) => fail(e.message));
  }, [learner.id]);
  const selected = data?.options.find((x) => x.id === skill);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [running, answers.length, result]);
  if (!data || !selected) return error ? <ErrorBox error={error} /> : <Loading />;
  function reset(run: boolean) {
    fail("");
    record([]);
    setKey(newRequestId());
    show(undefined);
    start(run);
  }
  async function answer(a: PanelAnswer) {
    const all = [...answers, a];
    if (all.length < 3) {
      record(all);
      return;
    }
    wait(true);
    fail("");
    try {
      const row = await api.finishPanel(learner.id, skill, key, all);
      setData(
        (d) =>
          d && {
            ...d,
            options: d.options.map((s) =>
              s.id !== skill
                ? s
                : { ...s, history: [row, ...s.history.filter((r) => r.id !== row.id)].slice(0, 5) },
            ),
          },
      );
      show(row);
      start(false);
      record([]);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="screen rounds">
      <ErrorBox error={error} />
      {running ? (
        <Prompt
          key={answers.length}
          index={answers.length}
          question={selected.questions[answers.length]}
          busy={busy}
          send={answer}
          back={() => reset(false)}
        />
      ) : result ? (
        <Review
          id={learner.id}
          round={result}
          prior={selected.history[selected.history.findIndex((r) => r.id === result.id) + 1]}
          retry={() => reset(true)}
          done={() => reset(false)}
        />
      ) : (
        <>
          <div className="round-stage">
            <div className="row">
              <Timer size={18} /> 3 questions · 60 seconds each
            </div>
            <h2>Rehearse a full round</h2>
            <span>
              Introduce yourself, explain a skill and reflect on a weakness. The timer is a guide. You decide when
              to move on.
            </span>
          </div>
          <div className="card">
            <label className="field">
              Skill to practise
              <select value={skill} onChange={(e) => choose(e.target.value)}>
                {data.options.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.id === data.suggested ? " · suggested" : ""}
                  </option>
                ))}
              </select>
            </label>
            {skill === data.suggested && <small>{data.reason}</small>}
            <button className="btn" onClick={() => reset(true)}>
              Start panel
              <ChevronRight size={17} />
            </button>
            <small>
              Type or dictate in English. Browser speech services may process audio. Only rubric results and
              delivery counts are saved to panel history. These practice scores stay separate from readiness.
            </small>
          </div>
          <section className="card">
            <b>Recent rounds · {selected.name}</b>
            {selected.history.length === 0 ? (
              <span className="muted small">Finish your first round to start comparing scores.</span>
            ) : (
              selected.history.map((r) => (
                <button className="bare subject-row" key={r.id} onClick={() => show(r)}>
                  <span className="grow">
                    {new Date(r.at).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <b>{r.score}/100</b>
                  <ChevronRight size={17} />
                </button>
              ))
            )}
          </section>
        </>
      )}
    </section>
  );
}
