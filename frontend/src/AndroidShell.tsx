import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Cable,
  CheckCircle2,
  FlaskConical,
  RefreshCw,
  Server,
  WifiOff,
} from "lucide-react";
import App from "./App";
import { apiBase, checkServer, device, openServer } from "./platform";
import "./android.css";

type Page = "checking" | "ready" | "offline";
export function AndroidShell() {
  const [page, show] = useState<Page>("checking");
  const [editing, edit] = useState(false);
  const [url, enter] = useState(apiBase);
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  const [verified, verify] = useState("");
  const [hasFocus, focus] = useState(false);
  useEffect(() => {
    document.documentElement.classList.add("origin-android");
    const settings = () => {
      enter(apiBase());
      say("");
      verify("");
      edit(true);
    };
    const offline = () => show("offline");
    const links = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest("a");
      if (a && a.origin !== location.origin) a.target = "_self";
    };
    document.addEventListener("click", links, true);
    window.addEventListener("origin:settings", settings);
    window.addEventListener("origin:unreachable", offline);
    checkServer(apiBase())
      .then(() => show("ready"))
      .catch(offline);
    return () => {
      document.removeEventListener("click", links, true);
      window.removeEventListener("origin:settings", settings);
      window.removeEventListener("origin:unreachable", offline);
    };
  }, []);
  useEffect(() => {
    if (page === "offline") focus(!!JSON.parse(window.FocusDevice?.read() || "{}").id);
    window.originBack = () => {
      if (editing) {
        edit(false);
        return true;
      }
      const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
      if (dialog) {
        dialog.close();
        return true;
      }
      return !window.dispatchEvent(new Event("origin:back", { cancelable: true }));
    };
    return () => {
      delete window.originBack;
    };
  }, [editing, page]);

  async function test() {
    wait(true);
    verify("");
    say("");
    try {
      const confirmed = await checkServer(url.trim());
      verify(confirmed);
      say("Connected to OriginStudy");
    } catch {
      say("Connection failed. Check the address and make sure the OriginStudy server is running.");
    } finally {
      wait(false);
    }
  }
  function apply() {
    if (!verified || !device?.setServerUrl(verified)) {
      say("Check the server address.");
      return;
    }
    location.replace("/");
  }
  return (
    <>
      {page === "ready" && (
        <div hidden={editing}>
          <App />
        </div>
      )}
      {(editing || page !== "ready") && (
        <main className="mobile-connect">
          <header>
            {editing && (
              <button aria-label="Back" className="bare circle" onClick={() => edit(false)}>
                <ArrowLeft />
              </button>
            )}
            <img src="/mark.svg" width="32" alt="" />
            OriginStudy
          </header>
          {editing ? (
            <section>
              <Server size={32} />
              <h1>Server</h1>
              <p>
                Connect to the OriginStudy server that hosts your profiles, classes and AI. Only use a server
                you trust.
              </p>
              <label className="field">
                Server address
                <input
                  autoCapitalize="none"
                  spellCheck={false}
                  type="url"
                  value={url}
                  disabled={busy}
                  onChange={(e) => {
                    enter(e.target.value);
                    verify("");
                    say("");
                  }}
                />
              </label>
              <div className="row wrap">
                {[
                  ["USB phone", "localhost"],
                  ["Emulator", "10.0.2.2"],
                ].map(([label, host]) => (
                  <button
                    key={host}
                    className="btn small outline"
                    disabled={busy}
                    onClick={() => {
                      enter("http://" + host + ":3000");
                      verify("");
                      say("");
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <small>
                Use HTTPS for a hosted server. For USB, run <code>adb reverse tcp:3000 tcp:3000</code> on your
                computer.
              </small>
              {message && (
                <div className={"mobile-state " + (verified ? "pass" : "")} role="status">
                  {verified ? <CheckCircle2 /> : <WifiOff />}
                  {message}
                </div>
              )}
              <button className="btn" onClick={verified ? apply : test} disabled={busy || !url.trim()}>
                {busy ? "Testing…" : verified ? "Save & connect" : "Test connection"}
              </button>
            </section>
          ) : page === "checking" ? (
            <section>
              <h1>Opening your study space</h1>
              <p>Connecting to your server…</p>
            </section>
          ) : (
            <>
              <section>
                <WifiOff size={34} />
                <h1>Can’t reach server</h1>
                <p>
                  Check your connection or choose another server to open your profile, classes and AI tools.
                </p>
                <small>{apiBase() || "No server selected"}</small>
                <button className="btn" onClick={() => location.reload()}>
                  <RefreshCw size={18} />
                  Try again
                </button>
                <button className="btn outline" onClick={openServer}>
                  <Cable size={18} />
                  Change server
                </button>
              </section>
              <section>
                <h2>Available offline</h2>
                <a className="btn outline" href="/revision.html">
                  <BookOpen size={18} />
                  Revision pack
                </a>
                <a className="btn outline" href="/?practice=lab">
                  <FlaskConical size={18} />
                  Pocket Lab
                </a>
                {hasFocus && (
                  <button
                    className="btn outline"
                    onClick={() => {
                      window.FocusDevice?.stopSession?.();
                      focus(false);
                    }}
                  >
                    End focus without saving
                  </button>
                )}
              </section>
            </>
          )}
        </main>
      )}
    </>
  );
}
