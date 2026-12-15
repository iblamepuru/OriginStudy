import {AdvisorLink} from "./Advisor";
import {RoundLink} from "./Tickets";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { api, type AttendanceCode, type ClassDashboard, type ClassInfo, type Learner, type Post, type Question, type TeachCard } from "./api";
import type { Nav } from "./screens";
import { Empty, ErrorBox, Loading } from "./ui";

export const CONCEPT_OPTIONS: [string, string][] = [
  ["sine_waves", "Sine waves"], ["freq_amp", "Frequency and amplitude"], ["signals", "Signals fundamentals"],
  ["sampling", "Sampling"], ["nyquist", "Nyquist sampling theorem"],
];

type BarcodeDetectorCtor = new (o: { formats: string[] }) => { detect(src: ImageBitmap): Promise<{ rawValue: string }[]> };

// --------------------------------------------------------------------------- //
export function ClassesScreen({ learner, nav }: { learner: Learner; nav: Nav }) {
  const [items, setItems] = useState<ClassInfo[] | null>(null);
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [code, setCode] = useState("");
  const [checkCode, setCheckCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isTeacher = learner.role === "teacher";
  const load = () => api.classes(learner.id).then(r => setItems(r.items)).catch(e => setError(e.message));
  useEffect(() => { load(); }, [learner.id]);

  async function run(fn: () => Promise<unknown>) {
    setError(null); setMsg(null);
    try { await fn(); await load(); } catch (e) { setError((e as Error).message); }
  }
  async function scan(file: File) {
    const Det = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!Det) { setError("QR scanning isn't supported in this browser; type the 6-digit code instead."); return; }
    const found = await new Det({ formats: ["qr_code"] }).detect(await createImageBitmap(file));
    if (!found.length) { setError("No QR code found in that photo. Try again closer."); return; }
    setCheckCode(found[0].rawValue);
  }

  if (!items) return error ? <div className="screen"><ErrorBox error={error} /></div> : <Loading />;
  return (
    <div className="screen">
      <ErrorBox error={error} />
      {msg && <div className="card good small"><span>{msg}</span></div>}
      {!isTeacher&&<button className="btn outline" onClick={()=>nav.go({name:"studio"})}>Assigned tests</button>}
      {isTeacher && <AdvisorLink learner={learner} nav={nav}/>}
      {isTeacher && <RoundLink onClick={()=>nav.go({name:"tickets"})}/>}
      {items.length ? items.map(c => (
        <button key={c.id} className="class-card" onClick={() => nav.go({ name: "class", id: c.id })}>
          <b>{c.name}</b><span className="muted small">{c.subject || "No subject"} · {c.members} student{c.members === 1 ? "" : "s"}
            {isTeacher ? ` · join code ${c.join_code}` : ` · ${c.teacher}`}</span>
        </button>)) : <Empty>{isTeacher ? "Create your first class below." : "Join a class with the code from your teacher."}</Empty>}

      {isTeacher ? <div className="card">
        <b>New class</b>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. ECE 3rd year A" />
        <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="Subject" />
        <button className="btn" disabled={!name.trim()} onClick={() => run(async () => { await api.createClass(learner.id, name, subject); setName(""); })}>Create class</button>
      </div> : <>
        <div className="card">
          <b>Join a class</b>
          <div className="row"><input className="grow" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="Class code" />
            <button className="btn small" disabled={code.length < 4} onClick={() => run(async () => { const c = await api.joinClass(learner.id, code); setMsg(`Joined ${c.name}.`); setCode(""); })}>Join</button></div>
        </div>
        {learner.role === "student" && <div className="card">
          <b>Attendance check-in</b>
          <span className="muted small">Scan the QR code on your teacher's screen, or type its 6-digit code. Codes change every 15 seconds.</span>
          <label className="btn outline small file-btn">📷 Scan QR<input type="file" accept="image/*" capture="environment" hidden
            onChange={e => { const f = e.target.files?.[0]; if (f) scan(f).catch(err => setError(String(err))); }} /></label>
          <div className="row"><input className="grow" value={checkCode} onChange={e => setCheckCode(e.target.value)} placeholder="6-digit code" />
            <button className="btn small" disabled={checkCode.length < 6} onClick={() => run(async () => { const r = await api.checkIn(learner.id, checkCode); setMsg(`Marked present in ${r.class}.`); setCheckCode(""); })}>Check in</button></div>
        </div>}
      </>}
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function ClassScreen({ learner, id, nav }: { learner: Learner; id: number; nav: Nav }) {
  const [data, setData] = useState<{ class: ClassInfo; posts: Post[] } | null>(null);
  const [cards, setCards] = useState<TeachCard[]>([]);
  const [kind, setKind] = useState("note");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [concept, setConcept] = useState("nyquist");
  const [due, setDue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const isTeacher = learner.role === "teacher";
  const load = () => api.classDetail(learner.id, id).then(setData).catch(e => setError(e.message));
  useEffect(() => {
    load();
    if (isTeacher) api.cards(learner.id).then(r => setCards(r.items.filter(c => c.status === "approved"))).catch(() => undefined);
  }, [learner.id, id]);

  async function post() {
    setError(null);
    try {
      await api.createPost(learner.id, id, { kind, title, body, concept: kind === "note" ? null : concept, due: due || null });
      setTitle(""); setBody(""); await load();
    } catch (e) { setError((e as Error).message); }
  }
  if (!data) return error ? <div className="screen"><ErrorBox error={error} /></div> : <Loading />;
  return (
    <div className="screen">
      <h2>{data.class.name}</h2>
      <span className="muted small">{data.class.subject}{isTeacher ? ` · join code ${data.class.join_code}` : ` · ${data.class.teacher}`}</span>
      {learner.role!=="interview" && <RoundLink student={!isTeacher} onClick={()=>nav.go({name:"tickets",classId:id})}/>}
      {isTeacher && <div className="row wrap">
        <button className="btn small" onClick={() => nav.go({ name: "attendance", classId: id })}>📋 Take attendance</button>
        <button className="btn small outline" onClick={() => nav.go({ name: "dashboard", classId: id })}>📊 Dashboard</button>
        <button className="btn small outline" onClick={() => nav.go({ name: "insights", classId: id })}>🧭 Insights</button>
      </div>}
      <ErrorBox error={error} />
      {data.posts.length ? data.posts.map(p => (
        <div key={p.id} className="card">
          <div className="row between"><b>{p.title}</b><span className="chip">{p.kind}</span></div>
          {p.body && <span className="small pre">{p.body}</span>}
          {p.concept_title && <span className="muted small">{p.concept_title}{p.due ? ` · due ${p.due}` : ""}</span>}
          {!isTeacher && p.kind === "assignment" && (p.done
            ? <span className="chip pt-covered">Done</span>
            : <button className="btn small" onClick={() => nav.go({ name: "explain", id: p.concept! })}>Explain it back</button>)}
          {!isTeacher && p.kind === "test" && (p.submitted != null
            ? <span className="chip pt-covered">Submitted: {p.submitted}%</span>
            : <button className="btn small" onClick={() => nav.go({ name: "test", classId: id, postId: p.id })}>Take test ({p.questions} questions)</button>)}
          {isTeacher && p.results && <span className="small">{p.results.submitted} submitted · average {p.results.average ?? "–"}%</span>}
          {isTeacher && p.kind === "test" && <button className="btn small outline" onClick={() => nav.go({ name: "itemAnalysis", classId: id, postId: p.id })}>Item analysis</button>}
          {isTeacher && (p as Post & { group?: string[] }).group && <span className="small muted">Only for: {(p as Post & { group?: string[] }).group!.join(", ")}</span>}
        </div>)) : <Empty>No posts yet.</Empty>}

      {isTeacher && <div className="card">
        <b>Post to the class</b>
        <div className="segmented">{["note", "assignment", "test"].map(k => <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{k}</button>)}</div>
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Title" />
        {kind !== "test" && <textarea rows={3} value={body} onChange={e => setBody(e.target.value)} placeholder={kind === "note" ? "Notes for the class" : "Instructions"} />}
        {kind !== "note" && <select value={concept} onChange={e => setConcept(e.target.value)}>{CONCEPT_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
        {kind === "assignment" && <label className="field">Due date<input type="date" value={due} onChange={e => setDue(e.target.value)} /></label>}
        {kind === "test" && <span className="muted small">5 questions from the pack: 2 easy, 2 medium, 1 hard. Scored automatically.</span>}
        <button className="btn" disabled={!title.trim()} onClick={post}>Post</button>
        {cards.length > 0 && <div className="row wrap"><span className="small">Share an approved Teach It card:</span>
          {cards.map(c => <button key={c.id} className="btn small outline" onClick={async () => { await api.shareCard(learner.id, id, c.id); load(); }}>{c.card.title}</button>)}</div>}
      </div>}
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function TestScreen({ learner, classId, postId }: { learner: Learner; classId: number; postId: number }) {
  const [test, setTest] = useState<{ title: string; questions: Question[] } | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<{ score: number; answers?: Record<string, { answer: number; why: string }> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.test(learner.id, classId, postId).then(setTest).catch(e => setError(e.message)); }, [learner.id, classId, postId]);
  if (!test) return error ? <div className="screen"><ErrorBox error={error} /></div> : <Loading />;
  return (
    <div className="screen">
      <h2>{test.title}</h2>
      {test.questions.map((q, i) => (
        <div key={q.id} className="card">
          <b className="small">{i + 1}. {q.q}</b>
          {q.options.map((o, k) => {
            const right = result?.answers?.[q.id]?.answer === k;
            const wrong = result && answers[q.id] === k && !right;
            return <button key={k} disabled={!!result} className={`option small ${answers[q.id] === k ? "picked" : ""} ${right ? "right" : ""} ${wrong ? "wrong" : ""}`}
              onClick={() => setAnswers({ ...answers, [q.id]: k })}>{o}</button>;
          })}
          {result?.answers && <span className="muted small">{result.answers[q.id].why}</span>}
        </div>))}
      <ErrorBox error={error} />
      {result ? <div className="card good"><b>Score: {result.score}%</b></div>
        : <button className="btn full" disabled={Object.keys(answers).length < test.questions.length}
            onClick={async () => { try { setResult(await api.submitTest(learner.id, classId, postId, answers)); } catch (e) { setError((e as Error).message); } }}>Submit</button>}
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function AttendanceScreen({ learner, classId }: { learner: Learner; classId: number }) {
  const [sid, setSid] = useState<number | null>(null);
  const [state, setState] = useState<AttendanceCode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (sid == null) return;
    let alive = true;
    const tick = () => api.attendanceCode(learner.id, classId, sid).then(s => { if (alive) setState(s); }).catch(e => setError(e.message));
    tick();
    const t = setInterval(tick, 2000);                       // poll: the code itself changes every 15 s
    return () => { alive = false; clearInterval(t); };
  }, [sid]);
  useEffect(() => {
    if (state?.qr_payload && canvas.current) QRCode.toCanvas(canvas.current, state.qr_payload, { width: 220, margin: 1 }).catch(() => undefined);
  }, [state?.qr_payload]);

  return (
    <div className="screen">
      <ErrorBox error={error} />
      {sid == null ? <>
        <p className="muted small">Students scan the QR code (or type the 6-digit code) from their phones. The code changes every 15 seconds so it can't be shared from outside the room.</p>
        <button className="btn full" onClick={async () => { try { setSid((await api.startAttendance(learner.id, classId)).session_id); } catch (e) { setError((e as Error).message); } }}>Start attendance</button>
      </> : <>
        {state?.active && <div className="card center">
          <canvas ref={canvas} className="qr" />
          <b className="code">{state.code}</b>
          <span className="muted small">Changes in {Math.ceil(state.expires_in)} s</span>
        </div>}
        <div className="section-title">Present: {state?.present.length ?? 0}</div>
        <div className="card">{state?.present.length ? state.present.map(p => <div key={p.name} className="small">✓ {p.name}</div>) : <span className="muted small">Waiting for check-ins…</span>}</div>
        {state?.active && <button className="btn full outline" onClick={async () => { await api.stopAttendance(learner.id, classId, sid); setState(s => s && { ...s, active: false }); }}>Stop</button>}
      </>}
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function DashboardScreen({ learner, classId, nav }: { learner: Learner; classId: number; nav: Nav }) {
  const [d, setD] = useState<ClassDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.dashboard(learner.id, classId).then(setD).catch(e => setError(e.message)); }, [learner.id, classId]);
  if (!d) return error ? <div className="screen"><ErrorBox error={error} /></div> : <Loading />;
  return (
    <div className="screen">
      <h2>{d.class.name}</h2>
      <span className="muted small">{d.students.length} students · {d.assignments} assignments · {d.attendance_sessions} attendance sessions</span>
      {d.help_requests.length > 0 && <div className="card warn">{d.help_requests.map(h => <span key={h.id} className="small">🙋 {h.text}</span>)}</div>}
      {d.students.length ? <div className="card table">
        <div className="trow head"><span>Student</span><span>🔥</span><span>7-day min</span><span>Tasks</span><span>Present</span></div>
        {d.students.map(s => (
          <div key={s.id} className="trow-wrap">
            <div className="trow"><span><button className="text-link bare" onClick={() => nav.go({ name: "report", classId, studentId: s.id })}>{s.name}</button></span><span>{s.streak}</span><span>{s.minutes_7d}</span><span>{s.assignments_done}/{d.assignments}</span><span>{s.attendance}/{d.attendance_sessions}</span></div>
            {s.weak_topics.length > 0 && <span className="muted small">Weak: {s.weak_topics.join(", ")}</span>}
          </div>))}
      </div> : <Empty>No students yet. Share the join code {d.class.join_code}.</Empty>}
    </div>
  );
}
