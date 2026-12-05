import { createGroq } from "@ai-sdk/groq";
import { experimental_transcribe as transcribe } from "ai";

export const maxDuration = 30;
const requests = new Map<string, { count: number; until: number }>();

export async function POST(request: Request) {
  const url = new URL(request.url), origin = request.headers.get("origin"), host = request.headers.get("host");
  if (host) url.host = host;
  if (origin && origin !== url.origin) return Response.json({ error: "Unsupported request origin" }, { status: 403 });
  if (!process.env.GROQ_API_KEY) return Response.json({ error: "Voice transcription is not configured. You can type your answer." }, { status: 503 });
  if (Number(request.headers.get("content-length")) > 5_100_000) return Response.json({ error: "Keep your spoken answer under one minute." }, { status: 413 });
  let audio: File;
  try {
    const file = (await request.formData()).get("audio");
    if (!(file instanceof File) || !file.size || file.size > 5_000_000 || !/^audio\/(webm|mp4|ogg|wav|mpeg|x-wav)/i.test(file.type)) return Response.json({ error: "Send a short audio recording from your selected microphone." }, { status: 400 });
    audio = file;
  } catch { return Response.json({ error: "Invalid audio upload." }, { status: 400 }); }
  const now = Date.now();
  for (const [key, bucket] of requests) if (bucket.until < now) requests.delete(key);
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const bucket = requests.get(ip) || { count: 0, until: now + 60_000 };
  if (bucket.count >= 10 || requests.size > 2000) return Response.json({ error: "Voice transcription is busy. Wait briefly or type your answer." }, { status: 429 });
  bucket.count++; requests.set(ip, bucket);
  try {
    const groq = createGroq({ apiKey: process.env.GROQ_API_KEY });
    const result = await transcribe({ model: groq.transcription("whisper-large-v3-turbo"), audio: new Uint8Array(await audio.arrayBuffer()), providerOptions: { groq: { language: "en" } }, maxRetries: 0, abortSignal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]) });
    return Response.json({ text: result.text.trim().slice(0, 3000) }, { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "Could not transcribe your answer. Try speaking again or type it instead." }, { status: 502 }); }
}
