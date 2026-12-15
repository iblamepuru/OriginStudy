import { useEffect, useState } from "react";
import { CalendarDays, ExternalLink, Pencil, X } from "lucide-react";
import { api, type Learner, type Mentor, type Track } from "./api";
import { label } from "./dashboardStrings";
import { gateSite } from "./Profiles";
import { ErrorBox } from "./ui";

export function Countdown({
  learner,
  exam,
  onChange,
}: {
  learner: Learner;
  exam: Mentor["exam"];
  onChange: (l: Learner) => void;
}) {
  const [now, setNow] = useState(Date.now);
  const [editing, edit] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const time = String(learner.profile.exam_time || "09:00");
  const at = new Date(learner.exam_date + "T" + time + ":00+05:30");
  const left = Math.max(0, Math.ceil((at.getTime() - now) / 1000));
  const parts = [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
  return (
    <section className="banner">
      <div className="overline">
        <CalendarDays size={16} />
        {label("countdown", learner.language)}
      </div>
      <h2>
        {exam.track} {learner.exam_date?.slice(0, 4)}
        <button aria-label="Edit exam" className="bare" onClick={() => edit(true)}>
          <Pencil size={16} />
        </button>
      </h2>
      {left > 0 ? (
        <div className="remaining" role="timer">
          {parts.map((n, i) => (
            <div key={i}>
              <b>{String(n).padStart(2, "0")}</b>
              <span>{label(["days", "hours", "minutes", "seconds"][i], learner.language)}</span>
            </div>
          ))}
        </div>
      ) : (
        <button className="bare" onClick={() => edit(true)}>
          Target reached · Choose a new date
        </button>
      )}
      <div className="date-line">
        Target ·{" "}
        {at.toLocaleDateString("en-IN", {
          timeZone: "Asia/Kolkata",
          day: "numeric",
          month: "long",
          year: "numeric",
        })}{" "}
        · {time} IST
      </div>
      {editing && <ExamEditor learner={learner} close={() => edit(false)} onChange={onChange} />}
    </section>
  );
}

function ExamEditor({
  learner,
  close,
  onChange,
}: {
  learner: Learner;
  close: () => void;
  onChange: (l: Learner) => void;
}) {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [target, setTarget] = useState(String(learner.profile.exam_target || learner.track));
  const [date, setDate] = useState(learner.exam_date || "");
  const [time, setTime] = useState(String(learner.profile.exam_time || "09:00"));
  const [minutes, setMinutes] = useState(learner.daily_minutes);
  const [url, setUrl] = useState(String(learner.profile.exam_source_url || ""));
  const [error, setError] = useState("");
  useEffect(() => {
    api
      .tracks()
      .then((r) => setTracks(r.tracks))
      .catch((e) => setError(e.message));
  }, []);
  return (
    <dialog
      className="editor"
      aria-label="Edit exam"
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            onChange(
              await api.updateLearner(learner.id, {
                exam_date: date,
                daily_minutes: minutes,
                profile: { exam_time: time, exam_target: target, exam_source_url: url.trim() },
              }),
            );
            close();
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <div className="row between">
          <h2>Exam settings</h2>
          <button type="button" className="bare circle" aria-label="Cancel" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <label className="field">
          Exam target
          <select
            value={target}
            required
            onChange={(e) => {
              setTarget(e.target.value);
              setDate("");
              setUrl(e.target.value.startsWith("gate-") ? gateSite : "");
            }}
          >
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        {target !== learner.track && (
          <small>
            The countdown and suggested subjects follow your target. Changing it keeps your scores.
          </small>
        )}
        <label className="field">
          Target date
          <input type="date" value={date} required onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          Start time in India
          <input type="time" value={time} required onChange={(e) => setTime(e.target.value)} />
        </label>
        {target.startsWith("gate-") && (
          <small>
            6 February is the first GATE 2027 exam day. Set the actual date and time from your admit card.
          </small>
        )}
        <label className="field">
          Exam notice link (optional)
          <input type="url" pattern="https?://.+" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <label className="field">
          Daily goal · {minutes} minutes
          <input
            type="range"
            min={10}
            max={300}
            step={5}
            value={minutes}
            onChange={(e) => setMinutes(+e.target.value)}
          />
        </label>
        <ErrorBox error={error} />
        <button className="btn" disabled={!tracks.length}>
          Save changes
        </button>
      </form>
    </dialog>
  );
}

const courseSets: Record<string, string[][]> = {
  gate: [
    ["NPTEL", "nptel.ac.in", "Engineering lecture courses"],
    ["SWAYAM", "swayam.gov.in", "University courses and revision"],
    ["MADE EASY", "www.madeeasy.in", "GATE coaching and mock tests"],
  ],
  commerce: [
    ["OpenStax", "openstax.org/subjects/business", "Accounting and economics textbooks"],
    ["SWAYAM", "swayam.gov.in", "University commerce courses"],
  ],
  humanities: [
    ["Khan Academy", "www.khanacademy.org/humanities", "History and the arts"],
    ["SWAYAM", "swayam.gov.in", "Social science courses"],
  ],
  upsc: [
    ["UPSC", "upsc.gov.in", "Exam notifications and previous papers"],
    ["India Code", "www.indiacode.nic.in", "Legislation and legal references"],
  ],
  school: [
    ["DIKSHA", "diksha.gov.in", "State and national board lessons"],
    ["Khan Academy", "www.khanacademy.org", "School maths and science"],
    ["Vedantu", "www.vedantu.com", "Live classes and tutoring"],
  ],
  jobs: [
    ["National Career Service", "www.ncs.gov.in", "Career resources and training"],
    ["Khan Academy", "www.khanacademy.org", "Arithmetic and data interpretation"],
    ["Testbook", "testbook.com", "Exam-specific mock tests"],
  ],
  entrance: [
    ["OpenStax", "openstax.org", "Physics, chemistry and biology textbooks"],
    ["Khan Academy", "www.khanacademy.org", "Maths and science practice"],
    ["Physics Wallah", "www.pw.live", "Entrance exam batches"],
  ],
};
export function Courses({ learner }: { learner: Learner }) {
  const key = String(learner.profile.exam_target || learner.track).split("-")[0];
  const courses =
    courseSets[
      ["upsc","commerce","humanities"].includes(key) ? key : key === "class" ? "school" : key === "gate" ? "gate" : ["jee", "neet"].includes(key) ? "entrance" : "jobs"
    ];
  return (
    <div className="card">
      {courses.map(([name, url, why], i) => (
        <a className="course" href={"https://" + url + "/"} key={name} target="_blank" rel="noreferrer">
          <span className="grow">
            <strong>{name}</strong>
            <small>{why}</small>
          </span>
          <span className="chip">{i === 2 ? "Paid options" : "Free resources"}</span>
          <ExternalLink size={16} />
        </a>
      ))}
    </div>
  );
}
