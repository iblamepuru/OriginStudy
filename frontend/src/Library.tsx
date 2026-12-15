import { useState, useEffect } from "react";
import {
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Search,
  BookMarked,
  Baby,
  Calculator,
  Cpu,
  CircuitBoard,
  Cog,
  Building2,
  BrainCircuit,
  Atom,
  FlaskConical,
  Leaf,
  Landmark,
  Map,
  ScrollText,
  Coins,
  ChartLine,
  Languages,
  Puzzle,
  Sprout,
  ListChecks,
  LibraryBig,
  MessagesSquare,
} from "lucide-react";
import { api, type Learner, type LibraryData, type Topic, type Subject } from "./api";
import type { Nav } from "./screens";
import { Practice } from "./Practice";
import { ErrorBox, Loading, ListenButton } from "./ui";
import "./library.css";

const icons: Record<string, typeof Cpu> = {
  cs: Cpu,
  ai: BrainCircuit,
  me: Cog,
  ee: CircuitBoard,
  ce: Building2,
  math: Calculator,
  physics: Atom,
  chem: FlaskConical,
  bio: Leaf,
  english: Languages,
  quant: ListChecks,
  logic: Puzzle,
  history: ScrollText,
  geo: Map,
  civics: Landmark,
  eco: ChartLine,
  accounts: Coins,
  basics: Baby,
  evs: Sprout,
};
const areas = ["Engineering", "Science & maths", "Exam skills", "Social studies", "Commerce", "School basics"];
export function isCore(l: Learner) {
  return (l.profile.exam_target || l.track) === "gate-ece";
}
export function useLibrary(id: string) {
  const [data, set] = useState<LibraryData>();
  const [error, fail] = useState("");
  const [count, bump] = useState(0);
  useEffect(() => {
    let active = true;
    api
      .library(id)
      .then((r) => {
        if (active) set(r);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [id, count]);
  return { data, error, reload: () => bump((n) => n + 1) };
}
function SubjectIcon({ subject }: { subject: Subject }) {
  const Icon = icons[subject.id] || BookOpen;
  return (
    <span className={"subject-symbol shade-" + areas.indexOf(subject.area)}>
      <Icon size={21} />
    </span>
  );
}
function stats(rows: Topic[]) {
  const qs = rows.flatMap((c) => c.questions);
  return {
    total: qs.length,
    answered: qs.filter((q) => q.result).length,
    correct: qs.filter((q) => q.result?.correct).length,
  };
}
function sorted(data: LibraryData) {
  const rank = (id: string) => {
    const n = data.recommended.indexOf(id);
    return n < 0 ? 100 : n;
  };
  return [...data.subjects].sort((a, b) => rank(a.id) - rank(b.id));
}
function next(data: LibraryData) {
  const list = sorted(data)
    .filter((s) => data.recommended.includes(s.id))
    .flatMap((s) => data.lessons.filter((l) => l.subject === s.id));
  return (
    list.find((c) => c.questions.some((q) => !q.result)) ||
    list.find((c) => c.questions.some((q) => !q.result?.correct)) ||
    list[0]
  );
}
export function LibraryLink({ nav }: { nav: Nav }) {
  return (
    <button className="bare panel library-link" onClick={() => nav.go({ name: "library" })}>
      <span className="subject-symbol">
        <LibraryBig size={22} />
      </span>
      <span className="grow">
        <b>Study library</b>
        <small>19 subjects · 42 lessons · 84 questions</small>
      </span>
      <ChevronRight size={20} />
    </button>
  );
}
export function TrackPanels({ learner, nav }: { learner: Learner; nav: Nav }) {
  const { data, error } = useLibrary(learner.id);
  if (!data) return error ? <ErrorBox error={error} /> : <Loading />;
  const lesson = next(data),
    subject = data.subjects.find((s) => s.id === lesson.subject)!;
  return (
    <>
      <section className="panel track-next">
        <div className="row">
          <SubjectIcon subject={subject} />
          <b>{subject.title}</b>
        </div>
        <h2>{lesson.title}</h2>
        <span className="muted">{lesson.prompt}</span>
        <button className="btn" onClick={() => nav.go({ name: "library", topic: lesson.id })}>
          {lesson.questions.every((q) => q.result) ? "Review lesson" : "Study next"} <ChevronRight size={17} />
        </button>
      </section>
      <section className="panel track-plan">
        <h2>Subjects for {data.target}</h2>
        {sorted(data)
          .filter((s) => data.recommended.includes(s.id))
          .map((s) => {
            const progress = stats(data.lessons.filter((c) => c.subject === s.id));
            return (
              <button
                className="bare subject-row"
                key={s.id}
                onClick={() => nav.go({ name: "library", subject: s.id })}
              >
                <SubjectIcon subject={s} />
                <b className="grow">{s.title}</b>
                <small>
                  {progress.answered}/{progress.total} tried
                </small>
                <ChevronRight size={16} />
              </button>
            );
          })}
      </section>
    </>
  );
}
export function LibraryProgress({ id, nav }: { id: string; nav: Nav }) {
  const { data, error } = useLibrary(id);
  if (!data) return error ? <ErrorBox error={error} /> : <Loading />;
  const rows = data.lessons
    .filter((c) => c.estimate.observations)
    .sort((a, b) => a.estimate.p_known - b.estimate.p_known);
  if (!rows.length) return <LibraryLink nav={nav} />;
  const score = stats(rows);
  return (
    <section className="card">
      <div className="row between">
        <b>Library progress</b>
        <button className="bare text-link" onClick={() => nav.go({ name: "library" })}>
          All subjects
        </button>
      </div>
      <span>
        {score.correct} correct in {score.answered} first attempts
      </span>
      <small className="muted">
        Estimates include daily recall. First attempts count only lesson questions. Topics with few answers have limited evidence.
      </small>
      {rows.map((c) => (
        <button key={c.id} className="bare subject-row" onClick={() => nav.go({ name: "library", topic: c.id })}>
          <b className="grow">{c.title}</b>
          <small>{Math.round(c.estimate.p_known * 100)}% estimated · {c.estimate.observations} {c.estimate.observations === 1 ? "check" : "checks"}</small>
          <ChevronRight size={16} />
        </button>
      ))}
    </section>
  );
}
export function Library({
  learner,
  nav,
  subject,
  topic,
}: {
  learner: Learner;
  nav: Nav;
  subject?: string;
  topic?: string;
}) {
  const { data, error, reload } = useLibrary(learner.id);
  const [term, search] = useState("");
  const [category, categoryTo] = useState("All");
  if (!data || error) return error ? <ErrorBox error={error} /> : <Loading />;
  const lesson = data.lessons.find((c) => c.id === topic);
  const group = data.subjects.find((s) => s.id === (lesson?.subject || subject));
  if (group) {
    const list = data.lessons.filter((c) => c.subject === group.id);
    const following = list[list.findIndex((l) => l.id === topic) + 1];
    return (
      <div className="screen library">
        <div className="row between">
          <span className="row">
            <SubjectIcon subject={group} />
            <b>{group.title}</b>
          </span>
          <button className="bare text-link" onClick={() => nav.go({ name: "library" })}>
            All subjects
          </button>
        </div>
        {lesson ? (
          <article className="card library-read">
            <h2>{lesson.title}</h2>
            <p>{lesson.lesson}</p>
            <div className="library-example">
              <b>Worked example</b>
              <p>{lesson.example}</p>
            </div>
            <div className="row wrap">
              <ListenButton text={lesson.lesson + " " + lesson.example} lang="en" />
              <button
                className="btn small outline"
                onClick={() => nav.go({ name: "tutor", topic: lesson.id, prompt: lesson.prompt })}
              >
                <MessagesSquare size={16} />
                Ask AI tutor
              </button>
              <button className="btn small outline" onClick={()=>nav.go({name:"workshop",topic:lesson.id})}>Try AI viva</button>
            </div>
            <h3>Check your understanding</h3>
            <small className="muted">
              Your first answer counts once across the library, tutor and notes. Each new answer adds one study
              minute.
            </small>
            {lesson.questions.map((q) => (
              <Practice
                key={q.id}
                id={learner.id}
                q={q}
                source="library"
                sourceId={0}
                saved={q.result}
                onAnswer={reload}
              />
            ))}
            {lesson.questions.some(q=>q.result && !q.result.correct) && <button className="btn outline" onClick={()=>nav.go({name:"recall"})}>Open daily recall</button>}
            <button
              className="btn"
              onClick={() =>
                nav.go(
                  following ? { name: "library", topic: following.id } : { name: "library", subject: group.id },
                )
              }
            >
              {following ? "Next lesson" : "See all lessons"} <ChevronRight size={17} />
            </button>
          </article>
        ) : (
          <section className="card">
            <h2>Lessons</h2>
            {list.map((c) => (
              <button
                key={c.id}
                className="bare subject-row"
                onClick={() => nav.go({ name: "library", topic: c.id })}
              >
                <BookOpen size={18} />
                <span className="grow">
                  <b>{c.title}</b>
                  <small>{c.prompt}</small>
                </span>
                <small>
                  {stats([c]).answered}/{c.questions.length}
                </small>
                <ChevronRight size={16} />
              </button>
            ))}
          </section>
        )}
        <a className="panel reading-link" href={group.url} target="_blank" rel="noreferrer">
          <BookMarked size={20} />
          <span className="grow">
            <small>Further reading</small>
            <b>{group.resource}</b>
          </span>
          <ArrowUpRight size={17} />
        </a>
      </div>
    );
  }
  const query = term.trim().toLocaleLowerCase();
  const groups = sorted(data).filter(
    (s) =>
      category === "All" || category === s.area || (category === "For you" && data.recommended.includes(s.id)),
  );
  const visible = groups
    .map((s) => {
      const matches = [s.title, s.area, s.resource].join(" ").toLowerCase().includes(query);
      return {
        s,
        lessons: data.lessons.filter(
          (l) =>
            l.subject === s.id &&
            (matches || [l.title, l.prompt, ...l.terms].join(" ").toLowerCase().includes(query)),
        ),
      };
    })
    .filter((g) => g.lessons.length);
  return (
    <div className="screen library">
      <div className="library-search">
        <Search size={19} />
        <input
          value={term}
          onChange={(e) => search(e.target.value)}
          placeholder="Find a subject or topic"
          aria-label="Search library"
        />
      </div>
      <div className="subject-filters">
        {["All", "For you", ...areas].map((a) => (
          <button className="bare" aria-pressed={category === a} key={a} onClick={() => categoryTo(a)}>
            {a}
          </button>
        ))}
      </div>
      <div className="row between">
        <b>{category === "For you" ? "For " + data.target : visible.length + " subjects"}</b>
        <small className="muted">{visible.reduce((n, g) => n + g.lessons.length, 0)} lessons · English</small>
      </div>
      {!visible.length && (
        <button
          className="btn outline"
          onClick={() => {
            search("");
            categoryTo("All");
          }}
        >
          No lessons found · Clear filters
        </button>
      )}
      <div className="subject-grid">
        {visible.map(({ s, lessons }) => {
          const score = stats(lessons);
          return (
            <section className="panel subject-card" key={s.id}>
              <div className="row">
                <SubjectIcon subject={s} />
                <div>
                  <h3>{s.title}</h3>
                  <small>{data.recommended.includes(s.id) ? "For " + data.target : s.area}</small>
                </div>
              </div>
              <div>
                {lessons.map((l) => (
                  <button
                    key={l.id}
                    className="bare subject-row"
                    onClick={() => nav.go({ name: "library", topic: l.id })}
                  >
                    <span className="grow">{l.title}</span>
                    {stats([l]).answered > 0 && (
                      <small>
                        {stats([l]).correct}/{l.questions.length} correct
                      </small>
                    )}
                    <ChevronRight size={15} />
                  </button>
                ))}
              </div>
              <button className="bare text-link" onClick={() => nav.go({ name: "library", subject: s.id })}>
                {score.answered ? score.answered + "/" + score.total + " tried · " : ""}Lessons & resources{" "}
                <ArrowUpRight size={15} />
              </button>
            </section>
          );
        })}
      </div>
      <a href="/revision.html" className="btn outline">
        Open offline revision
      </a>
    </div>
  );
}
