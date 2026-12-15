import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlarmClock,
  ArrowUpRight,
  BookOpen,
  BriefcaseBusiness,
  Check,
  CircleCheck,
  Download,
  Pause,
  Play,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Timer,
  X,
} from "lucide-react";
import "./focus.css";

type Role = "student" | "interview";
type App = { id: string; name: string };
type Rule = "off" | "block" | "allow";
type Session = {
  owner?: string;
  role: Role;
  mode: "timer" | "watch";
  minutes: number;
  rule: Rule;
  block: string[];
  allow: string[];
  id: string;
  started: number;
  elapsed: number;
  interruptions: number;
  autoPause: boolean;
  receipt?: string;
};
export type Native = {
  read(): string;
  store(json: string): boolean;
  startSession?(json: string): boolean;
  stopSession?(): void;
  openAccessibilitySettings?(): void;
  now(): number;
  apps(): string;
  connected(): boolean;
  settings(): void;
  hits(): number;
  copy(text: string): void;
};
type Props = {
  role: Role;
  owner?: string;
  native?: Native;
  storageKey?: string;
  save?: (id: string, seconds: number, interruptions: number) => Promise<{ minutes: number }>;
  home?: () => void;
  motion?: (running: boolean, interrupt: () => void) => ReactNode;
};
const presets = [25, 60, 120, 180];
const blank = { id: "", started: 0, elapsed: 0, interruptions: 0 };
const format = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
};
function fresh(role: Role): Session {
  return { ...blank, role, mode: "timer", minutes: 120, rule: "off", block: [], allow: [], autoPause: true };
}
function read(role: Role, native?: Native, key?: string): Session {
  try {
    const raw = native ? native.read() : key && localStorage.getItem(key);
    const data = raw ? JSON.parse(raw) : {};
    if (data.minutes && (!Number.isInteger(data.minutes) || data.minutes > 720 || data.minutes < 1))
      return fresh(role);
    return { ...fresh(role), ...data, role: native ? data.role || role : role };
  } catch {
    return fresh(role);
  }
}
function elapsed(s: Session, now: number) {
  return Math.min(
    (s.mode === "timer" ? s.minutes : 720) * 60000,
    s.elapsed + (s.started ? Math.max(0, now - s.started) : 0),
  );
}
function uid() {
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
}
export function FocusPanel({ role, owner, native, storageKey, save, home, motion }: Props) {
  const clock = () => (native ? native.now() : Date.now());
  const [s, set] = useState(() => {
    const data = read(role, native, storageKey);
    return owner && !data.id && data.owner !== owner ? { ...fresh(role), owner } : data;
  });
  const ref = useRef(s);
  const [now, tick] = useState(clock),
    [ready, connect] = useState(() => native?.connected() || false);
  const [custom, edit] = useState(!presets.includes(s.minutes)),
    [input, type] = useState(String(s.minutes));
  const [apps, setApps] = useState<App[]>(() => (native ? JSON.parse(native.apps()) : []));
  const [search, find] = useState(""),
    [picker, pick] = useState(false),
    [disclose, show] = useState(false);
  const [saving, busy] = useState(false),
    [result, done] = useState<number>(),
    [error, fail] = useState("");
  const [hits, count] = useState(() => native?.hits() || 0),
    [code, paste] = useState(""),
    [copied, copy] = useState(false);
  useEffect(() => {
    if (native) window.scrollTo(0, 0);
  }, [native, picker, result]);
  const active = !!s.id,
    watch = s.mode === "watch",
    duration = (watch ? 720 : s.minutes) * 60000;
  const time = elapsed(s, now),
    finished = time >= duration,
    running = !!s.started && !finished;
  const invalid = !watch && custom && (!Number.isInteger(+input) || +input < 1 || +input > 720);
  const selection = s.rule === "allow" ? s.allow : s.block;
  const blocked =
    s.rule === "off" || (s.rule === "allow" && !apps.some((a) => selection.includes(a.id)))
      ? []
      : apps.filter((a) => selection.includes(a.id) === (s.rule === "block"));
  const useRules = !!native && s.rule !== "off";
  const configured = !!blocked.length;
  const enabled = useRules && configured && ready;
  useEffect(() => {
    if (!owner || !picker) return;
    const close = (event: Event) => {
      pick(false);
      event.preventDefault();
    };
    window.addEventListener("origin:back", close, true);
    return () => window.removeEventListener("origin:back", close, true);
  }, [picker, owner]);
  function update(patch: Partial<Session>) {
    const next = { ...ref.current, ...patch, ...(owner ? { owner, role } : {}) };
    try {
      const raw = JSON.stringify(next);
      if (native) {
        if (!(next.started && native.startSession ? native.startSession(raw) : native.store(raw)))
          throw Error("Could not update focus controls.");
      } else if (storageKey) localStorage.setItem(storageKey, raw);
    } catch {
      fail(
        native
          ? "Could not save changes. You can turn off OriginStudy Focus in Android Accessibility."
          : "Storage unavailable. Allow site storage to keep your session.",
      );
      return false;
    }
    ref.current = next;
    set(next);
    tick(clock());
    return true;
  }
  function pause(interrupt = false) {
    const old = ref.current;
    if (!old.started) return true;
    const total = elapsed(old, clock());
    return update({
      elapsed: total,
      started: 0,
      interruptions: Math.min(
        10000,
        old.interruptions + Number(interrupt && total < (old.mode === "watch" ? 720 : old.minutes) * 60000),
      ),
    });
  }
  function start() {
    fail("");
    if (running) {
      pause();
      return;
    }
    if (finished || invalid || (useRules && (!native?.connected() || !configured))) return;
    if (update({ id: s.id || uid(), started: clock() })) {
      count(native?.hits() || 0);
    }
  }
  useEffect(() => {
    const refresh = () => {
      if (document.hidden) return;
      if (ref.current.started) tick(clock());
      if (native) {
        connect(native.connected());
        count(native.hits());
      }
    };
    const visibility = () => {
      if (document.hidden && !native && ref.current.autoPause) pause(true);
      if (!document.hidden && native && !ref.current.id) setApps(JSON.parse(native.apps()));
      refresh();
    };
    const sync = (e: StorageEvent) => {
      if (!storageKey || e.key !== storageKey) return;
      const next = read(role, native, storageKey);
      ref.current = next;
      set(next);
      edit(!presets.includes(next.minutes));
      type(String(next.minutes));
      tick(clock());
    };
    const interval = setInterval(refresh, native ? 500 : 350);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("storage", sync);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("storage", sync);
    };
  }, [native, storageKey, role]);
  async function complete(importCode = false) {
    fail("");
    let id = s.id,
      seconds = 0,
      interruptions = s.interruptions;
    if (importCode) {
      const parts = /^OS1-(student|interview)-([a-z0-9]+-[a-z0-9]+)-(\d+)-(\d+)$/.exec(code.trim());
      if (!parts || parts[1] !== role || +parts[3] < 1 || +parts[3] > 43200 || +parts[4] > 10000) {
        fail("Paste a valid Android session code for this profile type.");
        return;
      }
      id = parts[2];
      seconds = +parts[3];
      interruptions = +parts[4];
    } else {
      if (!pause()) return;
      seconds = Math.floor(ref.current.elapsed / 1000);
      if (seconds < 1) {
        update(blank);
        return;
      }
    }
    busy(true);
    try {
      if (native && owner) interruptions = Math.min(10000, native.hits());
      const saved = save ? await save(id, seconds, interruptions) : { minutes: Math.floor(seconds / 60) };
      const receipt =
        native && !owner
          ? "OS1-" + s.role + "-" + id + "-" + seconds + "-" + Math.min(10000, native.hits())
          : undefined;
      if (native && owner) native.stopSession?.();
      if (update({ ...blank, receipt })) {
        done(saved.minutes);
        copy(false);
        paste("");
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      busy(false);
    }
  }
  const roleTitle = s.role === "student" ? "Study" : "Interview";
  const intent =
    "intent://focus?role=" +
    s.role +
    "&minutes=" +
    s.minutes +
    "&mode=" +
    s.mode +
    "#Intent;scheme=originstudy;package=in.originstudy.focus;end";
  const receipt =
    s.receipt && native ? (
      <button
        className="fo-soft"
        onClick={() => {
          native.copy(s.receipt!);
          copy(true);
        }}
      >
        {copied ? "Code copied" : "Copy last session code"}
      </button>
    ) : null;
  if (owner && active && s.owner !== owner)
    return (
      <section className="card">
        <h2>Another profile has a focus session</h2>
        <p>Switch back to that profile to finish and save it, or end the session here to release all apps.</p>
        <button
          className="btn"
          onClick={() => {
            native?.stopSession?.();
            location.reload();
          }}
        >
          End without saving
        </button>
      </section>
    );
  if (result !== undefined)
    return (
      <div className="fo fo-solo">
        <section className="fo-box fo-center">
          <CircleCheck size={48} color="#148765" />
          <h2>Session saved</h2>
          <p role="status">
            {result} full minutes {native && !owner ? "saved on this phone." : "recorded in your activity."}
          </p>
          {native && !owner && (
            <p>
              To add this session to OriginStudy, paste its code in Focus mode on the web. Only the role,
              session ID, duration and block count are shared.
            </p>
          )}
          {receipt}
          <button className="fo-primary" onClick={() => done(undefined)}>
            New session
          </button>
          {home && (
            <button className="fo-soft" onClick={home}>
              Back to overview
            </button>
          )}
        </section>
      </div>
    );
  if (picker && native)
    return (
      <div className="fo fo-solo">
        <section className="fo-box">
          <div className="fo-row">
            <h2>{s.rule === "block" ? "Block distractions" : "Keep available"}</h2>
            <button aria-label="Close app list" onClick={() => pick(false)}>
              <X size={18} />
            </button>
          </div>
          <p>
            {s.rule === "block"
              ? "Only selected apps will send you home."
              : "All other apps in this list will send you home."}{" "}
            Essential apps stay available.
          </p>
          <label className="fo-search">
            <Search size={19} />
            <input
              type="search"
              placeholder="Search apps"
              aria-label="Search apps"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
          </label>
          <div className="fo-scroll">
            {apps
              .filter((a) => (a.name + " " + a.id).toLowerCase().includes(search.trim().toLowerCase()))
              .map((a) => (
                <label className="fo-app" key={a.id}>
                  <input
                    type="checkbox"
                    checked={selection.includes(a.id)}
                    onChange={(e) =>
                      update({
                        [s.rule]: e.target.checked
                          ? [...selection, a.id]
                          : selection.filter((x) => x !== a.id),
                      })
                    }
                  />
                  <span>
                    {a.name}
                    <small>{a.id}</small>
                  </span>
                </label>
              ))}
            {!apps.length && <p>No selectable apps found on this device.</p>}
          </div>
          <button className="fo-primary" onClick={() => pick(false)}>
            Done · {blocked.length} blocked
          </button>
        </section>
      </div>
    );
  return (
    <div className={"fo" + (native ? " fo-solo" : "")}>
      <section className="fo-box fo-timer">
        <div className="fo-row">
          <span className="fo-title">
            {s.role === "student" ? <BookOpen size={18} /> : <BriefcaseBusiness size={18} />} {roleTitle}{" "}
            focus
          </span>
          {native && !owner && !active ? (
            <button
              className="fo-link"
              onClick={() => update({ role: s.role === "student" ? "interview" : "student" })}
            >
              Switch to {s.role === "student" ? "interview" : "student"}
            </button>
          ) : native || active ? (
            <small>{native ? "On device" : "Web timer"}</small>
          ) : (
            <button
              className="fo-link"
              onClick={() => document.getElementById("fo-android")?.scrollIntoView({ block: "center" })}
            >
              <Smartphone size={15} />
              Block apps
            </button>
          )}
        </div>
        {!active && (
          <div className="fo-seg">
            {(["timer", "watch"] as const).map((m) => (
              <button key={m} aria-pressed={s.mode === m} onClick={() => update({ mode: m })}>
                {m === "timer" ? <AlarmClock size={17} /> : <Timer size={17} />}
                {m === "timer" ? "Countdown" : "Stopwatch"}
              </button>
            ))}
          </div>
        )}
        <div className="fo-clock">
          <svg viewBox="0 0 240 240" aria-hidden="true">
            <circle cx="120" cy="120" r="112" fill="none" stroke="#ebe8fa" strokeWidth="8" />
            <circle
              cx="120"
              cy="120"
              r="112"
              fill="none"
              stroke={finished ? "#159771" : "#6244e7"}
              strokeWidth="8"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray={
                (finished ? 100 : watch ? (time % 60000) / 600 : 100 - (time / duration) * 100) + " 100"
              }
              transform="rotate(-90 120 120)"
            />
            <circle
              cx="120"
              cy="120"
              r="99"
              fill="none"
              stroke="#c5bfdf"
              strokeWidth="4"
              pathLength="180"
              strokeDasharray=".4 2.6"
            />
          </svg>
          <span>
            {finished ? "Complete" : active && !running ? "Paused" : watch ? "Elapsed" : "Time left"}
          </span>
          <strong role="timer">{format(watch ? time : Math.max(0, duration - time))}</strong>
          <small>
            {active
              ? native
                ? hits + " redirects"
                : s.interruptions + " interruptions"
              : watch
                ? "12 hour limit"
                : s.minutes + " minutes"}
          </small>
        </div>
        {!active && !watch && (
          <>
            <div className="fo-presets">
              {presets.map((m) => (
                <button
                  key={m}
                  aria-pressed={!custom && s.minutes === m}
                  onClick={() => {
                    edit(false);
                    type(String(m));
                    update({ minutes: m });
                  }}
                >
                  {m === 25 ? "25m" : m / 60 + "h"}
                </button>
              ))}
              <button aria-pressed={custom} onClick={() => edit(true)}>
                Custom
              </button>
            </div>
            {custom && (
              <label className="fo-row">
                Minutes (1–720)
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={input}
                  onChange={(e) => {
                    const v = e.target.value;
                    type(v);
                    if (Number.isInteger(+v) && +v >= 1 && +v <= 720) update({ minutes: +v });
                  }}
                />
              </label>
            )}
          </>
        )}
        {active && !watch && !finished && s.minutes < 720 && (
          <button
            className="fo-link"
            onClick={() => {
              const minutes = Math.min(720, s.minutes + 15);
              edit(true);
              type(String(minutes));
              update({ minutes });
            }}
          >
            <Plus size={16} />
            Add {Math.min(720 - s.minutes, 15)} min
          </button>
        )}
        {native && (
          <div className={"fo-status" + (enabled && !finished && (!active || running) ? " on" : "")}>
            {enabled && !finished && (!active || running) ? (
              <ShieldCheck size={17} />
            ) : (
              <ShieldOff size={17} />
            )}
            {finished
              ? "Session complete · apps released"
              : active && !running
                ? "Paused · apps available"
                : enabled
                  ? blocked.length + (running ? " apps blocked" : " apps selected for blocking")
                  : useRules
                    ? ready
                      ? "Choose apps below"
                      : running
                        ? "Disconnected · apps available"
                        : "Connect Accessibility below"
                    : "Timer only · blocking off"}
          </div>
        )}
        {!finished && (
          <button
            className="fo-primary"
            disabled={saving || (!running && (invalid || (useRules && !enabled)))}
            onClick={start}
          >
            {running ? <Pause size={18} /> : <Play size={18} />}
            {running ? "Pause" : active ? "Resume" : watch ? "Start stopwatch" : "Start timer"}
          </button>
        )}
        {active && (
          <button
            className={finished ? "fo-primary" : "fo-soft"}
            disabled={saving}
            onClick={() => complete()}
          >
            {saving ? "Saving…" : time < 1000 ? "End session" : "Finish & save"}
          </button>
        )}
        {error && (
          <p className="fo-error" role="alert">
            {error}
          </p>
        )}
      </section>
      {native ? (
        <section className="fo-box">
          <h2>
            <ShieldCheck size={21} /> App blocking
          </h2>
          {!active ? (
            <>
              <div className="fo-seg">
                {(["off", "block", "allow"] as const).map((r) => (
                  <button key={r} aria-pressed={s.rule === r} onClick={() => update({ rule: r })}>
                    {{ off: "Off", block: "Block list", allow: "Study only" }[r]}
                  </button>
                ))}
              </div>
              <p>
                {
                  {
                    off: "Use the timer freely, or pick a list to limit apps during focus.",
                    block: "Select distractions to block. Other apps stay available.",
                    allow: "Choose apps to keep. All other apps in the list will be blocked.",
                  }[s.rule]
                }
              </p>
              {useRules && (
                <>
                  <button
                    className="fo-soft"
                    onClick={() => {
                      find("");
                      pick(true);
                    }}
                  >
                    {s.rule === "block" ? "Choose distractions" : "Choose study apps"} ·{" "}
                    {apps.filter((a) => selection.includes(a.id)).length}
                  </button>
                  {s.rule === "allow" && !!selection.length && !blocked.length && (
                    <small>Keep at least one listed app and leave one to block, or select Off.</small>
                  )}
                  {selection.length > 0 && (
                    <p>
                      {apps
                        .filter((a) => selection.includes(a.id))
                        .map((a) => a.name)
                        .join(", ")}
                    </p>
                  )}
                </>
              )}
            </>
          ) : (
            <p>
              {useRules
                ? "Pause or finish to release apps. Finish to change your list."
                : "Timer only. Choose a list before your next session to block apps."}
            </p>
          )}
          {useRules && (
            <>
              <small>
                Calls, Home, Settings and essential services stay available. Only listed apps are covered.
              </small>
              <button className="fo-soft" onClick={() => show(!disclose)}>
                {ready ? <Check size={17} /> : <ShieldCheck size={17} />}
                {ready ? "Accessibility connected" : "Set up Accessibility"}
              </button>
              {disclose && (
                <>
                  <p>
                    During focus, OriginStudy Focus uses Android Accessibility to detect when a blocked app
                    opens and return you to Home. It checks app IDs, never reads screen contents and keeps app
                    choices on this phone.{" "}
                    {owner && "Saving shares the duration and redirect count with your server."} You can
                    disable it in Android Settings at any time.
                  </p>
                  <p>
                    In Accessibility, choose OriginStudy Focus under installed or downloaded apps and turn on
                    the service.
                  </p>
                  <button
                    className="fo-primary"
                    onClick={() => {
                      show(false);
                      native.openAccessibilitySettings
                        ? native.openAccessibilitySettings()
                        : native.settings();
                    }}
                  >
                    {ready ? "Open Android settings" : "I agree · Open settings"}
                  </button>
                </>
              )}
            </>
          )}
          {!active && receipt}
        </section>
      ) : (
        <div className="fo-side">
          <section id="fo-android" className="fo-box">
            <h2>
              <Smartphone size={21} /> Block apps on Android
            </h2>
            <p>
              The web timer can’t block other apps. Open OriginStudy Focus on your phone to choose
              distractions or allow only study apps.
            </p>
            {!active ? (
              <>
                <a className="fo-primary" href={invalid ? undefined : intent}>
                  Open Android app <ArrowUpRight size={18} />
                </a>
                <a className="fo-soft" href="/OriginStudy-Focus.apk" download>
                  <Download size={17} />
                  Download Android APK
                </a>
                <small>
                  Android 8+ · Requires Accessibility for blocking. Start on your phone after reviewing the
                  app list.
                </small>
                <details>
                  <summary>Import a phone session</summary>
                  <p>
                    After saving on Android, copy your session code and paste it here once. App names stay
                    private.
                  </p>
                  <input
                    aria-label="Session code"
                    value={code}
                    onChange={(e) => paste(e.target.value)}
                    placeholder="OS1-…"
                  />
                  <button
                    className="fo-soft"
                    disabled={!code.trim() || saving}
                    onClick={() => complete(true)}
                  >
                    Import session
                  </button>
                </details>
              </>
            ) : (
              <small>Finish this timer before starting a separate phone session.</small>
            )}
          </section>
          <section className="fo-box">
            <h2>
              <Timer size={20} /> Web timer settings
            </h2>
            <label className="fo-row">
              Pause when I leave this tab
              <input
                type="checkbox"
                checked={s.autoPause}
                onChange={(e) => update({ autoPause: e.target.checked })}
              />
            </label>
            {motion?.(running, () => pause(true))}
            <small>
              Finish and save to add full minutes to your activity. Your timer is restored on this browser.
            </small>
          </section>
        </div>
      )}
    </div>
  );
}
