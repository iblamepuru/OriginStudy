import {Timer} from "lucide-react";
import {TargetCard} from "./Placement";
import {AdvisorLink} from "./Advisor";
import {RoundLink} from "./Tickets";
import { useEffect, useState } from "react";
import { api, type Delivery, type ExplainResponse, type FollowUp, type Interview, type Learner, type Question } from "./api";
import type { Nav } from "./screens";
import { MockExtras, useTimedSpeech } from "./InterviewPlus";
import { Empty, ErrorBox, ListenButton, Loading } from "./ui";

export function CoachScreen({ learner, nav }: { learner: Learner; nav: Nav }) {
  const [data, setData] = useState<Interview | null>(null);
  const [text, setText] = useState("");
  const [method, setMethod] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => api.interview(learner.id).then(d => { setData(d); setText(t => t || d.job_text || ""); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, [learner.id]);

  async function useJob() {
    setError(null);
    try { const r = await api.useJob(learner.id, text); setMethod(r.method); await load(); } catch (e) { setError((e as Error).message); }
  }
  if (!data) return error ? <div className="screen"><ErrorBox error={error} /></div> : <Loading />;
  return (
    <div className="screen">
      <div className="row between wrap">
        <h2>Interview prep</h2>
        <button className="bare focus-launch" onClick={()=>nav.go({name:"focus"})}><Timer size={18}/>Focus mode</button>
      </div>
      <TargetCard learner={learner} nav={nav}/>
      <AdvisorLink learner={learner} nav={nav}/>
      <RoundLink panel onClick={()=>nav.go({name:"panel"})}/>
      <div className="launch-grid">
        <button className="btn outline" onClick={() => nav.go({ name: "resume" })}>Résumé vs job</button>
        <button className="btn outline" onClick={() => nav.go({ name: "stories" })}>STAR stories</button>
        <button className="btn outline" onClick={() => nav.go({ name: "hr" })}>HR round</button>
        <button className="btn outline" onClick={() => nav.go({ name: "readiness" })}>Readiness</button>
      </div>

      <div className="section-title">Optional · Analyse a job description</div>
      <div className="card">
        <div className="row wrap">{data.job_search?.map(j => <a key={j.name} className="btn small outline" href={j.url} target="_blank" rel="noreferrer">{j.name} ↗</a>)}</div>
        <span className="muted small">Paste a description or use a sample. This updates the quiz skills below. Your placement ratings stay separate.</span>
        <div className="row wrap">{data.sample_jobs?.map(j => <button key={j.id} className="chip choice" onClick={() => setText(j.text)}>{j.title}</button>)}</div>
        <textarea rows={5} value={text} onChange={e => setText(e.target.value)} placeholder="Job description…" />
        <ErrorBox error={error} />
        <button className="btn" disabled={text.trim().length < 20} onClick={useJob}>Use this job</button>
        {method && <span className="muted small">Skills found by: {method}</span>}
      </div>

      <div className="section-title">Quiz and mock skills</div>
      {data.skills.length ? data.skills.map(s => (
        <div key={s.id} className="card">
          <div className="row between"><b>{s.name}</b>{s.gap != null ? <span className={`chip ${s.gap > 40 ? "pt-missing" : s.gap > 20 ? "pt-partial" : "pt-covered"}`}>gap {s.gap}</span> : <span className="chip">not tested</span>}</div>
          <span className="small">Quiz: {s.quiz_score ?? "–"} · Mock interview: {s.mock_score ?? "–"}</span>
          <div className="row wrap">
            <button className="btn small" onClick={() => nav.go({ name: "skillQuiz", skill: s.id })}>Skill quiz</button>
            <button className="btn small outline" onClick={() => nav.go({ name: "mock", skill: s.id })}>🎙️ Mock interview</button>
          </div>
          <span className="small"><b>Free:</b> {s.links.free.map((l, i) => <span key={l.name}>{i ? " · " : ""}<a href={l.url} target="_blank" rel="noreferrer" title={l.hint}>{l.name} ↗</a></span>)}
            {"  "}<b>Paid:</b> {s.links.paid.map(l => <a key={l.name} href={l.url} target="_blank" rel="noreferrer" title={l.hint}>{l.name} ↗</a>)}</span>
        </div>)) : <Empty>Use a job description or pick a supported skill to unlock quizzes. Custom skills work in the interview room.</Empty>}

      <div className="section-title">Practice plan based on assessment scores</div>
      {data.plan.items.length ? <div className="card">
        {data.plan.items.map(i => <div key={i.skill} className="row between small"><span>{i.skill}</span><span>{i.hours} h · {i.focus}</span></div>)}
        <span className="muted small">{data.plan.total_hours} hours in total. {data.plan.rule}</span>
      </div> : <Empty>Your plan appears once skills are found.</Empty>}
    </div>
  );
}

export function SkillQuizScreen({ learner, skill }: { learner: Learner; skill: string }) {
  const [quiz, setQuiz] = useState<{ skill: string; questions: Question[] } | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ score: number; review: { id: string; answer: number; why: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.skillQuiz(learner.id, skill).then(setQuiz).catch(e => setError(e.message)); }, [learner.id, skill]);
  if (!quiz) return error ? <div className="screen"><ErrorBox error={error} /></div> : <Loading />;
  const review = Object.fromEntries((result?.review ?? []).map(r => [r.id, r]));
  return (
    <div className="screen">
      <h2>{quiz.skill}: skill check</h2>
      {quiz.questions.map((q, i) => (
        <div key={q.id} className="card"><b className="small">{i + 1}. {q.q}</b>
          {q.options.map((o, k) => <button key={k} disabled={!!result}
            className={`option small ${answers[q.id] === k ? "picked" : ""} ${review[q.id]?.answer === k ? "right" : ""} ${result && answers[q.id] === k && review[q.id]?.answer !== k ? "wrong" : ""}`}
            onClick={() => setAnswers({ ...answers, [q.id]: k })}>{o}</button>)}
          {review[q.id] && <span className="muted small">{review[q.id].why}</span>}
        </div>))}
      <ErrorBox error={error} />
      {result ? <div className="card good"><b>Score: {result.score}/100</b><span className="small">Harder questions count more.</span></div>
        : <button className="btn full" disabled={Object.keys(answers).length < quiz.questions.length}
            onClick={async () => { try { setResult(await api.submitSkillQuiz(learner.id, skill, answers)); } catch (e) { setError((e as Error).message); } }}>Submit</button>}
    </div>
  );
}

export function MockScreen({ learner, skill, nav }: { learner: Learner; skill?: string; nav: Nav }) {
  const [skills, setSkills] = useState<{ id: string; name: string }[]>([]);
  const [current, setCurrent] = useState(skill ?? "");
  const [q, setQ] = useState<{ skill: string; question: string } | null>(null);
  const [text, setText] = useState("");
  const [res, setRes] = useState<ExplainResponse["result"] | null>(null);
  const [extra, setExtra] = useState<{ delivery: Delivery; follow_up: FollowUp | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const speech = useTimedSpeech(learner.language, chunk => setText(prev => `${prev} ${chunk}`.trim()));
  useEffect(() => {
    api.interview(learner.id).then(d => { setSkills(d.skills); if (!current && d.skills[0]) setCurrent(d.skills[0].id); }).catch(e => setError(e.message));
  }, [learner.id]);
  useEffect(() => { if (current) { setRes(null); setExtra(null); setText(""); speech.resetTime(); api.mock(learner.id, current).then(setQ).catch(e => setError(e.message)); } }, [current]);

  if (!skills.length) return <div className="screen"><Empty>Find skills from a job description first.</Empty>
    <button className="btn" onClick={() => nav.go({ name: "coach" })}>Go to Coach</button></div>;
  return (
    <div className="screen">
      <select value={current} onChange={e => setCurrent(e.target.value)}>{skills.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      {q && <div className="card interviewer"><span className="muted small">Interviewer</span><b>{q.question}</b><ListenButton text={q.question} lang="en" /></div>}
      {speech.supported && <button className={`mic ${speech.listening ? "on" : ""}`} onClick={speech.listening ? speech.stop : speech.start}>{speech.listening ? "■ Stop" : "🎙️ Answer"}</button>}
      {speech.listening && speech.interim && <p className="muted small">…{speech.interim}</p>}
      <textarea rows={6} value={text} onChange={e => setText(e.target.value)} placeholder="Speak or type your answer…" />
      <ErrorBox error={error} />
      <button className="btn full" disabled={!text.trim()} onClick={async () => { try { const r = await api.mockAnswer(learner.id, current, text, speech.seconds >= 5 ? speech.seconds : null); setRes(r.result); setExtra({ delivery: r.delivery, follow_up: r.follow_up }); speech.resetTime(); } catch (e) { setError((e as Error).message); } }}>Score my answer</button>
      {res && <>
        <div className="score-ring"><b>{res.score}</b><span>/100</span></div>
        <div className="card">{res.points.map(p => (
          <div key={p.id} className="point"><div className="row between"><b className="small">{p.point}</b><span className={`chip pt-${p.status}`}>{p.status}</span></div>
            {p.quote && <div className="quote">“{p.quote}”</div>}</div>))}</div>
        {res.reteach && <div className="card info"><b>Improve: {res.weakest}</b><span>{res.reteach}</span></div>}
        {extra && <MockExtras learner={learner} skill={current} delivery={extra.delivery} followUp={extra.follow_up} />}
      </>}
    </div>
  );
}
