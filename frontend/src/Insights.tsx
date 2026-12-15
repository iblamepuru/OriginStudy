import { printStudyPage } from "./platform";
import { useEffect, useState } from "react";
import {
  api, type GuardianReport, type Insights, type ItemAnalysis, type Learner, type Placement, type WarningRow,
} from "./api";
import "./insights.css";
import type { Nav } from "./screens";
import { Empty, ErrorBox, Loading } from "./ui";

const STATUS_SHORT: Record<string, string> = { mastered: "M", building: "B", weak: "W", locked: "L", new: "–" };

// --------------------------------------------------------------------------- //
// Class insights: root causes, misconceptions, early warning, placement
// --------------------------------------------------------------------------- //
export function InsightsScreen({ learner, classId, nav }: { learner: Learner; classId: number; nav: Nav }) {
  const [tab, setTab] = useState<"causes" | "warning" | "placement">("causes");
  return (
    <div className="screen insights">
      <div className="segmented" role="tablist">
        {([["causes", "Root causes"], ["warning", "Check-ins"], ["placement", "Placement"]] as const).map(([k, label]) =>
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {tab === "causes" && <RootCauses learner={learner} classId={classId} nav={nav} />}
      {tab === "warning" && <EarlyWarning learner={learner} classId={classId} nav={nav} />}
      {tab === "placement" && <PlacementPanel learner={learner} classId={classId} />}
    </div>
  );
}

function RootCauses({ learner, classId, nav }: { learner: Learner; classId: number; nav: Nav }) {
  const [d, setD] = useState<Insights | null>(null);
  const [sent, setSent] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.insights(learner.id, classId).then(setD).catch(e => setError(e.message)); }, [learner.id, classId]);
  if (!d) return error ? <ErrorBox error={error} /> : <Loading />;
  const busiest = Math.max(0, ...d.chain.map(c => c.students.length));

  async function assign(conceptId: string, title: string, ids: string[]) {
    try {
      const p = await api.assignGroup(learner.id, classId, { concept: conceptId, learner_ids: ids, title: `Rebuild: ${title}`,
        body: "Open the lesson, explain it back in your own words, then take the adaptive quiz." });
      setSent({ ...sent, [conceptId]: `Assigned to ${p.group.join(", ")}. Only they will see it.` });
    } catch (e) { setError((e as Error).message); }
  }

  return <>
    <p className="insight-headline">{d.headline}</p>
    <ErrorBox error={error} />
    {d.students > 0 && <>
      <ol className="cause-chain" aria-label="Concepts from foundation to advanced, with students at their first missing concept">
        {d.chain.map(c => {
          const peak = c.students.length > 0 && c.students.length === busiest;
          return (
            <li key={c.id} className={`cause ${peak ? "peak" : ""} ${c.students.length ? "" : "empty"}`}>
              <div className="cause-head">
                <b>{c.title}</b>
                <span className="cause-count">{c.students.length ? `${c.students.length} student${c.students.length === 1 ? "" : "s"} start here` : "nobody stuck here"}</span>
              </div>
              {c.students.length > 0 && <>
                <div className="share" aria-hidden><span style={{ width: `${c.share}%` }} /></div>
                <div className="names">{c.students.map(s => <span key={s.id} className="name-chip" title={`Aiming at ${s.focus}`}>{s.name}</span>)}</div>
                {sent[c.id] ? <span className="small done-note">✓ {sent[c.id]}</span>
                  : <button className="btn small" onClick={() => assign(c.id, c.title, c.students.map(s => s.id))}>Assign to this group</button>}
              </>}
            </li>
          );
        })}
      </ol>
      {d.mastered_all.length > 0 && <p className="small">Mastered the whole track: {d.mastered_all.map(s => s.name).join(", ")}</p>}
      <p className="muted small">{d.note}</p>

      <div className="section-title">Recurring wrong ideas</div>
      {d.misconceptions.length ? <div className="card">{d.misconceptions.map(m => (
        <div key={m.concept + m.label} className="mis-row">
          <span className="mis-label">{m.label}</span>
          <span className="small muted">{m.title} · {m.students.length} student{m.students.length === 1 ? "" : "s"}: {m.students.join(", ")}</span>
        </div>))}
        <button className="btn small outline" onClick={() => nav.go({ name: "teach" })}>Make a Teach It card for one of these</button>
      </div> : <Empty>No repeated mistakes yet. They appear after explain-backs and quizzes.</Empty>}

      <div className="section-title">Every student, every concept</div>
      <div className="card matrix-wrap">
        <table className="matrix">
          <thead><tr><th scope="col">Student</th>{d.matrix.concepts.map(c => <th key={c.id} scope="col" title={c.title}>{c.title.split(" ")[0]}</th>)}</tr></thead>
          <tbody>{d.matrix.rows.map(r => (
            <tr key={r.id}><th scope="row">{r.name}</th>
              {r.cells.map(cell => <td key={cell.concept} className={`cell ${cell.status}`} title={`${cell.status}${cell.mastery != null ? `, ${cell.mastery}` : ""}`}>
                {STATUS_SHORT[cell.status]}</td>)}</tr>))}</tbody>
        </table>
        <div className="legend small"><span className="cell mastered">M</span> mastered <span className="cell building">B</span> building
          <span className="cell weak">W</span> weak <span className="cell locked">L</span> locked</div>
      </div>
    </>}
  </>;
}

function EarlyWarning({ learner, classId, nav }: { learner: Learner; classId: number; nav: Nav }) {
  const [rows, setRows] = useState<WarningRow[] | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const load = () => api.earlyWarning(learner.id, classId).then(r => { setRows(r.students); setNote(r.note); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, [learner.id, classId]);
  if (!rows) return error ? <ErrorBox error={error} /> : <Loading />;
  const label = { act: "Check in now", watch: "Keep an eye", ok: "On track" } as const;
  return <>
    <p className="muted small">{note}</p>
    <ErrorBox error={error} />
    {rows.length ? rows.map(r => (
      <div key={r.id} className={`card warn-row ${r.level}`}>
        <div className="row between"><b>{r.name}</b><span className={`level ${r.level}`}>{label[r.level]}</span></div>
        {r.signals.length ? <ul className="small signals">{r.signals.map(s => <li key={s.kind}>{s.text}</li>)}</ul>
          : <span className="small muted">No warning signals.</span>}
        {r.level !== "ok" && <div className="row wrap">
          <button className="btn small" disabled={r.nudged_today} onClick={async () => {
            try { await api.nudge(learner.id, classId, r.id); load(); } catch (e) { setError((e as Error).message); }
          }}>{r.nudged_today ? "Check-in sent today" : "Send a check-in"}</button>
          <button className="btn small outline" onClick={() => nav.go({ name: "report", classId, studentId: r.id })}>Guardian report</button>
        </div>}
      </div>)) : <Empty>No students yet.</Empty>}
  </>;
}

function PlacementPanel({ learner, classId }: { learner: Learner; classId: number }) {
  const [d, setD] = useState<Placement | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.placement(learner.id, classId).then(setD).catch(e => setError(e.message)); }, [learner.id, classId]);
  if (!d) return error ? <ErrorBox error={error} /> : <Loading />;
  if (!d.candidates.length) return <Empty>No interview candidates in this class. Candidates join with the same class code, from More → Placement cell.</Empty>;
  return <>
    <p className="muted small">{d.note}</p>
    <div className="section-title">Skills the cohort needs most</div>
    <div className="card">{d.cohort_skills.map(g => (
      <div key={g.skill} className="row between small"><span>{g.skill}</span>
        <span>{g.average_gap != null ? `average gap ${g.average_gap}` : "not tested yet"} · {g.candidates} candidate{g.candidates === 1 ? "" : "s"}{g.untested ? `, ${g.untested} untested` : ""}</span></div>))}</div>
    <div className="section-title">Candidates, least ready first</div>
    {d.candidates.map(c => (
      <div key={c.id} className="card">
        <div className="row between"><b>{c.name}</b><span className="readiness-num">{c.readiness}<small>/100</small></span></div>
        <span className="small muted">{c.target_job ?? "No target job"}{c.days_left != null ? ` · interview in ${c.days_left} days` : ""}</span>
        <span className="small">Skills {c.parts.skills} · stories {c.parts.stories} · HR {c.parts.hr} · {c.mock_attempts} mock answers</span>
        {c.skills.length > 0 && <div className="names">{c.skills.map(s => <span key={s.name} className={`name-chip ${s.gap == null ? "" : s.gap > 40 ? "gap-high" : "gap-low"}`}>
          {s.name}{s.gap != null ? ` · gap ${s.gap}` : " · untested"}</span>)}</div>}
      </div>))}
  </>;
}

// --------------------------------------------------------------------------- //
// Test item analysis
// --------------------------------------------------------------------------- //
export function ItemAnalysisScreen({ learner, classId, postId }: { learner: Learner; classId: number; postId: number }) {
  const [d, setD] = useState<ItemAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.itemAnalysis(learner.id, classId, postId).then(setD).catch(e => setError(e.message)); }, [learner.id, classId, postId]);
  if (!d) return <div className="screen">{error ? <ErrorBox error={error} /> : <Loading />}</div>;
  return (
    <div className="screen insights">
      <h2>{d.test.title}</h2>
      <span className="small muted">{d.test.concept} · {d.submitted} submitted{d.average != null ? ` · average ${d.average}%` : ""}
        {d.kr20 != null ? ` · consistency (KR-20) ${d.kr20}` : ""}</span>
      {!d.submitted && <Empty>No submissions yet.</Empty>}
      {d.items.map((it, i) => (
        <div key={it.id} className={`card item ${it.flags.length ? "flagged" : ""}`}>
          <b className="small">{i + 1}. {it.q}</b>
          <div className="item-stats small">
            <span>{it.p_correct != null ? `${Math.round(it.p_correct * 100)}% correct` : "–"}</span>
            <span>{it.discrimination != null ? `discrimination ${it.discrimination}` : "discrimination needs 4+ students"}</span>
          </div>
          <div className="choices">{it.options.map((o, k) => {
            const n = it.choices[k], total = Math.max(1, d.submitted);
            return <div key={k} className={`choice ${k === it.answer ? "key" : ""}`}>
              <span className="choice-label">{k === it.answer ? "✓ " : ""}{o}</span>
              <span className="choice-bar" aria-hidden><span style={{ width: `${(n / total) * 100}%` }} /></span>
              <span className="choice-n">{n}</span></div>;
          })}</div>
          {it.common_wrong && <span className="small">Most chosen wrong answer: “{it.common_wrong.option}” ({it.common_wrong.count}) · {it.common_wrong.idea}</span>}
          {it.flags.map(f => <span key={f} className="small flag">⚑ {f}</span>)}
        </div>))}
      <p className="muted small">{d.note}</p>
    </div>
  );
}

// --------------------------------------------------------------------------- //
// Guardian report
// --------------------------------------------------------------------------- //
export function GuardianReportScreen({ learner, classId, studentId }: { learner: Learner; classId: number; studentId: string }) {
  const [r, setR] = useState<GuardianReport | null>(null);
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.guardianReport(learner.id, classId, studentId).then(setR).catch(e => setError(e.message)); }, [learner.id, classId, studentId]);
  if (!r) return <div className="screen">{error ? <ErrorBox error={error} /> : <Loading />}</div>;
  return (
    <div className="screen insights">
      <article className="card report">
        <h2>{r.student}: progress report</h2>
        <span className="small muted">From {r.teacher} · {r.period}</span>
        {r.demo_data && <span className="small">Includes illustrative demo history.</span>}
        <ul className="report-lines">{r.summary.map(l => <li key={l}>{l}</li>)}</ul>
        <table className="report-table small">
          <thead><tr><th scope="col">Topic</th><th scope="col">Mastery</th><th scope="col">Level</th></tr></thead>
          <tbody>{r.concepts.map(c => <tr key={c.title}><td>{c.title}</td><td>{c.mastery ?? "–"}</td><td>{c.level ?? ({ locked: "not started", new: "ready to start", mastered: "mastered", building: "building", weak: "needs practice" } as Record<string, string>)[c.status] ?? c.status}</td></tr>)}</tbody>
        </table>
      </article>
      <button className="btn outline" onClick={() => printStudyPage()}>Print or save as PDF</button>
      <div className="card">
        <b>Send to a parent or guardian</b>
        <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="Guardian's WhatsApp number, +91…" aria-label="Guardian phone" />
        <textarea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional note from you" />
        <label className="check"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
          The guardian agreed to receive progress messages</label>
        <ErrorBox error={error} />
        <button className="btn" disabled={!consent || phone.length < 10} onClick={async () => {
          try { const x = await api.sendReport(learner.id, classId, studentId, phone, consent, note); setResult(`${x.status.replace(/_/g, " ")}. ${x.note}`); }
          catch (e) { setError((e as Error).message); }
        }}>Send report</button>
        {result && <span className="small">{result}</span>}
      </div>
    </div>
  );
}
