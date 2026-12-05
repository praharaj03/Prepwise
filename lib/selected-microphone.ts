"use client";

export function recordSelectedMicrophone(track: MediaStreamTrack, callbacks: { onText(text: string): void; onError(message: string): void; onProcessing(): void }) {
  if (typeof MediaRecorder === "undefined") throw new Error("Audio recording is unavailable in this browser. Type your answer or use the system-default microphone.");
  const captured = track.clone();
  if (track.readyState !== "live" || !track.enabled) { captured.stop(); throw new Error("Your microphone is muted or disconnected. Enable it before speaking."); }
  const stream = new MediaStream([captured]);
  const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((type) => MediaRecorder.isTypeSupported(type));
  let recorder: MediaRecorder;
  try { recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined); }
  catch (error) { captured.stop(); throw error; }
  const controller = new AbortController();
  const chunks: Blob[] = [];
  const startedAt = Date.now();
  let canceled = false, stopped = false, heardSpeech = false, lastSound = startedAt, sampled = false, peak = 0, speechSamples = 0, noiseFloor = 0.0004;
  let released = false;
  let context: AudioContext | null = null;
  let meter: ReturnType<typeof setInterval> | undefined;
  function release() { if (released) return; released = true; if (meter) clearInterval(meter); captured.stop(); void context?.close().catch(() => {}); }
  function finish() { if (!stopped && recorder.state !== "inactive") { stopped = true; recorder.stop(); } }
  recorder.ondataavailable = (event) => { if (!canceled && event.data.size) chunks.push(event.data); };
  recorder.onerror = () => { if (!canceled) callbacks.onError("The selected microphone stopped. Check its connection and try again."); canceled = true; release(); };
  recorder.onstop = async () => {
    release();
    if (canceled) return;
    if (sampled && peak < 0.0001) { callbacks.onError("No input was detected. Use Check microphone in device settings, or increase your system input volume."); return; }
    callbacks.onProcessing();
    try {
      const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
      if (!blob.size) throw new Error("The microphone recording was empty. Check the device and try again.");
      const body = new FormData(); body.append("audio", blob, blob.type.includes("mp4") ? "answer.mp4" : "answer.webm");
      const response = await fetch("/api/interview/transcribe", { method: "POST", body, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)]) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not transcribe your answer.");
      if (!canceled) {
        const text = typeof data.text === "string" ? data.text.trim() : "";
        if (text) callbacks.onText(text);
        else callbacks.onError("No words were recognized. Try speaking again or type your answer.");
      }
    } catch (error) { if (!canceled) callbacks.onError(error instanceof Error ? error.message : "Could not transcribe your answer. Please try again."); }
  };
  try {
    context = new AudioContext();
    const source = context.createMediaStreamSource(stream), analyser = context.createAnalyser();
    analyser.fftSize = 1024; source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    void context.resume().catch(() => {});
    meter = setInterval(() => {
      if (context?.state !== "suspended" && context?.state !== "closed") {
        analyser.getFloatTimeDomainData(samples);
        const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
        sampled = true; peak = Math.max(peak, rms);
        const threshold = Math.max(0.0015, Math.min(0.006, noiseFloor * 2.5));
        if (rms > threshold) { speechSamples++; if (speechSamples >= 2) heardSpeech = true; lastSound = Date.now(); }
        else { speechSamples = 0; if (!heardSpeech) noiseFloor = noiseFloor * .9 + rms * .1; }
      }
      if ((heardSpeech && Date.now() - lastSound > 3200) || (sampled && !heardSpeech && Date.now() - startedAt > 15_000) || Date.now() - startedAt > 60_000) finish();
    }, 100);
  } catch { void context?.close().catch(() => {}); context = null; meter = setInterval(() => { if (Date.now() - startedAt > 60_000) finish(); }, 1000); }
  try { recorder.start(300); }
  catch (error) { canceled = true; release(); throw error; }
  return { finish, cancel() { canceled = true; controller.abort(); finish(); release(); } };
}
