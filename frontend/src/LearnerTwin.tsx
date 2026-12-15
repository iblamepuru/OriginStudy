import {RecallLink} from "./Recall";
import {TrialResult} from "./Lab";
import type {Trial} from "./api";
import { History, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type Interventions, type Prediction, type Twin, type TwinConcept } from "./api";
import type { Nav } from "./screens";
import { Empty, ErrorBox, StatusChip } from "./ui";

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `${Math.round(v * 100)}%`);

function daysUntil(iso: string | null) {
  if (!iso) return null;
  return Math.round((new Date(iso).getTime() - Date.now()) / 864e5);
}

/** Tiny line of P(known) after each observation. */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 64, h = 20;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - v * h}`).join(" ");
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="P(known) history">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function Tile({ label, value, sub, kind }: { label: string; value: string; sub?: string; kind: "observed" | "estimate" }) {
  return (
    <div className={`tile ${kind}`}>
      <span className="tile-label">{label}</span>
      <b>{value}</b>
      <span className="tile-sub">{sub}</span>
      <span className={`kind-tag ${kind}`}>{kind}</span>
    </div>
  );
}

function ConceptRow({ c }: { c: TwinConcept }) {
  const r = c.retention;
  const due = daysUntil(r.next_review);
  return (
    <div className="twin-concept">
      <div className="row between"><b>{c.title}</b><StatusChip status={c.status} /></div>
      <div className="dual">
        <span className="muted small">Mastery <em>(observed)</em></span>
        <div className="bar"><div className="bar-fill observed" style={{ width: `${c.observed.mastery ?? 0}%` }} /></div>
        <span className="num">{c.observed.mastery ?? "–"}</span>
        <span className="muted small">P(known) <em>(estimate)</em></span>
        <div className="bar"><div className="bar-fill estimate" style={{ width: `${c.estimate.p_known * 100}%` }} /></div>
        <span className="num">{pct(c.estimate.p_known)}</span>
      </div>
      <div className="row between small muted">
        <span>{c.estimate.observations} observation{c.estimate.observations === 1 ? "" : "s"} · confidence: <b>{c.estimate.confidence}</b></span>
        <Sparkline values={c.estimate.history} />
      </div>
      <div className="small muted">
        {r.retention === null ? "Retention: not recalled successfully yet"
          : !c.observed.mastered ? `Retention ≈ ${pct(r.retention)} · revision is scheduled once mastered`
          : `Retention ≈ ${pct(r.retention)} · ${r.due ? "revision due now" : `next revision in ${Math.max(0, due ?? 0)} day${due === 1 ? "" : "s"}`}`}
      </div>
      {c.misconceptions.length > 0 && <div className="chips">{c.misconceptions.map(m =>
        <span key={m.label} className="chip warn-chip">⚠ {m.label}{m.count > 1 ? ` ×${m.count}` : ""}</span>)}</div>}
    </div>
  );
}

import {LibraryProgress} from "./Library";
export function LearnerTwin({ learnerId, nav, core }: { learnerId: string; nav: Nav; core:boolean }) {
  const [expanded, expand] = useState(core);
  const [trials, setTrials] = useState<Trial[]>([]);
  const [twin, setTwin] = useState<Twin | null>(null);
  const [options, setOptions] = useState<Interventions | null>(null);
  const [saved, setSaved] = useState<Prediction | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.labHistory(learnerId).then(r=>setTrials(r.items)).catch(e=>setError(e.message));
    api.twin(learnerId).then(t => {
      setTwin(t);
      const start = t.summary.weakest_prerequisite?.id;
      if (start) api.interventions(learnerId, start).then(setOptions).catch(e => setError(e.message));
    }).catch(e => setError(e.message));
  }, [learnerId]);

  async function choose(strategy: string) {
    if (!options) return;
    try { setSaved(await api.chooseIntervention(learnerId, options.concept, strategy)); }
    catch (e) { setError((e as Error).message); }
  }

  function act() {
    const a = twin?.summary.recommended_action;
    if (!a?.concept) return;
    nav.go(a.type === "learn" ? { name: "lesson", id: a.concept } : { name: "quiz", id: a.concept });
  }

  if (!twin) return <div className="screen"><ErrorBox error={error} />{!error && <p className="muted">Building your twin…</p>}</div>;
  const s = twin.summary;
  const observedMethods = twin.methods.filter(m => m.observations > 0);

  return (
    <div className="screen">
      <ErrorBox error={error} />
      <RecallLink id={learnerId} nav={nav}/>
      <LibraryProgress id={learnerId} nav={nav}/>
      {!core && <div className="twin-shortcuts">
        <button className="btn outline" onClick={() => nav.go({ name:"timeline" })}><History size={17}/>Timeline</button>
        <button className="btn outline" onClick={()=>expand(!expanded)}>{expanded?"Hide":"Show"} ECE assessment</button>
      </div>}
      {expanded && <>
      <div className="section-title">GATE ECE assessment</div>
      <div className="card twin-head">
        <div className="row between">
          <div><div className="muted small">OriginTwin · learner digital twin</div><b>{twin.learner.track}</b></div>
          <span className="chip">v{twin.version}</span>
        </div>
        <div className="small">
          {twin.learner.days_left !== null ? `${twin.learner.days_left} days to exam · ` : ""}{twin.learner.daily_minutes} min/day planned
        </div>
      </div>
      <div className="twin-shortcuts">
        <button className="btn outline" onClick={() => nav.go({ name: "whatif" })}><SlidersHorizontal size={17}/>What-if simulator</button>
        <button className="btn outline" onClick={() => nav.go({ name: "timeline" })}><History size={17}/>Timeline</button>
      </div>
      {twin.demo_data && <div className="card warn small"><span><b>Demo history</b> is included in the estimates. Consistency counts your own practice days.</span></div>}

      {!!trials.length && <details open className="card"><summary><b>Pocket Lab · {trials.length} recent {trials.length===1?"experiment":"experiments"}</b></summary>
        {trials.map(trial=><TrialResult key={trial.day+trial.experiment} trial={trial}/>)}</details>}
      <div className="tiles">
        <Tile label="Syllabus coverage" value={`${s.coverage.mastered}/${s.coverage.total}`} sub="concepts mastered" kind="observed" />
        <Tile label="Estimated recall" value={pct(s.readiness.value)} sub={`confidence: ${s.readiness.confidence}`} kind="estimate" />
        <Tile label="Practice days" value={`${s.consistency.active_days}/${s.consistency.window_days}`} sub="active days" kind="observed" />
        <Tile label="Learning speed" value={s.learning_speed.assessments_per_mastered_concept?.toString() ?? "–"}
          sub={s.learning_speed.note ?? "assessments per mastered concept"} kind="observed" />
      </div>
      <p className="muted small">{s.readiness.note}</p>

      <div className="card accent-card">
        <div className="muted small">Recommended next step</div>
        <b>{s.recommended_action.text}</b>
        {s.recommended_action.concept && <button className="btn small" onClick={act}>
          {s.recommended_action.type === "learn" ? "Start lesson" : "Start assessment"}</button>}
      </div>

      <div className="section-title">Concept by concept</div>
      <div className="card">{twin.concepts.map(c => <ConceptRow key={c.id} c={c} />)}</div>
      {s.weakest_prerequisite && options && <>
        <div className="section-title">Compare strategies for {options.title}</div>
        <p className="muted small">{options.reason} Each row predicts the mastery after the strategy, before you try it.</p>
        {options.strategies.map(st => (
          <div key={st.id} className={`strategy ${st.recommended ? "rec" : ""}`}>
            <div className="row between">
              <b>{st.label}</b>
              {st.recommended ? <span className="chip rec-chip">Recommended</span> : <span className="muted small">{st.minutes} min</span>}
            </div>
            <div className="small muted">{st.description}</div>
            <div className="row between small">
              <span>{options.current_score} → <b>{st.predicted_after}</b> (+{st.expected_gain}) · {st.minutes} min</span>
              <span className={`chip ${st.observations ? "basis-personal" : "basis-rule"}`}>{st.basis}</span>
            </div>
            <button className="btn small outline" disabled={!!saved} onClick={() => choose(st.id)}>{saved?.strategy===st.id?"Plan saved":"Use this plan"}</button>
            {saved?.strategy===st.id && <button className="btn" onClick={()=>nav.go({name:"lesson",id:saved.concept})}>Start lesson</button>}
          </div>
        ))}
        {saved && <div className="card good small"><span>Prediction saved: {saved.title} {saved.baseline} → {saved.predicted} with
          “{saved.strategy_label}”. Your next assessment on this concept will be compared with it on the timeline.</span></div>}
      </>}

      {s.reviews_due.length > 0 && <div className="card info small">Revision due: {s.reviews_due.map(r => `${r.title} (${pct(r.retention)})`).join(", ")}</div>}

      <div className="section-title">What works for you</div>
      {observedMethods.length ? <div className="card">{observedMethods.map(m => (
        <div key={m.method} className="row between small"><span>{m.label}</span>
          <span>{m.mean_gain! >= 0 ? "+" : ""}{m.mean_gain} points avg · {m.observations} time{m.observations === 1 ? "" : "s"}</span></div>
      ))}</div> : <Empty>No evidence yet. After you use a lesson style or the simulation and then take an assessment, the twin measures what helped.</Empty>}

      </>}
      <p className="muted small">OriginTwin models learning only. It never estimates {twin.excluded_by_design.join(", ")}.</p>
    </div>
  );
}
