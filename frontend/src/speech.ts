import { device, isAndroidApp } from "./platform";
import { useEffect, useRef, useState } from "react";

export const SPEECH_LANG: Record<string, string> = {
  en: "en-IN",
  hi: "hi-IN",
  ta: "ta-IN",
  te: "te-IN",
  kn: "kn-IN",
  ml: "ml-IN",
  bn: "bn-IN",
  mr: "mr-IN",
  gu: "gu-IN",
};

type Recognizer = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean } & ArrayLike<{ transcript: string }>>;
      }) => void)
    | null;
  onend: (() => void) | null;
};
type W = { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };

/** Speech to text in the learner's language (Web Speech API in the twin; Android SpeechRecognizer on the phone). */
export function useSpeech(lang: string, onFinal: (text: string) => void) {
  const w = window as unknown as W;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  const rec = useRef<Recognizer | null>(null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const owns = useRef(false);
  const callback = useRef(onFinal);
  callback.current = onFinal;
  useEffect(() => {
    const event = (e: Event) => {
      if (!owns.current) return;
      const { kind, text } = (e as CustomEvent<{ kind: string; text: string }>).detail;
      if (kind === "partial") setInterim(text);
      if (kind === "final") callback.current(text);
      if (kind === "end") {
        setListening(false);
        setInterim("");
        owns.current = false;
      }
    };
    if (device) window.addEventListener("originnative:speech", event);
    return () => {
      window.removeEventListener("originnative:speech", event);
      if (owns.current) device?.cancelListening();
      owns.current = false;
      rec.current?.stop();
    };
  }, [lang]);
  function start() {
    if (device) {
      window.dispatchEvent(new CustomEvent("originnative:speech", { detail: { kind: "end" } }));
      owns.current = true;
      setListening(true);
      device.startListening(SPEECH_LANG[lang] ?? "en-IN");
      return;
    }
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = SPEECH_LANG[lang] ?? "en-IN";
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (e) => {
      let pending = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) onFinal(res[0].transcript.trim());
        else pending += res[0].transcript;
      }
      setInterim(pending);
    };
    r.onend = () => {
      setListening(false);
      setInterim("");
    };
    rec.current = r;
    r.start();
    setListening(true);
  }
  function stop() {
    if (owns.current) device?.stopListening();
    rec.current?.stop();
    setListening(false);
  }
  return { supported: isAndroidApp || Boolean(Ctor), listening, interim, start, stop };
}

/** Text to speech. Checks that a voice for the language is installed first, like TextToSpeech.isLanguageAvailable. */
export function speak(text: string, lang: string): { ok: boolean; message?: string } {
  if (device) {
    const language = SPEECH_LANG[lang] ?? "en-IN";
    return device.speak(text, language)
      ? { ok: true }
      : {
          ok: false,
          message:
            "No " +
            language +
            " voice is available. Check Android text-to-speech settings, showing text meanwhile.",
        };
  }
  if (!("speechSynthesis" in window))
    return { ok: false, message: "Speech output isn't available in this browser; showing text." };
  const tag = SPEECH_LANG[lang] ?? "en-IN";
  const voices = window.speechSynthesis.getVoices();
  const voice = voices.find((v) => v.lang === tag) ?? voices.find((v) => v.lang.startsWith(tag.slice(0, 2)));
  if (!voice && voices.length > 0) {
    return {
      ok: false,
      message: `No ${tag} voice is installed. Add one in your device's text-to-speech settings; showing text meanwhile.`,
    };
  }
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = tag;
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
  return { ok: true };
}
