"use client";

import { z } from "zod";
import { useMemo, useSyncExternalStore } from "react";
import { createPracticeQuestions, practiceDetailsSchema } from "@/lib/practice-questions";
import { interviewAttemptSchema, interviewReportSchema, soloSessionSchema, type InterviewAttempt, type InterviewReport, type SoloSession } from "@/lib/interview-bot";
import { librarySchema, storedInterviewSchema } from "@/lib/interview-storage";

export const INTERVIEW_STORAGE_KEY = "prepwise:interviews:v1";
const CHANGE_EVENT = "prepwise:interviews-changed";
let workspaceUserId: string | null = null;
let workspaceInitialized = false;
const storageKey = () => INTERVIEW_STORAGE_KEY + (workspaceUserId ? ":" + workspaceUserId : "");
const pendingKey = () => storageKey() + ":pending";
const pendingSchema = z.array(z.object({ id: storedInterviewSchema.shape.id, revision: z.string(), deleted: z.boolean() }));
function pendingEntries() { const raw = window.localStorage.getItem(pendingKey()); return raw ? pendingSchema.parse(JSON.parse(raw)) : []; }
export function setWorkspaceUser(id: string | null) { workspaceUserId = id; workspaceInitialized = true; window.dispatchEvent(new Event(CHANGE_EVENT)); }
export function useWorkspaceReady(id: string | null) { return useSyncExternalStore(subscribe, () => workspaceInitialized && workspaceUserId === id, () => false); }

export function parseSavedInterviews(raw: string): Interview[] {
  if (!raw) return [];
  let decoded: unknown;
  try { decoded = JSON.parse(raw); }
  catch { throw new Error("Choose a valid PrepWise JSON backup. The saved data could not be read."); }
  const result = librarySchema.safeParse(decoded);
  if (!result.success) throw new Error("Your saved library could not be read. Download a backup before changing it.");
  return result.data;
}

function snapshot() {
  try { return window.localStorage.getItem(storageKey()) || ""; }
  catch { return ""; }
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => { window.removeEventListener("storage", listener); window.removeEventListener(CHANGE_EVENT, listener); };
}

export function useSavedInterviews() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "");
  return useMemo(() => {
    try { return parseSavedInterviews(raw); }
    catch { return []; }
  }, [raw]);
}

const noSubscription = () => () => {};
export function useBrowserReady() {
  return useSyncExternalStore(noSubscription, () => true, () => false);
}

function persist(interviews: Interview[], queueChanges = true) {
  const validated = librarySchema.parse(interviews);
  const previous = parseSavedInterviews(snapshot());
  const journal = workspaceUserId && queueChanges ? pendingEntries() : null;
  if (journal) {
    const changes = new Map(journal.map((entry) => [entry.id, entry]));
    for (const interview of validated) if (JSON.stringify(previous.find((item) => item.id === interview.id)) !== JSON.stringify(interview)) changes.set(interview.id, { id: interview.id, revision: crypto.randomUUID(), deleted: false });
    for (const interview of previous) if (!validated.some((item) => item.id === interview.id)) changes.set(interview.id, { id: interview.id, revision: crypto.randomUUID(), deleted: true });
    try { window.localStorage.setItem(pendingKey(), JSON.stringify([...changes.values()])); }
    catch { throw new Error("Browser storage is full. Export your library before continuing."); }
  }
  try { window.localStorage.setItem(storageKey(), JSON.stringify(validated)); }
  catch {
    if (journal) window.localStorage.setItem(pendingKey(), JSON.stringify(journal));
    throw new Error("Browser storage is unavailable or full. Download a backup and free some space before trying again.");
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function getPendingCloudChanges() {
  const interviews = parseSavedInterviews(snapshot());
  return pendingEntries().map((entry) => ({ revision: entry.revision, change: { id: entry.id, interview: entry.deleted ? null : interviews.find((interview) => interview.id === entry.id) || null } }));
}
export function acknowledgeCloudChanges(sent: ReturnType<typeof getPendingCloudChanges>) {
  const remaining = pendingEntries().filter((entry) => !sent.some((item) => item.change.id === entry.id && item.revision === entry.revision));
  window.localStorage.setItem(pendingKey(), JSON.stringify(remaining));
}
export function mergeCloudLibrary(records: unknown) {
  const remote = librarySchema.parse(records);
  const merged = new Map<string, Interview>(remote.map((interview) => [interview.id, interview]));
  for (const { change } of getPendingCloudChanges()) { if (change.interview) merged.set(change.id, change.interview); else merged.delete(change.id); }
  persist([...merged.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), false);
}
export function importGuestLibrary() { if (workspaceUserId) importLibrary(window.localStorage.getItem(INTERVIEW_STORAGE_KEY) || "[]"); }

export function saveInterview(input: unknown, prepared?: { questions: string[]; source: "ai" | "curated" }): Interview {
  const details = practiceDetailsSchema.parse(input);
  const interviews = parseSavedInterviews(window.localStorage.getItem(storageKey()) || "");
  const interview: Interview = {
    id: crypto.randomUUID(), role: details.role, level: details.level, type: details.type,
    techstack: details.techstack, questions: prepared?.questions || createPracticeQuestions(details),
    createdAt: new Date().toISOString(), userId: "local", finalized: true,
    company: details.company, companyLogo: details.companyLogo,
    difficulty: details.difficulty, updatedAt: new Date().toISOString(),
    questionSource: prepared?.source || "curated", jobDescription: details.jobDescription,
  };
  if (interview.questions.length !== details.amount) throw new Error("The number of questions does not match your session.");
  persist([interview, ...interviews]);
  return interview;
}

export function removeInterview(id: string) {
  const interviews = parseSavedInterviews(window.localStorage.getItem(storageKey()) || "");
  persist(interviews.filter((interview) => interview.id !== id));
}

export function savePracticeResult(interview: Interview, report: InterviewReport, session?: { transcript: InterviewAttempt["transcript"]; duration: number; id: string }) {
  const validated = interviewReportSchema.parse(report);
  const interviews = parseSavedInterviews(window.localStorage.getItem(storageKey()) || "");
  const existing = interviews.find((item) => item.id === interview.id);
  const previous = existing || interview;
  const attempt = interviewAttemptSchema.parse({ id: session?.id || crypto.randomUUID(), createdAt: new Date().toISOString(), duration: session?.duration || 0, report: validated, transcript: session?.transcript || [] });
  const updated = { ...previous, updatedAt: new Date().toISOString(), createdAt: existing?.createdAt || new Date().toISOString(), lastResult: validated, attempts: [attempt, ...(previous.attempts || []).filter((item) => item.id !== attempt.id)] };
  persist([updated, ...interviews.filter((item) => item.id !== interview.id)]);
  return attempt;
}

export function downloadLibrary() {
  const raw = snapshot() || "[]";
  const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "prepwise-interviews.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

export function saveSoloSession(interview: Interview, session: SoloSession) {
  const validated = soloSessionSchema.parse(session);
  const interviews = parseSavedInterviews(snapshot());
  const existing = interviews.find((item) => item.id === interview.id) || interview;
  const updated = { ...existing, updatedAt: new Date().toISOString(), soloSessions: [validated, ...(existing.soloSessions || []).filter((item) => item.id !== validated.id)] };
  persist([updated, ...interviews.filter((item) => item.id !== interview.id)]);
}

export function importLibrary(raw: string) {
  if (raw.length > 3_000_000) throw new Error("This backup is too large. Choose a PrepWise library file under 3 MB.");
  const imported = parseSavedInterviews(raw);
  const existing = parseSavedInterviews(window.localStorage.getItem(storageKey()) || "");
  const merged = new Map(existing.map((interview) => [interview.id, interview]));
  for (const interview of imported) if (!merged.has(interview.id)) merged.set(interview.id, interview);
  persist([...merged.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
}
