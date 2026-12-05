import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as flush } from "node:timers/promises";
import { loadModule } from "./load-module.mjs";

function microphone(t, { amplitude = .003, contextState = "running" } = {}) {
  const originals = new Map(["MediaRecorder", "MediaStream", "AudioContext", "fetch", "setInterval", "clearInterval"].map(key => [key, globalThis[key]]));
  const now = Date.now;
  let clock = 1000, sample = amplitude, tick, pendingResponse;
  const recorders = [];
  const events = [], texts = [], errors = [], requests = [];
  const clone = { readyState: "live", stop() { this.readyState = "ended"; events.push("released"); } };
  const track = { readyState: "live", enabled: true, clone: () => clone };
  Date.now = () => clock;
  globalThis.MediaStream = class { constructor(tracks) { this.tracks = tracks; } };
  globalThis.MediaRecorder = class {
    static isTypeSupported() { return true; }
    constructor(stream) { this.stream = stream; this.state = "inactive"; this.mimeType = "audio/webm"; recorders.push(this); }
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      queueMicrotask(() => {
        events.push(clone.readyState === "live" ? "final-data-before-release" : "final-data-after-release");
        this.ondataavailable?.({ data: new Blob(["recorded audio"]) });
        this.onstop?.();
      });
    }
  };
  globalThis.AudioContext = class {
    state = contextState;
    createMediaStreamSource() { return { connect() {} }; }
    createAnalyser() { return { fftSize: 1024, getFloatTimeDomainData(values) { values.fill(sample); } }; }
    async resume() {} // A blocked/suspended context must not invalidate a valid recording.
    async close() { this.state = "closed"; }
  };
  globalThis.setInterval = callback => { tick = callback; return 1; };
  globalThis.clearInterval = () => {};
  globalThis.fetch = async (url, options) => {
    requests.push({ url, ...options });
    if (pendingResponse) return pendingResponse;
    return { ok: true, json: async () => ({ text: "A quiet but complete answer." }) };
  };
  t.after(() => { Date.now = now; for (const [key, value] of originals) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } });
  const { recordSelectedMicrophone } = loadModule("lib/selected-microphone.ts");
  return {
    start: () => recordSelectedMicrophone(track, { onText: text => texts.push(text), onError: text => errors.push(text), onProcessing: () => events.push("processing") }),
    advance(ms, value = sample) { clock += ms; sample = value; tick(); },
    delayResponse(promise) { pendingResponse = promise; },
    get recorder() { return recorders.at(-1); }, track, clone, events, texts, errors, requests,
  };
}

test("quiet speech survives a natural pause and final recorder data arrives before track release", async t => {
  const mic = microphone(t);
  mic.start();
  mic.advance(100); mic.advance(100);
  mic.advance(2000, 0);
  assert.equal(mic.recorder.state, "recording", "A two-second thinking pause must not submit the answer");
  mic.advance(100, .003);
  mic.advance(3300, 0);
  await flush();
  assert.deepEqual(mic.texts, ["A quiet but complete answer."]);
  assert.deepEqual(mic.errors, []);
  assert.deepEqual(mic.events.slice(0, 2), ["final-data-before-release", "released"]);
  assert.equal(mic.track.readyState, "live");
  assert.equal(mic.requests.length, 1);
  assert.ok(mic.requests[0].body.get("audio").size > 0);
});

test("manual finish transcribes very quiet audio below the automatic speech threshold", async t => {
  const mic = microphone(t, { amplitude: .0006 });
  const recording = mic.start(); mic.advance(100); recording.finish();
  await flush();
  assert.equal(mic.texts.length, 1);
  assert.deepEqual(mic.errors, []);
});

test("a suspended input meter does not discard captured audio as silence", async t => {
  const mic = microphone(t, { contextState: "suspended" });
  const recording = mic.start(); mic.advance(20000);
  assert.equal(mic.recorder.state, "recording", "A suspended meter cannot impose a false silence cutoff");
  recording.finish();
  await flush();
  assert.equal(mic.requests.length, 1);
  assert.equal(mic.texts.length, 1);
  assert.deepEqual(mic.errors, []);
});

test("silent microphone reports a useful input check without uploading silence", async t => {
  const mic = microphone(t, { amplitude: 0 });
  mic.start(); mic.advance(15100);
  await flush();
  assert.equal(mic.requests.length, 0);
  assert.match(mic.errors[0], /Check microphone/);
  assert.equal(mic.clone.readyState, "ended");
});

test("canceling on mute or end stops the clone and ignores delayed transcription", async t => {
  const mic = microphone(t);
  let resolve;
  mic.delayResponse(new Promise(done => { resolve = done; }));
  const recording = mic.start(); mic.advance(100); recording.finish();
  await flush();
  recording.cancel();
  assert.equal(mic.requests[0].signal.aborted, true);
  resolve({ ok: true, json: async () => ({ text: "Must not be submitted." }) });
  await flush();
  assert.deepEqual(mic.texts, []);
  assert.deepEqual(mic.errors, []);
  assert.equal(mic.track.readyState, "live");
});

test("muted or disconnected input cannot begin a recording", t => {
  const mic = microphone(t);
  mic.track.enabled = false;
  assert.throws(mic.start, /muted or disconnected/);
  assert.equal(mic.clone.readyState, "ended");
});
