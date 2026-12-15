import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleCheck,
  CircleX,
  FlaskConical,
  Mic,
  RefreshCw,
  Volume2,
  Waves,
  X,
} from "lucide-react";
import { api, type Learner, type Trial } from "./api";
import type { Nav } from "./screens";
import { estimatePitch } from "./pitch";
import "./lab.css";

type Experiment = "pitch" | "alias";
const topics = {
  pitch: {
    title: "Pitch & volume",
    initial: 1,
    transfer: 2,
    question: "If you double the height of a sound wave, what changes?",
    answers: ["It sounds higher", "It sounds louder", "It sounds lower"],
    instruction: "Double the amplitude from 25% to 50%. Watch the spacing between the peaks.",
    check: "A flute plays a higher note at the same amplitude. Which measurement increased?",
    options: ["Time per cycle", "Height of the wave", "Cycles per second"],
    result: "Higher pitch means more cycles each second. Amplitude affects the strength of the sound.",
    hi: "आयाम बढ़ाने से आवाज़ तेज़ होती है। ऊँचा सुर पाने के लिए आवृत्ति बढ़ानी होती है।",
    ta: "வீச்சை அதிகரித்தால் ஒலி வலுக்கும். சுருதி உயர அதிர்வெண் அதிகரிக்க வேண்டும்.",
  },
  alias: {
    title: "Aliasing",
    initial: 0,
    transfer: 1,
    question: "At just 1.5 samples per cycle, how will this wave appear?",
    answers: ["Slower", "Unchanged", "Faster"],
    instruction:
      "Move the sample rate below twice the signal frequency. Watch the dashed wave meet the same dots.",
    check: "A 600 Hz note is sampled 800 times per second. Which lower frequency fits those samples?",
    options: ["400 Hz", "200 Hz", "300 Hz"],
    result: "The difference is 800 − 600 = 200 Hz. Sample above 1,200 Hz to avoid aliasing this tone.",
    hi: "कम दर से सैंपल लेने पर तेज़ तरंग धीमी दिख सकती है। 600 Hz के लिए 1,200 Hz से अधिक दर चुनें।",
    ta: "குறைந்த வீதத்தில் மாதிரி எடுத்தால் வேகமான அலை மெதுவாகத் தோன்றும். 600 Hz அலைக்கு 1,200 Hz ஐ விட அதிகமான வீதத்தைத் தேர்ந்தெடுங்கள்.",
  },
};

function Scope({ hz, amp, ratio, alias }: { hz: number; amp: number; ratio: number; alias: boolean }) {
  const cycles = 4;
  const f = alias ? 1 - Math.round(1 / ratio) * ratio : 1;
  const point = (t: number, mult = 1, level = amp) =>
    [(600 * t) / cycles, 93 - level * Math.sin(2 * Math.PI * t * mult)].join(",");
  const trace = (multiple: number, level = amp) =>
    Array.from({ length: 601 }, (_, i) => point((i / 600) * cycles, multiple, level)).join(" ");
  return (
    <div className="instrument">
      <div className="scope-readings">
        <span>
          <strong>{hz}</strong> Hz
        </span>
        <span>{alias ? Math.round(hz * ratio) + " samples/s" : "Amplitude " + amp + "%"}</span>
      </div>
      <svg
        viewBox="0 0 600 186"
        preserveAspectRatio="none"
        role="img"
        aria-label={"Model of four cycles at " + hz + " Hertz"}
      >
        <defs>
          <pattern id="grid" width="37.5" height="31" patternUnits="userSpaceOnUse">
            <path d="M0 31V0H37.5" fill="none" stroke="#d9d6ff" opacity=".18" />
          </pattern>
        </defs>
        <rect width="600" height="186" fill="url(#grid)" />
        <path d="M0 93H600" stroke="#827bbf" />
        {!alias && (
          <polyline
            points={trace(1, 25)}
            stroke="#b6a9fa"
            strokeDasharray="5 5"
            fill="none"
            vectorEffect="non-scaling-stroke"
            strokeWidth="1.5"
          />
        )}
        <polyline
          points={trace(1)}
          stroke="#6ff3dd"
          fill="none"
          vectorEffect="non-scaling-stroke"
          strokeWidth="2.6"
        />
        {alias && ratio < 2 && (
          <polyline
            points={trace(f)}
            stroke="#ffc577"
            strokeWidth="2.5"
            strokeDasharray="6 4"
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {alias &&
          Array.from({ length: Math.floor(cycles * ratio) + 1 }, (_, i) => (
            <circle
              key={i}
              cx={(i / ratio / cycles) * 600}
              cy={93 - amp * Math.sin((2 * Math.PI * i) / ratio)}
              r="5.5"
              fill="white"
              stroke="#372d69"
              strokeWidth="1.5"
            />
          ))}
      </svg>
      <div className="scope-caption">
        <span>{(4000 / hz).toFixed(1)} ms · 4 cycles</span>
        <span>
          {alias
            ? ratio < 2
              ? "Alias ≈ " + Math.round(Math.abs(f) * hz) + " Hz"
              : ratio === 2
                ? "Nyquist boundary"
                : "Above Nyquist"
            : "Baseline 25%"}
        </span>
      </div>
    </div>
  );
}

// Get only a stable fundamental frequency. Release the stream after the capture,
// on navigation and if the user switches to another app during the measurement.
function useNote() {
  const [hz, setHz] = useState(220),
    [mic, setMic] = useState(false),
    [busy, setBusy] = useState(false),
    [message, say] = useState("");
  const stopRef = useRef<() => void>(() => {});
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stopRef.current();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      stopRef.current();
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  function capture() {
    if (busy) {
      stopRef.current();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
      say("Microphone unavailable. Use the example tone or open over HTTPS.");
      return;
    }
    let stream: MediaStream | undefined,
      ctx: AudioContext | undefined,
      timer = 0,
      done = false;
    function close() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
      setBusy(false);
    }
    stopRef.current = () => {
      close();
      say("Capture cancelled. Your previous tone is still selected.");
    };
    setBusy(true);
    say("Hum one steady note near the microphone.");
    async function start() {
      try {
        ctx = new AudioContext();
        await ctx.resume();
        if (done) return;
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        if (done) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 4096;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const x = new Float32Array(analyser.fftSize),
          rate = ctx.sampleRate,
          readings: number[] = [];
        const begin = performance.now();
        function measure() {
          if (done) return;
          analyser.getFloatTimeDomainData(x);
          const pitch = estimatePitch(x, rate);
          if (pitch) {
            if (readings.length && Math.abs(pitch - readings[0]) > 0.06 * pitch) readings.length = 0;
            readings.push(pitch);
            if (readings.length === 5) {
              const value = readings.sort((a, b) => a - b)[2];
              setHz(value);
              setMic(true);
              say("Captured ≈ " + value + " Hz. The graph models this pitch as a pure tone.");
              close();
              return;
            }
          } else readings.length = 0;
          if (performance.now() - begin > 7000) {
            say("No steady pitch detected. Try humming again in a quieter place or use the example.");
            close();
            return;
          }
          timer = window.setTimeout(measure, 90);
        }
        measure();
      } catch {
        if (!done) say("Microphone unavailable. Allow access in your browser or use the example tone.");
        close();
      }
    }
    void start();
  }
  async function play(amp: number) {
    try {
      const ctx = new AudioContext(),
        osc = ctx.createOscillator(),
        gain = ctx.createGain();
      await ctx.resume();
      const now = ctx.currentTime;
      osc.frequency.value = hz;
      osc.connect(gain).connect(ctx.destination);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(amp * 0.001, now + 0.03);
      gain.gain.setValueAtTime(amp * 0.001, now + 0.62);
      gain.gain.linearRampToValueAtTime(0, now + 0.69);
      osc.onended = () => void ctx.close();
      osc.start();
      osc.stop(now + 0.7);
    } catch {
      say("Audio playback unavailable. The graph still works.");
    }
  }
  return { hz, mic, message, busy, capture, play };
}

function Choices({ items, choose }: { items: string[]; choose: (k: number) => void }) {
  return (
    <div className="lab-choices">
      {items.map((text, i) => (
        <button key={text} className="bare" onClick={() => choose(i)}>
          <span>{String.fromCharCode(65 + i)}</span>
          {text}
          <ChevronRight size={17} />
        </button>
      ))}
    </div>
  );
}

export function TrialResult({ trial }: { trial: Trial }) {
  return (
    <div className="trial-result">
      <div className="row between">
        <b>{topics[trial.experiment].title}</b>
        <small>
          {trial.day} · {trial.source === "mic" ? "Microphone" : "Example tone"}
        </small>
      </div>
      <div className="trial-outcomes">
        {[trial.prediction, trial.transfer].map((correct, i) => (
          <span key={i}>
            {correct ? <CircleCheck size={17} color="#087453" /> : <CircleX size={17} color="#ac5428" />}
            {i ? "New example" : "Prediction"} · {correct ? "Correct" : "Missed"}
          </span>
        ))}
      </div>
      <div>
        <b>Estimated knowledge</b>
        <div className="trial-stages">
          <div><strong>{trial.before.known}%</strong><small>Before</small></div>
          {trial.midpoint && <div><strong>{trial.midpoint.known}%</strong><small>Prediction</small></div>}
          <div><strong>{trial.after.known}%</strong><small>New example</small></div>
        </div>
      </div>
      <small>
        Based on {trial.after.observations} observations · {trial.after.confidence} confidence. Course mastery is
        unchanged.
      </small>
      <div className="lab-next">
        <b>
          {trial.topic} · {trial.due}
        </b>
        <span>{trial.note}</span>
      </div>
    </div>
  );
}
export function Lab({ learner, nav }: { learner?: Learner; nav?: Nav }) {
  const [experiment, setExperiment] = useState<Experiment>("pitch");
  const [round, reset] = useState(0);
  return (
    <section className="lab">
      <div className="lab-tabs">
        {(["pitch", "alias"] as const).map((key, i) => (
          <button key={key} aria-pressed={experiment === key} className="bare" onClick={() => setExperiment(key)}>
            {i ? <Waves size={19} /> : <FlaskConical size={18} />}
            {topics[key].title}
          </button>
        ))}
      </div>
      <Run
        key={experiment + round}
        experiment={experiment}
        learner={learner}
        nav={nav}
        restart={() => reset((x) => x + 1)}
        next={() => setExperiment(experiment === "pitch" ? "alias" : "pitch")}
      />
    </section>
  );
}
function Run({
  experiment,
  learner,
  nav,
  restart,
  next,
}: {
  experiment: Experiment;
  learner?: Learner;
  nav?: Nav;
  restart: () => void;
  next: () => void;
}) {
  const [initial, predict] = useState<number>(),
    [transfer, answer] = useState<number>(),
    [check, test] = useState(false);
  const [amp, adjust] = useState(25),
    [ratio, rate] = useState(3);
  const [result, show] = useState<Trial>(),
    [error, setError] = useState("");
  const [seen, unlock] = useState(false);
  const note = useNote();
  const alias = experiment === "alias",
    t = topics[experiment],
    finished = transfer !== undefined;
  const phase = finished ? 3 : check ? 2 : initial !== undefined ? 1 : 0;
  async function submit(k: number) {
    if (initial === undefined) return;
    answer(k);
    setError("");
    if (!learner) return;
    try {
      show(await api.lab(learner.id, { experiment, initial, transfer: k, source: note.mic ? "mic" : "tone" }));
    } catch {
      setError("Couldn’t save to your twin. Reconnect and retry.");
    }
  }
  return (
    <div className="lab-run">
      <ol className="lab-progress">
        {["Predict", "Experiment", "Check", "Result"].map((s, i) => (
          <li key={s} aria-current={phase === i ? "step" : undefined} className={i < phase ? "past" : ""}>
            <span>{i < phase ? <Check size={14} /> : i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      {!check && (
        <>
          <Scope hz={note.hz} amp={alias ? 65 : amp} ratio={ratio} alias={alias} />
          <div className="sound-controls">
            <button className="btn outline" onClick={note.capture}>
              <Mic size={17} />
              {note.busy ? "Cancel" : note.mic ? "Hum again" : "Use microphone"}
            </button>
            <button className="btn outline" onClick={() => note.play(alias ? 45 : amp)} disabled={note.busy}>
              <Volume2 size={18} />
              Play tone
            </button>
          </div>
          <p className="lab-help" role="status">
            {note.message || "Try the 220 Hz example or hum a note. Sound stays on this device."}
          </p>
        </>
      )}
      {phase === 0 && (
        <>
          <h2>{t.question}</h2>
          <Choices
            items={t.answers}
            choose={(v) => {
              if (note.busy) note.capture();
              predict(v);
            }}
          />
        </>
      )}
      {phase === 1 && (
        <>
          <h2>{t.instruction}</h2>
          {alias ? (
            <label>
              Samples per cycle <b>{ratio.toFixed(1)}</b>
              <input
                type="range"
                min={1.1}
                max={4}
                step={0.1}
                value={ratio}
                onChange={(e) => {
                  rate(+e.target.value);
                  if (+e.target.value < 2) unlock(true);
                }}
              />
            </label>
          ) : (
            <label>
              Amplitude <b>{amp}%</b>
              <input
                type="range"
                min={5}
                max={80}
                step={5}
                value={amp}
                onChange={(e) => {
                  adjust(+e.target.value);
                  if (+e.target.value >= 50) unlock(true);
                }}
              />
            </label>
          )}
          {seen && (
            <div className="lab-learning" role="status">
              <strong>
                {initial === t.initial ? "Your prediction matched." : "Compare your prediction with the graph."}
              </strong>
              <span>
                {alias
                  ? "Sampling too slowly makes different frequencies look identical. At 1.5 samples per cycle the apparent frequency halves."
                  : "Only the height changed. The peaks are still the same distance apart, so you hear the same pitch."}
              </span>
              {learner?.language === "hi" && <span>{t.hi}</span>}
              {learner?.language === "ta" && <span>{t.ta}</span>}
            </div>
          )}
          <button
            className="btn"
            disabled={!seen || note.busy}
            onClick={() => {
              test(true);
              window.scrollTo(0, 0);
            }}
          >
            Try a new example <ArrowRight size={17} />
          </button>
        </>
      )}
      {phase === 2 && (
        <>
          <h2>{t.check}</h2>
          <Choices items={t.options} choose={submit} />
        </>
      )}
      {finished && (
        <>
          <h2>{transfer === t.transfer ? "You applied the idea." : "Let’s revisit the idea."}</h2>
          <p>{t.result}</p>
          {result ? (
            <>
              {result.repeat && (
                <p className="lab-help">
                  Practice round. Only your first attempt each day updates the twin. Here is today’s first result.
                </p>
              )}
              <TrialResult trial={result} />
              <button
                className="btn"
                onClick={() =>
                  nav?.go(
                    result.transfer ? { name: "twin" } : { name: "trace", id: alias ? "nyquist" : "freq_amp" },
                  )
                }
              >
                {result.transfer ? "View my twin" : "Trace the gap"}
                <ArrowRight size={18} />
              </button>
            </>
          ) : !learner ? (
            <p>Offline practice stays on this screen. Reconnect for a scored experiment.</p>
          ) : error ? (
            <button className="btn outline" onClick={() => submit(transfer)}>
              {error}
            </button>
          ) : (
            <p role="status">Updating your twin…</p>
          )}
          <div className="row between">
            <button className="bare text-link" onClick={restart}>
              <RefreshCw size={16} />
              Try again
            </button>
            <button className="bare text-link" onClick={next}>
              Next experiment
              <ArrowRight size={17} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function OfflineLab() {
  return (
    <main className="reader">
      <div className="reader-title">
        <h1>Pocket Lab</h1>
        <a href="/revision.html">Offline revision</a>
      </div>
      <Lab />
    </main>
  );
}
