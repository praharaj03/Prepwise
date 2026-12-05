"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import FeedbackSummary from "./FeedbackSummary";
import { downloadInterviewReport } from "@/lib/download-report";
import { AudioLines, Camera, CameraOff, Check, Clock3, LoaderCircle, Mic, MicOff, Phone, PhoneOff, RotateCcw, Send, Volume2 } from "lucide-react";
import { botTurnResponseSchema, type BotTurnRequest, type InterviewReport } from "@/lib/interview-bot";
import { savePracticeResult } from "@/lib/local-interviews";
import { useVoiceInterview } from "@/lib/useVoiceInterview";
import { useDeliveryFeedback } from "@/lib/use-delivery-feedback";
import { mediaAccessMessage } from "@/lib/media-permissions";

type Turn = BotTurnRequest["turns"][number];

export default function InterviewRoom({ interview, onActiveChange }: { interview: Interview; onActiveChange?: (active: boolean) => void }) {
  const [phase, setPhase] = useState<"ready" | "active" | "complete">("ready");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState("");
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [microphoneReady, setMicrophoneReady] = useState(false);
  const devicesReady = cameraReady && microphoneReady;
  const [mediaPending, setMediaPending] = useState(false);
  const [micMuted, setMicMuted] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [report, setReport] = useState<InterviewReport | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const cameraVersion = useRef(0);
  const microphoneMuted = useRef(true);
  const mounted = useRef(false);
  const busy = useRef(false);
  const sessionId = useRef("");
  const finishedAt = useRef("");
  const requestController = useRef<AbortController | null>(null);
  const [deliveryEnabled, setDeliveryEnabled] = useState(true);
  const [inputDevices, setInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamera, setSelectedCamera] = useState("");
  const [selectedMicrophone, setSelectedMicrophone] = useState("");
  const [activeCamera, setActiveCamera] = useState("");
  const [activeMicrophone, setActiveMicrophone] = useState("");
  const refreshDevices = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      setInputDevices(devices.filter((device) => device.kind === "videoinput" || device.kind === "audioinput"));
    } catch { /* Device names become available after the browser grants access. */ }
  }, []);
  const { speaking, preparingSpeech, voiceLabel, listening, speak, listen: startListening, stopSpeech, stopListening, finishListening } = useVoiceInterview({ onDraft: setDraft, onNotice: setNotice, isMuted: () => microphoneMuted.current, isBusy: () => busy.current, getAudioTrack: () => stream.current?.getAudioTracks()[0], useSelectedMicrophone: () => !!selectedMicrophone });
  const { analyze, cameraNotice } = useDeliveryFeedback(video, deliveryEnabled && cameraOn, phase === "active" && !pending && !speaking);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      requestController.current?.abort();
      stream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    const listing = navigator.mediaDevices?.enumerateDevices?.();
    void listing?.then((devices) => setInputDevices(devices.filter((device) => device.kind === "videoinput" || device.kind === "audioinput"))).catch(() => {});
    const changed = () => void refreshDevices();
    navigator.mediaDevices?.addEventListener?.("devicechange", changed);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", changed);
  }, [refreshDevices]);

  useEffect(() => {
    if (phase !== "active") return;
    const timer = setInterval(() => setElapsed((seconds) => seconds + 1), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => { onActiveChange?.(phase === "active" || pending); return () => onActiveChange?.(false); }, [phase, pending, onActiveChange]);

  function stopCamera() {
    cameraVersion.current++;
    const media = stream.current;
    stream.current = null;
    media?.getTracks().forEach((track) => track.stop());
    if (video.current) video.current.srcObject = null;
    setCameraOn(false);
    setCameraReady(false);
    setMicrophoneReady(false);
    setActiveCamera("");
    setActiveMicrophone("");
    setMediaPending(false);
    setMicMuted(true);
    microphoneMuted.current = true;
  }

  async function enableDevices(device: "both" | "camera" | "microphone" = "both", selection: { camera?: string; microphone?: string } = {}) {
    if (mediaPending) return;
    const version = ++cameraVersion.current;
    setNotice("");
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) { setNotice("Open PrepWise on localhost or an HTTPS address in Chrome or Edge to enable camera and microphone access. You can also continue with typed answers."); return; }
    setMediaPending(true);
    try {
      const wantsVideo = device !== "microphone", wantsAudio = device !== "camera";
      const cameraId = selection.camera ?? selectedCamera;
      const microphoneId = selection.microphone ?? selectedMicrophone;
      const audio = wantsAudio ? microphoneId ? { deviceId: { exact: microphoneId } } : true : false;
      let media: MediaStream;
      try {
        media = await navigator.mediaDevices.getUserMedia({ video: wantsVideo ? { ...(cameraId ? { deviceId: { exact: cameraId } } : { facingMode: "user" }), width: { ideal: 1280 }, height: { ideal: 720 } } : false, audio });
      } catch (reason) {
        if (reason instanceof Error && reason.name === "OverconstrainedError") media = await navigator.mediaDevices.getUserMedia({ video: wantsVideo ? cameraId ? { deviceId: { exact: cameraId } } : true : false, audio });
        else throw reason;
      }
      if (!mounted.current || version !== cameraVersion.current || !video.current) { media.getTracks().forEach((track) => track.stop()); return; }
      const old = stream.current;
      const kept = old?.getTracks().filter((track) => (track.kind === "video" ? !wantsVideo : !wantsAudio) && track.readyState === "live") || [];
      old?.getTracks().filter((track) => !kept.includes(track)).forEach((track) => track.stop());
      const combined = kept.length ? new MediaStream([...kept, ...media.getTracks()]) : media;
      stream.current = combined;
      video.current.srcObject = combined;
      void video.current.play().catch(() => {});
      for (const track of combined.getTracks()) {
        track.addEventListener("ended", () => {
          if (!mounted.current || stream.current !== combined) return;
          stopListening();
          stopCamera();
          setNotice("A camera or microphone disconnected. Re-enable both devices before starting. You can continue an active interview with typed answers.");
        }, { once: true });
      }
      const hasCamera = combined.getVideoTracks().some((track) => track.readyState === "live");
      const hasMicrophone = combined.getAudioTracks().some((track) => track.readyState === "live");
      setCameraReady(hasCamera);
      setMicrophoneReady(hasMicrophone);
      setCameraOn(hasCamera && combined.getVideoTracks().some((track) => track.enabled));
      if (wantsAudio) { setMicMuted(!hasMicrophone); microphoneMuted.current = !hasMicrophone; }
      setActiveCamera(combined.getVideoTracks()[0]?.label || "");
      setActiveMicrophone(combined.getAudioTracks()[0]?.label || "");
      await refreshDevices();
    } catch (reason) {
      if (mounted.current && version === cameraVersion.current) {
        setNotice(mediaAccessMessage(reason, device));
      }
    } finally { if (mounted.current && version === cameraVersion.current) setMediaPending(false); }
  }

  function chooseCamera(id: string) {
    setSelectedCamera(id);
    if (cameraReady) void enableDevices("camera", { camera: id });
  }
  function chooseMicrophone(id: string) {
    stopListening();
    setSelectedMicrophone(id);
    if (microphoneReady) void enableDevices("microphone", { microphone: id });
  }

  function toggleCamera() {
    if (!stream.current) return;
    const enabled = !cameraOn;
    stream.current.getVideoTracks().forEach((track) => { track.enabled = enabled; });
    setCameraOn(enabled);
  }

  function toggleMicrophone() {
    const muted = !microphoneMuted.current;
    microphoneMuted.current = muted;
    setMicMuted(muted);
    stream.current?.getAudioTracks().forEach((track) => { track.enabled = !muted; });
    if (muted) stopListening();
    else if (phase === "active" && !pending && !speaking) listen(question, turns, draft);
  }

  function listen(questionText: string, previousTurns: Turn[], base = "") {
    startListening(base, (answer) => { void requestTurn("answer", [...previousTurns, { question: questionText, answer }]); });
  }

  async function requestTurn(action: BotTurnRequest["action"], nextTurns: Turn[]) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    stopListening();
    stopSpeech();
    const controller = new AbortController();
    requestController.current = controller;
    try {
      if (nextTurns.length > turns.length) {
        const delivery = await analyze(controller.signal);
        if (delivery) nextTurns = nextTurns.map((turn, index) => index === nextTurns.length - 1 ? { ...turn, delivery } : turn);
      }
      const response = await fetch("/api/interview/turn", {
        method: "POST", headers: { "Content-Type": "application/json" },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]),
        body: JSON.stringify({ action, role: interview.role, level: interview.level, difficulty: interview.difficulty || "Medium", focus: interview.type, skills: interview.techstack, questionCount: interview.questions.length, preparedQuestions: interview.questions, jobDescription: interview.jobDescription || "", company: interview.company, turns: nextTurns }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(typeof json.error === "string" ? json.error : "The interviewer couldn’t respond. Please retry.");
      const result = botTurnResponseSchema.parse(json);
      if (!mounted.current) return;
      setTurns(nextTurns);
      setReply(result.reply);
      setQuestion(result.nextQuestion);
      setDraft("");
      if (result.complete && result.report) {
        setPhase("complete");
        setReport(result.report);
        stopCamera();
        finishedAt.current = new Date().toISOString();
        try { savePracticeResult(interview, result.report, { transcript: nextTurns, duration: elapsed, id: sessionId.current || crypto.randomUUID() }); }
        catch { setNotice("Your result is shown here, but browser storage could not save it. Download the report before leaving."); }
        speak(result.reply);
      } else {
        setPhase("active");
        // Release the request lock before the bot finishes speaking and opens the mic.
        busy.current = false;
        speak(result.reply + "\n\n" + result.nextQuestion, () => { if (!microphoneMuted.current) listen(result.nextQuestion, nextTurns); });
      }
    } catch (reason) {
      if (!mounted.current) return;
      setError(reason instanceof Error && reason.name !== "TimeoutError" ? reason.message : "The interviewer took too long. Retry when you’re ready; your answer is still here.");
      if (action === "start") stopCamera();
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  }

  function begin(typedOnly = false) {
    if (busy.current || (!typedOnly && !devicesReady) || mediaPending) return;
    sessionId.current = crypto.randomUUID();
    setPhase("ready");
    setTurns([]);
    setReply("");
    setQuestion("");
    setDraft("");
    setElapsed(0);
    setReport(null);
    setNotice("");
    void requestTurn("start", []);
  }

  function resetInterview() {
    stopListening();
    stopSpeech();
    stopCamera();
    setPhase("ready");
    setReport(null);
    setTurns([]);
    setQuestion("");
    setReply("");
    setDraft("");
    setElapsed(0);
    setError("");
    setNotice("");
  }

  function submitAnswer() {
    const answer = draft.trim();
    if (!answer || !question || busy.current) return;
    void requestTurn("answer", [...turns, { question, answer }]);
  }

  function endInterview() {
    if (!window.confirm("End and evaluate this mock interview? Unanswered questions will count as zero.")) return;
    const nextTurns = draft.trim() && question ? [...turns, { question, answer: draft.trim() }] : turns;
    void requestTurn("finish", nextTurns);
  }

  function downloadReport() {
    if (report) downloadInterviewReport(interview, report, turns, finishedAt.current, elapsed);
  }

  const duration = String(Math.floor(elapsed / 60)).padStart(2, "0") + ":" + String(elapsed % 60).padStart(2, "0");
  const status = pending ? "Interviewer is thinking…" : phase === "complete" ? "Interview complete" : preparingSpeech ? "Preparing interviewer’s voice…" : speaking ? "Interviewer is speaking" : listening ? "Listening to your answer" : phase === "active" ? "Your turn" : "Ready to meet your interviewer";

  return <section className="voice-room ai-interview-room" aria-label="One-to-one AI video interview">
    <div className="voice-room-bar"><span className={phase === "active" ? "call-status live" : "call-status"}><i />{status}</span><span className="call-timer"><Clock3 size={13} />{duration}</span></div>
    <div className="participants video-participants"><div className="participant bot-participant"><span className="participant-label">PREPWISE · AI INTERVIEWER</span><div className={speaking ? "bot-avatar is-speaking" : "bot-avatar"}><div className="bot-face"><span /><span /><i /></div></div><h3>Ananya · Your interviewer</h3><span className="interviewer-voice-label">{voiceLabel}</span><p>{pending ? "Considering your response" : speaking ? "Asking, listening, helping you improve" : "One conversation. One step forward."}</p><span className="participant-icon" aria-hidden="true"><AudioLines size={15} /></span></div><div className="participant participant-human candidate-participant"><video ref={video} autoPlay playsInline muted className={cameraOn ? "candidate-video" : "candidate-video hidden-video"} />{!cameraOn && <><span className="human-avatar"><CameraOff size={27} /></span><h3>Your camera preview</h3><p>Camera off · Voice and text still work</p><button className="text-link preview-enable" onClick={() => void enableDevices("camera")} disabled={mediaPending}>Turn on camera preview</button></>}<span className="participant-label candidate-label">YOU · CANDIDATE</span><span className="camera-local-label">{deliveryEnabled ? "Camera presentation feedback on" : "Local preview only"}</span></div></div>
    {phase !== "complete" && <div className="device-check"><div><span className="eyebrow">STEP 1 / DEVICE CHECK</span><h3>{devicesReady ? "Your camera and microphone are ready." : "Set up your camera and microphone."}</h3><p>Allow access, check your preview, then start. You can enable each device separately with the controls below, or continue by typing.</p><div className="device-selectors"><div><label htmlFor="camera-device">Choose camera</label><select id="camera-device" value={selectedCamera} disabled={mediaPending} onChange={(event) => chooseCamera(event.target.value)}><option value="">System default camera</option>{inputDevices.filter((device) => device.kind === "videoinput").map((device, index) => <option value={device.deviceId} key={device.deviceId || index}>{device.label || "Camera " + (index + 1)}</option>)}</select></div><div><label htmlFor="microphone-device">Choose microphone</label><select id="microphone-device" value={selectedMicrophone} disabled={mediaPending} onChange={(event) => chooseMicrophone(event.target.value)}><option value="">System default microphone</option>{inputDevices.filter((device) => device.kind === "audioinput").map((device, index) => <option value={device.deviceId} key={device.deviceId || index}>{device.label || "Microphone " + (index + 1)}</option>)}</select></div></div><p className="field-hint">Allow access once to see device names. Choose a built-in, USB, or headset device; changing a device switches it immediately.</p>{(activeCamera || activeMicrophone) && <p className="active-devices">{activeCamera && <span>Camera: {activeCamera}</span>}{activeMicrophone && <span>Microphone: {activeMicrophone}</span>}</p>}<label className="camera-feedback-toggle"><input type="checkbox" checked={deliveryEnabled} onChange={(event) => setDeliveryEnabled(event.target.checked)} />Include camera presentation feedback</label><p className="field-hint">Up to 3 still snapshots per answer help with framing, posture, and visible gestures.</p><div className="device-status"><span className={cameraReady ? "ready" : ""}><Camera size={13} />Camera {cameraReady ? "ready" : "not enabled"}</span><span className={microphoneReady ? "ready" : ""}><Mic size={13} />Microphone {microphoneReady ? "ready" : "not enabled"}</span></div></div><button className="secondary-button" type="button" onClick={() => void enableDevices()} disabled={mediaPending || devicesReady}>{mediaPending ? <><LoaderCircle size={16} className="spin" />Waiting for permission...</> : devicesReady ? <><Check size={16} />Devices ready</> : <><Camera size={16} />Enable camera & microphone</>}</button></div>}
    {phase === "complete" && report ? <FeedbackSummary report={report} onDownload={downloadReport}><Link className="text-link" href={"/interview/" + interview.id + "/feedback"}>View full feedback</Link><button className="primary-button" onClick={resetInterview}><RotateCcw size={15} />Interview again</button></FeedbackSummary> : <><div className="bot-conversation" aria-live="polite" aria-busy={pending}><progress className="session-progress" value={turns.length} max={interview.questions.length} aria-label="Questions answered" /><span className="eyebrow">{phase === "ready" ? "ONE CANDIDATE. ONE AI INTERVIEWER." : "QUESTION " + (turns.length + 1) + " OF " + interview.questions.length}</span>{reply && <p className="bot-reply">{reply}</p>}<h2>{question || "A real rehearsal for your next opportunity."}</h2>{phase === "ready" && <p>The bot will ask questions for your {interview.role} role at {interview.difficulty || "Medium"} complexity, respond to your answers, and give you a final Selected or Rejected mock result.</p>}</div>{phase === "active" && <div className="ai-answer"><label htmlFor="candidate-answer">Your answer <span>{micMuted ? "MICROPHONE MUTED" : listening ? "LISTENING" : "SPEAK OR TYPE"}</span></label><textarea id="candidate-answer" rows={4} maxLength={3000} value={draft} disabled={pending} onFocus={stopListening} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); submitAnswer(); } }} placeholder="Explain your thinking. The interviewer will respond to your answer…" /><div className="answer-actions"><span>{listening ? "Your answer is sent when you finish speaking." : micMuted ? "Microphone muted. You can still type your answer." : "Type and send, or press Ctrl + Enter."}</span><button className="text-link" disabled={pending || micMuted} onClick={() => listening ? finishListening() : listen(question, turns, draft)}>{listening ? "Finish speaking" : speaking ? "Interrupt & answer" : "Answer by voice"}</button><button className="primary-button" disabled={pending || !draft.trim()} onClick={submitAnswer}><Send size={15} />Send answer</button></div></div>}<div className="video-call-controls"><button className="secondary-button" type="button" disabled={mediaPending} onClick={() => cameraReady ? toggleCamera() : void enableDevices("camera")} aria-label={!cameraReady ? "Enable camera" : cameraOn ? "Turn camera off" : "Turn camera on"} title={!cameraReady ? "Enable camera" : cameraOn ? "Turn camera off" : "Turn camera on"}>{cameraOn ? <Camera size={17} /> : <CameraOff size={17} />}</button><button className={microphoneReady && !micMuted ? "secondary-button mic-active" : "secondary-button"} type="button" disabled={mediaPending} onClick={() => microphoneReady ? toggleMicrophone() : void enableDevices("microphone")} aria-label={!microphoneReady ? "Enable microphone" : micMuted ? "Unmute microphone" : "Mute microphone"} title={!microphoneReady ? "Enable microphone" : micMuted ? "Unmute microphone" : "Mute microphone"} aria-pressed={micMuted}>{micMuted ? <MicOff size={17} /> : <Mic size={17} />}</button>{phase === "ready" ? <button className="primary-button" disabled={pending || !devicesReady || mediaPending} onClick={() => begin()}>{pending ? <><LoaderCircle className="spin" size={16} />Connecting...</> : <><Phone size={16} />Start video interview</>}</button> : <><button className="call-button end-call" disabled={pending} onClick={endInterview}><PhoneOff size={16} />End interview</button><button className="secondary-button" disabled={pending} onClick={() => speaking ? stopSpeech() : speak(reply + "\n\n" + question)} aria-label={speaking ? "Stop interviewer audio" : "Replay interviewer question"}><Volume2 size={17} /></button></>}</div></>}
    {phase === "ready" && !devicesReady && <div className="typed-fallback"><button className="text-link" disabled={pending || mediaPending} onClick={() => begin(true)}>Start with typed answers</button><span>Camera and microphone are optional for typed practice.</span></div>}
    {turns.length > 0 && phase !== "complete" && <details className="live-history"><summary>Your conversation so far <span>{turns.length} answers</span></summary>{turns.map((turn, index) => <div key={index}><h3>{turn.question}</h3><p>{turn.answer}</p></div>)}</details>}
    {error && <p className="form-error interview-message" role="alert">{error}</p>}
    {cameraNotice && <p className="browser-notice" role="status">{cameraNotice}</p>}
    {notice && <p className="browser-notice" role="status">{notice}</p>}
    <p className="call-privacy">When camera feedback is enabled, small snapshots are sent to Groq for presentation coaching. Snapshots are not saved by PrepWise. A specifically selected microphone sends short audio clips to Groq for transcription; clips are not saved by PrepWise. Default dictation may use your browser’s speech service. Text answers are evaluated by Groq. Natural voice sends only the interviewer’s spoken text to ElevenLabs.</p>
  </section>;
}
