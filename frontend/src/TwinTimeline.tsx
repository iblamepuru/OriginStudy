import { useEffect, useState } from "react";
import { api, type TwinTimelineData } from "./api";
import { Empty, ErrorBox } from "./ui";

const when = (iso: string) => new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const FIELD: Record<string, string> = { mastery: "mastery", status: "status", p_known: "P(known)" };
const fmt = (field: string, v: unknown) => (field === "p_known" && typeof v === "number" ? `${Math.round(v * 100)}%` : String(v ?? "–"));

export function TwinTimeline({ learnerId }: { learnerId: string }) {
  const [data, setData] = useState<TwinTimelineData | null>(null);
  const [tab, setTab] = useState<"predictions" | "versions" | "events">("predictions");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.twinTimeline(learnerId).then(setData).catch(e => setError(e.message)); }, [learnerId]);

  if (!data) return <div className="screen"><ErrorBox error={error} /></div>;
  return (
    <div className="screen">
      <p className="muted small">Every change to your twin comes from a recorded learning event, so each number can be traced back.</p>
      <div className="segmented">
        {(["predictions", "versions", "events"] as const).map(t =>
          <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t}</button>)}
      </div>

      {tab === "predictions" && (data.predictions.length ? data.predictions.map(p => (
        <div key={p.id} className="card">
          <div className="row between"><b>{p.title}</b><span className="chip">{p.strategy_label}</span></div>
          <div className="compare">
            <div><span className="muted small">Before</span><b>{p.baseline}</b></div>
            <div><span className="muted small">Predicted</span><b>{p.predicted}</b><span className="kind-tag estimate">estimate</span></div>
            <div><span className="muted small">Observed</span><b>{p.observed ?? "…"}</b><span className="kind-tag observed">observed</span></div>
          </div>
          <div className="small muted">
            {p.observed === null ? "Waiting for your next assessment on this concept."
              : `Prediction was ${p.error === 0 ? "exact" : `${Math.abs(p.error!)} points ${p.error! > 0 ? "too low" : "too high"}`}. The twin uses the observed result from now on.`}
          </div>
          <div className="small muted">{p.basis} · {when(p.at)}</div>
        </div>
      )) : <Empty>No predictions yet. Choose a strategy on the Twin tab and it appears here, then gets checked against your next result.</Empty>)}

      {tab === "versions" && (data.versions.length ? data.versions.map(v => (
        <div key={v.version} className="card">
          <div className="row between"><b>Version {v.version}</b><span className="muted small">{when(v.at)}</span></div>
          <div className="small">{v.reason}</div>
          {v.changes.map((ch, i) => ch.field === "created"
            ? <div key={i} className="small muted">{ch.count ? `Twin created with ${ch.count} concepts` : `${ch.title} added`}</div>
            : <div key={i} className="small">{ch.title}: {FIELD[ch.field] ?? ch.field} {fmt(ch.field, ch.from)} → <b>{fmt(ch.field, ch.to)}</b></div>)}
        </div>
      )) : <Empty>No versions yet.</Empty>)}

      {tab === "events" && (data.events.length ? <div className="card">{data.events.map(e => (
        <div key={e.id} className="event-row">
          <span className={`ev-dot ev-${e.kind}`} aria-hidden />
          <div><div className="small">{e.text}{e.source === "demo" && <span className="chip demo-chip">illustrative</span>}</div>
            <div className="small muted">{when(e.at)}</div></div>
        </div>
      ))}</div> : <Empty>No learning events yet.</Empty>)}
    </div>
  );
}
