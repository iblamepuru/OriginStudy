import type { Native } from "./FocusPanel";

type Android = {
  serverUrl(): string;
  setServerUrl(url: string): boolean;
  stage(url: string, method: string, binary: boolean, data: string): string;
  discard(token: string): void;
  startListening(tag: string): void;
  stopListening(): void;
  cancelListening(): void;
  speak(text: string, tag: string): boolean;
  stopSpeaking(): void;
  remindersEnabled(id: string): boolean;
  schedule(id: string, events: string, enabled: boolean): void;
  printPage(): void;
  shareCalendar(text: string): void;
};
declare global {
  interface Window {
    OriginNative?: Android;
    FocusDevice?: Native;
    originBack?: () => boolean;
  }
}
export const device = window.OriginNative;
export const isAndroidApp = Boolean(device);
export const apiBase = () => device?.serverUrl() ?? "";
export const openServer = () => window.dispatchEvent(new Event("origin:settings"));

export function stopVoice() {
  if (device) device.stopSpeaking();
  else window.speechSynthesis?.cancel();
}

// Keep the HTTPS WebView's mixed-content policy intact. A local Android-only request
// is staged once, then consumed as a streaming response on the asset origin.
async function send(url: string, init: RequestInit) {
  if (!device || !url.startsWith("http://")) return fetch(url, init);
  const binary = init.body instanceof Blob;
  let body = typeof init.body === "string" ? init.body : "";
  if (init.body instanceof Blob) {
    const bytes = new Uint8Array(await init.body.arrayBuffer());
    for (let i = 0; i < bytes.length; i += 16384)
      body += String.fromCharCode(...bytes.subarray(i, i + 16384));
    body = btoa(body);
  }
  const token = device.stage(url, init.method || "GET", binary, body);
  if (!token) throw Error("Local address or request is not supported.");
  try {
    const res = await fetch("/_local/" + token, { cache: "no-store", signal: init.signal });
    if (res.headers.has("X-Origin-Offline")) throw TypeError("Server offline");
    return res;
  } finally {
    device.discard(token);
  }
}

export async function checkServer(origin: string) {
  const parsed = new URL(origin);
  if (
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash ||
    parsed.username ||
    parsed.password ||
    !(
      parsed.protocol === "https:" ||
      (parsed.protocol === "http:" && ["10.0.2.2", "127.0.0.1", "localhost"].includes(parsed.hostname))
    )
  )
    throw Error("Use an HTTPS server address without a path, or a local development address.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
  try {
    const res = await send(parsed.origin + "/health", { signal: controller.signal, cache: "no-store" });
    if (!res.ok || (await res.json()).status !== "ok") throw Error("Unexpected health response");
    return parsed.origin;
  } finally {
    clearTimeout(timer);
  }
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  try {
    return await send(apiBase() + path, init);
  } catch (e) {
    if (device && !init.signal?.aborted) window.dispatchEvent(new Event("origin:unreachable"));
    throw e;
  }
}

export function printStudyPage() {
  if (device) device.printPage();
  else window.print();
}
