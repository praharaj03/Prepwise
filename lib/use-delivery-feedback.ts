"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { deliveryFeedbackSchema } from "@/lib/interview-delivery";

export function useDeliveryFeedback(video: RefObject<HTMLVideoElement | null>, enabled: boolean, collecting: boolean) {
  const frames = useRef<string[]>([]);
  const [cameraNotice, setCameraNotice] = useState("");
  function capture() {
    const element = video.current;
    if (!enabled || !element || !element.videoWidth || element.readyState < 2) return;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 640; canvas.height = Math.round(640 * element.videoHeight / element.videoWidth);
      canvas.getContext("2d")?.drawImage(element, 0, 0, canvas.width, canvas.height);
      const frame = canvas.toDataURL("image/jpeg", 0.55);
      if (frame.length > 250_000) return;
      frames.current = [...frames.current.slice(-2), frame];
    } catch { /* A camera preview can briefly be unavailable while devices change. */ }
  }
  const captureRef = useRef(capture);
  useEffect(() => { captureRef.current = capture; });
  useEffect(() => {
    if (!enabled) { frames.current = []; return; }
    if (!collecting) return;
    captureRef.current();
    const timer = setInterval(() => captureRef.current(), 4000);
    return () => clearInterval(timer);
  }, [enabled, collecting]);

  async function analyze(signal: AbortSignal) {
    if (!enabled) return;
    capture();
    const snapshots = frames.current;
    frames.current = [];
    if (!snapshots.length) return;
    try {
      const response = await fetch("/api/interview/delivery", { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.any([signal, AbortSignal.timeout(22_000)]), body: JSON.stringify({ snapshots }) });
      const data = await response.json();
      if (!response.ok) throw new Error("Camera feedback is temporarily unavailable. Your answer will still be assessed.");
      const feedback = deliveryFeedbackSchema.parse(data);
      setCameraNotice(feedback.assessable ? "" : feedback.summary);
      return feedback;
    } catch (error) {
      if (signal.aborted) throw error;
      setCameraNotice("Camera feedback is temporarily unavailable. Your answer will still be assessed.");
    }
  }
  return { analyze, cameraNotice };
}
