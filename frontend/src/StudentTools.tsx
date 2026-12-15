import { isAndroidApp, openServer } from "./platform";
import { Cloud, BookOpen, RefreshCw, Mic, LoaderCircle } from "lucide-react";
import {useLibrary, isCore} from "./Library";
import { Scanner } from "./Scanner";
import { Practice } from "./Practice";
import { useEffect, useState } from "react";
import {
  api, type Card, type LectureNotes, type Learner, type Note, type Outbox, type ReminderSettings, type SnapProblem,
  type SnapResult, type TutorAnswer, type ModelStatus,
} from "./api";
import type { Nav, Screen } from "./screens";
import { useSpeech } from "./speech";
import { Empty, ErrorBox, ListenButton, Loading, RouteChip } from "./ui";

const CONCEPTS: [string, string][] = [
  ["", "Any concept"], ["sine_waves", "Sine waves"], ["freq_amp", "Frequency and amplitude"],
  ["signals", "Signals fundamentals"], ["sampling", "Sampling"], ["nyquist", "Nyquist sampling theorem"],
];

// --------------------------------------------------------------------------- //
export function FlashcardsScreen({ learner }: { learner: Learner }) {
  const [due, setDue] = useState<Card[] | null>(null);
  const [total, setTotal] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => api.flashcards(learner.id).then(r => { setDue(r.due); setTotal(r.all.length); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, [learner.id]);

  async function grade(g: number) {
    if (!due?.length) return;
    try {
      const r = await api.reviewCard(learner.id, due[0].id, g);
      setLast(`Next review in ${r.interval} day${r.interval === 1 ? "" : "s"} (${r.next_due}).`);
      setFlipped(false);
      setDue(due.slice(1));
      navigator.vibrate?.(g >= 3 ? 20 : [20, 40, 20]);
    } catch (e) { setError((e as Error).message); }
  }
  if (!due) return error ? <div className="screen"><ErrorBox error={error} /></div> : <Loading />;
  const card = due[0];
  return (
    <div className="screen">
      <p className="muted small">{due.length} due of {total} cards · spaced repetition (SM-2). Reviews of course cards also update your twin.</p>
      <ErrorBox error={error} />
      {card ? <>
        <button className={`flashcard ${flipped ? "back" : ""}`} onClick={() => setFlipped(!flipped)}>
          <span className="muted small">{card.concept_title}</span>
          <b>{flipped ? card.back : card.front}</b>
          <span className="muted small">{flipped ? "How well did you remember?" : "Tap to show the answer"}</span>
        </button>
        {flipped && <div className="grade-row">
          {([[1, "Again"], [3, "Hard"], [4, "Good"], [5, "Easy"]] as const).map(([g, label]) =>
            <button key={g} className={`btn small ${g < 3 ? "danger" : g === 3 ? "outline" : ""}`} onClick={() => grade(g)}>{label}</button>)}
        </div>}
      </> : <Empty>All caught up for today. 🎉 New reviews appear as cards come due.</Empty>}
      {last && <p className="muted small center">{last}</p>}
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function SnapScreen({ learner }: { learner: Learner }) {
  const [problems, setProblems] = useState<SnapProblem[]>([]);
  const [note, setNote] = useState("");
  const [pid, setPid] = useState<string>("");

  const [working, setWorking] = useState("");
  const [res, setRes] = useState<SnapResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.snapProblems(learner.id).then(r => { setProblems(r.problems); setNote(r.note); setPid(r.problems[0]?.id ?? ""); })
      .catch(e => setError(e.message));
  }, [learner.id]);

  const problem = problems.find(p => p.id === pid);

  async function check(reveal = false) {
    try {
      const r = await api.snapCheck(learner.id, pid, working, reveal);
      setRes(r);
      navigator.vibrate?.(r.solved ? 40 : [30, 60, 30]);
    } catch (e) { setError((e as Error).message); }
  }
  return (
    <div className="screen">
      <ErrorBox error={error} />
      <label className="field">Problem
        <select value={pid} onChange={e => { setPid(e.target.value); setRes(null); setWorking(""); }}>
          {problems.map(p => <option key={p.id} value={p.id}>{p.concept_title}: {p.question.slice(0, 50)}…</option>)}
        </select></label>
      {problem && <div className="card"><b>{problem.question}</b></div>}
      <Scanner key={pid} onRead={s=>{setWorking(s.slice(0,3000));setRes(null)}}/>
      <p className="muted small">{note}</p>
      <textarea rows={5} maxLength={3000} value={working} onChange={e => {setWorking(e.target.value);setRes(null)}}
        placeholder={"One step per line, e.g.\nfmax = 4 kHz\nNyquist rate = 2 × 4 = 8 kHz"} />
      <button className="btn full" disabled={!working.trim()} onClick={() => check()}>Check my working</button>
      {res && (res.solved
        ? <div className="card good"><b>All steps are right. ✅</b><span>{res.solution?.answer}</span></div>
        : <div className="card warn">
            <b>Step {res.wrong_step} needs another look{res.wrong_line ? ` (your line ${res.wrong_line}: “${res.wrong_line_text}”)` : ""}.</b>
            {res.trap && <span>{res.trap}</span>}
            <span>🤔 {res.hint}</span>
            <span className="muted small">Try {res.tries} of 2 before the full solution{res.tries < 2 ? " · " : ""}
              {res.tries < 2 && <button className="link-btn" onClick={() => check(true)}>show solution now</button>}</span>
          </div>)}
      {res?.solution && !res.solved && <div className="card"><b>Solution</b>
        <ol className="small">{res.solution.steps.map(s => <li key={s}>{s}</li>)}</ol><b>{res.solution.answer}</b></div>}
      {res && <RouteChip route={res.route} />}
    </div>
  );
}

// --------------------------------------------------------------------------- //
function displayModel(id: string | null) {
  return id === "google/gemma-4-E4B-it" ? "Gemma 4 E4B" : id || "Lesson pack";
}

export function TutorScreen({ learner,topic,prompt }: { learner: Learner; topic?:string; prompt?:string }) {
  const {data}=useLibrary(learner.id);
  const recommended=data?.recommended.flatMap(subject=>data.lessons.filter(l=>l.subject===subject).slice(0,1).map(l=>l.prompt))||[];
  const [status, setStatus] = useState<ModelStatus>();
  const connected = status?.state === "ready";
  function refresh() {
    setStatus(undefined);
    api.modelStatus().then(setStatus).catch(() => setStatus({state: "unavailable", model: null}));
  }
  useEffect(refresh, []);
  const [q, setQ] = useState(prompt||"");
  const [concept, setConcept] = useState(topic||"");
  const [thread, setThread] = useState<{ role: string; text: string; extra?: TutorAnswer }[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const speech = useSpeech(learner.language, chunk => setQ(prev => `${prev} ${chunk}`.trim()));
  useEffect(() => {
    let active = true;
    api.tutorHistory(learner.id).then(r => {
      if (active) setThread(current => current.length ? current : r.messages.map(m => ({ role: m.role, text: m.text })));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [learner.id]);

  async function ask() {
    if (busy || q.trim().length < 2) return;
    setBusy(true); setError(null);
    const question = q.trim();
    setThread(t => [...t, { role: "student", text: question }]); setQ("");
    try {
      const r = await api.tutor(learner.id, question, concept || undefined);
      setThread(t => [...t, { role: "tutor", text: r.answer, extra: r }]);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="screen">
      <section className="tutor-model" aria-live="polite">
        {connected ? <Cloud size={22}/> : <BookOpen size={22}/>}
        <div className="grow">
          <strong>{!status ? "Checking tutor…" : connected ? displayModel(status.model) : "Lesson pack"}</strong>
          <small>{!status ? "Connecting to FastAPI" : connected ? "Connected · 19 subjects and GATE ECE" :
            status.state === "disabled" ? "19 subjects and GATE ECE" : "Model unconfirmed · lesson answers available"}</small>
        </div>
        <button type="button" className="bare circle" aria-label="Refresh model status" disabled={!status} onClick={refresh}><RefreshCw size={16}/></button>
      </section>
      <div className="chat">
        {thread.length===0 && topic && data && <div className="card">
          <b>{data.lessons.find(l=>l.id===topic)?.title}</b>
          <p>{prompt}</p>
          <small className="muted">Tap Ask to explore this question, or write your own below.</small>
        </div>}
        {thread.length === 0 && !topic && <section className="tutor-examples">
          <b>Try a question</b>
          {(isCore(learner)?["Why does aliasing happen?","Why does binary search need sorted data?","How do plants make food using sunlight?"]:recommended.slice(0,3)).map(text =>
            <button key={text} className="bare" onClick={() => {setConcept("");setQ(text)}}>{text}</button>)}
        </section>}
        {thread.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            <span>{m.text}</span>
            {m.extra && <>
              {m.extra.sources.length > 0 && <span className="muted small">From: {m.extra.sources.map(s => s.label).join(" · ")}</span>}
              <span className="row wrap"><ListenButton text={m.text} lang={learner.language} />
                <span className="small muted" data-source={m.extra.inference.source}>
                  {m.extra.inference.source === "pack" ? "Lesson pack" :
                    displayModel(m.extra.inference.model) + (m.extra.inference.source === "cache" ? " · Saved answer" : " · Generated")}
                  {" · "}{m.extra.inference.elapsed_ms < 100 ? "<0.1" : (m.extra.inference.elapsed_ms / 1000).toFixed(1)} s
                </span>
              </span>
              {m.extra.check_question && <Practice id={learner.id} source="tutor" sourceId={m.extra.id} q={m.extra.check_question}/>}
            </>}
          </div>))}
        {busy && <div role="status" className="tutor-wait"><LoaderCircle size={18}/>{connected ? "Preparing an answer with the lesson references…" : "Checking your question…"}</div>}
      </div>
      <ErrorBox error={error} />
      <select aria-label="Tutor topic" value={concept} onChange={e => setConcept(e.target.value)}>
      <option value="">All subjects · Auto detect</option>
      <optgroup label="GATE ECE">{CONCEPTS.slice(1).map(([v,l])=><option key={v} value={v}>{l}</option>)}</optgroup>
      {data?.subjects.map(s=><optgroup label={s.title} key={s.id}>{data.lessons.filter(l=>l.subject===s.id).map(l=><option value={l.id} key={l.id}>{l.title}</option>)}</optgroup>)}
      </select>
      <div className="row">
        <input className="grow" value={q} onChange={e => setQ(e.target.value)} placeholder="Ask a question…" maxLength={600}
          onKeyDown={e => { if (e.key === "Enter" && q.trim().length > 1 && !busy) ask(); }} />
        {speech.supported && <button className={`btn small ${speech.listening ? "danger" : "outline"}`} aria-label={speech.listening ? "Stop dictation" : "Dictate a question"} onClick={speech.listening ? speech.stop : speech.start}><Mic size={17}/></button>}
        <button className="btn small" disabled={q.trim().length < 2 || busy} onClick={ask}>Ask</button>
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function LectureScreen({ learner }: { learner: Learner }) {
  const [title, setTitle] = useState("Signals lecture");
  const [transcript, setTranscript] = useState("");
  const [notes, setNotes] = useState<LectureNotes | null>(null);
  const [past, setPast] = useState<{ id: number; title: string; at: string; notes: LectureNotes }[]>([]);
  const [noteId,setNoteId] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const speech = useSpeech(learner.language, chunk => setTranscript(prev => `${prev} ${chunk}`.trim()));
  useEffect(() => { api.lectures(learner.id).then(r => setPast(r.items)).catch(() => undefined); }, [learner.id, notes]);

  async function make() {
    setBusy(true);setError(null);
    try { const n = await api.lecture(learner.id, title, transcript);setNoteId(n.id);setNotes(n.notes); }
    catch (e) { setError((e as Error).message); } finally {setBusy(false)}
  }
  return (
    <div className="screen">
      <p className="muted small">Scan your notes, paste a passage or transcribe a lecture. Speech recognition may use your browser’s online service.</p>
      <label className="field">Title<input value={title} onChange={e => setTitle(e.target.value)} /></label>
      {speech.supported && <button className={`btn full ${speech.listening ? "danger" : "outline"}`} onClick={speech.listening ? speech.stop : speech.start}>
        {speech.listening ? "■ Stop transcribing" : "🎙️ Transcribe live"}</button>}
      {speech.listening && speech.interim && <p className="muted small">…{speech.interim}</p>}
      <Scanner onRead={s=>setTranscript(v=>[v,s].filter(Boolean).join("\n").slice(0,40000))}/>
      <textarea rows={7} maxLength={40000} value={transcript} onChange={e => setTranscript(e.target.value)} placeholder="Lecture transcript…" />
      <ErrorBox error={error} />
      <button className="btn full" disabled={busy || !title.trim() || transcript.trim().length < 20} onClick={make}>Make revision notes</button>
      {notes && <>
        <div className="card"><b>Summary</b><ul className="small">{notes.summary.map(s => <li key={s}>{s}</li>)}</ul>
          <span className="muted small">{notes.method}{notes.cloud_summary === "queued" ? " · cloud summary queued until online" : ""}</span></div>
        {notes.cloud_summary && notes.cloud_summary !== "queued" && <div className="card"><b>Cloud summary</b><span className="small pre">{notes.cloud_summary}</span></div>}
        <div className="card"><b>Key terms</b><div className="chips">{notes.key_terms.map(k => <span key={k} className="chip">{k}</span>)}</div>
          {notes.concepts.length > 0 && <span className="small">Concepts: {notes.concepts.map(c => c.title).join(", ")}</span>}</div>
        {!!notes.cards?.length && <div className="card"><b>{notes.cards.length} flashcards in your review deck</b>{notes.cards.map(c=><details key={c.id}><summary>{c.front}</summary>{c.back}</details>)}</div>}
        {notes.quiz.length > 0 ? <div className="card"><b>Quick quiz</b>{notes.quiz.map(q => <Practice key={noteId+"-"+q.id} source="lecture" sourceId={noteId} id={learner.id} q={q}/>)}</div> : <p className="muted small">No matching questions in the study library.</p>}
      </>}
      {past.length > 0 && <><div className="section-title">Saved notes</div>
        <div className="card">{past.map(p => <button key={p.id} className="bare text-link" onClick={()=>{setNotes(p.notes);setNoteId(p.id);setTitle(p.title);setTranscript("");window.scrollTo(0,0)}}>{p.title} · {new Date(p.at).toLocaleDateString()}</button>)}</div></>}
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function RemindersScreen({ learner }: { learner: Learner }) {
  const [s, setS] = useState<ReminderSettings | null>(null);
  const [outbox, setOutbox] = useState<Outbox[]>([]);
  const [reply, setReply] = useState<string | null>(null);
  const [inbound, setInbound] = useState("STOP");
  const [error, setError] = useState<string | null>(null);
  const load = () => api.reminders(learner.id).then(r => { setS(r.settings); setOutbox(r.outbox); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, [learner.id]);
  if (!s) return <Loading />;

  async function save(next: ReminderSettings) {
    setError(null);
    try {
      const { stopped: _s, last_whatsapp: _l, ...body } = next;
      setS(await api.setReminders(learner.id, body));
    } catch (e) { setError((e as Error).message); }
  }
  return (
    <div className="screen">
      <div className="card info small"><span>The daily check creates in-app reminders. WhatsApp reminders are optional:
        opt-in, one nudge a day, quiet hours, and <b>STOP</b> always works. The twin never sends WhatsApp messages; the outbox shows what the cloud backend would send.</span></div>
      <div className="card">
        <button className="toggle-row" role="switch" aria-checked={s.whatsapp_opt_in} onClick={() => setS({ ...s, whatsapp_opt_in: !s.whatsapp_opt_in })}>
          <span>WhatsApp reminders</span><span className={`switch ${s.whatsapp_opt_in ? "on" : ""}`}><span /></span></button>
        <label className="field">WhatsApp number<input value={s.phone ?? ""} onChange={e => setS({ ...s, phone: e.target.value || null })} placeholder="+91…" /></label>
        <label className="check"><input type="checkbox" checked={s.is_minor} onChange={e => setS({ ...s, is_minor: e.target.checked })} /> I am under 18</label>
        {s.is_minor && <label className="check"><input type="checkbox" checked={s.guardian_consent} onChange={e => setS({ ...s, guardian_consent: e.target.checked })} />
          My parent or guardian agrees</label>}
        <div className="row small">Quiet hours
          <input type="number" min={0} max={23} value={s.quiet_start} onChange={e => setS({ ...s, quiet_start: Number(e.target.value) })} className="num-input" />
          to <input type="number" min={0} max={23} value={s.quiet_end} onChange={e => setS({ ...s, quiet_end: Number(e.target.value) })} className="num-input" /> h</div>
        {s.stopped && <div className="chip pt-missing">You replied STOP: WhatsApp is paused</div>}
        <ErrorBox error={error} />
        <button className="btn" onClick={() => save(s)}>Save</button>
      </div>
      <div className="section-title">Reply as the learner (simulated)</div>
      <div className="row"><input className="grow" value={inbound} onChange={e => setInbound(e.target.value)} />
        <button className="btn small" onClick={async () => { const r = await api.inbound(learner.id, inbound); setReply(r.reply); setS(r.settings); }}>Send</button></div>
      {reply && <p className="small">↩ {reply}</p>}
      <div className="section-title">Outbox</div>
      {outbox.length ? <div className="card">{outbox.map(m => (
        <div key={m.id} className="small outbox-row"><span className="chip">{m.status.replace(/_/g, " ")}</span> {m.text}</div>))}</div>
        : <Empty>No WhatsApp messages yet. Run the daily check from Mentor.</Empty>}
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function NotificationsScreen({ learner }: { learner: Learner }) {
  const [items, setItems] = useState<Note[] | null>(null);
  useEffect(() => {
    api.notifications(learner.id).then(r => { setItems(r.items); api.notificationsRead(learner.id).catch(() => undefined); });
  }, [learner.id]);
  if (!items) return <Loading />;
  return (
    <div className="screen">
      {items.length ? <div className="card">{items.map(n => (
        <div key={n.id} className={`small note-row ${n.read ? "" : "unread"}`}>🔔 {n.text}<div className="muted">{new Date(n.at).toLocaleString()}</div></div>))}</div>
        : <Empty>No notifications.</Empty>}
    </div>
  );
}

// --------------------------------------------------------------------------- //
export function MoreScreen({ learner, nav, onSignOut }: { learner: Learner; nav: Nav; onSignOut: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const items: Record<string, [Screen, string, string][]> = {
    student: [
      [{ name: "library" }, "📚", "Study library"],
      [{ name: "lab" }, "◌", "Pocket Lab"], [{ name: "agent" }, "🤖", "Study agent and plan"], [{ name: "flashcards" }, "🃏", "Flashcards"],
      [{ name: "snap" }, "📷", "Snap & Learn"], [{ name: "lecture" }, "🎧", "Lecture companion"],
      [{ name: "classes" }, "🏫", "My classes and attendance"], [{ name: "pocketJoin" }, "📡", "Join Pocket Classroom"],
      [{ name: "reminders" }, "💬", "Reminders and WhatsApp"], [{ name: "notifications" }, "🔔", "Notifications"],
      [{ name: "device" }, "📱", "Hardware dashboard"],
    ],
    teacher: [[{ name: "notifications" }, "🔔", "Notifications and help requests"], [{ name: "device" }, "📱", "Hardware dashboard"]],
    interview: [[{ name: "readiness" }, "📈", "Interview readiness"], [{ name: "classes" }, "🏫", "Placement cell (join with a class code)"],
      [{ name: "notifications" }, "🔔", "Notifications"], [{ name: "device" }, "📱", "Hardware dashboard"]],
  };
  async function del() {
    try { await api.deleteMyData(learner.id); onSignOut(); } catch (e) { setError((e as Error).message); }
  }
  return (
    <div className="screen">
      {isAndroidApp && <button aria-label="Server" className="menu-row" onClick={openServer}><Cloud size={21}/><span className="grow">Server</span><span>›</span></button>}
      <div className="card">{items[learner.role].map(([screen, icon, label]) => (
        <button key={label} className="menu-row" onClick={() => nav.go(screen)}><span>{icon}</span><span className="grow">{label}</span><span>›</span></button>))}</div>
      {learner.role==="student" && <a className="btn outline" href="/revision.html">Open offline revision pack</a>}
      <div className="section-title">Privacy</div>
      <div className="card small">
        <span>This twin saves profiles and study data on its server. Anyone using this {isAndroidApp ? "phone" : "browser"} can switch between its saved profiles. Use sample data.</span>
        {!confirm ? <button className="btn small danger" onClick={() => setConfirm(true)}>Delete my data</button>
          : <div className="row wrap"><b>Delete your profile and everything linked to it? This cannot be undone.</b>
              <button className="btn small danger" onClick={del}>Yes, delete everything</button>
              <button className="btn small outline" onClick={() => setConfirm(false)}>Cancel</button></div>}
        <ErrorBox error={error} />
      </div>
      <button className="btn full outline" onClick={onSignOut}>Remove profile from this {isAndroidApp ? "phone" : "browser"}</button>
    </div>
  );
}
