import { useState } from "react";
import { api, type Question } from "./api";
import { ErrorBox } from "./ui";

export function Practice({
  id,
  source,
  sourceId,
  q,
  saved,
  onAnswer,
}: {
  id: string;
  source: "tutor" | "lecture" | "library";
  saved?: import("./api").Answer;
  onAnswer?: () => void;
  sourceId: number;
  q: Question;
}) {
  const [answer, show] = useState<import("./api").Answer | undefined>(saved || q.result);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  async function choose(k: number) {
    wait(true);
    fail("");
    try {
      const first = await api.practice(id, source, sourceId, q.id, k);
      show({ ...first, saved: first.choice !== k });
      onAnswer?.();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="check-q">
      <strong>{q.q}</strong>
      {q.options.map((o, k) => (
        <button
          key={k}
          className={"option small " + (answer?.answer === k ? "right" : answer?.choice === k ? "wrong" : "")}
          disabled={busy || !!answer}
          onClick={() => choose(k)}
        >
          {o}
        </button>
      ))}
      {answer && (
        <span role="status">
          {answer.saved && "Showing your earlier first attempt. "}
          {answer.correct ? "Correct. " : "Review this one. "}
          {answer.why} Your twin uses your first answer to estimate recall.
        </span>
      )}
      <ErrorBox error={error} />
    </div>
  );
}
