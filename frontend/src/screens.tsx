import { useEffect, useMemo, useRef, useState } from "react";
import {
  api, newRequestId,
  type ExplainResponse, type Learner, type Lesson, type Question, type QuizStart, type QuizStep, type Roadmap, type Trace, type Track,
} from "./api";
import { SamplingSim } from "./SamplingSim";
import { t } from "./i18n";
import { gateDate, gateSite } from "./Profiles";
import { useSpeech } from "./speech";
import { ActionCard, ErrorBox, ListenButton, MasteryBar, RouteChip, StatusChip } from "./ui";

export type Screen =
  | {name:"studio";preset?:number;subject?:string} | {name:"schedule";subject?:string}
  | {name:"placement"} | {name:"liveRound";skill?:string}
  | {name:"advisor"} | {name:"workshop";topic?:string} | {name:"reteach";classId:number;ticket:number}
  | {name:"recall"} | {name:"tickets";classId?:number;ticket?:number} | {name:"panel"}
  | { name: "lab" } | { name: "focus" } | { name: "home" } | { name: "diagnostic" } | { name: "concept"; id: string } | { name: "trace"; id: string }
  | { name: "lesson"; id: string; method?: string } | { name: "explain"; id: string } | { name: "quiz"; id: string }
  | { name: "agent" } | { name: "device" } | { name: "twin" } | { name: "timeline" } | { name: "whatif" }
  | { name: "mentor" } | { name: "tutor"; topic?:string; prompt?:string } | {name:"library"; topic?:string; subject?:string} | { name: "more" } | { name: "flashcards" } | { name: "snap" }
  | { name: "lecture" } | { name: "reminders" } | { name: "notifications" } | { name: "classes" }
  | { name: "class"; id: number } | { name: "test"; classId: number; postId: number } | { name: "attendance"; classId: number }
  | { name: "dashboard"; classId: number } | { name: "teach" } | { name: "grading" } | { name: "pocket" }
  | { name: "pocketJoin" } | { name: "coach" } | { name: "mock"; skill?: string } | { name: "skillQuiz"; skill: string }
  | { name: "insights"; classId: number } | { name: "itemAnalysis"; classId: number; postId: number }
  | { name: "report"; classId: number; studentId: string } | { name: "resume" } | { name: "stories" } | { name: "hr" }
  | { name: "readiness" };

export interface Nav { go: (s: Screen) => void; back: () => void; home: () => void }

export const LANGS: [string, string][] = [
  ["en", "English"], ["hi", "हिन्दी Hindi"], ["ta", "தமிழ் Tamil"], ["te", "తెలుగు Telugu"], ["kn", "ಕನ್ನಡ Kannada"],
  ["ml", "മലയാളം Malayalam"], ["bn", "বাংলা Bengali"], ["mr", "मराठी Marathi"], ["gu", "ગુજરાતી Gujarati"],
];

// --------------------------------------------------------------------------- //
export function Onboarding({ onDone }: { onDone: (l: Learner, demo: boolean) => void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<"student" | "teacher" | "interview">("student");
  const [language, setLanguage] = useState("en");
  const [examDate, setExamDate] = useState(gateDate);
  const [daily, setDaily] = useState(30);
  const [goal, setGoal] = useState("");
  const [examLink, setExamLink] = useState(gateSite);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [track, setTrack] = useState("gate-ece");
  const [suggested, setSuggested] = useState<{ id: string; name: string; installed: boolean }[] | null>(null);
  const [subjects, setSubjects] = useState("Signals and Systems");
  const [classList, setClassList] = useState("ECE 3rd year A");
  const [job, setJob] = useState("Graduate Engineer Trainee, Embedded Systems");
  const [interviewDate, setInterviewDate] = useState(() => new Date(Date.now() + 21 * 864e5).toISOString().slice(0, 10));
  const [hours, setHours] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.tracks().then(r => setTracks(r.tracks)).catch(() => undefined); }, []);

  async function suggest() {
    try {
      const r = await api.suggestTrack(goal);
      setSuggested(r.suggestions);
      const first = r.suggestions[0];
      if (first) chooseTrack(first.id);
    } catch (e) { setError((e as Error).message); }
  }

  function chooseTrack(id:string) {
    setTrack(id);
    setExamLink(id.startsWith("gate-") ? gateSite : "");
    setExamDate(id.startsWith("gate-") ? gateDate : "");
  }
  async function start(demo: boolean) {
    setBusy(true); setError(null);
    const split = (v: string) => v.split(",").map(x => x.trim()).filter(Boolean);
    const profile = role === "student" ? { goal, exam_target:track, exam_source_url: examLink.trim() }
      : role === "teacher" ? { subjects: split(subjects), classes: split(classList) }
      : { target_job: job, interview_date: interviewDate, hours_per_day: hours };
    const fallback = role === "teacher" ? "Meena" : role === "interview" ? "Arjun" : "Ravi";
    try {
      const l = await api.createLearner({ name: name.trim() || fallback, role, language, profile,
        ...(role === "student" ? { exam_date: examDate, daily_minutes: daily } : {}) });
      if (demo && role === "student") await api.demoSeed(l.id);
      onDone(l, demo);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="screen onboarding">
      <div className="hero">
        <img width="48" src="/mark.svg" alt=""/>
        <h1>OriginStudy</h1>
        <p>Learn every idea from its origin, in your own language.</p>
      </div>
      <div className="card">
        <div className="card-title">I am a…</div>
        <div className="segmented">
          {([["student", "Student"], ["teacher", "Teacher"], ["interview", "Interview"]] as const).map(([v, label]) => (
            <button key={v} className={role === v ? "on" : ""} onClick={() => setRole(v)}>{label}</button>
          ))}
        </div>
        <label className="field">Your name<input value={name} onChange={e => setName(e.target.value)}
          placeholder={role === "teacher" ? "Meena" : role === "interview" ? "Arjun" : "Ravi"} /></label>
        <label className="field">App language
          <select value={language} onChange={e => setLanguage(e.target.value)}>
            {LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>

        {role === "student" && <>
          <p className="muted small">Choose an exam to get a study plan and suggested subjects. Explore 19 subjects in the library, plus the GATE ECE course.</p>
          <label className="field">What are you preparing for? (optional)
            <input value={goal} onChange={e => setGoal(e.target.value)} placeholder="e.g. M.Tech in signal processing through GATE" /></label>
          <button className="btn small outline" disabled={goal.trim().length < 2} onClick={suggest}>✨ Suggest a track</button>
          {suggested && <div className="small">{suggested.length ? <>Suggested: {suggested.map(s =>
            <span key={s.id} className="chip">{s.name}{s.installed ? "" : " · library"}</span>)}
            <div className="muted">Choose a suggested goal or select another below.</div></> : "No match; choose below."}</div>}
          <label className="field">Exam track
            <select value={track} onChange={e => chooseTrack(e.target.value)}>
              {tracks.map(tk => <option key={tk.id} value={tk.id}>{tk.name}{tk.installed ? "" : " · library"}</option>)}
            </select></label>
          <label className="field">Exam date<input type="date" value={examDate} onChange={e => setExamDate(e.target.value)} /></label>
          <label className="field">Official exam notice link (optional)
            <input value={examLink} onChange={e => setExamLink(e.target.value)} placeholder="https://… (from the exam's official site)" /></label>
          <label className="field"><span>Daily study time: <b>{daily} min</b></span>
            <input type="range" min={10} max={180} step={5} value={daily} onChange={e => setDaily(Number(e.target.value))} /></label>
          <ErrorBox error={error} />
          <button className="btn full" disabled={busy || !examDate} onClick={() => start(false)}>{track==="gate-ece"? t("diagnostic", language):"Open exam mentor"}</button>
          <button className="btn full outline" disabled={busy || !examDate || track!=="gate-ece"} onClick={() => start(true)}>Load demo student (illustrative)</button>
        </>}

        {role === "teacher" && <>
          <label className="field">Subjects (comma-separated)<input value={subjects} onChange={e => setSubjects(e.target.value)} /></label>
          <label className="field">Classes you teach (comma-separated)<input value={classList} onChange={e => setClassList(e.target.value)} /></label>
          <ErrorBox error={error} />
          <button className="btn full" disabled={busy} onClick={() => start(false)}>Start teaching</button>
        </>}

        {role === "interview" && <>
          <label className="field">Target job<input value={job} onChange={e => setJob(e.target.value)} /></label>
          <label className="field">Interview date<input type="date" value={interviewDate} onChange={e => setInterviewDate(e.target.value)} /></label>
          <label className="field"><span>Hours per day: <b>{hours}</b></span>
            <input type="range" min={0.5} max={8} step={0.5} value={hours} onChange={e => setHours(Number(e.target.value))} /></label>
          <ErrorBox error={error} />
          <button className="btn full" disabled={busy} onClick={() => start(false)}>Start interview prep</button>
        </>}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function Diagnostic({ learnerId, nav }: { learnerId: string; nav: Nav }) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.diagnostic(learnerId).then(r => setQuestions(r.questions)).catch(e => setError(e.message)); }, [learnerId]);
  const q = questions[i];

  async function choose(choice: number) {
    const next = { ...answers, [q.id]: choice };
    setAnswers(next);
    if (i + 1 < questions.length) { setI(i + 1); return; }
    try { await api.submitDiagnostic(learnerId, next); nav.home(); } catch (e) { setError((e as Error).message); }
  }

  if (!q) return <div className="screen"><ErrorBox error={error} />{!error && <p className="muted">Loading…</p>}</div>;
  return (
    <div className="screen">
      <div className="progress"><div style={{ width: `${(i / questions.length) * 100}%` }} /></div>
      <p className="muted small">Question {i + 1} of {questions.length} · {q.concept}</p>
      <h2 className="question">{q.q}</h2>
      <div className="options">
        {q.options.map((o, k) => <button key={k} className="option" onClick={() => choose(k)}>{o}</button>)}
      </div>
      <ErrorBox error={error} />
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function ConceptScreen({ learnerId, id, nav }: { learnerId: string; id: string; nav: Nav }) {
  const [map, setMap] = useState<Roadmap | null>(null);
  useEffect(() => { api.roadmap(learnerId).then(setMap); }, [learnerId, id]);
  const node = map?.nodes.find(n => n.id === id);
  if (!node) return <div className="screen"><p className="muted">Loading…</p></div>;
  return (
    <div className="screen">
      <h2>{node.title}</h2>
      <div className="row between"><StatusChip status={node.status} /><span className="big">{node.mastery ?? "–"}<small>/100</small></span></div>
      <MasteryBar value={node.mastery} />
      {node.status === "locked" && <div className="card info">This concept builds on something you haven't mastered yet. Trace it to its origin to see where to start.</div>}
      {node.status !== "mastered" &&
        <button className="btn full accent" onClick={() => nav.go({ name: "trace", id })}>🌱 Trace to origin</button>}
      <button className="btn full" onClick={() => nav.go({ name: "lesson", id })}>Learn: micro-lesson</button>
      <button className="btn full outline" onClick={() => nav.go({ name: "explain", id })}>🎙️ Explain it back</button>
      <button className="btn full outline" onClick={() => nav.go({ name: "quiz", id })}>Adaptive quiz</button>
      <p className="muted small">Mastered = score ≥ 80, at least one hard question right, and an explain-back that covers every key point.</p>
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function TraceScreen({ learnerId, id, nav }: { learnerId: string; id: string; nav: Nav }) {
  const [t, setT] = useState<Trace | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.trace(learnerId, id).then(setT).catch(e => setError(e.message)); }, [learnerId, id]);
  if (!t) return <div className="screen"><ErrorBox error={error} /></div>;
  const chain = [...t.chain].reverse();
  const first = t.chain.find(c => c.id === t.first_gap);
  return (
    <div className="screen">
      <h2>Origin Trace</h2>
      <p className="muted">Walking down from <b>{chain[0].title}</b> to find the first concept you haven't mastered.</p>
      <div className="trace">
        {chain.map(c => (
          <div key={c.id} className={`trace-step status-${c.status} ${c.id === t.first_gap ? "origin" : ""}`}>
            <span className="dot" aria-hidden />
            <span className="node-title">{c.title}</span>
            <span className="node-side">{c.mastery ?? "–"} <StatusChip status={c.status} /></span>
            {c.id === t.first_gap && <span className="origin-tag">Start here</span>}
          </div>
        ))}
      </div>
      {first ? <>
        <div className="card info">Teach order: {t.teach_order.map(cid => t.chain.find(c => c.id === cid)?.title).join(" → ")}</div>
        <button className="btn full accent" onClick={() => nav.go({ name: "lesson", id: first.id })}>Start at {first.title}</button>
      </> : <div className="card info">Every concept on this path is mastered.</div>}
      <RouteChip route={t.route} />
    </div>
  );
}

// --------------------------------------------------------------------------- //
const METHOD_LABEL: Record<string, string> = { analogy: "Analogy", step_by_step: "Step by step", memory_trick: "Memory trick" };

export function LessonScreen({ learnerId, id, method, nav, lang }: { lang: string; learnerId: string; id: string; method?: string; nav: Nav }) {
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [m, setM] = useState<string | undefined>(method);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setLesson(null); api.lesson(learnerId, id, m).then(setLesson).catch(e => setError(e.message)); }, [learnerId, id, m]);
  return (
    <div className="screen">
      <ErrorBox error={error} />
      {lesson && <>
        <h2>{lesson.concept.title}</h2>
        <div className="chips">
          <button className={`chip choice ${!m ? "on" : ""}`} onClick={() => setM(undefined)}>Lesson</button>
          {lesson.methods.map(x => <button key={x} className={`chip choice ${m === x ? "on" : ""}`} onClick={() => setM(x)}>{METHOD_LABEL[x] ?? x}</button>)}
        </div>
        <div className="card lesson-text">{lesson.text}<ListenButton text={lesson.text} lang={lesson.source.startsWith("OriginPack") && m ? "en" : lang} /></div>
        <p className="muted small">Source: {lesson.source}</p>
        {lesson.concept.simulation === "sampling_aliasing" && <SamplingSim onUse={() => { api.twinActivity(learnerId, id).catch(() => undefined); }} />}
        <div className="card">
          <div className="card-title">Key points you'll explain back</div>
          <ul className="points">{lesson.concept.key_points.map(k => <li key={k.id}>{k.text}</li>)}</ul>
        </div>
        <button className="btn full" onClick={() => nav.go({ name: "explain", id })}>🎙️ Explain it back</button>
        <RouteChip route={lesson.route} />
      </>}
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function ExplainScreen({ learner, id, nav }: { learner: Learner; id: string; nav: Nav }) {
  const [text, setText] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [res, setRes] = useState<ExplainResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useMemo(() => newRequestId(), [res]);    // new ID per attempt; same ID on retry of one attempt
  const speech = useSpeech(learner.language, chunk => setText(prev => (prev ? `${prev} ${chunk}` : chunk).trim()));

  async function submit() {
    setBusy(true); setError(null);
    try {
      const r = await api.explain(learner.id, id, text, requestId);
      setRes(r);
      navigator.vibrate?.(r.result.score >= 80 ? 40 : [30, 60, 30]);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  if (res) {
    const r = res.result;
    return (
      <div className="screen">
        <div className="score-ring"><b>{r.score}</b><span>/100</span></div>
        <p className="center muted">Mastery now {res.mastery}{res.mastered ? " · Mastered ✅" : ""}</p>
        <div className="card">
          {r.points.map(p => (
            <div key={p.id} className={`point ${p.status}`}>
              <div className="row between"><b>{p.point}</b><span className={`chip pt-${p.status}`}>{p.status}</span></div>
              {p.quote && <div className="quote">“{p.quote}”</div>}
            </div>
          ))}
        </div>
        {r.misconceptions.map(m => <div key={m} className="card warn">⚠️ {m}</div>)}
        {r.reteach && <div className="card info"><div className="card-title">Let's fix: {r.weakest}</div>{r.reteach}
          <ListenButton text={`${r.weakest}. ${r.reteach}`} lang={learner.language} /></div>}
        {res.unlocked.length > 0 && <div className="card good">🔓 Unlocked: {res.unlocked.join(", ")}</div>}
        {res.agent_actions.length > 0 && <>
          <div className="section-title">What your study agent did</div>
          {res.agent_actions.map(a => <ActionCard key={a.id} a={a} />)}
        </>}
        <div className="chips">{res.routes.map(rt => <RouteChip key={rt.task} route={rt} />)}</div>
        <button className="btn full" onClick={() => { setRes(null); setText(""); setConfirmed(false); }}>Try again</button>
        <button className="btn full outline" onClick={() => nav.go({ name: "quiz", id })}>Take the adaptive quiz</button>
      </div>
    );
  }

  return (
    <div className="screen">
      <h2>{t("explain", learner.language)}</h2>
      <p className="muted">Explain the idea in your own words, as if teaching a friend. Mixing your language with English terms is fine.</p>
      {speech.supported && <button className={`mic ${speech.listening ? "on" : ""}`} onClick={speech.listening ? speech.stop : speech.start}>
            {speech.listening ? "■ Stop" : "🎙️ Speak"}</button>}
      {speech.listening && speech.interim && <p className="muted small">…{speech.interim}</p>}
      {!speech.supported && <p className="muted small">Voice input is unavailable in this browser. Type your explanation below.</p>}
      <textarea value={text} onChange={e => { setText(e.target.value); setConfirmed(false); }} rows={7}
        placeholder="Type or speak your explanation…" maxLength={2000} />
      <label className="check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={!text.trim()} />
        This transcript is what I meant</label>
      <ErrorBox error={error} />
      <button className="btn full" disabled={!confirmed || busy || !text.trim()} onClick={submit}>{busy ? "Scoring…" : "Score my explanation"}</button>
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function QuizScreen({ learnerId, id, nav }: { learnerId: string; id: string; nav: Nav }) {
  const [start, setStart] = useState<QuizStart | null>(null);
  const [q, setQ] = useState<Question | null>(null);
  const [meta, setMeta] = useState({ number: 1, total: 5, level: 2 });
  const [fb, setFb] = useState<QuizStep | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.startQuiz(learnerId, id).then(s => { setStart(s); setQ(s.question); setMeta({ number: s.number, total: s.total, level: s.level }); })
      .catch(e => setError(e.message));
  }, [learnerId, id]);

  async function choose(k: number) {
    if (!start || !q || picked !== null) return;
    setPicked(k);
    try {
      const step = await api.answer(learnerId, start.session_id, q.id, k);
      setFb(step);
      navigator.vibrate?.(step.feedback.correct ? 30 : [30, 60, 30]);
    } catch (e) { setPicked(null);setError((e as Error).message); }
  }
  function next() {
    if (!fb?.question) return;
    setQ(fb.question); setMeta({ number: fb.number!, total: fb.total!, level: fb.level! }); setFb(null); setPicked(null);
  }

  if (fb?.done) {
    return (
      <div className="screen">
        <div className="score-ring"><b>{fb.quiz_score}</b><span>/100</span></div>
        <p className="center muted">Mastery {fb.mastery}{fb.mastered ? " · Mastered ✅" : ""}</p>
        {!fb.mastered && fb.still_needed && fb.still_needed.length > 0 &&
          <div className="card info">To master this concept you still need: {fb.still_needed.join("; ")}.</div>}
        {fb.unlocked && fb.unlocked.length > 0 && <div className="card good">🔓 Unlocked: {fb.unlocked.join(", ")}</div>}
        {fb.agent_actions?.map(a => <ActionCard key={a.id} a={a} />)}
        <button className="btn full" onClick={() => nav.home()}>Back to roadmap</button>
      </div>
    );
  }
  if (!q) return <div className="screen"><ErrorBox error={error} /></div>;
  return (
    <div className="screen">
      <div className="progress"><div style={{ width: `${((meta.number - 1) / meta.total) * 100}%` }} /></div>
      <p className="muted small">Question {meta.number} of {meta.total} · Level {"●".repeat(meta.level)}{"○".repeat(3 - meta.level)}</p>
      <h2 className="question">{q.q}</h2>
      <div className="options">
        {q.options.map((o, k) => {
          const cls = fb ? (k === fb.feedback.answer ? "right" : k === picked ? "wrong" : "") : "";
          return <button key={k} className={`option ${cls}`} onClick={() => choose(k)} disabled={picked !== null}>{o}</button>;
        })}
      </div>
      {fb && <>
        <div className={`card ${fb.feedback.correct ? "good" : "warn"}`}>
          {fb.feedback.correct ? "Correct. " : "Not quite. "}{fb.feedback.why}
          {!fb.feedback.correct && <div className="muted small">Next question targets this idea, at an easier level.</div>}
        </div>
        <button className="btn full" onClick={next}>Next</button>
      </>}
      <ErrorBox error={error} />
    </div>
  );
}
