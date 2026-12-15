import { device, isAndroidApp } from "./platform";
import { useState, useEffect } from "react";
import { Bell, CalendarDays, CalendarPlus, Clock3, Plus, Sparkles, Trash2 } from "lucide-react";
import { request, ist, time, when, type Entry, type Props } from "./studioApi";
import { Upload } from "./Studio";
import { ErrorBox } from "./ui";
type List = { items: Entry[]; now: string };
export function useClock() {
  const [clock, tick] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return clock;
}
export function Countdown({ start }: { start: string }) {
  const t = useClock(),
    secs = Math.max(0, Math.floor((time(start) - t) / 1000));
  return secs ? (
    <div className="st-count">
      {[Math.floor(secs / 86400), Math.floor(secs / 3600) % 24, Math.floor(secs / 60) % 60, secs % 60].map(
        (n, i) => (
          <div key={i}>
            <strong>{String(n).padStart(2, "0")}</strong>
            <small>{["Days", "Hours", "Minutes", "Seconds"][i]}</small>
          </div>
        ),
      )}
    </div>
  ) : (
    <strong>Scheduled time reached</strong>
  );
}
function utc(t: number) {
  return new Date(t).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}
function escapeICal(s: string) {
  return s
    .replace(/([,;\\])/g, "\\$1")
    .replace(/\r?\n/g, "\\n")
    .replace(/\r/g, "");
}
function fold(line: string) {
  let out = "",
    length = 0;
  for (const ch of line) {
    const bytes = new TextEncoder().encode(ch).length;
    if (length + bytes > 74) {
      out += "\r\n ";
      length = 1;
    }
    out += ch;
    length += bytes;
  }
  return out;
}
function exportEvents(events: Entry[]) {
  const rows = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//OriginStudy//Planner//EN", "CALSCALE:GREGORIAN"];
  for (const e of events) {
    const start = time(e.start),
      label = escapeICal(e.kind + " · " + e.title + (e.marks ? " · " + e.marks + " marks" : ""));
    rows.push(
      "BEGIN:VEVENT",
      "UID:study-" + e.id + "-" + start + "@originstudy.local",
      "DTSTAMP:" + utc(Date.now()),
      "DTSTART:" + utc(start),
      "DTEND:" + utc(start + 3600000),
      "SUMMARY:" + label,
    );
    for (const alert of ["-P1D", "-PT1H"])
      rows.push("BEGIN:VALARM", "TRIGGER:" + alert, "ACTION:DISPLAY", "DESCRIPTION:" + label, "END:VALARM");
    rows.push("END:VEVENT");
  }
  rows.push("END:VCALENDAR", "");
  if (device) {
    device.shareCalendar(rows.map(fold).join("\r\n"));
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([rows.map(fold).join("\r\n")], { type: "text/calendar;charset=utf-8" }),
  );
  a.download = "OriginStudy-planner.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function Alerts({ id }: { id: string }) {
  const [info, set] = useState("");
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const r = await request<{ items: string[] }>(id, "schedule/alerts", {});
        if (!alive || !r.items.length) return;
        set(r.items.join(" • "));
        if (
          !isAndroidApp &&
          "Notification" in window &&
          Notification.permission === "granted" &&
          localStorage.getItem("planner." + id) === "on"
        ) {
          const reg = await navigator.serviceWorker?.getRegistration();
          for (const body of r.items) {
            if (reg?.active) await reg.showNotification("OriginStudy reminder", { body });
            else new Notification("OriginStudy reminder", { body });
          }
        }
      } catch {
        /* On the next connection the in-app inbox remains available. */
      }
    };
    const t = setInterval(poll, 60000);
    void poll();
    window.addEventListener("focus", poll);
    window.addEventListener("planner-change", poll);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener("focus", poll);
      window.removeEventListener("planner-change", poll);
    };
  }, [id]);
  return info ? (
    <div className="st-alert" role="status">
      <Bell size={18} />
      <span>{info}</span>
      <button className="bare" onClick={() => set("")}>
        Dismiss
      </button>
    </div>
  ) : null;
}
export function Upcoming({ learner, nav }: Props) {
  const [list, set] = useState<Entry[]>([]);
  useEffect(() => {
    request<List>(learner.id, "schedule")
      .then((d) => set(d.items.filter((e) => time(e.start) > Date.now())))
      .catch(() => {});
  }, [learner.id]);
  if (!list.length) return null;
  return (
    <button className="st-next" onClick={() => nav.go({ name: "schedule" })}>
      <Clock3 size={18} />
      <span>
        <b>
          {list[0].kind} · {list[0].title}
        </b>
        <small>
          {when(list[0].start)} · {list.length} upcoming
        </small>
      </span>
    </button>
  );
}
export function ReminderOptions({ id, events }: { id: string; events: Entry[] }) {
  const [status, set] = useState("");
  const [on, enable] = useState(() => {
    try {
      if (device) return device.remindersEnabled(id);
      return localStorage.getItem("planner." + id) === "on" && Notification.permission === "granted";
    } catch {
      return false;
    }
  });
  const payload = JSON.stringify(
    events.map((e) => ({ title: e.kind + " · " + e.title, start: time(e.start) })),
  );
  useEffect(() => {
    if (!device) return;
    function result(e: Event) {
      const d = (e as CustomEvent).detail;
      if (d.id !== id) return;
      enable(d.on);
      set(
        d.ok
          ? d.on
            ? "Android reminders enabled"
            : "Android reminders off"
          : "Enable notifications in Android settings or use the calendar.",
      );
    }
    window.addEventListener("originnative:reminders", result);
    return () => window.removeEventListener("originnative:reminders", result);
  }, [id]);
  useEffect(() => {
    if (device && on && device.remindersEnabled(id)) device.schedule(id, payload, true);
  }, [id, on, payload]);
  async function toggle() {
    if (device) {
      device.schedule(id, payload, !on);
      return;
    }
    try {
      if (!on && (await Notification.requestPermission()) !== "granted") throw Error();
      localStorage.setItem("planner." + id, on ? "off" : "on");
      enable(!on);
      set("");
    } catch {
      set("Notifications unavailable. Import the calendar file to get alerts on your phone.");
    }
  }
  return (
    <details className="card">
      <summary>Reminder settings & calendar</summary>
      <p>
        {isAndroidApp ? (
          "Get Android reminders one day before, one hour before and at the scheduled time. Battery settings can delay delivery."
        ) : (
          <>
            While this profile is active, reminders arrive in the app at 24 hours, 1 hour and the scheduled
            time. For alerts when closed, import the file into your calendar and check its reminder settings.
          </>
        )}
      </p>
      <button className="btn outline" onClick={toggle}>
        <Bell size={16} />
        {isAndroidApp
          ? on
            ? "Disable phone reminders"
            : "Enable phone reminders"
          : on
            ? "Disable browser alerts"
            : "Enable browser alerts"}
      </button>
      {events.length > 0 && (
        <button className="btn outline" onClick={() => exportEvents(events)}>
          <CalendarPlus size={17} />
          {isAndroidApp ? "Share or add to calendar" : "Download calendar"}
        </button>
      )}
      {status && <small>{status}</small>}
    </details>
  );
}
export function Schedule({ learner, nav, subject }: { subject?: string } & Props) {
  const id = learner.id,
    teacher = learner.role === "teacher";
  const [kind, choose] = useState(
    String(learner.profile.exam_target || "").startsWith("class-") ? "Midterm" : "IA",
  );
  function blank(): Entry {
    return {
      title: subject || "",
      start: "",
      kind: subject ? (teacher ? "Teaching task" : "Practice") : kind,
      marks: subject && !teacher ? 10 : 0,
    };
  }
  const [text, set] = useState(""),
    [events, show] = useState<Entry[]>([]),
    [pending, edit] = useState<Entry[]>(subject ? [blank()] : []);
  const [busy, wait] = useState(""),
    [msg, notify] = useState(""),
    [error, fail] = useState("");
  const [loaded, markLoaded] = useState(false);
  const load = () =>
    request<List>(id, "schedule").then((r) => {
      show(r.items);
      markLoaded(true);
    });
  useEffect(() => {
    load().catch((e) => fail(e.message));
  }, [id]);
  async function work(status: string, fn: () => Promise<void>) {
    if (busy) return;
    wait(status);
    fail("");
    notify("");
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait("");
    }
  }
  const scheduled = events.filter((e) => time(e.start) > Date.now()),
    past = events.filter((e) => time(e.start) <= Date.now());
  const types = ["Midterm", "IA", "Final", "Exam", teacher ? "Teaching task" : "Practice"];
  function change(i: number, patch: Partial<Entry>) {
    edit(pending.map((e, j) => (i === j ? { ...e, ...patch } : e)));
  }
  function row(e: Entry) {
    return (
      <div className="st-event" key={e.id}>
        <div className="st-top">
          <span>
            <small>
              {e.kind}
              {e.marks ? " · " + e.marks + " marks" : ""}
            </small>
            <b>{e.title}</b>
            <small>{when(e.start)}</small>
          </span>
          <button
            className="bare circle"
            aria-label={"Remove " + e.title}
            onClick={() => {
              if (confirm("Remove this event? Related events stay on the planner."))
                void work("Removing…", async () => {
                  await request(id, "schedule/" + e.id, undefined, "DELETE");
                  await load();
                });
            }}
          >
            <Trash2 size={18} />
          </button>
        </div>
        {e.kind === "Practice" && (
          <button
            className="btn outline"
            onClick={() => nav.go({ name: "studio", preset: e.marks, subject: e.title })}
          >
            Prepare {e.marks}-mark test
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="screen studio">
      {scheduled.length > 0 && (
        <section className="st-hero">
          <small>NEXT · {scheduled[0].kind}</small>
          <h2>{scheduled[0].title}</h2>
          <span>{when(scheduled[0].start)}</span>
          <Countdown start={scheduled[0].start} />
        </section>
      )}
      {msg && (
        <div className="st-key" role="status">
          {msg}
        </div>
      )}
      {scheduled.length > 0 && (
        <section className="card">
          <h2>Upcoming · {scheduled.length}</h2>
          {scheduled.map(row)}
        </section>
      )}
      {(!isAndroidApp || loaded) && <ReminderOptions id={id} events={scheduled} />}
      {!pending.length ? (
        <section className="card">
          <h2>Import a timetable</h2>
          <p>
            One exam per line. Include the subject and a full date (DD/MM/YYYY or YYYY-MM-DD). Times use IST.{" "}
            {teacher ? "Review before adding reminders." : "Check the proposed revision tests before saving."}
          </p>
          <label>
            Default exam type
            <select value={kind} onChange={(e) => choose(e.target.value)}>
              {types.slice(0, 4).map((t) => (
                <option key={t} value={t}>
                  {t === "IA" ? "IA · College internal assessment" : t === "Midterm" ? "Midterm · School" : t}
                </option>
              ))}
            </select>
          </label>
          <Upload planner id={id} text={text} set={set} />
          <button
            className="btn"
            disabled={!!busy || !text.trim()}
            onClick={() =>
              work("Planning your dates…", async () => {
                const data = await request<{ items: Entry[]; source: string; past: number }>(
                  id,
                  "schedule/preview",
                  { kind, text },
                );
                edit(data.items);
                notify(
                  data.source +
                    " · Check every row against the upload. Only recognised upcoming dates are shown. " +
                    data.past +
                    " past dates skipped.",
                );
                window.scrollTo(0, 0);
              })
            }
          >
            <Sparkles size={16} />
            Preview schedule
          </button>
          <button className="btn outline" disabled={!!busy} onClick={() => edit([blank()])}>
            <Plus size={17} />
            Add manually
          </button>
        </section>
      ) : (
        <section className="card">
          <h2>Check dates · IST</h2>
          {pending.map((e, i) => (
            <div className="st-event" key={i}>
              {e.original && (
                <small>
                  {e.original} · {e.source}
                  {e.defaultTime ? " · Time assumed, please check" : ""}
                </small>
              )}
              <div className="st-top">
                <label>
                  Type
                  <select
                    value={e.kind}
                    onChange={(ev) =>
                      change(i, { kind: ev.target.value, marks: ev.target.value === "Practice" ? 10 : 0 })
                    }
                  >
                    {types.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                {e.kind === "Practice" && (
                  <label>
                    Marks
                    <select value={e.marks} onChange={(ev) => change(i, { marks: +ev.target.value })}>
                      {[10, 50, 100].map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  className="bare circle"
                  aria-label="Remove row"
                  onClick={() => edit(pending.filter((_, j) => i !== j))}
                >
                  <Trash2 size={17} />
                </button>
              </div>
              <label>
                Subject or task
                <input
                  maxLength={120}
                  value={e.title}
                  onChange={(ev) => change(i, { title: ev.target.value })}
                />
              </label>
              <label>
                Date and time
                <input
                  type="datetime-local"
                  min={ist()}
                  value={e.start}
                  onChange={(ev) => change(i, { start: ev.target.value })}
                />
              </label>
            </div>
          ))}
          <button className="btn outline" onClick={() => edit([...pending, blank()])}>
            Add row
          </button>
          <button
            className="btn"
            disabled={!!busy || pending.some((e) => !e.title.trim() || !e.start)}
            onClick={() =>
              work("Saving…", async () => {
                const r = await request<{ added: number }>(id, "schedule", {
                  items: pending.map(({ kind, title, start, marks }) => ({ kind, title, start, marks })),
                });
                await load();
                notify(r.added + " events added. Duplicates skipped.");
                edit([]);
                set("");
                window.dispatchEvent(new Event("planner-change"));
                window.scrollTo(0, 0);
              })
            }
          >
            Save schedule
          </button>
          <button
            className="bare"
            onClick={() => {
              edit([]);
              notify("");
            }}
          >
            Discard draft
          </button>
        </section>
      )}
      {busy && <div className="st-status">{busy}</div>}
      <ErrorBox error={error} />
      {past.length > 0 && (
        <details className="card">
          <summary>Past events</summary>
          {past.map(row)}
        </details>
      )}
    </div>
  );
}
