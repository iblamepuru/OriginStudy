import { useEffect, useState } from "react";
import { api, type AgentAction, type PlanItem } from "./api";
import { ActionCard, Empty, ErrorBox } from "./ui";

export function AgentScreen({ learnerId }: { learnerId: string }) {
  const [actions, setActions] = useState<AgentAction[]>([]);
  const [transitions, setTransitions] = useState<{ concept: string; state: string; mastery: number; reason: string; at: string }[]>([]);
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const [a, p] = await Promise.all([api.agent(learnerId), api.plan(learnerId)]);
      setActions(a.actions); setTransitions(a.transitions); setPlan(p.items);
    } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { load(); }, [learnerId]);

  async function decide(id: number, accept: boolean) {
    try { await api.decide(learnerId, id, accept); await load(); } catch (e) { setError((e as Error).message); }
  }
  const pending = actions.filter(a => a.status === "pending_approval");
  const rest = actions.filter(a => a.status !== "pending_approval");

  return (
    <div className="screen">
      <ErrorBox error={error} />
      <p className="muted small">The agent watches your attempts and acts within a supervisor: at most 5 actions per attempt, and big plan changes wait for your approval.</p>
      <div className="section-title">Needs your approval</div>
      {pending.length ? pending.map(a => <ActionCard key={a.id} a={a} onDecide={ok => decide(a.id, ok)} />) : <Empty>Nothing waiting.</Empty>}
      <div className="section-title">Study plan</div>
      {plan.length ? <div className="card">{plan.map(p => (
        <div key={p.id} className="plan-row"><span className="chip">{p.day}</span><div><b>{p.title}</b><div className="muted small">{p.kind} · {p.minutes} min · {p.note}</div></div></div>
      ))}</div> : <Empty>No plan items yet. Explain a concept to get started.</Empty>}
      <div className="section-title">Agent log</div>
      {rest.length ? rest.map(a => <ActionCard key={a.id} a={a} />) : <Empty>No actions yet.</Empty>}
      <div className="section-title">Concept state changes</div>
      {transitions.length ? <div className="card">{transitions.map((t, i) => (
        <div key={i} className="plan-row"><span className={`chip status-${t.state}`}>{t.state}</span><div><b>{t.concept}</b> · {t.mastery}<div className="muted small">{t.reason}</div></div></div>
      ))}</div> : <Empty>No changes yet.</Empty>}
    </div>
  );
}

