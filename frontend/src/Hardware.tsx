import { BrowserReadings } from "./Phone";
import { useEffect, useState } from "react";
import { api, type DeviceState, type Hardware } from "./api";
import { ErrorBox, Loading } from "./ui";

const COLORS: Record<string, string> = { npu: "#4527a0", gpu: "#1565c0", cpu: "#546e7a", cloud: "#00897b", queued: "#f9a825", cached: "#8d6e00" };

/** Latency history by backend: one line per backend over its last 20 calls. */
function LatencyChart({ history }: { history: Hardware["history"] }) {
  const w = 300, h = 90;
  const max = Math.max(1, ...history.flatMap(s => s.latencies));
  return (
    <svg viewBox={`0 0 ${w} ${h + 14}`} className="latency-chart" role="img" aria-label="Latency by backend">
      <line x1={0} y1={h} x2={w} y2={h} stroke="#ddd" />
      {history.map(s => {
        const pts = s.latencies.map((v, i) => `${(i / Math.max(1, s.latencies.length - 1)) * w},${h - (v / max) * (h - 6)}`).join(" ");
        return <polyline key={s.backend} points={pts} fill="none" stroke={COLORS[s.backend] ?? "#999"} strokeWidth={1.6} />;
      })}
      <text x={0} y={h + 12} fontSize={9} fill="#777">max {max} ms</text>
    </svg>
  );
}

function Toggle({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <button className="toggle-row" role="switch" aria-checked={on} onClick={() => set(!on)}>
      <span>{label}</span><span className={`switch ${on ? "on" : ""}`}><span /></span>
    </button>
  );
}

export function DeviceScreen({ learnerId }: { learnerId: string }) {
  const [d, setD] = useState<DeviceState | null>(null);
  const [hw, setHw] = useState<Hardware | null>(null);
  const [synced, setSynced] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadHw = () => api.hardware(learnerId).then(setHw).catch(e => setError(e.message));
  useEffect(() => { api.device(learnerId).then(setD).catch(e => setError(e.message)); loadHw(); }, [learnerId]);

  async function update(patch: Partial<DeviceState>) {
    if (!d) return;
    const { routing: _r, npu: _n, synced: _s, ...rest } = { ...d, ...patch };
    setD({ ...d, ...patch });
    try {
      const next = await api.setDevice(learnerId, rest);
      setD(next);
      if (next.synced?.length) setSynced(`Back online: ${next.synced.length} queued task(s) ran (${next.synced.map(s => s.task.replace(/_/g, " ")).join(", ")}).`);
      loadHw();
    } catch (e) { setError((e as Error).message); }
  }

  if (!d || !hw) return error ? <div className="screen"><ErrorBox error={error} /></div> : <Loading />;
  const v = hw.validator;
  return (
    <div className="screen">
      <BrowserReadings apply={(battery,charging)=>update({battery,charging})}/>
      <div className="section-title">EdgeSense simulator</div>
      <div className="card info small">Phone temperature, accelerator choices and routes below are simulated. Latency measures work on the twin server.</div>
      <ErrorBox error={error} />
      {synced && <div className="card good small"><span>{synced}</span></div>}

      <div className="tiles">
        <div className="tile"><span className="tile-label">Current backend</span><b style={{ color: COLORS[hw.current_backend ?? ""] }}>{hw.current_backend?.toUpperCase() ?? "–"}</b><span className="tile-sub">{hw.active_model ?? "no calls yet"}</span></div>
        <div className="tile"><span className="tile-label">Calls</span><b>{hw.counts.local} / {hw.counts.cloud}</b><span className="tile-sub">local / cloud · {hw.counts.queued} queued</span></div>
        <div className="tile"><span className="tile-label">Latency</span><b>{hw.latency_ms.last ?? "–"} ms</b><span className="tile-sub">avg {hw.latency_ms.average ?? "–"} ms (twin server)</span></div>
        <div className="tile"><span className="tile-label">Validator</span><b>{v.pass_rate != null ? `${v.pass_rate}%` : "–"}</b><span className="tile-sub">pass rate · {v.total} checks</span></div>
      </div>
      <div className="card small">
        <div className="row between"><span>NPU</span><span className={`chip ${hw.npu.verified ? "pt-covered" : "pt-partial"}`}>{hw.npu.verified ? "verified" : "not verified"}</span></div>
        <span className="muted">{hw.npu.reason}</span>
        <div className="row between"><span>Model manager</span><span className="chip">{hw.model_manager.state}</span></div>
        <span className="muted">{hw.model_manager.model} · {hw.model_manager.rule}{hw.model_manager.idle_seconds != null ? ` · idle ${hw.model_manager.idle_seconds} s` : ""}</span>
        <div className="row between"><span>Tokens per second</span><span className="muted">{hw.tokens_per_second}</span></div>
        <div className="row between"><span>App memory</span><span className="muted">{hw.app_memory_mb}</span></div>
      </div>
      <div className="section-title">Latency by backend</div>
      <div className="card"><LatencyChart history={hw.history} />
        <div className="legend">{hw.history.map(s => <span key={s.backend}><span className="swatch" style={{ background: COLORS[s.backend] }} /> {s.backend}</span>)}</div>
        <span className="muted small">{hw.latency_ms.note}</span></div>

      <div className="section-title">Phone state (simulated)</div>
      <div className="card">
        <label className="field">Battery {d.battery}%<input type="range" min={5} max={100} value={d.battery} onChange={e => update({ battery: Number(e.target.value) })} /></label>
        <label className="field">Free memory {d.free_mem_mb} MB<input type="range" min={500} max={8000} step={100} value={d.free_mem_mb} onChange={e => update({ free_mem_mb: Number(e.target.value) })} /></label>
        <div className="field">Thermal status
          <div className="segmented">{(["none", "light", "moderate", "severe"] as const).map(t =>
            <button key={t} className={d.thermal === t ? "on" : ""} onClick={() => update({ thermal: t })}>{t}</button>)}</div></div>
        <Toggle label="Charging" on={d.charging} set={v2 => update({ charging: v2 })} />
        <Toggle label="Online (off = airplane mode)" on={d.online} set={v2 => update({ online: v2 })} />
        <Toggle label="NPU verified on this phone" on={d.npu_verified} set={v2 => update({ npu_verified: v2 })} />
      </div>

      <div className="section-title">EdgeSense routing, right now</div>
      <div className="card">{d.routing.map(r => (
        <div key={r.task} className="route-row"><span>{r.label}</span>
          <span className={`chip backend backend-${r.backend}`} title={r.reason}>{r.backend.toUpperCase()}{hw.output_caps[r.task] ? ` · ≤${hw.output_caps[r.task]} tok` : ""}</span>
          <small className="muted">{r.reason}</small></div>))}</div>

      <div className="section-title">Offline queue</div>
      {hw.sync_queue.length ? <div className="card">{hw.sync_queue.map(q => (
        <div key={q.id} className="row between small"><span>{q.task.replace(/_/g, " ")}</span><span className={`chip ${q.status === "done" ? "pt-covered" : "pt-partial"}`}>{q.status}</span></div>))}</div>
        : <p className="muted small">Nothing queued. Cloud-only tasks wait here while offline and run when you're back online.</p>}
    </div>
  );
}
