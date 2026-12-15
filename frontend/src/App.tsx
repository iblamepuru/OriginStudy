import { isAndroidApp, openServer, stopVoice } from "./platform";
import { Studio } from "./Studio";
import { Schedule, Alerts } from "./Schedule";
import { Placement, LiveRound } from "./Placement";
import {Assistant} from "./Assistant";
import {Advisor,Workshop,Reteach} from "./Advisor";
import {Recall} from "./Recall";
import {Tickets} from "./Tickets";
import {Panel} from "./Panel";
import "./rounds.css";
import { Lab } from "./Lab";
import { useEffect, useState } from "react";
import { api, type Learner } from "./api";
import { AgentScreen } from "./Agent";
import { AttendanceScreen, ClassesScreen, ClassScreen, DashboardScreen, TestScreen } from "./Classes";
import { DeviceScreen } from "./Hardware";
import { label } from "./dashboardStrings";
import {Focus} from "./Focus";
import { Dashboard } from "./Dashboard";
import { boot, saved, remember, forget } from "./Profiles";
import {
  ArrowLeft,
  Bell,
  BrainCircuit,
  BriefcaseBusiness,
  ChartNoAxesColumn,
  ChevronDown,
  CirclePlus,
  Ellipsis,
  Globe,
  GraduationCap,
  Home,
  LibraryBig,
  MessagesSquare,
  Mic,
  PanelsTopLeft,
  Radio,
  Target,
  X,
  type LucideIcon,
} from "lucide-react";
import { CoachScreen, MockScreen, SkillQuizScreen } from "./Interview";
import { LearnerTwin } from "./LearnerTwin";
import {Library, isCore} from "./Library";
import { MentorScreen } from "./Mentor";
import {
  ConceptScreen,
  Diagnostic,
  ExplainScreen,
  LANGS,
  LessonScreen,
  Onboarding,
  QuizScreen,
  TraceScreen,
  type Nav,
  type Screen,
} from "./screens";
import {
  FlashcardsScreen,
  LectureScreen,
  MoreScreen,
  NotificationsScreen,
  RemindersScreen,
  SnapScreen,
  TutorScreen,
} from "./StudentTools";
import { GradingScreen, PocketJoinScreen, PocketTeacherScreen, TeachItScreen } from "./TeacherTools";
import { TwinTimeline } from "./TwinTimeline";
import { GuardianReportScreen, InsightsScreen, ItemAnalysisScreen } from "./Insights";
import { HRScreen, ReadinessScreen, ResumeScreen, StoriesScreen } from "./InterviewPlus";
import { WhatIfSimulator } from "./WhatIfSimulator";

type Tab = Extract<
  Screen["name"],
  "home" | "twin" | "mentor" | "tutor" | "more" | "classes" | "teach" | "grading" | "pocket" | "coach" | "mock"
>;
const TABS: Record<Learner["role"], [Tab, LucideIcon][]> = {
  student: [
    ["home", Home],
    ["twin", BrainCircuit],
    ["mentor", Target],
    ["tutor", MessagesSquare],
    ["more", Ellipsis],
  ],
  teacher: [
    ["classes", LibraryBig],
    ["teach", GraduationCap],
    ["grading", ChartNoAxesColumn],
    ["pocket", Radio],
    ["more", Ellipsis],
  ],
  interview: [
    ["coach", BriefcaseBusiness],
    ["mock", Mic],
    ["more", Ellipsis],
  ],
};
const ROOT: Record<Learner["role"], Tab> = { student: "home", teacher: "classes", interview: "coach" };

const TITLES: Record<Screen["name"], string> = {
  studio:"Notes & tests", schedule:"Exam planner", placement:"Placement plan", liveRound:"Interview room",
  lab: "Pocket Lab",
  focus: "Focus mode",
  home: "OriginStudy",
  diagnostic: "Diagnostic",
  concept: "Concept",
  trace: "Origin Trace",
  lesson: "Lesson",
  explain: "Explain it back",
  quiz: "Adaptive quiz",
  agent: "Study agent",
  device: "Hardware dashboard",
  twin: "OriginTwin",
  timeline: "Twin timeline",
  whatif: "What-if simulator",
  mentor: "Exam Mentor",
  tutor: "AI tutor",
  advisor:"AI advisor",
  workshop:"AI practice",
  reteach:"Class follow-up",
  recall:"Daily recall",
  library:"Study library",
  more: "More",
  flashcards: "Flashcards",
  snap: "Snap & Learn",
  lecture: "Lecture companion",
  reminders: "Reminders",
  notifications: "Notifications",
  tickets:"Exit tickets",
  panel:"Mock panel",
  classes: "Classes",
  class: "Class",
  test: "Class test",
  attendance: "QR attendance",
  dashboard: "Class dashboard",
  teach: "Teach It",
  grading: "Answer grading",
  pocket: "Pocket Classroom",
  pocketJoin: "Pocket Classroom",
  coach: "Interview coach",
  mock: "Mock interview",
  skillQuiz: "Skill quiz",
  insights: "Class insights",
  itemAnalysis: "Test item analysis",
  report: "Guardian report",
  resume: "Résumé vs job",
  stories: "STAR story bank",
  hr: "HR round",
  readiness: "Interview readiness",
};

export default function App() {
  const [learner, setLearner] = useState<Learner | null>(null);
  const [booting, setBooting] = useState(true);
  const [stack, setStack] = useState<Screen[]>([{ name: "home" }]);
  const [profiles, showProfiles] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    boot()
      .then((l) => {
        if (l) open(l);
        const feature=new URLSearchParams(location.search).get("open");
        if (l && ((l.role==="interview" && (feature==="placement" || feature==="liveRound")) ||
           (l.role!=="interview" && (feature==="studio" || feature==="schedule")))) {
          setStack([{name:ROOT[l.role]},{name:feature}]);
        }
        if(l && (feature==="advisor" || ((feature==="workshop" || feature==="focus") && l.role!=="teacher"))){
          setStack([{name:ROOT[l.role]},{name:feature}]);
        }
        if(l?.role==="student" && new URLSearchParams(location.search).get("open")==="recall"){
          setStack([{name:"home"},{name:"recall"}]);
        }
        if(l?.role === "student" && new URLSearchParams(location.search).get("open")==="library"){
          setStack([{name:"home"},{name:"library"}]);
        }
        if (l?.role === "student" && new URLSearchParams(location.search).get("open") === "tutor") {
          setStack([{ name: "home" }, { name: "tutor" }]);
        }
      })
      .catch((e) => {
        if (e instanceof TypeError) setOffline(true);
        else setNotice(e.message);
      })
      .finally(() => setBooting(false));
  }, []);
  function open(l: Learner, diagnostic = false) {
    setLearner(l);
    showProfiles(false);
    setNotice("");
    setStack(
      l.role === "student" && l.profile.exam_target && l.profile.exam_target !== "gate-ece"
        ? [{ name: "mentor" }]
        : diagnostic
          ? [{ name: "home" }, { name: "diagnostic" }]
          : [{ name: ROOT[l.role] }],
    );
  }
  async function switchTo(id: string, demo: boolean) {
    try {
      const l = await api.learner(id);
      remember(l, demo);
      open(l);
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  async function language(lang: string) {
    if (!learner) return;
    try {
      setLearner(await api.updateLearner(learner.id, { language: lang }));
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  useEffect(() => {
    window.scrollTo(0, 0);
    stopVoice();
  }, [stack, learner?.id]);
  useEffect(() => {
    const monitor = () => setOffline(!navigator.onLine);
    window.addEventListener("online", monitor);
    window.addEventListener("offline", monitor);
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") showProfiles(false);
    };
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("keydown", close);
      window.removeEventListener("online", monitor);
      window.removeEventListener("offline", monitor);
    };
  }, []);
  const screen = stack[stack.length - 1];
  const nav: Nav = {
    go: (s) => setStack((st) => [...st, s]),
    back: () => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st)),
    home: () => setStack([{ name: learner ? ROOT[learner.role] : "home" }]),
  };
  useEffect(()=>{
    if (!isAndroidApp) return;
    const back = (e: Event)=>{
      if(e.defaultPrevented)return;
      if(profiles)showProfiles(false);
      else if(stack.length>1)nav.back();
      else if(learner && screen.name!==ROOT[learner.role])nav.home();
      else if(!learner && saved().length)void switchTo(saved()[0].id,saved()[0].demo);
      else return;
      e.preventDefault();
    };
    window.addEventListener("origin:back",back);
    return ()=>window.removeEventListener("origin:back",back);
  },[profiles,stack,learner]);
  function createProfile(remove = false) {
    if (remove && learner) forget(learner.id);
    setLearner(null);
    showProfiles(false);
    setStack([{ name: "home" }]);
  }

  function body() {
    if (booting)
      return (
        <div className="screen">
          <p className="muted">Loading…</p>
        </div>
      );
    if (!learner)
      return (
        <Onboarding
          onDone={(l, demo) => {
            remember(l, demo);
            open(l, l.role === "student" && !demo);
          }}
        />
      );
    const id = learner.id,
      s = screen;
    switch (s.name) {
      case "studio": return <Studio learner={learner} nav={nav} preset={s.preset} subject={s.subject}/>;
      case "schedule": return <Schedule learner={learner} nav={nav} subject={s.subject}/>;
      case "placement": return <Placement learner={learner} nav={nav}/>;
      case "liveRound": return <LiveRound learner={learner} initial={s.skill}/>;
      case "home":
        return <Dashboard learner={learner} nav={nav} onChange={setLearner} />;
      case "lab":
        return <Lab learner={learner} nav={nav} />;
      case "focus":
        return <Focus learner={learner} nav={nav} />;
      case "diagnostic":
        return <Diagnostic learnerId={id} nav={nav} />;
      case "concept":
        return <ConceptScreen key={s.id} learnerId={id} id={s.id} nav={nav} />;
      case "trace":
        return <TraceScreen key={s.id} learnerId={id} id={s.id} nav={nav} />;
      case "lesson":
        return (
          <LessonScreen
            lang={learner.language}
            key={s.id + learner.language}
            learnerId={id}
            id={s.id}
            method={s.method}
            nav={nav}
          />
        );
      case "explain":
        return <ExplainScreen key={s.id} learner={learner} id={s.id} nav={nav} />;
      case "quiz":
        return <QuizScreen key={s.id} learnerId={id} id={s.id} nav={nav} />;
      case "agent":
        return <AgentScreen learnerId={id} />;
      case "device":
        return <DeviceScreen learnerId={id} />;
      case "twin":
        return <LearnerTwin learnerId={id} nav={nav} core={isCore(learner)} />;
      case "timeline":
        return <TwinTimeline learnerId={id} />;
      case "whatif":
        return <WhatIfSimulator learner={learner} onLearnerChange={setLearner} />;
      case "mentor":
        return <MentorScreen learner={learner} nav={nav} onLearnerChange={setLearner} />;
      case "advisor": return <Advisor learner={learner} nav={nav}/>;
      case "workshop": return <Workshop learner={learner} initial={s.topic}/>;
      case "reteach": return <Reteach learner={learner} classId={s.classId} ticket={s.ticket}/>;
      case "recall": return <Recall id={learner.id} nav={nav}/>;
      case "library":
        return <Library key={s.topic||s.subject||"index"} learner={learner} nav={nav} subject={s.subject} topic={s.topic}/>;
      case "tutor":
        return <TutorScreen key={s.topic} learner={learner} topic={s.topic} prompt={s.prompt}/>;
      case "more":
        return <MoreScreen learner={learner} nav={nav} onSignOut={() => createProfile(true)} />;
      case "flashcards":
        return <FlashcardsScreen learner={learner} />;
      case "snap":
        return <SnapScreen learner={learner} />;
      case "lecture":
        return <LectureScreen learner={learner} />;
      case "reminders":
        return <RemindersScreen learner={learner} />;
      case "notifications":
        return <NotificationsScreen learner={learner} />;
      case "panel": return <Panel learner={learner}/>;
      case "tickets": return <Tickets learner={learner} classId={s.classId} focus={s.ticket} nav={nav}/>;
      case "classes":
        return <ClassesScreen learner={learner} nav={nav} />;
      case "class":
        return <ClassScreen key={s.id} learner={learner} id={s.id} nav={nav} />;
      case "test":
        return <TestScreen learner={learner} classId={s.classId} postId={s.postId} />;
      case "attendance":
        return <AttendanceScreen learner={learner} classId={s.classId} />;
      case "dashboard":
        return <DashboardScreen learner={learner} classId={s.classId} nav={nav} />;
      case "teach":
        return <TeachItScreen learner={learner} />;
      case "grading":
        return <GradingScreen learner={learner} />;
      case "pocket":
        return <PocketTeacherScreen learner={learner} />;
      case "pocketJoin":
        return <PocketJoinScreen learner={learner} />;
      case "coach":
        return <CoachScreen learner={learner} nav={nav} />;
      case "mock":
        return <MockScreen key={s.skill ?? "any"} learner={learner} skill={s.skill} nav={nav} />;
      case "skillQuiz":
        return <SkillQuizScreen key={s.skill} learner={learner} skill={s.skill} />;
      case "insights":
        return <InsightsScreen learner={learner} classId={s.classId} nav={nav} />;
      case "itemAnalysis":
        return <ItemAnalysisScreen learner={learner} classId={s.classId} postId={s.postId} />;
      case "report":
        return <GuardianReportScreen key={s.studentId} learner={learner} classId={s.classId} studentId={s.studentId} />;
      case "resume":
        return <ResumeScreen learner={learner} />;
      case "stories":
        return <StoriesScreen learner={learner} />;
      case "hr":
        return <HRScreen learner={learner} />;
      case "readiness":
        return <ReadinessScreen learner={learner} nav={nav} />;
    }
  }

  const tabs = learner ? TABS[learner.role] : [];
  const lang = learner?.language ?? "en";
  const isHome = learner && screen.name === "home";
  const demo = learner && saved().find((x) => x.id === learner.id)?.demo;
  const page = screen.name==="workshop" ? (learner?.role==="student" ? "AI viva" : "Answer workshop") : tabs.some(([k]) => k === screen.name) ? label(screen.name, lang) : TITLES[screen.name];
  return (
    <>
      <header className="top">
        <div className="wrap-inner">
          <button className="brand bare" onClick={nav.home}>
            <img src="/mark.svg" width="39" height="39" alt="" />
            OriginStudy
          </button>
          {learner && (
            <nav className="nav">
              {tabs.map(([k, Icon]) => (
                <button
                  className="bare"
                  key={k}
                  aria-current={stack[0].name === k ? "page" : undefined}
                  onClick={() => setStack([{ name: k }])}
                >
                  <Icon size={19} />
                  <span>{label(k, lang)}</span>
                </button>
              ))}
            </nav>
          )}
          <div className="actions">
            {isAndroidApp && !learner && <button className="btn outline small" onClick={openServer}>Server</button>}
            {learner && (
              <>
                <Assistant key={learner.id} learner={learner} nav={nav}/>
                <label className="lang">
                  <Globe size={17} />
                  <span>{LANGS.find((l) => l[0] === lang)?.[1].split(" ")[0]}</span>
                  <ChevronDown size={14} />
                  <select aria-label="App language" value={lang} onChange={(e) => language(e.target.value)}>
                    {LANGS.map(([code, name]) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="bare circle"
                  aria-label="Notifications"
                  onClick={() => nav.go({ name: "notifications" })}
                >
                  <Bell size={20} />
                </button>
              </>
            )}
            <button
              className="bare user"
              aria-expanded={profiles}
              aria-label="Switch profile"
              onClick={() => showProfiles(!profiles)}
            >
              {learner ? (
                <>
                  <span className="avatar">
                    {learner.name
                      .split(" ")
                      .map((n) => n[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                  <span className="identity">
                    {learner.name}
                    <small>{demo ? "Demo student" : learner.role}</small>
                  </span>
                </>
              ) : (
                "Profiles"
              )}
              <ChevronDown size={16} />
            </button>
            {profiles && (
              <>
                <button className="dimmer" aria-label="Close profile list" onClick={() => showProfiles(false)} />
                <section className="profiles">
                  <strong>Profiles on this {isAndroidApp?"phone":"browser"}</strong>
                  {saved().map((l) => (
                    <button key={l.id} className="bare" onClick={() => switchTo(l.id, l.demo)}>
                      <PanelsTopLeft size={17} />
                      {l.name} · {l.demo ? "demo" : l.role}
                    </button>
                  ))}
                  <button className="bare" onClick={() => createProfile()}>
                    <CirclePlus size={18} />
                    New profile
                  </button>
                  <small>Choose student, teacher or interview. Use sample data on shared devices.</small>
                </section>
              </>
            )}
          </div>
        </div>
      </header>
      <main className={isHome ? "wide" : "reader"} key={learner?.id ?? "new"}>
        {learner&&<Alerts key={learner.id} id={learner.id}/>}
        {offline && (
          <div className="card warn">
            The full twin needs its server. <a href="/revision.html">Open offline revision</a>
          </div>
        )}
        {notice && (
          <div className="row between error" role="alert">
            {notice}
            <button className="bare" aria-label="Dismiss" onClick={() => setNotice("")}>
              <X size={16} />
            </button>
          </div>
        )}
        {learner && !isHome && (
          <div className="reader-title">
            {stack.length > 1 && (
              <button className="bare circle" aria-label="Back" onClick={nav.back}>
                <ArrowLeft size={22} />
              </button>
            )}
            <h1>{page}</h1>
            {demo && <small>Demo student</small>}
          </div>
        )}
        {body()}
      </main>
    </>
  );
}
