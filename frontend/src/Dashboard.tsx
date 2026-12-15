import {isAndroidApp} from "./platform";
import {AdvisorLink} from "./Advisor";
import {RecallLink} from "./Recall";
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  AudioLines,
  BookOpen,
  Camera,
  ChartNoAxesColumn,
  ChevronRight,
  CircleCheck,
  CirclePlay,
  Clock3,
  Flame,
  Headphones,
  Layers,
  FlaskConical,
  ListChecks,
  LockKeyhole,
  Route,
  Sparkles,
  Timer,
  Waves,
} from "lucide-react";
import { api, type Learner, type Mentor, type Twin } from "./api";
import { label } from "./dashboardStrings";
import { Countdown } from "./Exam";
import { ErrorBox, Loading } from "./ui";
import { LibraryLink, TrackPanels, isCore } from "./Library";
import type { Nav } from "./screens";

function TwinMark() {
  return (
    <svg className="orb" aria-hidden="true" viewBox="-65 -65 130 130" fill="none">
      <defs>
        <linearGradient id="twist" x2="1" y2="1">
          <stop stopColor="#6e47ed" />
          <stop offset=".5" stopColor="#aa95ff" />
          <stop offset="1" stopColor="#513ede" />
        </linearGradient>
      </defs>
      {Array.from({ length: 29 }, (_, i) => (
        <ellipse
          key={i}
          transform={"rotate(" + i * 6.2 + ")"}
          rx={53}
          ry={24 + Math.sin(i * 0.44) * 7}
          stroke="url(#twist)"
          strokeWidth="1.25"
        />
      ))}
    </svg>
  );
}

function Insights({ twin, nav, lang }: { twin: Twin; nav: Nav; lang: string }) {
  const a = twin.summary.recommended_action;
  const c = twin.concepts.find((c) => c.id === a.concept);
  const sound = c?.id === "freq_amp" && a.type === "revise";
  const next = twin.concepts.find((x) => x.prerequisites.includes(c?.id ?? ""));
  const diagnostic = twin.concepts.every((c) => c.observed.mastery === null);
  return (
    <section className="panel insight">
      <TwinMark />
      <button className="bare twin-label" onClick={() => nav.go({ name: "twin" })}>
        <Sparkles size={18} />
        {label("insight", lang)}
        <ChevronRight size={15} />
      </button>
      <h2>{diagnostic ? "Find your starting point" : (c?.title ?? "Time for revision")}</h2>
      <p>
        {diagnostic ? (
          "Take the 10-question diagnostic to personalise your learning path."
        ) : !c ? (
          a.text
        ) : a.type === "learn" ? (
          <>
            At <strong>{c.observed.mastery ?? 0}% mastery</strong>,{" "}
            {next ? (
              <>this is the next concept to strengthen before {next.title.toLowerCase()}.</>
            ) : (
              "this topic needs a little more practice."
            )}
          </>
        ) : a.type === "revise" ? (
          <>
            Estimated retention is <strong>{Math.round(100 * (c.retention.retention ?? 0))}%</strong>.{" "}
            {sound ? "Hum a note to test what changes its pitch." : "A short quiz will check what you remember."}
          </>
        ) : (
          a.text
        )}
      </p>
      <div className="insight-buttons">
        <button
          className="btn"
          onClick={() =>
            nav.go(
              sound
                ? { name: "lab" }
                : diagnostic
                  ? { name: "diagnostic" }
                  : c
                    ? { name: a.type === "learn" ? "lesson" : "quiz", id: c.id }
                    : { name: "flashcards" },
            )
          }
        >
          {sound
            ? "Open Pocket Lab"
            : diagnostic
              ? "Start diagnostic"
              : c
                ? label(a.type === "learn" ? "start" : "review", lang)
                : "Flashcards"}
          <ArrowRight size={17} />
        </button>
        <button className="bare simulate" onClick={() => nav.go({ name: "whatif" })}>
          {label("simulate", lang)}
        </button>
      </div>
    </section>
  );
}

const icons = [Waves, AudioLines, Activity, ChartNoAxesColumn, Route];
function LearningPath({ twin, lang, nav }: { twin: Twin; lang: string; nav: Nav }) {
  const { mastered, total } = twin.summary.coverage;
  return (
    <section className="panel path">
      <div className="row between">
        <h2>{label("path", lang)}</h2>
        <span className="completion">
          {mastered} / {total} {label("mastered", lang).toLowerCase()}
        </span>
      </div>
      <div className="subtle">
        GATE ECE <span>·</span> Signals and Systems
      </div>
      <div className="path-rows">
        {twin.concepts.map((c, i) => {
          const done = c.status === "mastered",
            locked = c.status === "locked";
          const state = done ? "mastered" : locked ? "locked" : "next";
          const Icon = icons[i] || BookOpen;
          return (
            <button
              key={c.id}
              className={"bare path-row " + state}
              onClick={() => nav.go({ name: "concept", id: c.id })}
            >
              <span className="symbol">
                <Icon size={21} />
              </span>
              <span className="cname">{c.title}</span>
              <span className="meter">
                <span>
                  <i style={{ width: (c.observed.mastery ?? 0) + "%" }} />
                </span>
                {c.observed.mastery === null ? "—" : c.observed.mastery + "%"}
              </span>
              <span className="state">
                {done ? <CircleCheck /> : locked ? <LockKeyhole /> : <CirclePlay />}
                {label(state, lang)}
              </span>
              <ChevronRight className="chev" size={18} />
            </button>
          );
        })}
      </div>
    </section>
  );
}

const palette = ["#eff0f6", "#ded7ff", "#b6a5fc", "#8b73f7", "#6245dc"];
function StudyActivity({ m, lang, nav }: { m: Mentor; lang: string; nav: Nav }) {
  const [selected, select] = useState("");
  const today = m.heatmap[m.heatmap.length - 1].date;
  const offset = (new Date(today).getUTCDay() + 6) % 7;
  const days = m.heatmap.slice(-((isAndroidApp ? 4 : 18) * 7 + 1 + offset));
  const summaries = days.filter((_, i) => i % 7 === 0);
  const toMonth = (d: string) => new Date(d).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" });
  const current = days.find((d) => d.date === selected);
  return (
    <section className="panel activity">
      <div className="row between">
        <h2>{label("activity", lang)}</h2>
        <button className="bare text-link" onClick={() => nav.go({ name: "mentor" })}>
          View year <ArrowRight size={15} />
        </button>
      </div>
      <div className="figures">
        <div>
          <span
            className="focus-ring"
            style={{
              background:
                "conic-gradient(#6544ea " + Math.min(100, (100 * m.today.minutes) / m.today.goal) + "%,#ede9ff 0)",
            }}
          >
            <Clock3 size={19} />
          </span>
          <span>
            <b>
              {m.today.minutes}
              <small> / {m.today.goal} min</small>
            </b>
            <span>{label("today", lang)}</span>
          </span>
        </div>
        <div>
          <span className="fire">
            <Flame size={23} fill="#ff8235" />
          </span>
          <span>
            <b>
              {m.streak.current} <small>days</small>
            </b>
            <span>{lang === "en" ? "Current streak" : label("streak", lang)}</span>
          </span>
        </div>
      </div>
      <div className="months">
        {summaries.map(({ date }, i) =>
          i <= 18 &&
          (i === 0
            ? toMonth(summaries[2].date) === toMonth(date)
            : toMonth(date) !== toMonth(summaries[i - 1].date)) ? (
            <span key={date} style={{ gridColumn: i + 1 }}>
              {toMonth(date)}
            </span>
          ) : null,
        )}
      </div>
      <div className="calendar" onMouseLeave={() => select("")}>
        {days.map(({ date, minutes }) => (
          <button
            key={date}
            aria-label={date + " · " + minutes + " minutes"}
            className="bare"
            onMouseEnter={() => select(date)}
            onFocus={() => select(date)}
            onClick={() => select(date)}
            style={{
              background: palette[minutes >= 40 ? 4 : minutes >= 25 ? 3 : minutes >= 15 ? 2 : minutes ? 1 : 0],
            }}
          />
        ))}
      </div>
      <div className="scale">
        {current ? (
          <span>
            {current.date} · {current.minutes} min
          </span>
        ) : (
          <span>{days.filter((d) => d.minutes).length} active days</span>
        )}
        <span>
          Less{" "}
          {palette.map((fill) => (
            <i key={fill} style={{ background: fill }} />
          ))}{" "}
          More
        </span>
      </div>
    </section>
  );
}

const tools = [
  ["snap", "snap", Camera],
  ["flashcards", "cards", Layers],
  ["lecture", "notes", Headphones],
  ["agent", "Study agent", ListChecks],
] as const;
export function Dashboard({
  learner,
  nav,
  onChange,
}: {
  learner: Learner;
  nav: Nav;
  onChange: (l: Learner) => void;
}) {
  const [data, setData] = useState<[Mentor, Twin]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([api.mentor(learner.id), api.twin(learner.id)])
      .then((r) => {
        if (active) setData(r);
      })
      .catch((e) => setError(e.message));
    return () => {
      active = false;
    };
  }, [learner]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const [m, twin] = data;
  const lang = learner.language;
  return (
    <div className="dash">
      <div className="welcome">
        <div>
          <h1>
            {label("welcome", lang)}, {learner.name.split(" ")[0]}!
          </h1>
          <div className="subtle">
            {new Date().toLocaleDateString(lang + "-IN", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
              timeZone: "Asia/Kolkata",
            })}
            {m.demo_data && (
              <>
                <span>·</span> Demo data
              </>
            )}
          </div>
        </div>
        <div className="launchers">
          {!(
            twin.summary.recommended_action.concept === "freq_amp" &&
            twin.summary.recommended_action.type === "revise"
          ) && (
            <button className="bare focus-launch lab-launch" onClick={() => nav.go({ name: "lab" })}>
              <FlaskConical size={18} />
              Pocket Lab
            </button>
          )}
          <button className="bare focus-launch" onClick={() => nav.go({ name: "focus" })}>
            <Timer size={19} />
            {label("focus", lang)}
          </button>
        </div>
      </div>
      <AdvisorLink learner={learner} nav={nav}/>
      <Countdown learner={learner} exam={m.exam} onChange={onChange} />
      {isCore(learner) ? <>
        <Insights twin={twin} lang={lang} nav={nav} />
        <RecallLink id={learner.id} nav={nav}/>
        <LibraryLink nav={nav}/>
        <LearningPath twin={twin} lang={lang} nav={nav} />
      </> : <TrackPanels learner={learner} nav={nav}/>}
      {!isCore(learner)&&<><RecallLink id={learner.id} nav={nav}/><LibraryLink nav={nav}/></>}
      <StudyActivity m={m} lang={lang} nav={nav} />
      <section className="quick">
        <h2>{label("tools", lang)}</h2>
        <div>
          {tools.map(([name, key, Icon]) => (
            <button className="bare panel" key={name} onClick={() => nav.go({ name })}>
              <span className="symbol">
                <Icon size={21} />
              </span>
              {label(key, lang)}
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
