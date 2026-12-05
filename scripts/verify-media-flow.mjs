import assert from "node:assert/strict";

export async function verifyMediaFlow(browser, base) {
  const context = await browser.newContext({ permissions: ["camera", "microphone"] });
  await context.route("**/api/interview/speech", route => route.fulfill({ json: { available: false } }));
  try {
    await context.addInitScript(() => {
      window.__streams = [];
      window.__recognitions = [];
      // Exercise browser-recognition fallback separately from captured-track recording.
      window.__NativeMediaRecorder = window.MediaRecorder;
      window.MediaRecorder = undefined;
      const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async constraints => {
        const stream = await capture(constraints);
        window.__streams.push(stream);
        return stream;
      };
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { getVoices: () => [], cancel() {}, speak(utterance) { setTimeout(() => utterance.onstart?.(), 0); } } });
      window.SpeechRecognition = class {
        constructor() { window.__recognitions.push(this); }
        start() { this.started = true; }
        stop() { this.onend?.(); }
        abort() { this.aborted = true; this.onend?.(); }
      };
    });
    await context.route("**/api/interview/delivery", route => route.fulfill({ json: { assessable: false, score: null, summary: "Synthetic camera.", observations: [], improvements: [] } }));
    const page = await context.newPage();
    const requests = [];
    await page.route("**/api/interview/turn", async route => {
      const data = route.request().postDataJSON();
      requests.push(data);
      await route.fulfill({ json: { reply: "Let us discuss your approach.", nextQuestion: "Explain your design decision " + (data.turns.length + 1) + ".", complete: false, report: null } });
    });
    await page.goto(base + "/interview/starter-google", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Enable camera & microphone", exact: true }).click();
    await page.getByRole("button", { name: "Start video interview", exact: true }).click();
    await page.getByLabel("Your answer", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Stop interviewer audio", exact: true }).click();
    await page.getByRole("button", { name: "Answer by voice", exact: true }).click();
    await page.evaluate(() => window.__recognitions.at(-1).onresult({ results: [{ isFinal: true, 0: { transcript: "I keep state close to its owner." } }] }));
    await page.getByRole("button", { name: "Mute microphone", exact: true }).click();
    assert.equal(requests.length, 1, "Muting must not submit a partial answer");
    assert.equal(await page.evaluate(() => window.__recognitions[0].aborted), true);
    assert.equal(await page.evaluate(() => window.__streams.at(-1).getAudioTracks().every(track => !track.enabled)), true);
    await page.getByRole("button", { name: "Unmute microphone", exact: true }).click();
    assert.equal(await page.evaluate(() => window.__streams.at(-1).getAudioTracks().every(track => track.enabled)), true);
    const submitted = page.waitForRequest(request => request.url().endsWith("/api/interview/turn") && request.method() === "POST");
    await page.evaluate(() => {
      const recognition = window.__recognitions.at(-1);
      recognition.onresult({ results: [{ isFinal: true, 0: { transcript: "Then I lift shared state to the nearest common parent." } }] });
      recognition.onend();
    });
    const payload = (await submitted).postDataJSON();
    assert.equal(payload.turns.length, 1);
    assert.match(payload.turns[0].answer, /close to its owner/);
    assert.match(payload.turns[0].answer, /nearest common parent/);
    await page.waitForFunction(() => document.querySelector(".bot-conversation h2")?.textContent.includes("decision 2"));
    await page.evaluate(() => window.__recognitions[0].onend?.());
    assert.equal(requests.length, 2, "A stale recognition callback must not submit again");
    await page.getByRole("button", { name: "Turn camera off", exact: true }).click();
    assert.equal(await page.evaluate(() => window.__streams.at(-1).getVideoTracks().every(track => !track.enabled)), true);
    assert.equal(await page.evaluate(() => window.__streams.at(-1).getAudioTracks().every(track => track.enabled)), true);
    await page.getByRole("link", { name: "Overview", exact: true }).click();
    await page.waitForURL(base + "/");
    await page.waitForFunction(() => window.__streams.every(stream => stream.getTracks().every(track => track.readyState === "ended")), undefined, { timeout: 3000 });
    assert.equal(await page.evaluate(() => window.__streams.every(stream => stream.getTracks().every(track => track.readyState === "ended"))), true);
    console.log("Media: recognized answers, mute cancellation, unmute, stale callbacks, camera toggle, and navigation cleanup passed.");

    await page.goto(base + "/interview/starter-google", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Enable camera & microphone", exact: true }).click();
    const start = page.getByRole("button", { name: "Start video interview", exact: true });
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some(button => button.textContent.includes("Start video interview") && !button.disabled));
    await page.evaluate(() => window.__streams.at(-1).getAudioTracks()[0].dispatchEvent(new Event("ended")));
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some(button => button.textContent.includes("Start video interview") && button.disabled), undefined, { timeout: 3000 });
    assert.equal(await start.isEnabled(), false, "Start must become unavailable when a required device disconnects");
    assert.equal(await page.evaluate(() => window.__streams.at(-1).getTracks().every(track => track.readyState === "ended")), true);
    console.log("Media: required-device disconnection disables Start and releases capture.");
    const partial = await context.newPage();
    await partial.addInitScript(() => {
      const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = constraints => constraints.video && constraints.audio
        ? Promise.reject(new DOMException("Combined capture unavailable", "NotReadableError"))
        : capture(constraints);
    });
    await partial.route("**/api/interview/turn", route => route.fulfill({ json: { reply: "Welcome.", nextQuestion: "Explain your approach.", complete: false, report: null } }));
    await partial.goto(base + "/interview/starter-google", { waitUntil: "domcontentloaded" });
    await partial.getByRole("button", { name: "Enable camera & microphone", exact: true }).click();
    await partial.getByRole("status").filter({ hasText: "could not start" }).waitFor();
    await partial.getByRole("button", { name: "Enable camera", exact: true }).click();
    await partial.waitForFunction(() => document.querySelector("video")?.srcObject?.getVideoTracks().length === 1);
    assert.equal(await partial.getByRole("button", { name: "Start video interview", exact: true }).isEnabled(), false);
    await partial.getByRole("button", { name: "Enable microphone", exact: true }).click();
    await partial.waitForFunction(() => document.querySelector("video")?.srcObject?.getAudioTracks().length === 1);
    await partial.waitForFunction(() => [...document.querySelectorAll("button")].some(button => button.textContent.includes("Start video interview") && !button.disabled));
    assert.equal(await partial.getByRole("button", { name: "Start video interview", exact: true }).isEnabled(), true);
    assert.equal(await partial.evaluate(() => document.querySelector("video").srcObject.getTracks().every(track => track.readyState === "live")), true);
    await partial.getByRole("button", { name: "Start video interview", exact: true }).click();
    await partial.getByLabel("Your answer", { exact: false }).waitFor();
    await partial.close();
    const typed = await context.newPage();
    await typed.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("Permission denied", "NotAllowedError"); }; });
    await typed.route("**/api/interview/turn", route => route.fulfill({ json: { reply: "Welcome.", nextQuestion: "Explain your approach.", complete: false, report: null } }));
    await typed.goto(base + "/interview/starter-google", { waitUntil: "domcontentloaded" });
    await typed.getByRole("button", { name: "Enable microphone", exact: true }).click();
    await typed.getByRole("status").filter({ hasText: "access is blocked" }).waitFor();
    await typed.getByRole("button", { name: "Start with typed answers", exact: true }).click();
    await typed.getByLabel("Your answer", { exact: false }).waitFor();
    await typed.close();
    console.log("Media: independent camera/microphone recovery, preserved tracks, permission guidance, and typed fallback passed.");
    const selected = await context.newPage();
    await selected.addInitScript(() => {
      window.__deviceRequests = [];
      window.__recordingTracks = [];
      const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.enumerateDevices = async () => [
        { kind: "videoinput", deviceId: "built-in-camera", label: "Built-in webcam" },
        { kind: "videoinput", deviceId: "usb-camera", label: "External USB camera" },
        { kind: "audioinput", deviceId: "built-in-mic", label: "Built-in microphone" },
        { kind: "audioinput", deviceId: "headset-mic", label: "USB headset microphone" },
      ];
      navigator.mediaDevices.getUserMedia = constraints => {
        window.__deviceRequests.push(JSON.parse(JSON.stringify(constraints)));
        return capture({ video: !!constraints.video, audio: !!constraints.audio });
      };
      window.AudioContext = class {
        createMediaStreamSource() { return { connect() {} }; }
        createAnalyser() { return { fftSize: 1024, getFloatTimeDomainData(samples) { samples.fill(0.003); } }; }
        async resume() {} async close() {}
      };
      window.MediaRecorder = class {
        static isTypeSupported() { return true; }
        constructor(stream) { window.__recordingTracks.push(stream.getAudioTracks()[0]); this.state = "inactive"; this.mimeType = "audio/webm"; }
        start() { this.state = "recording"; }
        stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["synthetic-audio"], { type: "audio/webm" }) }); queueMicrotask(() => this.onstop?.()); }
      };
    });
    const selectedPayloads = [];
    await selected.route("**/api/interview/transcribe", route => route.fulfill({ json: { text: "This answer came from the selected headset microphone." } }));
    await selected.route("**/api/interview/turn", route => {
      const payload = route.request().postDataJSON(); selectedPayloads.push(payload);
      return route.fulfill({ json: { reply: "Thank you.", nextQuestion: "Explain the next tradeoff.", complete: false, report: null } });
    });
    await selected.goto(base + "/interview/starter-google", { waitUntil: "domcontentloaded" });
    await selected.getByLabel("Choose camera", { exact: true }).selectOption("usb-camera");
    await selected.getByLabel("Choose microphone", { exact: true }).selectOption("headset-mic");
    await selected.getByRole("button", { name: "Enable camera & microphone", exact: true }).click();
    await selected.getByRole("button", { name: "Check microphone", exact: true }).click();
    await selected.getByRole("status").filter({ hasText: "Microphone input detected" }).waitFor();
    assert.ok(await selected.getByRole("meter", { name: "Microphone input level" }).evaluate(meter => meter.value > 0));
    await selected.getByRole("button", { name: "Start video interview", exact: true }).click();
    assert.equal(await selected.evaluate(() => window.__deviceRequests[0].video.deviceId.exact), "usb-camera");
    assert.equal(await selected.evaluate(() => window.__deviceRequests[0].audio.deviceId.exact), "headset-mic");
    assert.equal(await selected.evaluate(() => window.__deviceRequests[0].audio.autoGainControl && window.__deviceRequests[0].audio.echoCancellation && window.__deviceRequests[0].audio.noiseSuppression), true);
    await selected.getByRole("button", { name: "Stop interviewer audio", exact: true }).click();
    await selected.getByRole("button", { name: "Answer by voice", exact: true }).click();
    await selected.waitForFunction(() => window.__recordingTracks.length === 1);
    await selected.waitForTimeout(250);
    await selected.getByRole("button", { name: "Finish speaking", exact: true }).click();
    await selected.waitForFunction(() => document.querySelector(".ai-answer textarea")?.value === "" && document.querySelector(".bot-conversation .eyebrow")?.textContent.includes("2 OF"));
    assert.equal(selectedPayloads.at(-1).turns[0].answer, "This answer came from the selected headset microphone.");
    assert.equal(await selected.evaluate(() => window.__recordingTracks[0].readyState), "ended");
    assert.equal(await selected.evaluate(() => document.querySelector("video").srcObject.getAudioTracks()[0].readyState), "live");
    await selected.getByRole("button", { name: "Device settings", exact: true }).click();
    await selected.getByLabel("Choose camera", { exact: true }).selectOption("built-in-camera");
    await selected.waitForFunction(() => window.__deviceRequests.at(-1).video?.deviceId?.exact === "built-in-camera");
    assert.equal(await selected.evaluate(() => document.querySelector("video").srcObject.getAudioTracks()[0].readyState), "live");
    await selected.getByLabel("Choose microphone", { exact: true }).selectOption("");
    await selected.waitForFunction(() => window.__deviceRequests.at(-1).audio && !window.__deviceRequests.at(-1).audio.deviceId);
    await selected.getByRole("button", { name: "Device settings", exact: true }).click();
    await selected.getByRole("button", { name: "Stop interviewer audio", exact: true }).click();
    await selected.getByRole("button", { name: "Answer by voice", exact: true }).click();
    await selected.waitForFunction(() => window.__recordingTracks.length === 2);
    await selected.waitForTimeout(250);
    await selected.getByRole("button", { name: "Finish speaking", exact: true }).click();
    await selected.waitForFunction(() => document.querySelector(".bot-conversation .eyebrow")?.textContent.includes("3 OF"));
    assert.equal(selectedPayloads.at(-1).turns.length, 2, "The system-default microphone must also reach transcription");
    assert.equal(await selected.evaluate(() => window.__recognitions.length), 0, "Captured-track recording must bypass unreliable browser recognition");
    await selected.close();
    console.log("Media: quiet input meter, audio processing constraints, selected/default-track transcription, and live device switching passed.");
    const recorded = await context.newPage();
    await recorded.addInitScript(() => { window.MediaRecorder = window.__NativeMediaRecorder; });
    const uploads = [], recordedTurns = [];
    await recorded.route("**/api/interview/transcribe", route => {
      uploads.push(route.request().postDataBuffer());
      return route.fulfill({ json: { text: "This answer came through the native audio recorder." } });
    });
    await recorded.route("**/api/interview/turn", route => {
      recordedTurns.push(route.request().postDataJSON());
      return route.fulfill({ json: { reply: "Thank you.", nextQuestion: "Explain the next tradeoff.", complete: false, report: null } });
    });
    await recorded.goto(base + "/interview/starter-google", { waitUntil: "domcontentloaded" });
    await recorded.getByRole("button", { name: "Enable camera & microphone", exact: true }).click();
    await recorded.getByRole("button", { name: "Check microphone", exact: true }).click();
    await recorded.getByRole("status").filter({ hasText: "Microphone input detected" }).waitFor();
    await recorded.screenshot({ path: ".tmp/microphone-check.png", fullPage: true });
    await recorded.getByRole("button", { name: "Start video interview", exact: true }).click();
    await recorded.getByRole("button", { name: "Stop interviewer audio", exact: true }).click();
    await recorded.getByRole("button", { name: "Answer by voice", exact: true }).click();
    await recorded.getByRole("button", { name: "Finish speaking", exact: true }).waitFor();
    await recorded.waitForTimeout(1000);
    await recorded.getByRole("button", { name: "Finish speaking", exact: true }).click();
    await recorded.waitForFunction(() => document.querySelector(".bot-conversation .eyebrow")?.textContent.includes("2 OF"));
    assert.equal(uploads.length, 1);
    assert.ok(uploads[0].includes(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])), "Native recording must contain a WebM header");
    assert.ok(uploads[0].length > 1000);
    assert.equal(recordedTurns.at(-1).turns[0].answer, "This answer came through the native audio recorder.");
    assert.equal(await recorded.evaluate(() => window.__streams.at(-1).getAudioTracks()[0].readyState), "live");
    await recorded.getByRole("link", { name: "Overview", exact: true }).click();
    await recorded.waitForFunction(() => window.__streams.every(stream => stream.getTracks().every(track => track.readyState === "ended")));
    await recorded.close();
    console.log("Media: native Chrome recording produces valid WebM, reaches transcription, submits the response, and releases devices on exit.");
    const natural = await context.newPage();
    let speechRequests = 0;
    await natural.addInitScript(() => {
      window.__players = [];
      window.Audio = class {
        constructor() { window.__players.push(this); }
        async play() { this.played = true; }
        pause() { this.paused = true; }
      };
    });
    await natural.route("**/api/interview/speech", route => {
      if (route.request().method() === "GET") return route.fulfill({ json: { available: true } });
      speechRequests++;
      return route.fulfill({ contentType: "audio/mpeg", headers: { "X-Voice-Accent": "american" }, body: Buffer.from([73, 68, 51]) });
    });
    await natural.route("**/api/interview/turn", route => route.fulfill({ json: { reply: "Hmm, okay.", nextQuestion: "Explain your approach.", complete: false, report: null } }));
    await natural.goto(base + "/interview/starter-google", { waitUntil: "domcontentloaded" });
    await natural.getByRole("button", { name: "Start with typed answers", exact: true }).click();
    await natural.waitForFunction(() => window.__players[0]?.played);
    await natural.getByRole("button", { name: "Stop interviewer audio", exact: true }).click();
    assert.equal(await natural.evaluate(() => window.__players[0].paused), true);
    await natural.getByRole("button", { name: "Replay interviewer question", exact: true }).click();
    await natural.waitForFunction(() => window.__players[1]?.played);
    assert.equal(speechRequests, 1, "Replay must reuse its clip without spending more credits");
    assert.match(await natural.locator(".interviewer-voice-label").innerText(), /American English/);
    await natural.getByRole("link", { name: "Overview", exact: true }).click();
    await natural.waitForFunction(() => window.__players[1]?.paused === true);
    assert.equal(await natural.evaluate(() => window.__players[1].paused), true);
    await natural.close();
    const unavailable = await context.newPage();
    await unavailable.route("**/api/interview/speech", route => route.fulfill(route.request().method() === "GET" ? { json: { available: true } } : { status: 429, json: { error: "Free allowance exhausted" } }));
    await unavailable.route("**/api/interview/turn", route => route.fulfill({ json: { reply: "Welcome.", nextQuestion: "Explain your approach.", complete: false, report: null } }));
    await unavailable.goto(base + "/interview/starter-google", { waitUntil: "domcontentloaded" });
    await unavailable.getByRole("button", { name: "Start with typed answers", exact: true }).click();
    await unavailable.getByText("Natural voice is unavailable. Using the voice on this device.", { exact: true }).waitFor();
    assert.match(await unavailable.locator(".interviewer-voice-label").innerText(), /device/);
    await unavailable.close();
    console.log("Voice: natural audio playback, free replay caching, interruption, navigation cleanup, and quota fallback passed.");
  } finally { await context.close(); }
}
