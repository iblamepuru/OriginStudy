import { call, type Learner } from "./api";
import type { Nav } from "./screens";
export type Props = { learner: Learner; nav: Nav };
export type Job = { name: string; rating: number; minutes?: number; free?: [string, string]; paid?: string };
export type Prep = { role: string; minutes: number; ratings: Job[]; start: string };
export type Entry = {
  id?: number;
  title: string;
  start: string;
  kind: string;
  marks: number;
  source?: string;
  original?: string;
  defaultTime?: boolean;
};
export type Guide = {
  id: number;
  title: string;
  summary: string;
  text: string;
  points: string[];
  tip: string;
  sampled: boolean;
  source: string;
};
export type Question = { q: string; key: string; marks: number };
export type HandIn = {
  id: number;
  answers: string[];
  feedback: string;
  grades: number[] | null;
  name: string;
};
export type Exam = {
  id?: number;
  title: string;
  marks: number;
  questions: Question[];
  due?: string;
  responses?: HandIn[];
};
export type Shelf = {
  notes: Guide[];
  papers: { id: number; title: string; marks: number; due: string; className: string; status: string }[];
};
export type Turn = { answer: string; question: string };
export type Result = { question: string; feedback: string; done: boolean; source: string; skill: string };
export function request<T>(uid: string, path: string, data?: unknown, method = data ? "POST" : "GET") {
  return call<T>("/api/learners/" + uid + "/" + path, {
    method,
    body: data ? JSON.stringify(data) : undefined,
  });
}
export function ist(date = new Date()) {
  return new Date(date.getTime() + 19800000).toISOString().slice(0, 16);
}
export function time(s: string) {
  return new Date(s + "+05:30").getTime();
}
export function when(s: string) {
  return (
    new Date(time(s)).toLocaleString("en-IN", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    }) + " IST"
  );
}
