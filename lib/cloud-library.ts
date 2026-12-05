import { z } from "zod";
import { storedInterviewSchema } from "@/lib/interview-storage";

export const cloudChangeSchema = z.object({ id: storedInterviewSchema.shape.id, interview: storedInterviewSchema.nullable() })
  .refine((change) => !change.interview || change.id === change.interview.id, "Interview IDs must match");

export function mergeInterviewRecords(remote: Interview, local: Interview): Interview {
  const attempts = new Map((remote.attempts || []).map((attempt) => [attempt.id, attempt]));
  for (const attempt of local.attempts || []) attempts.set(attempt.id, attempt);
  const history = [...attempts.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const latest = (local.updatedAt || local.createdAt) >= (remote.updatedAt || remote.createdAt) ? local : remote;
  const soloSessions = new Map((remote.soloSessions || []).map((session) => [session.id, session]));
  for (const session of local.soloSessions || []) soloSessions.set(session.id, session);
  return { ...latest, attempts: history, soloSessions: [...soloSessions.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), lastResult: history[0]?.report || latest.lastResult };
}
