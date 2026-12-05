"use client";

import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";

export default function MicrophoneCheck({ track, muted }: { track: MediaStreamTrack; muted: boolean }) {
  const context = useRef<AudioContext | null>(null);
  const checkedAt = useRef(0);
  const heard = useRef(false);
  const [level, setLevel] = useState(0);
  const [message, setMessage] = useState("Speak and watch the input meter move.");
  useEffect(() => {
    checkedAt.current = 0; heard.current = false;
    let audio: AudioContext | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    try {
      audio = new AudioContext(); context.current = audio;
      const source = audio.createMediaStreamSource(new MediaStream([track]));
      const analyser = audio.createAnalyser(); analyser.fftSize = 1024; source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      void audio.resume().catch(() => {});
      timer = setInterval(() => {
        if (audio?.state === "suspended") { setMessage("Select Check microphone to enable the input meter."); return; }
        analyser.getFloatTimeDomainData(samples);
        const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
        setLevel(muted || !track.enabled ? 0 : Math.min(100, Math.round(Math.sqrt(rms) * 300)));
        if (checkedAt.current && !muted && track.enabled) {
          if (rms > .001) heard.current = true;
          setMessage(heard.current ? "Microphone input detected. You’re ready to speak." : Date.now() - checkedAt.current > 5000 ? "No input detected. Try another microphone or increase your system input volume." : "Say a few words into your microphone…");
        } else setMessage("Speak and watch the input meter move.");
      }, 120);
    } catch { queueMicrotask(() => setMessage("Input meter unavailable. You can still try Answer by voice.")); }
    return () => { if (timer) clearInterval(timer); context.current = null; void audio?.close().catch(() => {}); };
  }, [track, muted]);
  function check() {
    checkedAt.current = Date.now(); heard.current = false;
    setMessage("Say a few words into your microphone…");
    void context.current?.resume().catch(() => setMessage("Could not start the input meter. Check browser microphone permission."));
  }
  return <div className="microphone-check"><div><Mic size={14} /><span>Microphone input</span><button className="text-link" onClick={check} disabled={muted}>Check microphone</button></div><meter min={0} max={100} value={muted ? 0 : level} aria-label="Microphone input level" /><p role="status">{muted ? "Microphone muted. Unmute to check your input." : message}</p></div>;
}
