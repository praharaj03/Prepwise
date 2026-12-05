import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./load-module.mjs";

const female = { voiceId: "free-female", name: "Sarah", category: "premade", labels: { gender: "female", language: "en", accent: "american" }, availableForTiers: [] };
function fixture(t, { tier = "free", used = 0, limit = 10000, voice = female } = {}) {
  const previous = process.env.ELEVENLABS_API_KEY, voiceId = process.env.ELEVENLABS_VOICE_ID;
  process.env.ELEVENLABS_API_KEY = "fixture-key"; delete process.env.ELEVENLABS_VOICE_ID;
  t.after(() => { if (previous === undefined) delete process.env.ELEVENLABS_API_KEY; else process.env.ELEVENLABS_API_KEY = previous; if (voiceId === undefined) delete process.env.ELEVENLABS_VOICE_ID; else process.env.ELEVENLABS_VOICE_ID = voiceId; });
  const calls = [];
  const api = loadModule("app/api/interview/speech/route.ts", {
    "@elevenlabs/elevenlabs-js": { ElevenLabsClient: class {
      user = { subscription: { get: async () => ({ tier, characterCount: used, characterLimit: limit }) } };
      voices = { search: async () => ({ voices: [voice] }), get: async () => voice };
      textToSpeech = { convert: async (id, options) => { calls.push({ id, options }); return new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([73, 68, 51])); controller.close(); } }); } };
    } },
  });
  return { ...api, calls };
}
function request(text, origin) { return new Request("http://localhost/api/interview/speech", { method: "POST", headers: { "Content-Type": "application/json", ...(origin ? { origin } : {}) }, body: JSON.stringify({ text }) }); }

test("natural speech uses an available female voice with short controlled pauses", async (t) => {
  const api = fixture(t), response = await api.POST(request("Hmm, okay.\n\nWhat would you change?"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "audio/mpeg");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(api.calls[0].id, female.voiceId);
  assert.equal(api.calls[0].options.modelId, "eleven_flash_v2_5");
  assert.match(api.calls[0].options.text, /<break time="0.45s" \/>/);
});

test("exhausted free allowance and paid accounts never synthesize or enter overage", async (t) => {
  for (const options of [{ used: 9999 }, { tier: "starter" }]) {
    const api = fixture(t, options);
    assert.equal((await api.POST(request("Tell me about your approach."))).status, 429);
    assert.equal(api.calls.length, 0);
  }
});

test("paid library voices and injected speech markup cannot bypass free voice restrictions", async (t) => {
  const api = fixture(t, { voice: { ...female, category: "professional" } });
  process.env.ELEVENLABS_VOICE_ID = "premium-voice";
  assert.equal((await api.POST(request("Hello."))).status, 503);
  assert.equal(api.calls.length, 0);
  const { prepareNaturalSpeech, chooseFreeInterviewVoice } = loadModule("lib/interviewer-speech.ts");
  assert.equal(prepareNaturalSpeech('<break time="3s" />Hello [shouting] & welcome.'), "Hello &amp; welcome.");
  const indian = { ...female, voiceId: "designed-indian", category: "generated", labels: { gender: "female", accent: "indian", language: "en" } };
  assert.equal(chooseFreeInterviewVoice([female, indian]).voiceId, indian.voiceId);
});

test("invalid or cross-origin speech requests never generate chargeable audio", async (t) => {
  const api = fixture(t);
  assert.equal((await api.POST(request("Hello", "https://another.example"))).status, 403);
  assert.equal((await api.POST(request("x".repeat(3501)))).status, 400);
  assert.equal(api.calls.length, 0);
});
