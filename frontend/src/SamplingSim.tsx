import { useEffect, useRef, useState } from "react";

/** Sampling and aliasing simulation. Redraws only when a slider moves, so it costs nothing while idle. */
export function SamplingSim({ onUse }: { onUse?: () => void }) {
  const used = useRef(false);
  const touch = () => { if (!used.current) { used.current = true; onUse?.(); } };
  const canvas = useRef<HTMLCanvasElement>(null);
  const [f, setF] = useState(3);
  const [fs, setFs] = useState(4);
  const k = Math.round(f / fs);
  const alias = f - k * fs;                      // signed apparent frequency
  const aliased = fs < 2 * f;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const dpr = window.devicePixelRatio || 1;
    const w = el.clientWidth, h = el.clientHeight;
    el.width = w * dpr; el.height = h * dpr;
    const g = el.getContext("2d");
    if (!g) return;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);
    const mid = h / 2, amp = h * 0.38, T = 1;    // show one second
    const x = (t: number) => (t / T) * w;
    const y = (v: number) => mid - v * amp;
    g.strokeStyle = "#e0e0e0"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke();
    const curve = (freq: number, color: string, dash: number[]) => {
      g.strokeStyle = color; g.lineWidth = 2; g.setLineDash(dash); g.beginPath();
      for (let i = 0; i <= w; i++) {
        const t = (i / w) * T, v = Math.sin(2 * Math.PI * freq * t);
        i ? g.lineTo(x(t), y(v)) : g.moveTo(x(t), y(v));
      }
      g.stroke(); g.setLineDash([]);
    };
    curve(f, "#3f51b5", []);
    if (aliased) curve(alias, "#c62828", [6, 5]);
    g.fillStyle = "#212121";
    for (let n = 0; n / fs <= T + 1e-9; n++) {
      const t = n / fs;
      g.beginPath(); g.arc(x(t), y(Math.sin(2 * Math.PI * f * t)), 4, 0, 2 * Math.PI); g.fill();
    }
  }, [f, fs, alias, aliased]);

  return (
    <div className="card sim">
      <div className="card-title">Try it: sampling and aliasing</div>
      <canvas ref={canvas} className="sim-canvas" aria-label="Signal, samples and the wave they appear to show" />
      <div className="legend">
        <span><i style={{ background: "#3f51b5" }} />Signal {f} Hz</span>
        <span><i style={{ background: "#212121" }} />Samples</span>
        {aliased && <span><i style={{ background: "#c62828" }} />Looks like {Math.abs(alias).toFixed(1)} Hz</span>}
      </div>
      <label className="slider">Signal frequency f: <b>{f} Hz</b>
        <input type="range" min={1} max={8} step={1} value={f} onChange={e => { setF(Number(e.target.value)); touch(); }} />
      </label>
      <label className="slider">Sampling rate fs: <b>{fs} Hz</b>
        <input type="range" min={1} max={20} step={0.5} value={fs} onChange={e => { setFs(Number(e.target.value)); touch(); }} />
      </label>
      <p className={aliased ? "verdict bad" : "verdict good"}>
        {aliased
          ? `fs = ${fs} Hz is below 2f = ${2 * f} Hz, so the samples alias to ${Math.abs(alias).toFixed(1)} Hz.`
          : fs===2*f ? "At exactly twice the frequency, every sample of this zero-phase sine lands on zero. Increase the sample rate." : `fs = ${fs} Hz is above 2f = ${2 * f} Hz, so the signal can be reconstructed.`}
      </p>
    </div>
  );
}
