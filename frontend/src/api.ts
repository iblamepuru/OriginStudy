import { apiFetch } from "./platform";
export type Status = "mastered" | "building" | "weak" | "locked" | "new";

export interface Learner { id: string; name: string; role: "student" | "teacher" | "interview"; language: string; track: string; exam_date: string | null; daily_minutes: number; profile: Record<string, unknown> }
export interface RoadNode { id: string; title: string; prerequisites: string[]; mastery: number | null; status: Status; stage: string }
export interface Roadmap { learner: Learner; nodes: RoadNode[]; streak_days: number }
export interface Question { result?:Answer; id: string; q: string; options: string[]; difficulty: number; concept?: string }
export interface Route { task: string; backend: string; reason: string; simulated: boolean }
export interface TraceStep { id: string; title: string; mastery: number | null; mastered: boolean; status: Status }
export interface Trace { target: string; chain: TraceStep[]; teach_order: string[]; first_gap: string | null; route: Route }
export interface KeyPoint { id: string; text: string; weight: number }
export interface Concept { id: string; title: string; prerequisites: string[]; simulation: string | null; key_points: KeyPoint[] }
export interface Lesson { concept: Concept; method: string | null; text: string; source: string; methods: string[]; route: Route }
export interface PointResult { id: string; point: string; weight: number; status: "covered" | "partial" | "missing"; quote: string | null }
export interface AgentAction { id: number; tool: string; concept: string | null; reason: string; detail: Record<string, unknown>; status: string; at: string | null }
export interface ExplainResponse {
  result: { score: number; points: PointResult[]; misconceptions: string[]; weakest: string | null; reteach: string | null };
  mastery: number; mastered: boolean; unlocked: string[]; agent_actions: AgentAction[]; routes: Route[];
}
export interface QuizStart { session_id: number; question: Question; level: number; number: number; total: number }
export interface QuizFeedback { correct: boolean; answer: number; why: string; misconception_tag: string | null }
export interface QuizStep {
  feedback: QuizFeedback; done: boolean; level?: number; number?: number; total?: number; question?: Question;
  quiz_score?: number; hard_correct?: boolean; mastery?: number; mastered?: boolean; still_needed?: string[];
  unlocked?: string[]; agent_actions?: AgentAction[];
}
export interface DeviceState {
  battery: number; charging: boolean; thermal: "none" | "light" | "moderate" | "severe"; online: boolean;
  npu_verified: boolean; free_mem_mb: number; routing: { task: string; label: string; backend: string; reason: string }[];
  npu?: { verified: boolean; reason: string }; synced?: { id: number; task: string; status: string }[];
}
export interface InferenceLog {
  counts: Record<string, number>;
  recent: { task: string; backend: string; reason: string; latency_ms: number; validator: string; simulated: boolean; at: string }[];
}
export interface PlanItem { id: number; concept: string; title: string; day: string; kind: string; minutes: number; note: string; done: boolean }

// ---- OriginTwin ----
export interface Retention { retention: number | null; stability_days: number | null; next_review: string | null; due: boolean; note: string }
export interface TwinConcept {
  id: string; title: string; prerequisites: string[]; status: Status;
  observed: { mastery: number | null; mastered: boolean };
  estimate: { p_known: number; p_recall_now: number | null; confidence: string; observations: number; history: number[] };
  retention: Retention; misconceptions: { label: string; count: number }[]; last_activity: string | null; demo_data: boolean;
}
export interface Strategy {
  id: string; label: string; description: string; minutes: number; prior_gain: number; observations: number;
  observed_mean_gain: number | null; expected_gain: number; predicted_after: number; gain_per_10_min: number;
  basis: string; includes_prerequisites: boolean; recommended: boolean;
}
export interface Interventions {
  concept: string; title: string; current_score: number; first_gap: string | null; first_gap_title: string | null;
  strategies: Strategy[]; recommended: string | null; reason: string; kind: "prediction"; route?: Route;
}
export interface Twin {
  learner: { id: string; name: string; track: string; language: string; exam_date: string | null; days_left: number | null; daily_minutes: number };
  version: number; generated_at: string; demo_data: boolean; excluded_by_design: string[];
  summary: {
    coverage: { mastered: number; total: number };
    readiness: { value: number | null; confidence: string; note: string };
    consistency: { active_days: number; window_days: number };
    learning_speed: { assessments_per_mastered_concept: number | null; note: string | null };
    focus: { id: string; title: string } | null;
    weakest_prerequisite: { id: string; title: string; mastery: number | null } | null;
    suggested_intervention: Strategy | null;
    recommended_action: { type: string; concept?: string; text: string };
    reviews_due: { id: string; title: string; retention: number }[];
  };
  concepts: TwinConcept[];
  methods: { method: string; label: string; observations: number; mean_gain: number | null }[];
}
export interface Prediction {
  id: number; concept: string; title: string; strategy: string; strategy_label: string; baseline: number;
  predicted: number; basis: string; observed: number | null; error: number | null; at: string; resolved_at: string | null;
}
export interface TwinTimelineData {
  events: { id: number; concept: string; kind: string; source: string; text: string; at: string }[];
  versions: { version: number; reason: string; at: string; changes: { concept?: string; title?: string; field: string; from?: unknown; to?: unknown; count?: number }[] }[];
  predictions: Prediction[];
}
export interface PlanSummary { daily_minutes: number; total_minutes: number; days_needed: number; finish: string | null; feasible: boolean; slack_days: number | null }
export interface SimPlan { days: { date: string; items: { concept: string; title: string; minutes: number }[] }[]; more_days: number }
export interface SimResult {
  scenario: string; kind: "prediction"; headline: string; assumptions: string[];
  baseline?: PlanSummary; outcome?: PlanSummary; plan?: SimPlan;
  affected?: { id: string; title: string }[]; minutes_saved?: number; coverage_after?: string;
  priority_plan?: { id: string; title: string }[]; left_out?: { id: string; title: string }[];
  minutes_per_day_needed?: number | null; full_plan_feasible?: boolean; catch_up_minutes_per_day?: number | null;
  ranked?: { rank: number; id: string; title: string; p_known: number | null; minutes: number; ready: boolean; reason: string }[];
}
export type SimRequest = { scenario: "daily_minutes" | "skip" | "days_left" | "missed_sessions" | "order"; minutes?: number; concept?: string; days?: number; missed?: number };

export async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, { headers: { "Content-Type": "application/json" }, ...init });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try { const body = await res.json(); if (typeof body.detail === "string") message = body.detail; } catch { /* keep default */ }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

const post = <T,>(path: string, body?: unknown) => call<T>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined });
const put = <T,>(path: string, body: unknown) => call<T>(path, { method: "PUT", body: JSON.stringify(body) });
const patch = <T,>(path: string, body: unknown) => call<T>(path, { method: "PATCH", body: JSON.stringify(body) });
const L = (id: string) => `/api/learners/${id}`;

export interface Trial {
  experiment:"pitch"|"alias"; day:string; source:"mic"|"tone"; prediction:boolean; transfer:boolean;
  before:{known:number;observations:number;confidence:string}; midpoint?:Trial["before"]; after:Trial["before"]; version:number;
  target:string; topic:string; due:string; note:string; repeat?:boolean;
}
export type ModelStatus = { state: "ready" | "disabled" | "unavailable" | "unlisted"; model: string | null };
export interface Subject { id:string; title:string; area:string; resource:string; url:string }
export interface Answer {saved?:boolean;choice:number;correct:boolean;answer:number;why:string}
export interface Topic {
  id:string; subject:string; title:string; terms:string[]; prompt:string; lesson:string; example:string;
  estimate:{observations:number;p_known:number}; questions:(Question & {result?:Answer})[]
}
export interface LibraryData {subjects:Subject[]; lessons:Topic[]; target:string; recommended:string[]}
export interface TicketQ extends Question { answer:number; why:string; counts:number[]; confident_misses:number; unsure_correct:number }
export interface ExitTopic {id:string; subject:string; title:string; lesson:string; example?:string; questions:TicketQ[]}
export interface Ticket {id:number; subject:string; title:string; topic:string; closed:boolean; count:number; at:string; questions:TicketQ[]; review?:{chosen:number;answer:number;why:string}[]}
export interface PanelResult {id:number;skill:string;score:number;at:string;review:{label:string;q:string;score:number;elapsed:number;words:number;fillers:number;tip:string|null;gap:string|null;points:{point:string;status:string}[]}[]}
export interface PanelSetup {suggested:string;reason:string;options:{id:string;name:string;questions:{label:string;q:string}[];history:PanelResult[]}[]}
export type PanelAnswer={text:string;elapsed:number};
const ticketPath=(id:string,cls:number)=>L(id)+"/classes/"+cls+"/tickets";
export interface RecallCard {topic:string;title:string;subject:string;question:Question;reason:string;turn:number}
export interface RecallReview extends RecallCard {correct:boolean;choice:number;answer:number;why:string;confident:boolean;before:number;after:number;observations:number;confidence:string;due:string}
export interface RecallSession {day:string;goal:number;done:RecallReview[];week:{day:string;count:number}[];next:RecallCard|null;target:string;upcoming:{title:string;due:string}[]}
export interface Receipt {source:string;generated:boolean;cached:boolean;lang:string;ms:number}
export interface Suggestion {title:string;evidence:string;minutes:number;route:import("./screens").Screen}
export interface Advice extends Receipt {finish:string;selected:Suggestion;alternatives:Suggestion[]}
export interface PracticeTopic {id:string;title:string;group:string;prompt:string}
export interface Feedback extends Receipt {feedback:string;next:string;reference:string;metrics:null|{coverage:number;points:{label:string;status:string}[]}}
export interface TeachingPlan extends Receipt {title:string;className:string;mode:string;focus:{index:number;count:number;missed:number;confident:number;unsure:number;q:string;key:string;why:string;distractor:string|null};explain:string;pair:string;check:string}
export interface ChatReply {
  first_ms?:number;
  answer:string; source:string; generated:boolean; lang:string; ms:number; topic:string|null;
  title:string; evidence:string; reference:string;
  actions:{label:string;route:import("./screens").Screen}[]
}
async function chat(
  id: string, message: string, history: {question:string;answer:string}[],
  topic: string | null, signal: AbortSignal, onDraft: (text:string)=>void
): Promise<ChatReply> {
  const response = await apiFetch(L(id)+"/chat", {
    method:"POST", signal, body:JSON.stringify({message,history,topic}),
    headers: {"Content-Type":"application/json",Accept:"application/x-ndjson, application/json"}
  });
  if(!response.ok) throw Error("Chat unavailable");
  if(!response.headers.get("content-type")?.includes("application/x-ndjson")) return response.json();
  if(!response.body) throw Error("Missing chat response");
  const reader=response.body.getReader();
  const decoder=new TextDecoder();
  let buffer="", draft="";
  try {
    while (true) {
      const {value,done}=await reader.read();
      if(done) break;
      buffer+=decoder.decode(value,{stream:true});
      let end;
      while ((end=buffer.indexOf("\n"))!==-1) {
        const frame=JSON.parse(buffer.slice(0,end));
        buffer=buffer.slice(end+1);
        if(frame.result) return frame.result;
        if(typeof frame.delta==="string" && !signal.aborted) {
          draft+=frame.delta;
          onDraft(draft);
        }
      }
    }
    throw Error("Interrupted chat response");
  } finally {
    reader.releaseLock();
  }
}

export const api = {
  chat,
  advise:(id:string,minutes:number,goal:string)=>post<Advice>(L(id)+"/advisor",{minutes,goal}),
  practiceTopics:(id:string)=>call<{suggested:string;items:PracticeTopic[]}>(L(id)+"/advisor/practice"),
  assessDraft:(id:string,topic:string,text:string,previous?:string,followup?:string)=>post<Feedback>(L(id)+"/advisor/practice",{topic,text,previous,followup}),
  reteach:(id:string,cls:number,ticket:number)=>post<TeachingPlan>(L(id)+"/advisor/reteach/"+cls+"/"+ticket),
  recall:(id:string)=>call<RecallSession>(L(id)+"/recall"),
  saveRecall:(id:string,day:string,card:RecallCard,choice:number,confident:boolean)=>post<{session:RecallSession;review:RecallReview}>(L(id)+"/recall",{day,topic:card.topic,question:card.question.id,choice,confident}),
  recallCoach:(id:string,day:string,topic:string)=>post<{text:string;lang:string;source:string}>(L(id)+"/recall/"+day+"/"+topic+"/coach"),
  exitTopics:(id:string)=>call<{topics:ExitTopic[]}>(L(id)+"/exit-topics"),
  tickets:(id:string,cls:number)=>call<{students:number;items:Ticket[]}>(ticketPath(id,cls)),
  launchTicket:(id:string,cls:number,topic:string)=>post<{id:number}>(ticketPath(id,cls),{topic}),
  closeTicket:(id:string,cls:number,ticket:number)=>post(ticketPath(id,cls)+"/"+ticket+"/close"),
  answerTicket:(id:string,cls:number,ticket:number,answers:number[],confident:boolean[])=>post(ticketPath(id,cls)+"/"+ticket+"/reply",{answers,confident}),
  setupPanel:(id:string)=>call<PanelSetup>(L(id)+"/panel"),
  finishPanel:(id:string,skill:string,request_id:string,answers:PanelAnswer[])=>post<PanelResult>(L(id)+"/panel",{skill,request_id,answers}),
  drill:(id:string,round:number)=>post<{text:string;source:string}>(L(id)+"/panel/"+round+"/drill"),
  library: (id:string) => call<LibraryData>(L(id)+"/library"),
  modelStatus: () => call<ModelStatus>("/api/ai/status"),
  lab: (id:string, body:{experiment:Trial["experiment"]; source:Trial["source"]; initial:number;transfer:number}) => post<Trial>(L(id)+"/lab",body),
  labHistory: (id:string)=>call<{items:Trial[]}>(L(id)+"/lab"),
  focus: (id:string, session_id:string, seconds:number, interruptions:number) => post<{minutes:number}>(L(id)+"/focus",{session_id,seconds,interruptions}),
  practice: (id:string, source:"tutor"|"lecture"|"library", source_id:number, question:string, choice:number) => post<{choice:number;correct:boolean;answer:number;why:string}>(L(id)+"/practice",{source,source_id,question,choice}),
  createLearner: (body: { name: string; role: string; language: string; exam_date?: string; daily_minutes?: number; profile?: Record<string, unknown> }) =>
    post<Learner>("/api/learners", body),
  updateLearner: (id: string, body: Partial<Pick<Learner, "name" | "language" | "exam_date" | "daily_minutes">> & { profile?: Record<string, unknown> }) =>
    patch<Learner>(L(id), body),
  deleteMyData: (id: string) => call<{ deleted: boolean }>(L(id), { method: "DELETE" }),
  tracks: () => call<{ tracks: Track[] }>("/api/tracks"),
  suggestTrack: (goal: string) => post<{ suggestions: { id: string; name: string; installed: boolean; matched: string[] }[]; method: string }>("/api/tracks/suggest", { goal }),
  learner: (id: string) => call<Learner>(L(id)),
  demoSeed: (id: string) => post<Roadmap>(`${L(id)}/demo-seed`),
  roadmap: (id: string) => call<Roadmap>(`${L(id)}/roadmap`),
  diagnostic: (id: string) => call<{ questions: Question[] }>(`${L(id)}/diagnostic`),
  submitDiagnostic: (id: string, answers: Record<string, number>) => post<{ mastery: Record<string, number> }>(`${L(id)}/diagnostic`, { answers }),
  trace: (id: string, concept: string) => call<Trace>(`${L(id)}/trace/${concept}`),
  lesson: (id: string, concept: string, method?: string) => call<Lesson>(`${L(id)}/lesson/${concept}${method ? `?method=${method}` : ""}`),
  explain: (id: string, concept: string, transcript: string, requestId: string) =>
    post<ExplainResponse>(`${L(id)}/explain`, { request_id: requestId, concept, transcript }),
  startQuiz: (id: string, concept: string) => post<QuizStart>(`${L(id)}/quiz/${concept}`),
  answer: (id: string, session_id: number, question_id: string, choice: number) =>
    post<QuizStep>(`${L(id)}/quiz-answer`, { session_id, question_id, choice }),
  agent: (id: string) => call<{ actions: AgentAction[]; transitions: { concept: string; state: string; mastery: number; reason: string; at: string }[] }>(`${L(id)}/agent`),
  decide: (id: string, actionId: number, accept: boolean) => post<{ status: string }>(`${L(id)}/agent/${actionId}`, { accept }),
  plan: (id: string) => call<{ items: PlanItem[] }>(`${L(id)}/plan`),
  device: (id: string) => call<DeviceState>(`${L(id)}/device`),
  setDevice: (id: string, d: Omit<DeviceState, "routing">) => call<DeviceState>(`${L(id)}/device`, { method: "PUT", body: JSON.stringify(d) }),
  inference: (id: string) => call<InferenceLog>(`${L(id)}/inference`),
  twin: (id: string) => call<Twin>(`${L(id)}/twin`),
  twinTimeline: (id: string) => call<TwinTimelineData>(`${L(id)}/twin/timeline`),
  interventions: (id: string, concept: string) => call<Interventions>(`${L(id)}/twin/interventions/${concept}`),
  chooseIntervention: (id: string, concept: string, strategy: string) =>
    post<Prediction>(`${L(id)}/twin/interventions/${concept}`, { strategy }),
  simulate: (id: string, body: SimRequest) => post<SimResult>(`${L(id)}/twin/simulate`, body),
  setDailyMinutes: (id: string, daily_minutes: number) =>
    call<Learner>(`${L(id)}/twin/settings`, { method: "PUT", body: JSON.stringify({ daily_minutes }) }),
  twinActivity: (id: string, concept: string) => post<{ recorded: boolean }>(`${L(id)}/twin/activity`, { concept, kind: "simulation" }),
  hardware: (id: string) => call<Hardware>(`${L(id)}/hardware`),
  // student
  mentor: (id: string) => call<Mentor>(`${L(id)}/mentor`),
  external: (id: string, app: string, minutes: number) => post<{ recorded: boolean }>(`${L(id)}/mentor/external`, { app, minutes }),
  planDone: (id: string, itemId: number) => post<{ done: boolean }>(`${L(id)}/plan/${itemId}/done`),
  dailyCheck: (id: string) => post<DailyCheck>(`${L(id)}/daily-check`, {}),
  notifications: (id: string) => call<{ items: Note[] }>(`${L(id)}/notifications`),
  notificationsRead: (id: string) => post<{ ok: boolean }>(`${L(id)}/notifications/read`),
  flashcards: (id: string) => call<{ due: Card[]; all: Card[]; algorithm: string }>(`${L(id)}/flashcards`),
  reviewCard: (id: string, card: string, grade: number) => post<{ next_due: string; interval: number; ef: number }>(`${L(id)}/flashcards/${card}`, { grade }),
  snapProblems: (id: string) => call<{ problems: SnapProblem[]; note: string }>(`${L(id)}/snap/problems`),
  snapCheck: (id: string, problem: string, working: string, reveal = false) => post<SnapResult>(`${L(id)}/snap/${problem}`, { working, reveal }),
  tutor: (id: string, question: string, concept?: string) => post<TutorAnswer>(`${L(id)}/tutor`, { question, concept: concept || null }),
  tutorHistory: (id: string) => call<{ messages: { role: string; text: string; sources: { label: string }[]; at: string }[] }>(`${L(id)}/tutor`),
  lecture: (id: string, title: string, transcript: string) => post<{ id: number; title: string; notes: LectureNotes; route: Route }>(`${L(id)}/lectures`, { title, transcript }),
  lectures: (id: string) => call<{ items: { id: number; title: string; notes: LectureNotes; at: string }[] }>(`${L(id)}/lectures`),
  reminders: (id: string) => call<{ settings: ReminderSettings; outbox: Outbox[]; note: string }>(`${L(id)}/reminders`),
  setReminders: (id: string, s: Omit<ReminderSettings, "stopped" | "last_whatsapp">) => put<ReminderSettings>(`${L(id)}/reminders`, s),
  inbound: (id: string, text: string) => post<{ reply: string; settings: ReminderSettings }>(`${L(id)}/reminders/inbound`, { text }),
  // classes (both roles)
  classes: (id: string) => call<{ items: ClassInfo[] }>(`${L(id)}/classes`),
  createClass: (id: string, name: string, subject: string) => post<ClassInfo>(`${L(id)}/classes`, { name, subject }),
  joinClass: (id: string, code: string) => post<ClassInfo>(`${L(id)}/classes/join`, { code }),
  classDetail: (id: string, cls: number) => call<{ class: ClassInfo; posts: Post[] }>(`${L(id)}/classes/${cls}`),
  createPost: (id: string, cls: number, body: { kind: string; title: string; body?: string; concept?: string | null; due?: string | null }) =>
    post<Post>(`${L(id)}/classes/${cls}/posts`, body),
  shareCard: (id: string, cls: number, card_id: number) => post<Post>(`${L(id)}/classes/${cls}/share-card`, { card_id }),
  test: (id: string, cls: number, post_id: number) => call<{ id: number; title: string; questions: Question[] }>(`${L(id)}/classes/${cls}/tests/${post_id}`),
  submitTest: (id: string, cls: number, post_id: number, answers: Record<string, number>) =>
    post<{ score: number; correct?: number; total?: number; already_submitted?: boolean; answers?: Record<string, { answer: number; why: string }> }>(`${L(id)}/classes/${cls}/tests/${post_id}`, { answers }),
  dashboard: (id: string, cls: number) => call<ClassDashboard>(`${L(id)}/classes/${cls}/dashboard`),
  startAttendance: (id: string, cls: number) => post<{ session_id: number }>(`${L(id)}/classes/${cls}/attendance`),
  attendanceCode: (id: string, cls: number, sid: number) => call<AttendanceCode>(`${L(id)}/classes/${cls}/attendance/${sid}`),
  stopAttendance: (id: string, cls: number, sid: number) => post<{ active: boolean }>(`${L(id)}/classes/${cls}/attendance/${sid}/stop`),
  checkIn: (id: string, code: string) => post<{ checked_in: boolean; class: string }>(`${L(id)}/attendance/check-in`, { code }),
  // teacher
  makeCard: (id: string, concept: string) => post<TeachCard>(`${L(id)}/teach-cards`, { concept }),
  editCard: (id: string, card: number, body: { core_idea?: string; keywords?: string[] }) => patch<TeachCard>(`${L(id)}/teach-cards/${card}`, body),
  approveCard: (id: string, card: number) => post<TeachCard>(`${L(id)}/teach-cards/${card}/approve`),
  cards: (id: string) => call<{ items: TeachCard[] }>(`${L(id)}/teach-cards`),
  gradeSheet: (id: string, body: { student_name: string; concept: string; max_marks: number; answer_text: string }) => post<Sheet>(`${L(id)}/grading`, body),
  sheets: (id: string) => call<{ items: Sheet[]; agreement: Agreement }>(`${L(id)}/grading`),
  approveSheet: (id: string, sheet: number, final: number) => post<Sheet>(`${L(id)}/grading/${sheet}/approve`, { final }),
  openRoom: (id: string, title: string, concept: string, note: string) => post<Room>(`${L(id)}/pocket`, { title, concept, note }),
  room: (id: string, room: number) => call<Room>(`${L(id)}/pocket/rooms/${room}`),
  closeRoom: (id: string, room: number) => post<Room>(`${L(id)}/pocket/rooms/${room}/close`),
  joinRoom: (id: string, code: string) => call<{ id: number; code: string; title: string; note: string; questions: Question[]; my_answers: Record<string, number> }>(`${L(id)}/pocket/join/${code}`),
  answerRoom: (id: string, code: string, question_id: string, choice: number) => post<{ correct: boolean; answer: number; why: string }>(`${L(id)}/pocket/join/${code}`, { question_id, choice }),
  // interview
  interview: (id: string) => call<Interview>(`${L(id)}/interview`),
  useJob: (id: string, text: string) => post<Interview & { method: string }>(`${L(id)}/interview/job`, { text }),
  setSkills: (id: string, skills: string[]) => put<Interview>(`${L(id)}/interview/skills`, { skills }),
  skillQuiz: (id: string, skill: string) => call<{ skill: string; questions: Question[] }>(`${L(id)}/interview/quiz/${skill}`),
  submitSkillQuiz: (id: string, skill: string, answers: Record<string, number>) => post<Interview & { score: number; review: { id: string; answer: number; why: string }[] }>(`${L(id)}/interview/quiz/${skill}`, { answers }),
  mock: (id: string, skill: string) => call<{ skill: string; question: string; key_points: { id: string; text: string; weight: number }[] }>(`${L(id)}/interview/mock/${skill}`),
  mockAnswer: (id: string, skill: string, transcript: string, seconds?: number | null) =>
    post<Interview & { result: ExplainResponse["result"]; delivery: Delivery; follow_up: FollowUp | null }>(`${L(id)}/interview/mock/${skill}`, { transcript, seconds: seconds ?? null }),
  followUpAnswer: (id: string, skill: string, point_id: string, transcript: string, seconds?: number | null) =>
    post<{ result: ExplainResponse["result"]; delivery: Delivery; point: string }>(`${L(id)}/interview/mock/${skill}/follow-up`, { point_id, transcript, seconds: seconds ?? null }),
  resumeCheck: (id: string, resume: string, job?: string) => post<ResumeMatch>(`${L(id)}/interview/resume`, { resume, job: job || null }),
  stories: (id: string) => call<{ items: Story[]; coverage: { covered: string[]; missing: string[]; all: string[] } }>(`${L(id)}/interview/stories`),
  addStory: (id: string, s: StoryDraft) => post<Story>(`${L(id)}/interview/stories`, s),
  editStory: (id: string, sid: number, s: StoryDraft) => put<Story>(`${L(id)}/interview/stories/${sid}`, s),
  deleteStory: (id: string, sid: number) => call<{ deleted: boolean }>(`${L(id)}/interview/stories/${sid}`, { method: "DELETE" }),
  matchStory: (id: string, question: string) => post<{ question_competencies: string[]; stories: Story[]; note: string | null }>(`${L(id)}/interview/stories/match`, { question }),
  hr: (id: string) => call<{ questions: HRQuestion[] }>(`${L(id)}/interview/hr`),
  hrAnswer: (id: string, qid: string, transcript: string, seconds?: number | null) =>
    post<{ result: ExplainResponse["result"]; delivery: Delivery }>(`${L(id)}/interview/hr/${qid}`, { transcript, seconds: seconds ?? null }),
  readiness: (id: string) => call<Readiness>(`${L(id)}/interview/readiness`),
  // teacher insights
  insights: (id: string, cls: number) => call<Insights>(`${L(id)}/classes/${cls}/insights`),
  assignGroup: (id: string, cls: number, body: { concept: string; learner_ids: string[]; title: string; kind?: string; body?: string }) =>
    post<Post & { group: string[] }>(`${L(id)}/classes/${cls}/groups/assign`, body),
  earlyWarning: (id: string, cls: number) => call<{ students: WarningRow[]; note: string }>(`${L(id)}/classes/${cls}/early-warning`),
  nudge: (id: string, cls: number, sid: string, message = "") => post<{ sent: boolean; text: string }>(`${L(id)}/classes/${cls}/students/${sid}/nudge`, { message }),
  itemAnalysis: (id: string, cls: number, post_id: number) => call<ItemAnalysis>(`${L(id)}/classes/${cls}/tests/${post_id}/analysis`),
  guardianReport: (id: string, cls: number, sid: string) => call<GuardianReport>(`${L(id)}/classes/${cls}/students/${sid}/report`),
  sendReport: (id: string, cls: number, sid: string, guardian_phone: string, consent: boolean, note: string) =>
    post<{ status: string; text: string; note: string }>(`${L(id)}/classes/${cls}/students/${sid}/report/send`, { guardian_phone, consent, note }),
  placement: (id: string, cls: number) => call<Placement>(`${L(id)}/classes/${cls}/placement`),
  courses: (id: string) => call<{ items: ({ skill: string } & CourseLinks)[]; online: boolean; note: string }>(`${L(id)}/interview/courses`),
};

// ---- types for the feature endpoints ----
export interface Track { id: string; name: string; group: string; installed: boolean }
export interface Hardware {
  simulated: boolean; current_backend: string | null; active_model: string | null; internet: boolean; battery: number; charging: boolean;
  thermal: string; app_memory_mb: string; free_memory_mb: number; tokens_per_second: string;
  latency_ms: { last: number | null; average: number | null; note: string };
  counts: { local: number; cloud: number; queued: number; total: number };
  history: { backend: string; latencies: number[] }[]; npu: { verified: boolean; reason: string };
  model_manager: { model: string; state: string; idle_seconds: number | null; rule: string };
  validator: { total: number; pass?: number; fell_back?: number; fixed?: number; blocked?: number; pass_rate: number | null };
  sync_queue: { id: number; task: string; status: string; at: string; done_at: string | null }[];
  output_caps: Record<string, number | null>;
}
export interface Mentor {
  exam: { track: string; date: string | null; days_left: number | null; source_url: string | null };
  streak: { current: number; longest: number; today_done: boolean; freezes_used: string[] }; streak_rule: string;
  today: { focus_seconds: number; minutes: number; goal: number }; heatmap: { date: string; minutes: number }[];
  levels: { overall: number; overall_level: string | null; concepts: { id: string; title: string; mastery: number | null; level: string | null }[] };
  plan: { id: number; concept: string; title: string; kind: string; minutes: number; day: string; note: string; overdue: boolean }[];
  flashcards_due: number; external_week: { app: string; minutes: number }[]; unread_notifications: number; demo_data: boolean;
}
export interface DailyCheck { notifications: string[]; agent_actions: { tool: string; reason: string }[]; whatsapp: { status: string; reason: string; text?: string } | null }
export interface Note { id: number; kind: string; text: string; read: boolean; at: string }
export interface Card { id: string; concept: string; concept_title: string; front: string; back: string; due: string; interval: number; reps: number; ef: number; is_due: boolean }
export interface SnapProblem { id: string; concept: string; concept_title: string; question: string; steps: number }
export interface SnapResult {
  solved: boolean; matched: { n: number; line: number }[]; wrong_step: number | null; wrong_line?: number | null; wrong_line_text?: string | null;
  hint?: string; trap?: string | null; tries: number; solution: { steps: string[]; answer: string } | null; concept_title: string; route: Route;
}
export interface TutorAnswer {
  inference: { model: string | null; source: "generation" | "cache" | "pack"; elapsed_ms: number };
  id: number; answer: string; sources: { label: string; concept: string; score: number }[]; method: string; check_question: (Question & { concept: string }) | null; route: Route; would_run_on: string }
export interface LectureNotes { cards?:{id:string; front:string; back:string}[]; summary: string[]; key_terms: string[]; concepts: { id: string; title: string }[]; quiz: (Question & { concept: string })[]; words: number; method: string; cloud_summary: string | null }
export interface ReminderSettings { whatsapp_opt_in: boolean; phone: string | null; is_minor: boolean; guardian_consent: boolean; quiet_start: number; quiet_end: number; stopped: boolean; last_whatsapp: string | null }
export interface Outbox { id: number; template: string; text: string; status: string; send_after: string | null; at: string }
export interface ClassInfo { id: number; name: string; subject: string; join_code: string | null; members: number; teacher: string; is_teacher: boolean }
export interface Post { id: number; kind: string; title: string; body: string; concept: string | null; concept_title: string | null; due: string | null; at: string; questions: number; done?: boolean; submitted?: number | null; results?: { submitted: number; average: number | null } }
export interface ClassDashboard {
  class: ClassInfo; assignments: number; attendance_sessions: number;
  students: { id: string; name: string; streak: number; minutes_7d: number; weak_topics: string[]; assignments_done: number; attendance: number }[];
  help_requests: { id: number; text: string; read: boolean; at: string }[];
}
export interface AttendanceCode { active: boolean; code: string | null; expires_in: number; qr_payload: string | null; present: { name: string; at: string }[] }
export interface TeachCard {
  id: number; concept: string; source: string; status: string; at: string; route?: Route;
  card: { title: string; core_idea: string; keywords: string[]; shortcuts: { rule: string; applies_when: string; fails_when: string }[];
          misconceptions: string[]; analogies: string[]; class_flow: { minutes: number; step: string }[]; check_questions: Question[] };
}
export interface Sheet { id: number; student_name: string; concept: string; concept_title: string; max_marks: number; answer_text: string; suggested: number | null; final: number | null; status: string; detail: { rubric_score?: number; points?: PointResult[]; weakest?: string | null; misconceptions?: string[] }; route?: Route }
export interface Room { id: number; code: string; title: string; open: boolean; note: string; participants: number; transport: string; questions: { id: string; q: string; answered: number; correct: number; choices: number[] }[] }
export interface CourseLinks { free: { name: string; url: string; hint: string }[]; paid: { name: string; url: string; hint: string }[] }
export interface SkillRow { id: string; name: string; matched: string[]; quiz_score: number | null; mock_score: number | null; gap: number | null; links: CourseLinks }
export interface Interview {
  target_job?: string | null; interview_date?: string | null; job_text?: string | null; skills: SkillRow[];
  plan: { days_left: number | null; hours_per_day: number; total_hours?: number; items: { skill: string; hours: number; focus: string }[]; rule?: string };
  sample_jobs?: { id: string; title: string; text: string }[]; job_search?: { name: string; url: string }[]; catalogue?: { id: string; name: string }[];
}

export function newRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}


// ---- teacher insights and interview extensions ----
export interface Agreement { approved: number; within_10pct?: number; mean_change_pct?: number; note: string }
export interface Insights {
  class: { id: number; name: string }; students: number; headline: string; note: string; route: Route;
  chain: { id: string; title: string; share: number; students: { id: string; name: string; focus: string }[] }[];
  mastered_all: { id: string; name: string }[];
  misconceptions: { concept: string; title: string; label: string; count: number; students: string[] }[];
  matrix: { concepts: { id: string; title: string }[]; rows: { id: string; name: string; cells: { concept: string; status: Status; mastery: number | null }[] }[] };
}
export interface WarningRow { id: string; name: string; level: "act" | "watch" | "ok"; nudged_today: boolean; signals: { kind: string; level: string; text: string }[] }
export interface ItemAnalysis {
  test: { id: number; title: string; concept: string }; submitted: number; average: number | null; kr20: number | null; note: string;
  items: { id: string; q: string; p_correct: number | null; discrimination: number | null; choices: number[]; answer: number; options: string[];
           common_wrong: { option: string; count: number; idea: string } | null; flags: string[] }[];
}
export interface GuardianReport {
  student: string; teacher: string; period: string; streak: number; minutes_30d: number; active_days_30d: number;
  attendance: { present: number; sessions: number }; concepts: { title: string; mastery: number | null; level: string | null; status: Status }[];
  tests: { title: string; score: number }[]; next_focus: string | null; summary: string[]; demo_data: boolean;
}
export interface Placement {
  note: string;
  candidates: { id: string; name: string; target_job: string | null; days_left: number | null; readiness: number;
                parts: { skills: number; stories: number; hr: number }; skills: { name: string; gap: number | null }[]; stories: number; mock_attempts: number }[];
  cohort_skills: { skill: string; candidates: number; untested: number; average_gap: number | null }[];
}
export interface Delivery {
  words: number; seconds: number | null; wpm: number | null; pace: string | null; fillers: { word: string; count: number }[];
  filler_per_100_words: number; hedges: { phrase: string; count: number }[]; longest_sentence_words: number;
  i_vs_we: { i: number; we: number }; tips: string[]; note: string;
}
export interface FollowUp { point_id: string; point: string; question: string }
export interface ResumeMatch {
  job_skills: { id: string; name: string }[]; coverage: number; note: string; bullets_ok: number;
  matched: { id: string; name: string; evidence: "shown" | "listed only"; proof: string | null }[];
  missing: { id: string; name: string }[]; extra: { id: string; name: string }[];
  bullets: { line: string; issues: string[]; ok: boolean }[];
}
export interface StoryDraft { title: string; situation: string; task: string; action: string; result: string }
export interface Story extends StoryDraft { id: number; competencies: string[]; at: string; check: { issues: string[]; complete: boolean; spoken_seconds: number; words: Record<string, number> } }
export interface HRQuestion { id: string; q: string; why: string; frame: string[]; pitfalls: string[]; key_points: { id: string; text: string }[]; last_score: number | null }
export interface Readiness {
  readiness: { value: number; parts: { skills: number; stories: number; hr: number }; rule: string; note: string };
  history: { at: string; skill: string; name: string; score: number; kind: string; fillers: number | null }[];
  next: { skill: string; id: string; why: string } | null; days_left: number | null;
}
