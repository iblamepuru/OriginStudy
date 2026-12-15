import { apiBase, isAndroidApp, device } from "./platform";
import { api, type Learner } from "./api";

const prefix = isAndroidApp ? apiBase()+"." : "";
const CURRENT = prefix+"originstudy.learner",
  LIST = prefix+"originstudy.profiles";
export const gateDate = "2027-02-06",
  gateSite = "https://gate2027.iitm.ac.in/";
type Entry = Pick<Learner, "name" | "id" | "role"> & { demo: boolean };
export function saved(): Entry[] {
  try {
    return JSON.parse(localStorage.getItem(LIST) ?? "[]");
  } catch {
    return [];
  }
}
export function remember(l: Learner, demo = false) {
  const { id, name, role } = l;
  try {
    localStorage.setItem(CURRENT, id);
    localStorage.setItem(LIST, JSON.stringify([{ id, name, role, demo }, ...saved().filter((x) => x.id !== id)]));
  } catch {
    /* storage unavailable */
  }
}
export function forget(id: string) {
  device?.schedule(id,"[]",false);
  if (isAndroidApp && JSON.parse(window.FocusDevice?.read() || "{}").owner === id) window.FocusDevice?.stopSession?.();
  try {
    localStorage.setItem(CURRENT, "");
    localStorage.setItem(LIST, JSON.stringify(saved().filter((x) => x.id !== id)));
  } catch {
    /* storage unavailable */
  }
}
// Share the first boot in development StrictMode, too.
let first: Promise<Learner | null> | undefined;
export function boot() {
  return (first ??= (async () => {
    let id = null;
    try {
      id = localStorage.getItem(CURRENT);
    } catch {
      return null;
    }
    if (id === "") return null;
    if (id) {
      try {
        return await api.learner(id);
      } catch (e) {
        if ((e as Error).message !== "Learner not found") throw e;
        forget(id);
        return null;
      }
    }
    const demo = await api.createLearner({
      name: "Ravi Kumar",
      role: "student",
      language: "en",
      exam_date: gateDate,
      daily_minutes: 30,
      profile: { exam_source_url: gateSite },
    });
    await api.demoSeed(demo.id);
    remember(demo, true);
    return demo;
  })());
}
