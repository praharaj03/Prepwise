export function mediaAccessMessage(reason: unknown, device: "both" | "camera" | "microphone") {
  const label = device === "both" ? "Camera and microphone" : device === "camera" ? "Camera" : "Microphone";
  const name = reason instanceof Error ? reason.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") return label + " access is blocked. Click the site controls beside localhost in the address bar, allow Camera and Microphone, then retry. Also check Windows Settings → Privacy & security → Camera / Microphone → Let desktop apps access your devices.";
  if (name === "NotFoundError" || name === "DevicesNotFoundError") return "No " + (device === "both" ? "camera or microphone was" : device + " was") + " found. Connect your device and check its Windows settings. You can enable each device separately below.";
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") return label + " could not start. Close other apps or browser tabs using the device, check any camera privacy switch, then retry. You can enable the camera and microphone separately.";
  if (name === "OverconstrainedError") return "This device does not support the requested settings. Try enabling it again.";
  if (name === "SecurityError") return "Open PrepWise on localhost or an HTTPS address, then allow camera and microphone access in the browser.";
  return label + " could not start. Check the browser’s site permissions and your device connection, then retry. Typed answers are also available.";
}
