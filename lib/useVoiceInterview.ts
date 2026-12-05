"use client";

import { useEffect, useRef, useState } from "react";
import { recordSelectedMicrophone } from "@/lib/selected-microphone";
import { browserSpeechParts } from "@/lib/interviewer-speech";

interface RecognitionResult { isFinal: boolean; [index: number]: { transcript: string } }
interface Recognition {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

export function selectInterviewVoice(voices: SpeechSynthesisVoice[]) {
  const feminine = /heera|neerja|kalpana|swara|aditi|raveena|priya|veena|female|zira|samantha|hazel/i;
  return voices.find((voice) => /^en[-_]IN$/i.test(voice.lang) && feminine.test(voice.name))
    || voices.find((voice) => /^en[-_]IN$/i.test(voice.lang))
    || voices.find((voice) => voice.lang.startsWith("en") && feminine.test(voice.name));
}

export function useVoiceInterview({ onDraft, onNotice, isMuted, isBusy, getAudioTrack, useSelectedMicrophone }: { onDraft: (value: string) => void; onNotice: (value: string) => void; isMuted: () => boolean; isBusy: () => boolean; getAudioTrack?: () => MediaStreamTrack | undefined; useSelectedMicrophone?: () => boolean }) {
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [preparingSpeech, setPreparingSpeech] = useState(false);
  const [voiceLabel, setVoiceLabel] = useState("Voice on this device");
  const recognition = useRef<Recognition | null>(null);
  const speechVersion = useRef(0);
  const speechRequest = useRef<AbortController | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const audioUrl = useRef<string | null>(null);
  const speechPause = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioCache = useRef(new Map<string, { blob: Blob; accent: string }>());
  const naturalAvailable = useRef<boolean | null>(null);
  const mounted = useRef(false);
  const silence = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recording = useRef<ReturnType<typeof recordSelectedMicrophone> | null>(null);
  const recordingVersion = useRef(0);
  const latest = useRef({ onDraft, onNotice, isMuted, isBusy, getAudioTrack, useSelectedMicrophone });
  useEffect(() => { latest.current = { onDraft, onNotice, isMuted, isBusy, getAudioTrack, useSelectedMicrophone }; });
  function clearSilence() { if (silence.current) clearTimeout(silence.current); silence.current = null; }

  useEffect(() => {
    mounted.current = true;
    const versionRef = speechVersion;
    const cache = audioCache.current;
    const availability = new AbortController();
    void fetch("/api/interview/speech", { signal: availability.signal }).then((response) => response.json()).then((data) => {
      if (!mounted.current) return;
      naturalAvailable.current = data.available === true;
      if (data.available) setVoiceLabel("Natural female voice");
    }).catch(() => { if (!availability.signal.aborted) naturalAvailable.current = false; });
    return () => {
      mounted.current = false; clearSilence(); versionRef.current++;
      availability.abort(); speechRequest.current?.abort();
      if (speechPause.current) clearTimeout(speechPause.current);
      if (audio.current) { audio.current.onended = null; audio.current.onerror = null; audio.current.pause(); }
      if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
      cache.clear();
      recording.current?.cancel(); recording.current = null;
      const current = recognition.current; recognition.current = null;
      if (current) { current.onend = null; current.onresult = null; current.onerror = null; current.abort(); }
      window.speechSynthesis?.cancel();
    };
  }, []);

  function stopListening() {
    clearSilence();
    recordingVersion.current++;
    recording.current?.cancel(); recording.current = null;
    const current = recognition.current; recognition.current = null;
    current?.abort();
    setListening(false);
  }
  function stopSpeech() {
    speechVersion.current++; speechRequest.current?.abort(); speechRequest.current = null;
    if (speechPause.current) clearTimeout(speechPause.current); speechPause.current = null;
    if (audio.current) { audio.current.onended = null; audio.current.onerror = null; audio.current.pause(); audio.current = null; }
    if (audioUrl.current) URL.revokeObjectURL(audioUrl.current); audioUrl.current = null;
    window.speechSynthesis?.cancel(); setSpeaking(false); setPreparingSpeech(false);
  }
  function speak(text: string, onDone?: () => void) {
    stopListening(); stopSpeech();
    const version = speechVersion.current;
    const current = () => mounted.current && version === speechVersion.current;
    const finish = () => { if (current()) { setSpeaking(false); setPreparingSpeech(false); onDone?.(); } };
    function browserVoice() {
      if (!current()) return;
      setPreparingSpeech(false); setVoiceLabel("Voice on this device");
      if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
        latest.current.onNotice("Read the interviewer’s message on screen. You can answer by voice or typing."); finish(); return;
      }
      const voice = selectInterviewVoice(window.speechSynthesis.getVoices());
      const parts = browserSpeechParts(text);
      let index = 0;
      function next() {
        if (!current()) return;
        if (index >= parts.length) { finish(); return; }
        const utterance = new SpeechSynthesisUtterance(parts[index++]);
        if (voice) utterance.voice = voice;
        utterance.lang = "en-IN"; utterance.rate = 0.97;
        utterance.onstart = () => { if (current()) setSpeaking(true); };
        utterance.onend = () => { if (current()) speechPause.current = setTimeout(next, 320); };
        utterance.onerror = () => { if (current()) { latest.current.onNotice("Audio playback stopped. Read the question and answer by voice or typing."); finish(); } };
        window.speechSynthesis.speak(utterance);
      }
      setSpeaking(true); next();
    }
    if (naturalAvailable.current === false) { browserVoice(); return; }
    setSpeaking(true); setPreparingSpeech(true);
    const controller = new AbortController(); speechRequest.current = controller;
    let recovered = false;
    function fallback() {
      if (!current() || recovered) return;
      recovered = true;
      if (audio.current) { audio.current.onended = null; audio.current.onerror = null; audio.current.pause(); audio.current = null; }
      if (audioUrl.current) URL.revokeObjectURL(audioUrl.current); audioUrl.current = null;
      naturalAvailable.current = false;
      latest.current.onNotice("Natural voice is unavailable. Using the voice on this device."); browserVoice();
    }
    void (async () => {
      try {
        let cached = audioCache.current.get(text);
        if (!cached) {
          const response = await fetch("/api/interview/speech", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)]) });
          if (!response.ok) throw new Error("Natural voice unavailable");
          cached = { blob: await response.blob(), accent: response.headers.get("X-Voice-Accent") || "english" };
          if (!current()) return;
          if (audioCache.current.size >= 12) audioCache.current.delete(audioCache.current.keys().next().value!);
          audioCache.current.set(text, cached);
        }
        if (!current()) return;
        const player = new Audio(); audio.current = player;
        const url = URL.createObjectURL(cached.blob); audioUrl.current = url;
        player.src = url;
        const release = () => { player.onended = null; player.onerror = null; player.pause(); URL.revokeObjectURL(url); if (audioUrl.current === url) audioUrl.current = null; if (audio.current === player) audio.current = null; };
        player.onended = () => { release(); finish(); };
        player.onerror = fallback;
        setVoiceLabel("Natural female voice · " + cached.accent.replace(/^./, (letter) => letter.toUpperCase()) + " English");
        await player.play();
        if (current()) setPreparingSpeech(false);
      } catch { fallback(); }
    })();
  }
  function listen(base: string, onFinal: (answer: string) => void) {
    if (latest.current.isBusy() || latest.current.isMuted()) return;
    stopListening(); stopSpeech();
    if (latest.current.useSelectedMicrophone?.()) {
      const track = latest.current.getAudioTrack?.();
      if (!track || track.readyState !== "live") { latest.current.onNotice("Enable your selected microphone before answering by voice."); return; }
      const version = recordingVersion.current;
      try {
        recording.current = recordSelectedMicrophone(track, {
          onText: (text) => {
            if (!mounted.current || version !== recordingVersion.current || latest.current.isMuted()) return;
            recording.current = null; setListening(false); latest.current.onNotice("");
            const answer = [base, text].filter(Boolean).join(" ").slice(0, 3000);
            latest.current.onDraft(answer); onFinal(answer);
          },
          onError: (message) => { if (mounted.current && version === recordingVersion.current) { recording.current = null; setListening(false); latest.current.onNotice(message); } },
          onProcessing: () => { if (mounted.current && version === recordingVersion.current) latest.current.onNotice("Transcribing your answer from the selected microphone…"); },
        });
        setListening(true);
      } catch (error) { latest.current.onNotice(error instanceof Error ? error.message : "Could not start the selected microphone."); }
      return;
    }
    const Constructor = (window as SpeechWindow).SpeechRecognition || (window as SpeechWindow).webkitSpeechRecognition;
    if (!Constructor) { latest.current.onNotice("Speech recognition isn’t supported here. Type your answer and select Send answer."); return; }
    const instance = new Constructor(); recognition.current = instance;
    instance.lang = "en-IN"; instance.continuous = true; instance.interimResults = true;
    let finalText = "";
    instance.onresult = (event) => {
      if (recognition.current !== instance || !mounted.current) return;
      clearSilence();
      const results = Array.from(event.results);
      finalText = results.filter((result) => result.isFinal).map((result) => result[0].transcript).join(" ");
      const interim = results.filter((result) => !result.isFinal).map((result) => result[0].transcript).join(" ");
      latest.current.onDraft([base, finalText, interim].filter(Boolean).join(" ").slice(0, 3000));
      // Allow a natural pause rather than submitting on the first short silence.
      if (finalText.trim() && !interim.trim()) silence.current = setTimeout(() => { if (recognition.current === instance) instance.stop(); }, 1800);
    };
    instance.onerror = (event) => {
      if (recognition.current !== instance || !mounted.current) return;
      clearSilence(); recognition.current = null; setListening(false);
      latest.current.onNotice(event.error === "not-allowed" || event.error === "service-not-allowed" ? "Microphone permission wasn’t granted. Type your answer to continue." : "The microphone stopped. Try again, or type your answer.");
    };
    instance.onend = () => {
      if (recognition.current !== instance || !mounted.current) return;
      clearSilence(); recognition.current = null; setListening(false);
      const answer = [base, finalText].filter(Boolean).join(" ").trim().slice(0, 3000);
      if (finalText.trim() && !latest.current.isMuted()) onFinal(answer);
    };
    try { instance.start(); setListening(true); }
    catch { recognition.current = null; setListening(false); latest.current.onNotice("Couldn’t start the microphone. Type your answer or try again."); }
  }
  function finishListening() { if (recording.current) recording.current.finish(); else recognition.current?.stop(); }
  return { speaking, preparingSpeech, voiceLabel, listening, speak, listen, stopSpeech, stopListening, finishListening };
}
