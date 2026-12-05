import { z } from "zod";
import { db } from "@/firebase/admin";
import { getCurrentUser } from "@/lib/actions/auth.action";
import { cloudChangeSchema, mergeInterviewRecords } from "@/lib/cloud-library";
import { storedInterviewSchema } from "@/lib/interview-storage";
import { interviewAttemptSchema, soloSessionSchema } from "@/lib/interview-bot";

export const maxDuration = 60;

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in to open your cloud library." }, { status: 401 });
  try {
    const workspace = db.collection("users").doc(user.id);
    const [snapshot, sessions] = await Promise.all([workspace.collection("interviews").limit(1000).get(), workspace.collection("sessions").get()]);
    const interviews = snapshot.docs.map((doc) => storedInterviewSchema.parse({ ...doc.data(), id: doc.id, userId: user.id }));
    const byId = new Map(interviews.map((interview) => [interview.id, interview]));
    for (const document of sessions.docs) {
      const data = document.data();
      const interview = byId.get(data.interviewId);
      if (!interview) continue;
      if (data.mode === "solo") interview.soloSessions.push(soloSessionSchema.parse(data));
      else interview.attempts.push(interviewAttemptSchema.parse(data));
    }
    for (const interview of interviews) {
      interview.attempts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      interview.soloSessions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return Response.json({ interviews }, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return Response.json({ error: "Could not open your cloud library. Your browser copy is still available." }, { status: 503 }); }
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (host) url.host = host;
  const origin = request.headers.get("origin");
  if (origin && origin !== url.origin) return Response.json({ error: "Unsupported request origin" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in again to sync your interviews." }, { status: 401 });
  let changes: z.infer<typeof cloudChangeSchema>[];
  try {
    const text = await request.text();
    if (text.length > 2_000_000) return Response.json({ error: "This sync is too large. Export your library to keep a backup." }, { status: 413 });
    changes = z.object({ changes: z.array(cloudChangeSchema).min(1).max(20) }).parse(JSON.parse(text)).changes;
  } catch { return Response.json({ error: "Invalid library changes." }, { status: 400 }); }
  try {
    const workspace = db.collection("users").doc(user.id);
    const collection = workspace.collection("interviews");
    await db.runTransaction(async (transaction) => {
      const refs = changes.map((change) => collection.doc(change.id));
      const documents = await transaction.getAll(...refs);
      for (let index = 0; index < changes.length; index++) {
        const change = changes[index];
        if (!change.interview) { transaction.delete(refs[index]); continue; }
        const remote = storedInterviewSchema.safeParse(documents[index].data());
        const local = { ...change.interview, userId: user.id };
        const merged = remote.success ? mergeInterviewRecords(remote.data, local) : local;
        const record = JSON.parse(JSON.stringify({ ...merged, attempts: [], soloSessions: [] }));
        transaction.set(refs[index], record);
      }
    });
    // Each session has its own document, so repeated practice never grows a
    // single interview document beyond Firestore's size limit.
    for (const change of changes) {
      if (!change.interview) {
        const deleted = await workspace.collection("sessions").where("interviewId", "==", change.id).get();
        for (let index = 0; index < deleted.docs.length; index += 400) {
          const batch = db.batch();
          for (const document of deleted.docs.slice(index, index + 400)) batch.delete(document.ref);
          await batch.commit();
        }
        continue;
      }
      const sessions = [...change.interview.attempts.map((attempt) => ({ ...attempt, mode: "ai" })), ...change.interview.soloSessions.map((session) => ({ ...session, mode: "solo" }))];
      for (let index = 0; index < sessions.length; index += 400) {
        const batch = db.batch();
        for (const session of sessions.slice(index, index + 400)) batch.set(workspace.collection("sessions").doc(change.id + "_" + session.id), { ...session, interviewId: change.id });
        await batch.commit();
      }
    }
    return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "Cloud saving is temporarily unavailable. Your changes are kept on this browser; retry sync when connected." }, { status: 503 }); }
}
