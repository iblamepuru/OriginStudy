import { stopVoice } from "./platform";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  Lightbulb,
  LoaderCircle,
  MessageCircle,
  Mic,
  Plus,
  Route,
  Sparkles,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { api, type ChatReply, type Learner } from "./api";
import type { Nav } from "./screens";
import { speak, useSpeech } from "./speech";
import "./assistant.css";

const roles = {
  student: {
    title: "Study assistant",
    lead: "What are you working on?",
    intro: "Ask about a concept, work through an example or decide what to revise.",
    starters: [
      "What should I study next?",
      "Explain photosynthesis in simple terms.",
      "Quiz me on binary search.",
    ],
    hints: ["Give me an example.", "Quiz me on this."],
  },
  teacher: {
    title: "Teaching assistant",
    lead: "What are you teaching today?",
    intro: "Explore a class result, plan an activity or check what your students understood.",
    starters: [
      "What should I reteach next?",
      "Plan a short lesson on fractions.",
      "Suggest a quick check for photosynthesis.",
    ],
    hints: ["Give me a paired activity.", "How can I check understanding?"],
  },
  interview: {
    title: "Interview assistant",
    lead: "What would you like to practise?",
    intro: "Rehearse an answer, prepare for a technical round or choose your next drill.",
    starters: ["What should I practise next?", "Help me introduce myself.", "Ask me a Python question."],
    hints: ["Ask a follow-up question.", "Give me a stronger example."],
  },
};
type Exchange = ChatReply & { question: string };
function Reply({ item, go }: { item: Exchange; go: Nav["go"] }) {
  const [feedback, setFeedback] = useState("");
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(item.answer);
      setCopied(true);
      setFeedback("");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback("Select the reply to copy it manually.");
    }
  }
  return (
    <div className="os-exchange">
      <div className="os-user">{item.question}</div>
      <article className="os-reply">
        <div className="os-attribution">
          <Sparkles size={16} />
          {item.generated ? item.source : "Built-in guidance"}
          <span>{item.first_ms===undefined?"":(item.first_ms/1000).toFixed(1)+" s to start · "}{(item.ms / 1000).toFixed(1)} s</span>
        </div>
        <p lang={item.lang}>{item.answer}</p>
        <div className="os-response-tools">
          <button onClick={() => setFeedback(speak(item.answer, item.lang).message || "")}>
            <Volume2 size={16} />
            Listen
          </button>
          <button onClick={copy}>
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        {feedback && <small role="status">{feedback}</small>}
        <details>
          <summary>{item.reference ? "View context · " + item.title : "View profile context"}</summary>
          {item.reference && <p>{item.reference}</p>}
          <p>{item.evidence}</p>
        </details>
        <div className="os-buttons">
          {item.actions.map((a) => (
            <button key={a.label} onClick={() => go(a.route)}>
              {a.label}
              <ArrowUpRight size={15} />
            </button>
          ))}
        </div>
      </article>
    </div>
  );
}
export function Assistant({ learner, nav }: { learner: Learner; nav: Nav }) {
  const config = roles[learner.role];
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const inflight = useRef<AbortController | null>(null);
  const [draft, write] = useState("");
  const [partial, preview]=useState("");
  const [pending, wait] = useState("");
  const [error, fail] = useState("");
  const [messages, update] = useState<Exchange[]>([]);
  const [reset, confirm] = useState(false);
  const speech = useSpeech(learner.language, (t) => {
    if (dialog.current?.open && !inflight.current) write((v) => (v + " " + t).trim().slice(0, 800));
  });
  function scroll() {
    const panel = log.current;
    if (panel) panel.scrollTop = panel.scrollHeight;
  }
  function open() {
    stopVoice();
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLElement>(".os-name")?.focus();
    scroll();
  }
  function close() {
    speech.stop();
    stopVoice();
    confirm(false);
  }
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.get("open") === "chat") {
      open();
      url.searchParams.delete("open");
      history.replaceState(history.state, "", url);
    }
    return () => inflight.current?.abort();
  }, []);
  useEffect(scroll, [messages, pending, partial, error]);
  useEffect(() => {
    const el = composer.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, 112) + "px";
    }
  }, [draft]);
  function stopWaiting() {
    inflight.current?.abort();
    inflight.current = null;
    write(pending);
    wait("");
    confirm(false);
  }
  function clear() {
    inflight.current?.abort();
    inflight.current = null;
    stopVoice();
    speech.stop();
    update([]);
    fail("");
    wait("");
    write("");
    confirm(false);
  }
  async function send(text: string) {
    const question = text.trim();
    if (!question || inflight.current || question.length > 800) return;
    const controller = new AbortController();
    inflight.current = controller;
    stopVoice();
    speech.stop();
    write("");
    preview("");
    wait(question);
    fail("");
    confirm(false);
    try {
      const recent = messages.slice(-3).map(({ question, answer }) => ({ question, answer }));
      const result = await api.chat(
        learner.id,
        question,
        recent,
        messages[messages.length - 1]?.topic || null,
        controller.signal,
        preview,
      );
      if (!controller.signal.aborted) update((prev) => [...prev.slice(-19), { ...result, question }]);
    } catch {
      if (!controller.signal.aborted) {
        write(question);
        fail("Couldn't reach the assistant. Check your connection and try sending again.");
      }
    } finally {
      if (inflight.current === controller) {
        inflight.current = null;
        wait("");
      }
    }
  }
  const empty = !pending && !messages.length;
  const go: Nav["go"] = (route) => {
    dialog.current?.close();
    nav.go(route);
  };
  return (
    <>
      <button
        className="os-launch"
        title="Chat with your assistant"
        aria-label="Open assistant chat"
        aria-haspopup="dialog"
        onClick={open}
      >
        <MessageCircle size={19} />
        <span>Chat</span>
      </button>
      <dialog
        className="os-chat"
        aria-label={config.title}
        ref={dialog}
        onClose={close}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current?.close();
        }}
      >
        <div className="os-window">
          <header>
            <div className="os-badge">
              <Sparkles size={21} />
            </div>
            <div className="os-name" tabIndex={-1}>
              <strong>{config.title}</strong>
              <small>{learner.name}</small>
            </div>
            {(!empty || draft) && (
              <button className="os-new" onClick={() => confirm(!reset)}>
                <Plus size={17} />
                New chat
              </button>
            )}
            <button aria-label="Close chat" onClick={() => dialog.current?.close()}>
              <X size={22} />
            </button>
          </header>
          {reset && (
            <div className="os-reset">
              Clear this chat?<button onClick={() => confirm(false)}>Cancel</button>
              <button onClick={clear}>Clear chat</button>
            </div>
          )}
          <div className="os-scroll" ref={log} role="log" aria-label="Conversation">
            {empty && (
              <div className="os-welcome">
                <div className="os-art" aria-hidden="true">
                  <MessageCircle size={43} strokeWidth={1.7} />
                  <Sparkles size={23} />
                </div>
                <h2>{config.lead}</h2>
                <p>{config.intro}</p>
                {config.starters.map((text, i) => {
                  const Icon = [Route, BookOpen, Lightbulb][i];
                  return (
                    <button key={text} onClick={() => send(text)}>
                      <Icon size={19} />
                      <span>{text}</span>
                      <ArrowUpRight size={17} />
                    </button>
                  );
                })}
              </div>
            )}
            {messages.map((item, i) => (
              <Reply key={i + ":" + item.question + item.ms} item={item} go={go} />
            ))}
            {pending ? (
              <>
                <div className="os-user">{pending}</div>
                {partial && <div className="os-reply os-preview" aria-live="off"><p>{partial}</p></div>}
                <div className="os-thinking" role="status">
                  <LoaderCircle size={18} />
                  {partial?"Writing…":"Preparing a reply…"}
                  <button type="button" onClick={stopWaiting}>
                    Stop waiting
                  </button>
                </div>
              </>
            ) : (
              messages.length > 0 &&
              !error && (
                <div className="os-follow">
                  {config.hints.map((t) => (
                    <button key={t} onClick={() => send(t)}>
                      {t}
                    </button>
                  ))}
                </div>
              )
            )}
            {error && (
              <div role="alert" className="error">
                {error}
              </div>
            )}
          </div>
          <footer>
            {speech.interim && <small>{speech.interim}</small>}
            {speech.listening && <small role="status">Listening… Tap stop to finish.</small>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(draft);
              }}
            >
              <textarea
                ref={composer}
                rows={1}
                aria-label="Message assistant"
                value={draft}
                maxLength={800}
                disabled={!!pending}
                placeholder={
                  pending
                    ? "Waiting for a reply…"
                    : messages.length
                      ? "Ask a follow-up…"
                      : "Type your question…"
                }
                onChange={(e) => write(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    send(draft);
                  }
                }}
              />
              {speech.supported && (
                <button
                  type="button"
                  disabled={!!pending}
                  onClick={speech.listening ? speech.stop : speech.start}
                  aria-label={speech.listening ? "Stop dictation" : "Dictate message"}
                >
                  {speech.listening ? <Square size={18} /> : <Mic size={20} />}
                </button>
              )}
              <button className="os-send" disabled={!draft.trim() || !!pending} aria-label="Send message">
                <ArrowUp size={22} />
              </button>
            </form>
            <small>
              {draft.length > 650 ? draft.length + " / 800 · " : ""}
              {empty
                ? "Use sample data. Messages go to the server and configured AI."
                : "Check AI replies. Refreshing or switching profiles clears chat."}
            </small>
          </footer>
        </div>
      </dialog>
    </>
  );
}
