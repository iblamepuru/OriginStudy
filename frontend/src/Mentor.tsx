import { Timer } from "lucide-react";
import {AdvisorLink} from "./Advisor";
import { RecallLink } from "./Recall";
import { LibraryLink, isCore, useLibrary } from "./Library";
import { Countdown, Courses } from "./Exam";
import { useEffect, useState } from "react";
import { api, type DailyCheck, type Learner, type Mentor } from "./api";
import type { Nav } from "./screens";
import { Empty, ErrorBox, Loading } from "./ui";

const LEVEL_ICON: Record<string, string> = { gold: "🥇", silver: "🥈", bronze: "🥉" };

/** 365-day heatmap: 53 week columns x 7 days, drawn as SVG. */
function Heatmap({ days }: { days: { date: string; minutes: number }[] }) {
  const cell = 6, gap = 1.5;
  const first = new Date(days[0].date);
  const offset = (first.getUTCDay() + 6) % 7;                 // Monday = 0
  const shade = (m: number) => (m === 0 ? "#ebedf0" : m < 10 ? "#c5cae9" : m < 20 ? "#7986cb" : m < 40 ? "#3f51b5" : "#1a237e");
  const cols = Math.ceil((days.length + offset) / 7);
  return (
    <svg viewBox={`0 0 ${cols * (cell + gap)} ${7 * (cell + gap)}`} className="heatmap" role="img" aria-label="Study minutes per day, last 365 days">
      {days.map((d, i) => {
        const k = i + offset;
        return <rect key={d.date} x={Math.floor(k / 7) * (cell + gap)} y={(k % 7) * (cell + gap)} width={cell} height={cell} rx={1.2}
          fill={shade(d.minutes)}><title>{`${d.date}: ${d.minutes} min`}</title></rect>;
      })}
    </svg>
  );
}

export function MentorScreen({ learner, nav, onLearnerChange }: { learner: Learner; nav: Nav; onLearnerChange: (l: Learner) => void }) {
  const [m, setM] = useState<Mentor | null>(null);
  const [check, setCheck] = useState<DailyCheck | null>(null);
  const [app, setApp] = useState("PW");
  const [mins, setMins] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const {data:library}=useLibrary(learner.id);
  const load = () => api.mentor(learner.id).then(setM).catch(e => setError(e.message));
  useEffect(() => { load(); }, [learner]);

  async function run(fn: () => Promise<unknown>) {
    try { await fn(); await load(); } catch (e) { setError((e as Error).message); }
  }
  if (!m) return error ? <div className="screen"><ErrorBox error={error} /></div> : <Loading />;
  const s = m.streak;
  return (
    <div className="screen">
      <ErrorBox error={error} />
      {m.demo_data && <div className="card warn small"><span>Study history includes <b>illustrative</b> demo days.</span></div>}
      {!isCore(learner) && <button className="bare focus-launch" onClick={()=>nav.go({name:"focus"})}><Timer size={18}/>Focus mode</button>}
      {!isCore(learner)&& <AdvisorLink learner={learner} nav={nav}/>}
      <Countdown learner={learner} exam={m.exam} onChange={onLearnerChange}/>
      {m.exam.source_url && <a href={m.exam.source_url} rel="noreferrer" target="_blank">Open exam notice</a>}
      <div className="section-title">Study resources for {m.exam.track}</div>
      <RecallLink id={learner.id} nav={nav}/>
      <LibraryLink nav={nav}/>
      {library && <div className="card">
        <b>Recommended subjects</b>
        {library.recommended.map(id=>{
          const subject=library.subjects.find(s=>s.id===id)!;
          return <button className="bare subject-row" key={id} onClick={()=>nav.go({name:"library",subject:id})}><b className="grow">{subject.title}</b><small>{subject.resource}</small></button>
        })}
      </div>}
      <Courses learner={learner}/>
      <div className="muted small">Today’s total includes estimated lesson time and full focus minutes. Focus time recorded today is {Math.floor(m.today.focus_seconds/60)} min {m.today.focus_seconds%60} s.</div>
      <div className="tiles">
        <div className="tile observed"><span className="tile-label">Streak</span><b>🔥 {s.current}</b>
          <span className="tile-sub">best {s.longest} · {s.today_done ? "today done ✓" : "today pending"}</span></div>
        <div className="tile observed"><span className="tile-label">Today</span><b>{m.today.minutes}/{m.today.goal}</b>
          <span className="tile-sub">minutes studied</span></div>
      </div>
      <p className="muted small">Streak rule: {m.streak_rule}.{s.freezes_used.length ? ` Freezes used: ${s.freezes_used.join(", ")}.` : ""}</p>

      <div className="section-title">Last 365 days</div>
      <div className="card"><Heatmap days={m.heatmap} />
        <div className="legend"><span>Less</span>{["#ebedf0", "#c5cae9", "#7986cb", "#3f51b5", "#1a237e"].map(c =>
          <span key={c} className="swatch" style={{ background: c }} />)}<span>More</span></div></div>

      {isCore(learner)&&<>
      <div className="section-title">GATE ECE practice · overall {m.levels.overall}% {m.levels.overall_level ? LEVEL_ICON[m.levels.overall_level] : ""}</div>
      <div className="card">{m.levels.concepts.map(c => (
        <div key={c.id} className="row between small"><span>{c.title}</span>
          <span>{c.mastery ?? "–"} {c.level ? `${LEVEL_ICON[c.level]} ${c.level}` : ""}</span></div>))}
        <div className="muted small">Bronze 60 · Silver 80 · Gold 95 mastery</div></div>

      <div className="section-title">Today's plan</div>
      {m.plan.length ? <div className="card">{m.plan.map(p => (
        <div key={p.id} className="plan-row">
          <span className={`chip ${p.overdue ? "pt-missing" : ""}`}>{p.overdue ? "missed" : p.day}</span>
          <div className="grow"><b>{p.title}</b><div className="muted small">{p.kind.startsWith("lab_")?"Pocket Lab":p.kind} · {p.minutes} min · {p.note}</div></div>
          {p.kind.startsWith("lab_") && <button className="btn small" onClick={()=>nav.go({name:p.note.startsWith("Try")?"quiz":"lesson",id:p.concept})}>Open</button>}
          <button className="btn small outline" onClick={() => run(() => api.planDone(learner.id, p.id))}>Done</button>
        </div>))}</div> : <Empty>Nothing planned. Explain a concept or accept an agent suggestion to build your plan.</Empty>}
      <button className="btn full outline" onClick={() => nav.go({ name: "flashcards" })}>🃏 Flashcards due: {m.flashcards_due}</button>

      </>}
      <div className="section-title">Daily check</div>
      <div className="card small">
        <span>This manual check flags a missed day, moves missed sessions into free time,
          and simulates a WhatsApp nudge if you opted in.</span>
        <button className="btn small" onClick={() => run(async () => setCheck(await api.dailyCheck(learner.id)))}>Run daily check now</button>
        {check && <div>
          {check.notifications.map((n, i) => <div key={i}>🔔 {n}</div>)}
          {check.whatsapp && <div>💬 WhatsApp: {check.whatsapp.status.replace(/_/g, " ")} — {check.whatsapp.reason}</div>}
          {!check.notifications.length && !check.whatsapp && <div className="muted">Nothing to do today.</div>}
        </div>}
      </div>

      <div className="section-title">Time in other study apps</div>
      <div className="card small">
        <span className="muted">On Android this is opt-in usage tracking (minutes only). In the twin, add it by hand.</span>
        <div className="row">
          <select value={app} onChange={e => setApp(e.target.value)}>{["PW", "Made Easy", "Unacademy", "YouTube", "Other"].map(a => <option key={a}>{a}</option>)}</select>
          <input type="number" min={1} max={300} value={mins} onChange={e => setMins(Number(e.target.value))} className="num-input" />
          <button className="btn small" onClick={() => run(() => api.external(learner.id, app, mins))}>Add</button>
        </div>
        {m.external_week.map(x => <div key={x.app}>{x.app}: {x.minutes} min this week</div>)}
      </div>

    </div>
  );
}
