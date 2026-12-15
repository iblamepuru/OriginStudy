import { apiFetch, isAndroidApp } from "./platform";
import { useEffect, useRef, useState } from "react";

type Battery = EventTarget & { level: number; charging: boolean };
type Phone = Navigator & { getBattery?: () => Promise<Battery>; deviceMemory?: number };

export function BrowserReadings({ apply }: { apply: (battery: number, charging: boolean) => void }) {
  const phone = navigator as Phone;
  const [power, setPower] = useState<{ battery: number; charging: boolean }>();
  const [online, setOnline] = useState(phone.onLine);
  const [model, setModel] = useState<string>("Checking");
  useEffect(() => {
    let active = true;
    let battery: Battery | undefined;
    const changed = () => {
      if (battery) setPower({ battery: Math.round(battery.level * 100), charging: battery.charging });
    };
    const network = () => setOnline(navigator.onLine);
    phone
      .getBattery?.()
      .then((b) => {
        if (!active) return;
        battery = b;
        changed();
        b.addEventListener("levelchange", changed);
        b.addEventListener("chargingchange", changed);
      })
      .catch(() => {});
    window.addEventListener("online", network);
    window.addEventListener("offline", network);
    apiFetch("/health")
      .then((r) => r.json())
      .then((h) => setModel(h.cloud_model ? "Model endpoint configured" : "Pack retrieval and rules"))
      .catch(() => setModel("Server unavailable"));
    return () => {
      active = false;
      battery?.removeEventListener("levelchange", changed);
      battery?.removeEventListener("chargingchange", changed);
      window.removeEventListener("online", network);
      window.removeEventListener("offline", network);
    };
  }, []);
  return (
    <div className="card small">
      <h2>{isAndroidApp?"Device readings":"Browser readings"}</h2>
      <div className="row between">
        <span>Battery</span>
        <b>{power ? power.battery + "% · " + (power.charging ? "charging" : "discharging") : "Unavailable"}</b>
      </div>
      <div className="row between">
        <span>Connection</span>
        <b>{online ? "Online" : "Offline"}</b>
      </div>
      <div className="row between">
        <span>Reported CPU threads</span>
        <b>{phone.hardwareConcurrency || "Unavailable"}</b>
      </div>
      <div className="row between">
        <span>Memory estimate</span>
        <b>{phone.deviceMemory ? phone.deviceMemory + " GB" : "Unavailable"}</b>
      </div>
      <div className="row between">
        <span>Tutor</span>
        <b>{model}</b>
      </div>
      <span className="muted">
        Browsers may round or mask these readings. The simulator below uses separate inputs.
      </span>
      {power && (
        <button className="btn outline" onClick={() => apply(power.battery, power.charging)}>
          Copy battery into simulator
        </button>
      )}
    </div>
  );
}

// A movement is evidence of motion only. Never infer inattention or access app names.
export function MotionPause({ running, interrupt }: { running: boolean; interrupt: () => void }) {
  const [enabled, setEnabled] = useState(false),
    [message, setMessage] = useState("");
  const callback = useRef(interrupt);
  callback.current = interrupt;
  async function toggle() {
    if (enabled) {
      setEnabled(false);
      setMessage("");
      return;
    }
    try {
      const permission = (
        DeviceMotionEvent as typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> }
      ).requestPermission;
      if (permission && (await permission.call(DeviceMotionEvent)) !== "granted") throw new Error();
      setEnabled(true);
      setMessage("Set the phone down and start the timer. Strong movement pauses it.");
    } catch {
      setMessage("Motion access is unavailable.");
    }
  }
  useEffect(() => {
    if (!enabled || !running) return;
    const start = performance.now();
    let last = 0;
    const unsupported = setTimeout(
      () => setMessage("No motion readings."),
      4000,
    );
    const detect = (e: DeviceMotionEvent) => {
      const a = e.acceleration;
      if (!a || a.x === null || a.y === null || a.z === null) return;
      clearTimeout(unsupported);
      const now = performance.now();
      if (now - start < 2000 || Math.hypot(a.x, a.y, a.z) < 3.5) return;
      if (now - last < 400) {
        setMessage("Paused after phone movement. Resume when ready.");
        callback.current();
        window.removeEventListener("devicemotion", detect);
      }
      last = now;
    };
    window.addEventListener("devicemotion", detect);
    return () => {
      clearTimeout(unsupported);
      window.removeEventListener("devicemotion", detect);
    };
  }, [enabled, running]);
  if (typeof DeviceMotionEvent === "undefined") return null;
  return (
    <>
      <button className="bare text-link" role="switch" aria-checked={enabled} onClick={toggle}>
        Pause on motion · {enabled ? "On" : "Off"}
      </button>
      {message && <small role="status">{message}</small>}
    </>
  );
}
