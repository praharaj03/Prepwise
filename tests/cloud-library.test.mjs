import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./load-module.mjs";

const report = { score: 75, verdict: "SELECTED", summary: "A clear answer.", scores: { knowledge: 75, reasoning: 75, communication: 75, roleFit: 75 }, strengths: [], improvements: [], answered: 1, total: 1 };
const interview = { id: "practice-one", userId: "forged-user", role: "Developer", level: "Junior", type: "Technical", questions: ["Explain your approach."], techstack: ["React"], createdAt: new Date().toISOString(), finalized: true, attempts: [{ id: "attempt-one", createdAt: new Date().toISOString(), duration: 30, report, transcript: [{ question: "Explain your approach.", answer: "I test the boundaries." }] }], soloSessions: [{ id: "solo-one", createdAt: new Date().toISOString(), duration: 20, transcript: [{ question: "Explain your approach.", answer: "My notes" }] }] };

function fixture(user = { id: "account-a", name: "Test", email: "test@example.com" }) {
  const records = new Map(), reads = [];
  function ref(path) { return { path, id: path.split("/").at(-1), data: () => records.get(path), collection: (name) => collection(path + "/" + name) }; }
  function collection(path, filters = [], limit = Infinity) {
    return { doc: (id) => ref(path + "/" + id), limit: (value) => collection(path, filters, value), where: (key, op, value) => collection(path, [...filters, [key, value]], limit), get: async () => {
      reads.push(path);
      const docs = [...records].filter(([key, data]) => key.startsWith(path + "/") && !key.slice(path.length + 1).includes("/") && filters.every(([name, value]) => data[name] === value)).slice(0, limit).map(([key]) => ({ ...ref(key), ref: ref(key) }));
      return { docs };
    } };
  }
  const db = { collection, runTransaction: async (operation) => operation({ getAll: async (...refs) => refs, set: (doc, data) => records.set(doc.path, data), delete: (doc) => records.delete(doc.path) }), batch: () => {
    const operations = [];
    return { set: (doc, data) => operations.push(() => records.set(doc.path, data)), delete: (doc) => operations.push(() => records.delete(doc.path)), commit: async () => operations.forEach((operation) => operation()) };
  } };
  return { ...loadModule("app/api/library/route.ts", { "@/firebase/admin": { db }, "@/lib/actions/auth.action": { getCurrentUser: async () => user } }), records, reads };
}
function request(changes, origin) { return new Request("http://localhost/api/library", { method: "POST", headers: origin ? { origin } : {}, body: JSON.stringify({ changes }) }); }

test("cloud reads and writes require a verified session before touching data", async () => {
  const api = fixture(null);
  assert.equal((await api.GET()).status, 401);
  assert.equal((await api.POST(request([{ id: interview.id, interview }]))).status, 401);
  assert.equal(api.records.size, 0);
  assert.equal(api.reads.length, 0);
});

test("cloud saving uses the authenticated account and stores each session separately", async () => {
  const api = fixture();
  const response = await api.POST(request([{ id: interview.id, interview }]));
  assert.equal(response.status, 200);
  assert.equal(api.records.get("users/account-a/interviews/practice-one").userId, "account-a");
  assert.deepEqual(api.records.get("users/account-a/interviews/practice-one").attempts, []);
  assert.equal(api.records.has("users/account-a/sessions/practice-one_attempt-one"), true);
  assert.equal(api.records.has("users/account-a/sessions/practice-one_solo-one"), true);
  assert.equal([...api.records.keys()].some((key) => key.includes("forged-user")), false);
  await api.POST(request([{ id: interview.id, interview }]));
  assert.equal(api.records.size, 3, "Retries must not duplicate sessions");
  const saved = (await (await api.GET()).json()).interviews[0];
  assert.equal(saved.attempts.length, 1);
  assert.equal(saved.soloSessions.length, 1);
  assert.equal(saved.attempts[0].transcript[0].answer, "I test the boundaries.");
});

test("deleting an interview also removes its session records without touching another account", async () => {
  const api = fixture();
  await api.POST(request([{ id: interview.id, interview }]));
  api.records.set("users/account-b/interviews/practice-one", interview);
  await api.POST(request([{ id: interview.id, interview: null }]));
  assert.deepEqual([...api.records.keys()], ["users/account-b/interviews/practice-one"]);
});

test("cross-origin writes and mismatched identifiers are rejected", async () => {
  const api = fixture();
  assert.equal((await api.POST(request([{ id: interview.id, interview }], "https://other.example"))).status, 403);
  assert.equal((await api.POST(request([{ id: "another-id", interview }]))).status, 400);
  assert.equal(api.records.size, 0);
});
