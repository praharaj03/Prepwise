import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./load-module.mjs";

function fixture(t) {
  const previous = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key";
  t.after(() => { if (previous === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = previous; });
  const calls = [];
  return { ...loadModule("app/api/interview/transcribe/route.ts", {
    "@ai-sdk/groq": { createGroq: () => ({ transcription: (name) => name }) },
    ai: { experimental_transcribe: async (options) => { calls.push(options); return { text: "  An answer from the selected microphone.  " }; } },
  }), calls };
}
function request(body, origin) { return new Request("http://localhost/api/interview/transcribe", { method: "POST", headers: origin ? { origin } : {}, body }); }
test("selected-microphone audio is passed to Whisper and returned as bounded text", async (t) => {
  const api = fixture(t), body = new FormData();
  body.append("audio", new File([new Uint8Array([1, 2, 3])], "answer.webm", { type: "audio/webm" }));
  const response = await api.POST(request(body));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).text, "An answer from the selected microphone.");
  assert.equal(api.calls[0].model, "whisper-large-v3-turbo");
  assert.equal(api.calls[0].audio.byteLength, 3);
});
test("invalid clips and cross-origin transcription never reach the provider", async (t) => {
  const api = fixture(t), body = new FormData();
  body.append("audio", new File(["image"], "image.png", { type: "image/png" }));
  assert.equal((await api.POST(request(body))).status, 400);
  assert.equal((await api.POST(request(new FormData(), "https://other.example"))).status, 403);
  assert.equal(api.calls.length, 0);
});
