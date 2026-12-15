import { useEffect, useRef, useState } from "react";
import {
  api, type Delivery, type ExplainResponse, type HRQuestion, type Learner, type Readiness, type ResumeMatch, type Story, type StoryDraft,
} from "./api";
import "./insights.css";
import type { Nav } from "./screens";
import { useSpeech } from "./speech";
import { Empty, ErrorBox, Loading } from "./ui";

const COMP_LABEL: Record<string, string> = {
  teamwork: "Teamwork", leadership: "Leadership", conflict: "Handling disagreement", failure: "Learning from failure",
  problem_solving: "Problem solving", ownership: "Ownership", deadline: "Working to a deadline", communication: "Communication",
};

/** Speech input that also measures how long the person spoke, for words-per-minute. */
export function useTimedSpeech(lang: string, onText: (t: string) => void) {
  const speech = useSpeech(lang, onText);
  const started = useRef<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (speech.listening) started.current = performance.now();
    else if (started.current != null) {
      const add = (performance.now() - started.current) / 1000;
      started.current = null;
      setSeconds(s => s + add);
    }
  }, [speech.listening]);
  return { ...speech, seconds, resetTime: () => setSeconds(0) };
}

export function DeliveryPanel({ d }: { d: Delivery }) {
  const pos = d.wpm == null ? null : Math.max(0, Math.min(100, ((d.wpm - 60) / 180) * 100));  // scale 60–240 wpm
  return (
    <div className="card delivery">
      <b>How you said it</b>
      <div className="delivery-stats">
        <div><b>{d.wpm ?? "–"}</b><span>{d.wpm == null ? "words/min (speak to measure)" : `words/min, ${d.pace}`}</span></div>
        <div><b>{d.fillers.reduce((a, f) => a + f.count, 0)}</b><span>fillers ({d.filler_per_100_words} per 100 words)</span></div>
        <div><b>{d.words}</b><span>words</span></div>
      </div>
      {pos != null && <div aria-label={`Pace ${d.wpm} words per minute`}>
        <div className="pace-track"><span className="pace-dot" style={{ left: `${pos}%` }} /></div>
        <div className="pace-scale"><span>slow</span><span>comfortable, 110–170</span><span>fast</span></div>
      </div>}
      {d.fillers.length > 0 && <span className="small">Fillers: {d.fillers.map(f => `“${f.word}” ×${f.count}`).join(", ")}</span>}
      {d.hedges.length > 0 && <span className="small">Hedges: {d.hedges.map(h => `“${h.phrase}” ×${h.count}`).join(", ")}</span>}
      <ul className="small signals">{d.tips.map(t => <li key={t}>{t}</li>)}</ul>
      <span className="muted small">{d.note}</span>
    </div>
  );
}

function PointsCard({ res }: { res: ExplainResponse["result"] }) {
  return (
    <div className="card">{res.points.map(p => (
      <div key={p.id} className="point"><div className="row between"><b className="small">{p.point}</b><span className={`chip pt-${p.status}`}>{p.status}</span></div>
        {p.quote && <div className="quote">“{p.quote}”</div>}</div>))}
      {res.reteach && <span className="small"><b>Improve: {res.weakest}.</b> {res.reteach}</span>}
    </div>
  );
}

function AnswerBox({ learner, label, onScore }: { learner: Learner; label: string; onScore: (text: string, seconds: number | null) => Promise<void> }) {
  const [text, setText] = useState("");
  const speech = useTimedSpeech(learner.language, chunk => setText(prev => `${prev} ${chunk}`.trim()));
  return <>
    {speech.supported && <button className={`btn ${speech.listening ? "danger" : "outline"}`} onClick={speech.listening ? speech.stop : speech.start}>
      {speech.listening ? "■ Stop" : "🎙️ Speak your answer"}</button>}
    {speech.listening && speech.interim && <p className="muted small">…{speech.interim}</p>}
    <textarea rows={5} value={text} onChange={e => setText(e.target.value)} placeholder="Speak or type your answer…" aria-label="Your answer" />
    <button className="btn full" disabled={!text.trim()} onClick={async () => {
      await onScore(text, speech.seconds >= 5 ? speech.seconds : null); setText(""); speech.resetTime();
    }}>{label}</button>
  </>;
}

// --------------------------------------------------------------------------- //
// Mock interview extras: delivery + follow-up drill (used inside MockScreen)
// --------------------------------------------------------------------------- //
export function MockExtras({ learner, skill, delivery, followUp }: {
  learner: Learner; skill: string; delivery: Delivery | null; followUp: { point_id: string; point: string; question: string } | null;
}) {
  const [res, setRes] = useState<{ result: ExplainResponse["result"]; delivery: Delivery } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setRes(null), [followUp?.question]);
  return <>
    {delivery && <DeliveryPanel d={delivery} />}
    {followUp && <div className="card followup">
      <span className="muted small">Interviewer follow-up, on “{followUp.point}”</span>
      <b>{followUp.question}</b>
      {!res ? <AnswerBox learner={learner} label="Answer the follow-up" onScore={async (t, s) => {
        try { setRes(await api.followUpAnswer(learner.id, skill, followUp.point_id, t, s)); } catch (e) { setError((e as Error).message); }
      }} /> : <>
        <span className="small"><b>{res.result.score}/100</b> on this point.</span>
        <PointsCard res={res.result} />
      </>}
      <ErrorBox error={error} />
    </div>}
  </>;
}

// --------------------------------------------------------------------------- //
// Resume vs job
// --------------------------------------------------------------------------- //
export function ResumeScreen({ learner }: { learner: Learner }) {
  const [resume, setResume] = useState(String((learner.profile as Record<string, unknown>)?.resume_text ?? ""));
  const [job, setJob] = useState("");
  const [needJob, setNeedJob] = useState(false);
  const [r, setR] = useState<ResumeMatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="screen insights">
      <p className="muted small">Paste your résumé. It is compared with the job description you chose in Coach: which required skills you
        show with proof, which you only list, which are missing, and which lines need a number or a stronger verb.</p>
      <textarea rows={8} value={resume} onChange={e => setResume(e.target.value)} placeholder="Paste your résumé text, one point per line" aria-label="Résumé text" />
      {needJob && <textarea rows={5} value={job} onChange={e => setJob(e.target.value)}
        placeholder="No job chosen in Coach yet. Paste the job description here" aria-label="Job description" />}
      <ErrorBox error={error} />
      <button className="btn full" disabled={resume.trim().length < 30 || (needJob && job.trim().length < 20)} onClick={async () => {
        setError(null);
        try { setR(await api.resumeCheck(learner.id, resume, job.trim() || undefined)); }
        catch (e) { const m = (e as Error).message; if (m.includes("job description")) setNeedJob(true); else setError(m); }
      }}>Compare with the job</button>
      {r && <>
        <div className="card">
          <div className="coverage-ring"><b>{r.coverage}%</b><span className="small">of the job's skills appear in your résumé</span></div>
          {r.matched.map(m => <div key={m.id} className="small"><b>{m.name}</b>: {m.evidence === "shown"
            ? <span>shown — “{m.proof}”</span> : <span className="flag">listed only. Add a line that proves it.</span>}</div>)}
          {r.missing.length > 0 && <span className="small"><b>Missing:</b> {r.missing.map(x => x.name).join(", ")}. Build a small project or take the skill quiz in Coach.</span>}
          {r.extra.length > 0 && <span className="small muted">Also on your résumé: {r.extra.map(x => x.name).join(", ")}</span>}
          <span className="muted small">{r.note}</span>
        </div>
        <div className="section-title">Lines ({r.bullets_ok} of {r.bullets.length} strong)</div>
        <div className="card">{r.bullets.map(b => (
          <div key={b.line} className={`bullet-row ${b.ok ? "ok" : "fix"}`}><span className="small">{b.line}</span>
            {b.issues.map(i => <span key={i} className="small muted">{i}</span>)}</div>))}</div>
      </>}
    </div>
  );
}

// --------------------------------------------------------------------------- //
// STAR story bank
// --------------------------------------------------------------------------- //
const EMPTY: StoryDraft = { title: "", situation: "", task: "", action: "", result: "" };

export function StoriesScreen({ learner }: { learner: Learner }) {
  const [items, setItems] = useState<Story[] | null>(null);
  const [cov, setCov] = useState<{ covered: string[]; missing: string[] }>({ covered: [], missing: [] });
  const [draft, setDraft] = useState<StoryDraft>(EMPTY);
  const [editing, setEditing] = useState<number | null>(null);
  const [question, setQuestion] = useState("Tell me about a time you solved a problem under a deadline.");
  const [match, setMatch] = useState<{ stories: Story[]; note: string | null; question_competencies: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => api.stories(learner.id).then(r => { setItems(r.items); setCov(r.coverage); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, [learner.id]);
  if (!items) return <Loading />;

  async function save() {
    setError(null);
    try {
      if (editing) await api.editStory(learner.id, editing, draft); else await api.addStory(learner.id, draft);
      setDraft(EMPTY); setEditing(null); await load();
    } catch (e) { setError((e as Error).message); }
  }
  const field = (k: keyof StoryDraft, label: string, hint: string, rows = 2) => (
    <label key={k}>{label}<textarea rows={rows} value={draft[k]} placeholder={hint} onChange={e => setDraft({ ...draft, [k]: e.target.value })} /></label>);

  return (
    <div className="screen insights">
      <p className="muted small">Write each story once, then reuse it. Interviewers ask behavioural questions in many forms; five good stories cover most of them.</p>
      <div className="card">
        <b>Coverage</b>
        <div className="names">{cov.covered.map(c => <span key={c} className="comp-chip">✓ {COMP_LABEL[c]}</span>)}
          {cov.missing.map(c => <span key={c} className="comp-chip missing">Missing: {COMP_LABEL[c]}</span>)}</div>
      </div>
      <div className="card star-grid">
        <b>{editing ? "Edit story" : "New story"}</b>
        <label>Title<input value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. Fixing the robot before the demo" /></label>
        {field("situation", "Situation", "Where and when, and what was at stake")}
        {field("task", "Task", "What you had to achieve")}
        {field("action", "Action", "What you did yourself, step by step. Use “I”.", 3)}
        {field("result", "Result", "What changed. Add a number if you can.")}
        <ErrorBox error={error} />
        <div className="row wrap"><button className="btn" disabled={!draft.title.trim()} onClick={save}>{editing ? "Save story" : "Add story"}</button>
          {editing && <button className="btn outline" onClick={() => { setEditing(null); setDraft(EMPTY); }}>Cancel</button>}</div>
      </div>
      {items.length ? items.map(s => (
        <div key={s.id} className="card">
          <div className="row between"><b>{s.title}</b><span className="small muted">about {s.check.spoken_seconds} s spoken</span></div>
          <div className="names">{s.competencies.map(c => <span key={c} className="comp-chip">{COMP_LABEL[c] ?? c}</span>)}</div>
          {s.check.complete ? <span className="small done-note">✓ Complete STAR story</span>
            : <ul className="small signals">{s.check.issues.map(i => <li key={i}>{i}</li>)}</ul>}
          <div className="row wrap">
            <button className="btn small outline" onClick={() => { setEditing(s.id); setDraft({ title: s.title, situation: s.situation, task: s.task, action: s.action, result: s.result }); }}>Edit</button>
            <button className="btn small outline" onClick={async () => { await api.deleteStory(learner.id, s.id); load(); }}>Delete</button>
          </div>
        </div>)) : <Empty>No stories yet. Start with a project or internship problem you solved.</Empty>}
      <div className="section-title">Which story fits this question?</div>
      <div className="card">
        <input value={question} onChange={e => setQuestion(e.target.value)} aria-label="Interview question" />
        <button className="btn small" onClick={async () => setMatch(await api.matchStory(learner.id, question))}>Find a story</button>
        {match && <>
          <span className="small muted">This question asks about: {match.question_competencies.map(c => COMP_LABEL[c] ?? c).join(", ") || "nothing specific"}</span>
          {match.stories.map(s => <span key={s.id} className="small">→ <b>{s.title}</b></span>)}
          {match.note && <span className="small flag">{match.note}</span>}
        </>}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- //
// HR round
// --------------------------------------------------------------------------- //
export function HRScreen({ learner }: { learner: Learner }) {
  const [qs, setQs] = useState<HRQuestion[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [res, setRes] = useState<{ result: ExplainResponse["result"]; delivery: Delivery } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => api.hr(learner.id).then(r => setQs(r.questions)).catch(e => setError(e.message));
  useEffect(() => { load(); }, [learner.id]);
  if (!qs) return <Loading />;
  const q = qs.find(x => x.id === open);
  if (q) return (
    <div className="screen insights">
      <button className="btn small outline" onClick={() => { setOpen(null); setRes(null); load(); }}>All HR questions</button>
      <div className="card interviewer"><span className="muted small">HR interviewer</span><b>{q.q}</b><span className="small muted">{q.why}</span></div>
      <div className="card"><b className="small">A good answer</b><ol className="small">{q.frame.map(f => <li key={f}>{f}</li>)}</ol>
        <b className="small">Avoid</b><ul className="small signals">{q.pitfalls.map(p => <li key={p}>{p}</li>)}</ul></div>
      {!res ? <AnswerBox learner={learner} label="Score my answer" onScore={async (t, s) => {
        try { setRes(await api.hrAnswer(learner.id, q.id, t, s)); } catch (e) { setError((e as Error).message); }
      }} /> : <>
        <div className="score-ring"><b>{res.result.score}</b><span>/100</span></div>
        <PointsCard res={res.result} />
        <DeliveryPanel d={res.delivery} />
        <button className="btn outline" onClick={() => setRes(null)}>Try again</button>
      </>}
      <ErrorBox error={error} />
    </div>
  );
  return (
    <div className="screen insights">
      <p className="muted small">Questions Indian recruiters often ask in the HR round, with a frame for a good answer. Practise aloud; your answer is scored against the frame.</p>
      {qs.map(x => (
        <button key={x.id} className="class-card" onClick={() => setOpen(x.id)}>
          <b>{x.q}</b><span className="small muted">{x.last_score != null ? `Last score ${x.last_score}/100` : "Not practised yet"}</span>
        </button>))}
    </div>
  );
}

// --------------------------------------------------------------------------- //
// Readiness over time
// --------------------------------------------------------------------------- //
function Spark({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const w = 300, h = 70;
  const xy = points.map((v, i) => `${(i / (points.length - 1)) * w},${h - (v / 100) * (h - 8) - 4}`).join(" ");
  return <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label="Scores over time">
    <line x1="0" x2={w} y1={h - 0.6 * (h - 8) - 4} y2={h - 0.6 * (h - 8) - 4} stroke="#dadaec" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
    <polyline points={xy} fill="none" stroke="#6244e7" strokeWidth="2.5" vectorEffect="non-scaling-stroke" /></svg>;
}

export function ReadinessScreen({ learner, nav }: { learner: Learner; nav: Nav }) {
  const [r, setR] = useState<Readiness | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.readiness(learner.id).then(setR).catch(e => setError(e.message)); }, [learner.id]);
  if (!r) return <div className="screen">{error ? <ErrorBox error={error} /> : <Loading />}</div>;
  const rd = r.readiness;
  return (
    <div className="screen insights">
      <div className="card">
        <div className="row between"><b>Practice readiness</b><span className="readiness-num">{rd.value}<small>/100</small></span></div>
        <span className="small">Skills {rd.parts.skills} · STAR stories {rd.parts.stories} · HR answers {rd.parts.hr}</span>
        <span className="muted small">{rd.rule} {rd.note}</span>
      </div>
      {r.next && <div className="card followup">
        <span className="muted small">Practise next{r.days_left != null ? ` · ${r.days_left} days to your interview` : ""}</span>
        <b>{r.next.skill}</b><span className="small">{r.next.why}</span>
        <button className="btn small" onClick={() => nav.go({ name: "mock", skill: r.next!.id })}>Start a mock answer</button>
      </div>}
      <div className="section-title">Your answers over time</div>
      {r.history.length ? <div className="card">
        <Spark points={r.history.map(h => h.score)} />
        <span className="muted small">Dashed line: 60, a solid answer.</span>
        {r.history.slice(-8).reverse().map((h, i) => <div key={i} className="row between small"><span>{h.name}{h.kind === "follow_up" ? " (follow-up)" : ""}</span>
          <span>{h.score}/100{h.fillers != null ? ` · ${h.fillers} fillers/100 words` : ""}</span></div>)}
      </div> : <Empty>No answers yet. Each mock, follow-up and HR answer adds a point here.</Empty>}
    </div>
  );
}
