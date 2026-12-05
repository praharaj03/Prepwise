import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./load-module.mjs";

const details = { role: "QA Engineer", type: "Technical", level: "Senior", difficulty: "Hard", techstack: "Playwright, API testing", amount: 5, jobDescription: "Test reliable APIs." };
const questions = Array.from({ length: 5 }, (_, index) => "Explain how you would verify API requirement " + index + ".");
const report = { score: 80, verdict: "SELECTED", summary: "Clear explanation.", scores: { knowledge: 80, reasoning: 80, communication: 80, roleFit: 80 }, strengths: ["Concrete example."], improvements: ["Discuss failures."], answered: 5, total: 5 };
function storage(t) {
  const previous = globalThis.window, values = new Map();
  globalThis.window = { localStorage: { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, value) }, dispatchEvent() {} };
  t.after(() => { if (previous === undefined) delete globalThis.window; else globalThis.window = previous; });
  return { library: loadModule("lib/local-interviews.ts"), values };
}
function env(t) { const previous = process.env.GROQ_API_KEY; process.env.GROQ_API_KEY = "test-key"; t.after(() => { if (previous === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = previous; }); }
const req = (body, origin) => new Request("http://localhost/api/interview/generate", { method: "POST", headers: origin ? { origin } : {}, body: JSON.stringify(body) });
function route(filename, output) {
  const calls = [];
  return { ...loadModule(filename, { "@ai-sdk/groq": { createGroq: () => (name) => name }, ai: { Output: { object: (value) => value, json: () => ({ type: "json" }) }, generateText: async (options) => { calls.push(options); return { output }; } } }), calls };
}

test("generated question sets reject missing, duplicate, and oversized sessions", async (t) => {
  env(t); t.mock.method(console, "error", () => {});
  const valid = route("app/api/interview/generate/route.ts", { questions });
  const response = await valid.POST(req(details));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).questions, questions);
  assert.equal(JSON.parse(valid.calls[0].prompt).jobDescription, details.jobDescription);
  assert.equal((await valid.POST(req({ ...details, amount: 21 }))).status, 400);
  assert.equal((await valid.POST(req(details, "https://other.example"))).status, 403);
  assert.equal(valid.calls.length, 1);
  for (const generated of [questions.slice(0, 4), [...questions.slice(0, 4), questions[0].toUpperCase()]]) {
    const invalid = route("app/api/interview/generate/route.ts", { questions: generated });
    assert.equal((await invalid.POST(req(details))).status, 502);
  }
});

test("question plans, all retakes, and solo notes survive storage and backups", (t) => {
  const { library, values } = storage(t);
  const interview = library.saveInterview(details, { questions, source: "ai" });
  for (let index = 0; index < 12; index++) library.savePracticeResult(interview, report, { id: "attempt-" + index, duration: 100, transcript: [{ question: questions[0], answer: "A concrete example " + index }] });
  library.savePracticeResult(interview, report, { id: "attempt-11", duration: 102, transcript: [{ question: questions[0], answer: "Retried save" }] });
  library.saveSoloSession(interview, { id: "solo-1", createdAt: new Date().toISOString(), duration: 60, transcript: [{ question: questions[0], answer: "My notes" }] });
  const saved = library.parseSavedInterviews(values.get(library.INTERVIEW_STORAGE_KEY))[0];
  assert.deepEqual(saved.questions, questions);
  assert.equal(saved.attempts.length, 12, "Retakes must not discard older sessions");
  assert.equal(saved.attempts[0].transcript[0].answer, "Retried save");
  assert.equal(saved.soloSessions[0].transcript[0].answer, "My notes");
  assert.equal(saved.jobDescription, details.jobDescription);
});

test("account libraries and pending changes stay isolated and acknowledgement cannot drop a newer save", (t) => {
  const { library, values } = storage(t);
  const guest = library.saveInterview(details);
  library.setWorkspaceUser("account-a");
  assert.equal(library.getPendingCloudChanges().length, 0);
  library.importGuestLibrary();
  const sent = library.getPendingCloudChanges();
  assert.equal(sent[0].change.id, guest.id);
  library.savePracticeResult(guest, report);
  library.acknowledgeCloudChanges(sent);
  assert.equal(library.getPendingCloudChanges().length, 1, "A newer offline save still needs syncing");
  library.setWorkspaceUser("account-b");
  assert.equal(library.getPendingCloudChanges().length, 0);
  library.mergeCloudLibrary([]);
  assert.equal(library.parseSavedInterviews(values.get(library.INTERVIEW_STORAGE_KEY + ":account-b")).length, 0);
  library.setWorkspaceUser("account-a");
  library.removeInterview(guest.id);
  library.mergeCloudLibrary([guest]);
  assert.equal(library.parseSavedInterviews(values.get(library.INTERVIEW_STORAGE_KEY + ":account-a")).length, 0, "Pending deletion must not be resurrected by a stale cloud read");
  library.setWorkspaceUser(null);
  assert.equal(library.parseSavedInterviews(values.get(library.INTERVIEW_STORAGE_KEY))[0].id, guest.id);
});

test("camera feedback only accepts bounded JPEG data and does not invent marks for unusable frames", async (t) => {
  env(t);
  const feedback = { assessable: false, score: 90, summary: "No usable camera view.", observations: [], improvements: [] };
  const camera = route("app/api/interview/delivery/route.ts", feedback);
  assert.equal((await camera.POST(req({ snapshots: ["https://other.example/image.jpg"] }))).status, 400);
  assert.equal((await camera.POST(req({ snapshots: Array(4).fill("data:image/jpeg;base64,YQ==") }))).status, 400);
  assert.equal(camera.calls.length, 0);
  const response = await camera.POST(req({ snapshots: ["data:image/jpeg;base64,YQ=="] }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).score, null);
  assert.equal(camera.calls[0].messages[0].content[1].type, "image");
  assert.match(camera.calls[0].system, /Do not infer emotions/);
});

test("delivery marks remain separate from answer scores and browser voice prefers Indian women", () => {
  const { summarizeDelivery } = loadModule("lib/interview-delivery.ts");
  const feedback = summarizeDelivery([{ assessable: true, score: 80, summary: "Usable framing.", observations: ["Upper body visible."], improvements: [] }, { assessable: false, score: null, summary: "Unavailable.", observations: [], improvements: [] }]);
  assert.equal(feedback.score, 80);
  assert.equal(summarizeDelivery([]), undefined);
  const { selectInterviewVoice } = loadModule("lib/useVoiceInterview.ts");
  const male = { name: "Male English voice", lang: "en-US" }, indian = { name: "Microsoft Heera", lang: "en-IN" };
  assert.equal(selectInterviewVoice([male, indian]), indian);
});
