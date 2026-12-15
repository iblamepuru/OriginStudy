import { useState, type ReactNode } from "react";
import { speak } from "./speech";
import type { AgentAction, Route, Status } from "./api";

export const STATUS_LABEL: Record<Status, string> = {
  mastered: "Mastered", building: "Building", weak: "Weak", locked: "Locked", new: "Not tested",
};

export function StatusChip({ status }: { status: Status }) {
  return <span className={`chip status-${status}`}>{STATUS_LABEL[status]}</span>;
}

export function RouteChip({ route }: { route: Route }) {
  return (
    <span className={`chip backend backend-${route.backend}`} title={route.reason}>
      {route.backend.toUpperCase()} · {route.reason}{route.simulated ? " (simulated)" : ""}
    </span>
  );
}

export function MasteryBar({ value }: { value: number | null }) {
  const v = value ?? 0;
  const tone = v >= 80 ? "good" : v >= 50 ? "mid" : "low";
  return (
    <div className="bar" role="meter" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <div className={`bar-fill ${tone}`} style={{ width: `${v}%` }} />
    </div>
  );
}

const TOOL_LABEL: Record<string, string> = {
  analyze_assessment: "Analysed attempt", schedule_revision: "Scheduled revision", change_method: "Changed teaching method",
  origin_trace_plan: "Origin Trace plan", verify_improvement: "Verified improvement", update_mastery_score: "Updated mastery",
  suggest_next: "Suggested next concept", teacher_help: "Teacher help",
};

export function ActionCard({ a, onDecide }: { a: AgentAction; onDecide?: (accept: boolean) => void }) {
  const text = typeof a.detail?.text === "string" ? (a.detail.text as string) : null;
  return (
    <div className={`action ${a.status}`}>
      <div className="action-head">
        <b>{TOOL_LABEL[a.tool] ?? a.tool}</b>
        <span className={`chip st-${a.status}`}>{a.status.replace("_", " ")}</span>
      </div>
      <div className="muted">{a.reason}</div>
      {text && <div className="action-text">{text}</div>}
      {a.status === "pending_approval" && onDecide && (
        <div className="row">
          <button className="btn small" onClick={() => onDecide(true)}>Accept</button>
          <button className="btn small outline" onClick={() => onDecide(false)}>Not now</button>
        </div>
      )}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function ErrorBox({ error }: { error: string | null }) {
  return error ? <div className="error" role="alert">{error}</div> : null;
}

export function ListenButton({ text, lang }: { text: string; lang: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="listen">
      <button className="btn small outline" onClick={() => { const r = speak(text, lang); setMsg(r.ok ? null : r.message ?? null); }}>🔊 Listen</button>
      {msg && <span className="muted small"> {msg}</span>}
    </span>
  );
}

export function Loading() {
  return <div className="screen"><p className="muted">Loading…</p></div>;
}
