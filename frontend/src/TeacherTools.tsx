import {isAndroidApp} from "./platform";
import { Scanner } from "./Scanner";
import { useEffect, useState } from "react";
import { api, type Agreement, type Learner, type Question, type Room, type Sheet, type TeachCard } from "./api";
import { CONCEPT_OPTIONS } from "./Classes";
import { Empty, ErrorBox, ListenButton, RouteChip } from "./ui";

// --------------------------------------------------------------------------- //
export function TeachItScreen({ learner }: { learner: Learner }) {
  const [concept, setConcept] = useState("nyquist");
  const [card, setCard] = useState<TeachCard | null>(null);
  const [keywords, setKeywords] = useState("");
  const [saved, setSaved] = useState<TeachCard[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.cards(learner.id).then(r => setSaved(r.items)).catch(() => undefined); }, [learner.id, card?.status]);

  async function make() {
    setError(null);
    try { const c = await api.makeCard(learner.id, concept); setCard(c); setKeywords(c.card.keywords.join(", ")); }
    catch (e) { setError((e as Error).message); }
  }
  async function saveKeywords() {
    if (!card) return;
    try { const c = await api.editCard(learner.id, card.id, { keywords: keywords.split(",").map(k => k.trim()).filter(Boolean) }); setCard(c); }
    catch (e) { setError((e as Error).message); }
  }
  const k = card?.card;
  return (
    <div className="screen">
      <p className="muted small">A teaching card for one topic: the core idea, keywords, shortcuts with when they work and when they fail,
        common mistakes, two Indian analogies, a 5-minute class plan and 3 check questions. You approve it before sharing.</p>
      <div className="row"><select className="grow" value={concept} onChange={e => setConcept(e.target.value)}>
        {CONCEPT_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <button className="btn small" onClick={make}>Make card</button></div>
      <ErrorBox error={error} />
      {card && k && <>
        <div className="card teach-card">
          <div className="row between"><b>{k.title}</b><span className={`chip ${card.status === "approved" ? "pt-covered" : ""}`}>{card.status}</span></div>
          <span>{k.core_idea}</span>
          <ListenButton text={k.core_idea} lang={learner.language} />
          <b className="small">Keywords</b>
          <div className="row"><input className="grow" value={keywords} onChange={e => setKeywords(e.target.value)} />
            <button className="btn small outline" onClick={saveKeywords}>Save</button></div>
          <span className="muted small">5 to 8 keywords; edits are checked before saving.</span>
          <b className="small">Shortcuts</b>
          {k.shortcuts.map(s => <div key={s.rule} className="shortcut small"><b>{s.rule}</b>
            <span>✓ Works when: {s.applies_when}</span><span>✗ Fails when: {s.fails_when}</span></div>)}
          <b className="small">Common mistakes</b>{k.misconceptions.map(m => <span key={m} className="small">⚠ {m}</span>)}
          <b className="small">Analogies</b>{k.analogies.map(a => <span key={a} className="small">• {a}</span>)}
          <b className="small">5-minute class</b>
          <ol className="small">{k.class_flow.map(f => <li key={f.step}>{f.step} <span className="muted">({f.minutes} min)</span></li>)}</ol>
          <b className="small">Check questions</b>{k.check_questions.map(q => <span key={q.id} className="small">• {q.q}</span>)}
          <span className="muted small">Source: {card.source}</span>
        </div>
        {card.route && <RouteChip route={card.route} />}
        {card.status !== "approved" && <button className="btn full" onClick={async () => setCard(await api.approveCard(learner.id, card.id))}>Approve card</button>}
        {card.status === "approved" && <p className="muted small center">Approved. Share it from a class page.</p>}
      </>}
      {saved.length > 0 && <><div className="section-title">Your cards</div>
        <div className="card">{saved.map(c => <div key={c.id} className="row between small"><span>{c.card.title}</span><span className="chip">{c.status}</span></div>)}</div></>}
    </div>
  );
}

// --------------------------------------------------------------------------- //
function GradeOverview({sheets}:{sheets:Sheet[]}) {
  const approved=sheets.filter(s=>s.status==="approved" && s.final!==null);
  const grouped=new Map<string,{total:number;percent:number;gaps:Map<string,number>}>();
  for(const s of approved) {
    const g=grouped.get(s.concept_title) ?? {total:0,percent:0,gaps:new Map<string,number>()};
    g.total++;
    g.percent+=100*s.final!/s.max_marks;
    for(const point of s.detail.points ?? []) if(point.status!=="covered") {
      g.gaps.set(point.point,(g.gaps.get(point.point)??0)+1);
    }
    grouped.set(s.concept_title,g);
  }
  if(!approved.length)return null;
  return <div className="card">
    <strong>Teaching priorities · {approved.length} approved {approved.length===1?"sheet":"sheets"}</strong>
    <span className="small muted">Averages use final marks. Review suggestions reflect missing or partial rubric points across your sheets.</span>
    {[...grouped].sort(([,a],[,b])=>a.percent/a.total-b.percent/b.total).map(([title,g])=>{
      const gap=[...g.gaps].sort((a,b)=>b[1]-a[1])[0];
      const score=Math.round(g.percent/g.total);
      return <div key={title}>
        <div className="row between"><b>{title}</b><span>{score}% average</span></div>
        <div className="bar"><div className={"bar-fill "+(score<60?"mid":"good")} style={{width:score+"%"}}/></div>
        <span className="small">{gap?gap[1]+" of "+g.total+" need review · "+gap[0]:"Every rubric point was covered."}</span>
      </div>
    })}
  </div>;
}

export function GradingScreen({ learner }: { learner: Learner }) {
  const [student, setStudent] = useState("");
  const [concept, setConcept] = useState("nyquist");
  const [max, setMax] = useState(10);
  const [text, setText] = useState("");
  const [scan,setScan]=useState(0);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [agreement, setAgreement] = useState<Agreement | null>(null);
  const [finals, setFinals] = useState<Record<number, number>>({});
  const [error, setError] = useState<string | null>(null);
  const load = () => api.sheets(learner.id).then(r => { setSheets(r.items); setAgreement(r.agreement); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, [learner.id]);

  async function submit() {
    setError(null);
    try { await api.gradeSheet(learner.id, { student_name: student, concept, max_marks: max, answer_text: text }); setText(""); setScan(n=>n+1); await load(); }
    catch (e) { setError((e as Error).message); }
  }
  return (
    <div className="screen">
      {agreement && <div className="card small agreement">
        <b>Suggested marks vs your marks</b>
        {agreement.approved ? <span>{agreement.within_10pct}% of your {agreement.approved} approved grades were within 10% of the suggestion
          (average change {agreement.mean_change_pct! > 0 ? "+" : ""}{agreement.mean_change_pct}%). {agreement.note}</span> : <span className="muted">{agreement.note}</span>}
      </div>}
      <p className="muted small">Check the suggested marks and approve each answer. The offline simulator queues grading until it reconnects.</p>
      <GradeOverview sheets={sheets}/>
      <div className="card">
        <input value={student} onChange={e => setStudent(e.target.value)} placeholder="Student name" />
        <div className="row"><select className="grow" value={concept} onChange={e => setConcept(e.target.value)}>
          {CONCEPT_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <input type="number" min={1} max={100} value={max} onChange={e => setMax(Number(e.target.value))} className="num-input" /><span className="small">marks</span></div>
        <Scanner key={scan} onRead={setText}/>
        <textarea rows={4} value={text} onChange={e => setText(e.target.value)} placeholder="Student's answer" />
        <ErrorBox error={error} />
        <button className="btn" disabled={!student.trim() || !text.trim()} onClick={submit}>Grade</button>
      </div>
      {sheets.length ? sheets.map(s => (
        <div key={s.id} className="card">
          <div className="row between"><b>{s.student_name} · {s.concept_title}</b><span className="chip">{s.status}</span></div>
          <span className="small muted">“{s.answer_text.slice(0, 140)}{s.answer_text.length > 140 ? "…" : ""}”</span>
          {s.status === "queued" && <span className="small">Waiting for the cloud grader (offline). Turn the device online on the Hardware dashboard to sync.</span>}
          {s.suggested != null && <>
            <span className="small">Suggested: <b>{s.suggested}/{s.max_marks}</b> (rubric {s.detail.rubric_score}/100)</span>
            {s.detail.points?.map(p => <span key={p.id} className="small">{p.status === "covered" ? "✓" : p.status === "partial" ? "◐" : "✗"} {p.point}</span>)}
            {s.detail.misconceptions?.map(m => <span key={m} className="small">⚠ {m}</span>)}
          </>}
          {s.status === "suggested" && <div className="row">
            <input type="number" min={0} max={s.max_marks} value={finals[s.id] ?? s.suggested ?? 0}
              onChange={e => setFinals({ ...finals, [s.id]: Number(e.target.value) })} className="num-input" />
            <button className="btn small" onClick={async () => { try {await api.approveSheet(learner.id, s.id, finals[s.id] ?? s.suggested ?? 0); await load();} catch(e){setError((e as Error).message)} }}>Approve</button></div>}
          {s.status === "approved" && <span className="chip pt-covered">Final: {s.final}/{s.max_marks}</span>}
        </div>)) : <Empty>No sheets yet.</Empty>}
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function PocketTeacherScreen({ learner }: { learner: Learner }) {
  const [title, setTitle] = useState("Quick check");
  const [concept, setConcept] = useState("sampling");
  const [note, setNote] = useState("");
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!room?.open) return;
    const t = setInterval(() => api.room(learner.id, room.id).then(setRoom).catch(() => undefined), 2000);
    return () => clearInterval(t);
  }, [room?.id, room?.open]);
  return (
    <div className="screen">
      <p className="muted small">{isAndroidApp ? "Share a quiz or notes with a room code. Everyone connects to the same OriginStudy server. Watch responses arrive below." : <>Send a quiz or notes to students' phones nearby and see answers live, with no internet. On Android this uses
        Nearby Connections (Bluetooth and Wi-Fi direct); in this twin the local server relays it.</>}</p>
      {!room ? <div className="card">
        <input value={title} onChange={e => setTitle(e.target.value)} />
        <select value={concept} onChange={e => setConcept(e.target.value)}>{CONCEPT_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional notes to send" />
        <ErrorBox error={error} />
        <button className="btn" onClick={async () => { try { setRoom(await api.openRoom(learner.id, title, concept, note)); } catch (e) { setError((e as Error).message); } }}>Open room</button>
      </div> : <>
        <div className="card center"><span className="muted small">Room code</span><b className="code">{room.code}</b>
          <span className="small">{room.participants} student{room.participants === 1 ? "" : "s"} answering · {room.open ? "open" : "closed"}</span></div>
        {room.questions.map(q => (
          <div key={q.id} className="card"><b className="small">{q.q}</b>
            <span className="small">{q.answered} answered · {q.correct} correct</span>
            <div className="bars">{q.choices.map((n, i) => <div key={i} className="bar-col"><div style={{ height: `${q.answered ? (n / q.answered) * 100 : 0}%` }} /><span>{"ABCD"[i]}</span></div>)}</div>
          </div>))}
        {room.open && <button className="btn full outline" onClick={async () => setRoom(await api.closeRoom(learner.id, room.id))}>Close room</button>}
      </>}
    </div>
  );
}

export function PocketJoinScreen({ learner }: { learner: Learner }) {
  const [code, setCode] = useState("");
  const [room, setRoom] = useState<{ code: string; title: string; note: string; questions: Question[]; my_answers: Record<string, number> } | null>(null);
  const [feedback, setFeedback] = useState<Record<string, { correct: boolean; answer: number; why: string }>>({});
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="screen">
      {!room ? <div className="card">
        <b>Join a Pocket Classroom</b>
        <div className="row"><input className="grow" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="Room code" />
          <button className="btn small" disabled={code.length < 4} onClick={async () => { try { setRoom(await api.joinRoom(learner.id, code)); } catch (e) { setError((e as Error).message); } }}>Join</button></div>
        <ErrorBox error={error} />
      </div> : <>
        <h2>{room.title}</h2>
        {room.note && <div className="card small pre">{room.note}</div>}
        {room.questions.map(q => {
          const fb = feedback[q.id];
          const done = fb !== undefined || room.my_answers[q.id] !== undefined;
          return <div key={q.id} className="card"><b className="small">{q.q}</b>
            {q.options.map((o, k) => <button key={k} disabled={done} className={`option small ${fb && k === fb.answer ? "right" : ""}`}
              onClick={async () => { try { const r = await api.answerRoom(learner.id, room.code, q.id, k); setFeedback({ ...feedback, [q.id]: r }); navigator.vibrate?.(r.correct ? 30 : [30, 60, 30]); } catch (e) { setError((e as Error).message); } }}>{o}</button>)}
            {fb && <span className="small">{fb.correct ? "Correct. " : "Not quite. "}{fb.why}</span>}
            {!fb && room.my_answers[q.id] !== undefined && <span className="muted small">Already answered.</span>}
          </div>;
        })}
        <ErrorBox error={error} />
      </>}
    </div>
  );
}
