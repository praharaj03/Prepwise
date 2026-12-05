"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import FeedbackSummary from "./FeedbackSummary";
import { downloadInterviewReport } from "@/lib/download-report";
import { AudioLines, Camera, CameraOff, Captions, Check, Clock3, LoaderCircle, Mic, MicOff, Phone, PhoneOff, RotateCcw, Send, Settings2, Volume2, X } from "lucide-react";
import { BrandMark } from "./Brand";
import { useAccount } from "./AccountProvider";
import { getCompanyTheme } from "@/lib/company-theme";
import { botTurnResponseSchema, type BotTurnRequest, type InterviewReport } from "@/lib/interview-bot";
import { savePracticeResult } from "@/lib/local-interviews";
import { useVoiceInterview } from "@/lib/useVoiceInterview";
import { useDeliveryFeedback } from "@/lib/use-delivery-feedback";
import { mediaAccessMessage } from "@/lib/media-permissions";
import MicrophoneCheck from "./MicrophoneCheck";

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
  const [closing, setClosing] = useState(false);
  const ending = useRef(false);
  const closingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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
  const [microphoneTrack, setMicrophoneTrack] = useState<MediaStreamTrack | null>(null);
  const [deviceSettingsOpen, setDeviceSettingsOpen] = useState(false);
  const [captionsVisible, setCaptionsVisible] = useState(true);
  const { user } = useAccount();
  const refreshDevices = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      setInputDevices(devices.filter((device) => device.kind === "videoinput" || device.kind === "audioinput"));
    } catch { /* Device names become available after the browser grants access. */ }
  }, []);
  const { speaking, preparingSpeech, voiceLabel, listening, speak, listen: startListening, stopSpeech, stopListening, finishListening } = useVoiceInterview({ onDraft: setDraft, onNotice: setNotice, isMuted: () => microphoneMuted.current, isBusy: () => busy.current || ending.current, getAudioTrack: () => stream.current?.getAudioTracks()[0], useSelectedMicrophone: () => typeof MediaRecorder !== "undefined" && !!stream.current?.getAudioTracks()[0] });
  const { analyze, cameraNotice } = useDeliveryFeedback(video, deliveryEnabled && cameraOn, phase === "active" && !closing && !pending && !speaking);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      requestController.current?.abort();
      if (closingTimer.current) clearTimeout(closingTimer.current);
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
    if (phase !== "active" || closing) return;
    const timer = setInterval(() => setElapsed((seconds) => seconds + 1), 1000);
    return () => clearInterval(timer);
  }, [phase, closing]);

  useEffect(() => { onActiveChange?.(phase === "active" || pending); return () => onActiveChange?.(false); }, [phase, pending, onActiveChange]);

  useEffect(() => {
    if (phase !== "active") return;
    const previousOverflow = document.body.style.overflow;
    document.documentElement.classList.add("interview-focus");
    document.body.style.overflow = "hidden";
    return () => {
      document.documentElement.classList.remove("interview-focus");
      document.body.style.overflow = previousOverflow;
    };
  }, [phase]);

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
    setMicrophoneTrack(null);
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
      const audio = wantsAudio ? { ...(microphoneId ? { deviceId: { exact: microphoneId } } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: true } : false;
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
      setMicrophoneTrack(combined.getAudioTracks()[0] || null);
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
    else if (phase === "active" && !closing && !pending && !speaking) listen(question, turns, draft);
  }

  function listen(questionText: string, previousTurns: Turn[], base = "") {
    if (ending.current) return;
    startListening(base, (answer) => { void requestTurn("answer", [...previousTurns, { question: questionText, answer }]); });
  }

  function completeInterview() {
    if (!mounted.current) return;
    if (closingTimer.current) clearTimeout(closingTimer.current);
    closingTimer.current = null;
    stopSpeech();
    stopListening();
    stopCamera();
    setClosing(false);
    setPhase("complete");
  }

  async function requestTurn(action: BotTurnRequest["action"], nextTurns: Turn[]) {
    if (busy.current || ending.current) return;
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
        ending.current = true;
        setClosing(true);
        setDeviceSettingsOpen(false);
        setReport(result.report);
        stopListening();
        stopCamera();
        finishedAt.current = new Date().toISOString();
        try { savePracticeResult(interview, result.report, { transcript: nextTurns, duration: elapsed, id: sessionId.current || crypto.randomUUID() }); }
        catch { setNotice("Your result is shown here, but browser storage could not save it. Download the report before leaving."); }
        const farewell = result.report.score >= 70
          ? "Thank you for your time. That was an impressive conversation. All the best, and goodbye!"
          : "Thank you for your time. Keep practicing, and all the best for your next interview. Goodbye!";
        setReply(farewell);
        setQuestion("");
        closingTimer.current = setTimeout(completeInterview, 18_000);
        speak(farewell, completeInterview);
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
    ending.current = false;
    setClosing(false);
    setPhase("ready");
    setTurns([]);
    setReply("");
    setQuestion("");
    setDraft("");
    setElapsed(0);
    setReport(null);
    setNotice("");
    setCaptionsVisible(true);
    setDeviceSettingsOpen(false);
    void requestTurn("start", []);
  }

  function resetInterview() {
    if (closingTimer.current) clearTimeout(closingTimer.current);
    closingTimer.current = null;
    ending.current = false;
    setClosing(false);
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
    setDeviceSettingsOpen(false);
  }

  function submitAnswer() {
    const answer = draft.trim();
    if (!answer || !question || busy.current) return;
    void requestTurn("answer", [...turns, { question, answer }]);
  }

  function endInterview() {
    if (ending.current) { completeInterview(); return; }
    if (!window.confirm("End and evaluate this mock interview? Unanswered questions will count as zero.")) return;
    const nextTurns = draft.trim() && question ? [...turns, { question, answer: draft.trim() }] : turns;
    void requestTurn("finish", nextTurns);
  }

  function downloadReport() {
    if (report) downloadInterviewReport(interview, report, turns, finishedAt.current, elapsed);
  }

  const duration = String(Math.floor(elapsed / 3600)).padStart(2, "0") + ":" + String(Math.floor(elapsed / 60) % 60).padStart(2, "0") + ":" + String(elapsed % 60).padStart(2, "0");
  const status = closing ? "Wrapping up your interview…" : pending ? "Interviewer is thinking…" : phase === "complete" ? "Interview complete" : preparingSpeech ? "Preparing interviewer’s voice…" : speaking ? "Interviewer is speaking" : listening ? "Listening to your answer" : phase === "active" ? "Your turn" : "Ready when you are";
  const theme = getCompanyTheme(interview.company, interview.type);
  const roomStyle = { "--room-accent": theme.color, "--room-accent-rgb": theme.rgb } as CSSProperties;
  const initials = (user?.name || "You").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return <section className="voice-room ai-interview-room meeting-session" data-phase={phase} style={roomStyle} aria-label="One-to-one AI video interview">
    <header className="meeting-header">
      {phase === "active" ? <div className="meeting-heading">
        <Link href="/" className="meeting-brand" aria-label="Overview"><BrandMark /><span>prepwise<span>.</span></span></Link>
        <div className="meeting-role"><h1>{interview.role}</h1><span>{interview.company || "Personal practice"} · {interview.questions.length} questions</span></div>
      </div> : <div className="meeting-ready-title"><AudioLines size={18} /><span>{phase === "complete" ? "Your practice, reflected." : "Meet your interviewer"}</span></div>}
      <div className="meeting-header-status">
        <span className="connection-bars" aria-label="Interview workspace ready"><i /><i /><i /><i /></span>
        <span className={phase === "active" ? "call-status live" : "call-status"}><i />{phase === "active" ? "Live interview" : phase === "complete" ? "Completed" : "Device check"}</span>
        <span className="call-timer"><Clock3 size={13} />{duration}</span>
        <span className="meeting-user" aria-label={user?.name || "Your practice session"}>{initials}</span>
      </div>
    </header>

    <div className="meeting-stage" aria-label="Interview stage">
      <div className={speaking ? "meeting-presence is-speaking" : "meeting-presence"}>
        <div className="interviewer-orbit" aria-hidden="true"><span /><span /></div>
        <div className="interviewer-avatar" aria-hidden="true">A</div>
        <h3>Ananya</h3><span className="interviewer-description">Your AI interviewer</span>
        <span className="interviewer-voice-label">{voiceLabel}</span>
      </div>
      <div className="stage-status"><span className={speaking || listening ? "audio-meter animated" : "audio-meter"} aria-hidden="true">{[12, 20, 15, 25, 10, 18, 24, 14, 21].map((height, index) => <i style={{ height, animationDelay: index * 75 + "ms" }} key={index} />)}</span><span>{status}</span></div>

      <div className="bot-conversation meeting-captions" aria-live="polite" aria-busy={pending} hidden={!closing && phase === "active" && !captionsVisible}>
        <span className="eyebrow">{closing ? "UNTIL NEXT TIME" : phase === "ready" ? "A SPACE TO THINK OUT LOUD" : phase === "complete" ? "WELL DONE FOR SHOWING UP" : "QUESTION " + (turns.length + 1) + " OF " + interview.questions.length}</span>
        {reply && <p className="bot-reply">{reply}</p>}
        <h2>{question || (closing ? "Thank you for showing up." : phase === "complete" ? "Every conversation is a step forward." : "Your next opportunity starts with a conversation.")}</h2>
      </div>

      <div className="participant participant-human candidate-participant meeting-self-view">
        <video ref={video} autoPlay playsInline muted className={cameraOn ? "candidate-video" : "candidate-video hidden-video"} />
        {!cameraOn && <div className="camera-off-state"><CameraOff size={25} /><h3>Your camera preview</h3><button className="text-link preview-enable" onClick={() => void enableDevices("camera")} disabled={mediaPending || closing}>Turn on camera preview</button></div>}
        <div className="self-view-footer"><span className="candidate-badge">You</span>{micMuted ? <MicOff size={13} /> : <Mic size={13} />}<span className="camera-local-label">{deliveryEnabled ? "Presentation feedback" : "Local preview"}</span></div>
      </div>
      {phase === "active" && <progress className="session-progress" value={turns.length} max={interview.questions.length} aria-label="Questions answered" />}
    </div>

    {!closing && phase !== "complete" && (phase === "ready" || deviceSettingsOpen) && <div className={phase === "active" ? "device-check meeting-device-panel" : "device-check meeting-device-setup"} id="meeting-device-settings" role="region" aria-label="Camera and microphone settings">
      <div>
        <div className="device-panel-heading"><span className="eyebrow">{phase === "active" ? "YOUR DEVICES" : "BEFORE YOU JOIN"}</span>{phase === "active" && <button className="icon-button" aria-label="Close device settings" onClick={() => setDeviceSettingsOpen(false)}><X size={17} /></button>}</div>
        <h3>{devicesReady ? "Looking good. You’re ready." : "Make yourself comfortable."}</h3>
        <p>Choose your camera and microphone, check your preview, then join the conversation.</p>
        <div className="device-selectors">
          <div><label htmlFor="camera-device">Choose camera</label><select id="camera-device" value={selectedCamera} disabled={mediaPending || closing} onChange={(event) => chooseCamera(event.target.value)}><option value="">System default camera</option>{inputDevices.filter((device) => device.kind === "videoinput").map((device, index) => <option value={device.deviceId} key={device.deviceId || index}>{device.label || "Camera " + (index + 1)}</option>)}</select></div>
          <div><label htmlFor="microphone-device">Choose microphone</label><select id="microphone-device" value={selectedMicrophone} disabled={mediaPending || closing} onChange={(event) => chooseMicrophone(event.target.value)}><option value="">System default microphone</option>{inputDevices.filter((device) => device.kind === "audioinput").map((device, index) => <option value={device.deviceId} key={device.deviceId || index}>{device.label || "Microphone " + (index + 1)}</option>)}</select></div>
        </div>
        <p className="field-hint">Built-in, USB, or headset. Allow access once to see your device names.</p>
        {microphoneTrack && <MicrophoneCheck track={microphoneTrack} muted={micMuted} />}
        {(activeCamera || activeMicrophone) && <p className="active-devices">{activeCamera && <span>Camera: {activeCamera}</span>}{activeMicrophone && <span>Microphone: {activeMicrophone}</span>}</p>}
        <label className="camera-feedback-toggle"><input type="checkbox" checked={deliveryEnabled} onChange={(event) => setDeliveryEnabled(event.target.checked)} />Include camera presentation feedback</label>
        <p className="field-hint">Up to 3 still snapshots per answer help with framing, posture, and visible gestures.</p>
        <div className="device-status"><span className={cameraReady ? "ready" : ""}><Camera size={13} />Camera {cameraReady ? "ready" : "not enabled"}</span><span className={microphoneReady ? "ready" : ""}><Mic size={13} />Microphone {microphoneReady ? "ready" : "not enabled"}</span></div>
      </div>
      <button className="secondary-button" type="button" onClick={() => void enableDevices()} disabled={mediaPending || devicesReady}>{mediaPending ? <><LoaderCircle size={16} className="spin" />Waiting for permission…</> : devicesReady ? <><Check size={16} />Devices ready</> : <><Camera size={16} />Enable camera & microphone</>}</button>
    </div>}

    {phase === "complete" && report ? <FeedbackSummary report={report} onDownload={downloadReport}><Link className="text-link" href={"/interview/" + interview.id + "/feedback"}>View full feedback</Link><button className="primary-button" onClick={resetInterview}><RotateCcw size={15} />Interview again</button></FeedbackSummary> : <>
      {phase === "active" && !closing && <div className="ai-answer meeting-answer">
        <label htmlFor="candidate-answer">Your answer <span>{micMuted ? "MICROPHONE MUTED" : listening ? "LISTENING" : "SPEAK OR TYPE"}</span></label>
        <div className="answer-input-row"><textarea id="candidate-answer" rows={2} maxLength={3000} value={draft} disabled={pending} onFocus={stopListening} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); submitAnswer(); } }} placeholder="Think out loud, or type your answer here…" /><button className="primary-button" disabled={pending || !draft.trim()} onClick={submitAnswer}><Send size={16} /><span>Send answer</span></button></div>
        <div className="answer-actions"><span>{listening ? "Take your time. Your answer is sent when you finish speaking." : "A clear thought beats a perfect sentence. Ctrl + Enter to send."}</span><button className="text-link" disabled={pending || micMuted} onClick={() => listening ? finishListening() : listen(question, turns, draft)}>{listening ? "Finish speaking" : speaking ? "Interrupt & answer" : "Answer by voice"}</button></div>
      </div>}

      <div className="video-call-controls meeting-controls" aria-label="Interview call controls">
        <button className={cameraOn ? "meeting-control is-on" : "meeting-control"} type="button" disabled={mediaPending || closing} onClick={() => cameraReady ? toggleCamera() : void enableDevices("camera")} aria-label={!cameraReady ? "Enable camera" : cameraOn ? "Turn camera off" : "Turn camera on"} title={!cameraReady ? "Enable camera" : cameraOn ? "Turn camera off" : "Turn camera on"}>{cameraOn ? <Camera size={20} /> : <CameraOff size={20} />}</button>
        <button className={microphoneReady && !micMuted ? "meeting-control is-on" : "meeting-control"} type="button" disabled={mediaPending || closing} onClick={() => microphoneReady ? toggleMicrophone() : void enableDevices("microphone")} aria-label={!microphoneReady ? "Enable microphone" : micMuted ? "Unmute microphone" : "Mute microphone"} title={!microphoneReady ? "Enable microphone" : micMuted ? "Unmute microphone" : "Mute microphone"} aria-pressed={micMuted}>{micMuted ? <MicOff size={20} /> : <Mic size={20} />}</button>
        {phase === "ready" ? <button className="primary-button meeting-join" disabled={pending || !devicesReady || mediaPending} onClick={() => begin()}>{pending ? <><LoaderCircle className="spin" size={17} />Connecting…</> : <><Phone size={18} />Start video interview</>}</button> : <>
          <button className="meeting-control meeting-end" disabled={pending} onClick={endInterview} aria-label="End interview"><PhoneOff size={20} /><span>End interview</span></button>
          <button className={captionsVisible ? "meeting-control is-selected" : "meeting-control"} onClick={() => setCaptionsVisible((value) => !value)} disabled={closing} aria-label={captionsVisible ? "Hide captions" : "Show captions"} aria-pressed={captionsVisible} title="Captions"><Captions size={21} /></button>
          <button className="meeting-control" disabled={pending} onClick={() => closing ? completeInterview() : speaking ? stopSpeech() : speak(reply + "\n\n" + question)} aria-label={speaking ? "Stop interviewer audio" : "Replay interviewer question"} title={speaking ? "Stop interviewer audio" : "Replay interviewer question"}><Volume2 size={20} /></button>
          <button className={deviceSettingsOpen ? "meeting-control is-selected" : "meeting-control"} onClick={() => setDeviceSettingsOpen((value) => !value)} disabled={closing} aria-label="Device settings" aria-expanded={deviceSettingsOpen} aria-controls="meeting-device-settings" title="Device settings"><Settings2 size={20} /></button>
        </>}
      </div>
    </>}

    {phase === "ready" && !devicesReady && <div className="typed-fallback"><button className="text-link" disabled={pending || mediaPending} onClick={() => begin(true)}>Start with typed answers</button><span>Make it your practice. Camera and microphone are optional.</span></div>}
    {turns.length > 0 && phase !== "complete" && <details className="live-history"><summary>Your conversation so far <span>{turns.length} answers</span></summary>{turns.map((turn, index) => <div key={index}><h3>{turn.question}</h3><p>{turn.answer}</p></div>)}</details>}
    <div className="meeting-notices">
      {error && <p className="form-error interview-message" role="alert">{error}</p>}
      {cameraNotice && <p className="browser-notice" role="status">{cameraNotice}</p>}
      {notice && <p className="browser-notice" role="status">{notice}</p>}
    </div>
    <details className="meeting-privacy" open={phase === "ready"}><summary>Privacy & presentation feedback</summary><p className="call-privacy">Your camera is a preview, not a video recording. With presentation feedback enabled, small snapshots go to Groq for coaching. Microphone answers send short clips for transcription. These are not saved by PrepWise. Answers are evaluated by Groq; the interviewer’s spoken text goes to ElevenLabs for natural voice.</p></details>
  </section>;
}
