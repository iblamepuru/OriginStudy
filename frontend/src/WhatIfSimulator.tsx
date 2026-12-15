import { useEffect, useState } from "react";
import { api, type Learner, type PlanSummary, type SimRequest, type SimResult } from "./api";
import { ErrorBox } from "./ui";

type Scenario = SimRequest["scenario"];
const SCENARIOS: [Scenario, string][] = [
  ["daily_minutes", "Study time per day"], ["skip", "Skip a topic"], ["days_left", "Only N days left"],
  ["missed_sessions", "Miss sessions"], ["order", "What first?"],
];
const CONCEPTS: [string, string][] = [
  ["sine_waves", "Sine waves"], ["freq_amp", "Frequency and amplitude"], ["signals", "Signals fundamentals"],
  ["sampling", "Sampling"], ["nyquist", "Nyquist sampling theorem"],
];

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" }) : "–");

function Compare({ a, b, labels }: { a?: PlanSummary; b?: PlanSummary; labels: [string, string] }) {
  if (!a || !b) return null;
  const col = (p: PlanSummary, label: string) => (
    <div>
      <span className="muted small">{label}</span>
      <b>{date(p.finish)}</b>
      <span className="small">{p.days_needed} day{p.days_needed === 1 ? "" : "s"} · {p.total_minutes} min</span>
      {p.slack_days !== null && <span className={`chip ${p.feasible ? "pt-covered" : "pt-missing"}`}>
        {p.feasible ? `${p.slack_days} days spare` : `${-p.slack_days!} days late`}</span>}
    </div>
  );
  return <div className="compare two">{col(a, labels[0])}{col(b, labels[1])}</div>;
}

export function WhatIfSimulator({ learner, onLearnerChange }: { learner: Learner; onLearnerChange: (l: Learner) => void }) {
  const [scenario, setScenario] = useState<Scenario>("daily_minutes");
  const [minutes, setMinutes] = useState(learner.daily_minutes === 45 ? 30 : 45);
  const [concept, setConcept] = useState("signals");
  const [days, setDays] = useState(10);
  const [missed, setMissed] = useState(2);
  const [result, setResult] = useState<SimResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const body: SimRequest = { scenario, minutes, concept, days, missed };
    let active=true;
    const t = setTimeout(() => {
      api.simulate(learner.id, body).then(r => { if(!active)return; setResult(r); setError(null); }).catch(e => {if(active)setError(e.message)});
    }, 250);                                               // wait for the slider to settle
    return () => {active=false;clearTimeout(t)};
  }, [learner.id, scenario, minutes, concept, days, missed]);

  async function saveMinutes() {
    try { onLearnerChange(await api.setDailyMinutes(learner.id, minutes)); } catch (e) { setError((e as Error).message); }
  }

  const r = result?.scenario === scenario ? result : null;
  return (
    <div className="screen">
      <div className="card info small">Compare a new study plan with your current schedule. The finish dates are estimates for the five GATE ECE concepts.</div>
      <div className="chips">{SCENARIOS.map(([id, label]) =>
        <button key={id} className={`chip choice ${scenario === id ? "on" : ""}`} onClick={() => setScenario(id)}>{label}</button>)}</div>

      <div className="card">
        {scenario === "daily_minutes" && <>
          <label className="field"><span>What if I study <b>{minutes} min</b> every day?</span>
            <input type="range" min={10} max={300} step={5} value={minutes} onChange={e => setMinutes(Number(e.target.value))} /></label>
          {minutes !== learner.daily_minutes &&
            <button className="btn small outline" onClick={saveMinutes}>Make {minutes} min/day my plan</button>}
        </>}
        {scenario === "skip" && <label className="field">What if I skip…
          <select value={concept} onChange={e => setConcept(e.target.value)}>
            {CONCEPTS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
          </select></label>}
        {scenario === "days_left" && <label className="field"><span>What if I have only <b>{days} days</b> before my exam?</span>
          <input type="range" min={1} max={60} value={days} onChange={e => setDays(Number(e.target.value))} /></label>}
        {scenario === "missed_sessions" && <label className="field"><span>What if I miss <b>{missed}</b> study session{missed === 1 ? "" : "s"}?</span>
          <input type="range" min={1} max={7} value={missed} onChange={e => setMissed(Number(e.target.value))} /></label>}
        {scenario === "order" && <span className="small">Which topic should I study first? Ranked by the knowledge graph and your estimates.</span>}
      </div>

      <ErrorBox error={error} />
      {r && <>
        <div className="card accent-card"><b>{r.headline}</b><span className="kind-tag estimate">prediction</span></div>

        {r.scenario === "daily_minutes" && <Compare a={r.baseline} b={r.outcome} labels={[`Now (${r.baseline?.daily_minutes} min/day)`, `At ${r.outcome?.daily_minutes} min/day`]} />}
        {r.scenario === "missed_sessions" && <>
          <Compare a={r.baseline} b={r.outcome} labels={["As planned", `Missing ${missed}`]} />
          {r.catch_up_minutes_per_day && <div className="card small"><span>To keep the original finish date: about <b>{r.catch_up_minutes_per_day} min/day</b>.</span></div>}
        </>}
        {r.scenario === "skip" && <>
          {r.affected!.length > 0 && <div className="card warn">
            <b>These can no longer unlock:</b>
            {r.affected!.map(a => <div key={a.id} className="small">🔒 {a.title}</div>)}
          </div>}
          <div className="card small">Saves about {r.minutes_saved} min · {r.coverage_after}</div>
        </>}
        {r.scenario === "days_left" && <>
          <div className="card small"><span>Remaining work: <b>{r.priority_plan!.length + r.left_out!.length} concepts</b>.
            Covering all of them in {days} days needs about <b>{r.minutes_per_day_needed} min/day</b>.</span></div>
          {r.priority_plan!.length > 0 && <div className="card"><b>Priority plan (fits)</b>
            {r.priority_plan!.map(p => <div key={p.id} className="small">✓ {p.title}</div>)}</div>}
          {r.left_out!.length > 0 && <div className="card warn"><b>Won't fit at your current daily time</b>
            {r.left_out!.map(p => <div key={p.id} className="small">– {p.title}</div>)}</div>}
        </>}
        {r.scenario === "order" && <div className="card">{r.ranked!.map(x => (
          <div key={x.id} className="rank-row">
            <span className={`rank ${x.ready ? "ready" : ""}`}>{x.rank}</span>
            <div><b>{x.title}</b><div className="small muted">{x.reason} · ~{x.minutes} min · P(known) {x.p_known !== null ? Math.round(x.p_known * 100) + "%" : "–"}</div></div>
          </div>))}</div>}

        {r.plan && r.plan.days.length > 0 && <>
          <div className="section-title">Simulated schedule</div>
          <div className="card">{r.plan.days.slice(0, 7).map(d => (
            <div key={d.date} className="plan-row"><span className="chip">{date(d.date)}</span>
              <div className="small">{d.items.map(i => `${i.title} (${i.minutes} min)`).join(" · ")}</div></div>
          ))}{(r.plan.days.length > 7 || r.plan.more_days > 0) && <div className="small muted">…and more days</div>}</div>
        </>}

        <details className="assumptions"><summary className="small">Assumptions behind this prediction</summary>
          <ul className="small">{r.assumptions.map(a => <li key={a}>{a}</li>)}</ul></details>
      </>}
    </div>
  );
}
