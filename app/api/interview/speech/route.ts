import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import { chooseFreeInterviewVoice, isFreeInterviewVoice, prepareNaturalSpeech } from "@/lib/interviewer-speech";
import { z } from "zod";

export const maxDuration = 30;
const schema = z.object({ text: z.string().trim().min(1).max(3500) });
const requests = new Map<string, { count: number; until: number }>();

export function GET() {
  return Response.json({ available: !!process.env.ELEVENLABS_API_KEY }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const url = new URL(request.url), origin = request.headers.get("origin"), host = request.headers.get("host");
  if (host) url.host = host;
  if (origin && origin !== url.origin) return Response.json({ error: "Unsupported request origin" }, { status: 403 });
  if (!process.env.ELEVENLABS_API_KEY) return Response.json({ error: "Natural voice is unavailable. Using the voice on this device." }, { status: 503 });
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > 16_000) return Response.json({ error: "The spoken message is too long." }, { status: 413 });
    body = JSON.parse(text);
  } catch { return Response.json({ error: "Invalid speech request." }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Send a short interviewer message." }, { status: 400 });
  const now = Date.now();
  for (const [key, bucket] of requests) if (bucket.until < now) requests.delete(key);
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const bucket = requests.get(ip) || { count: 0, until: now + 60_000 };
  if (bucket.count >= 10 || requests.size > 2000) return Response.json({ error: "Natural voice is busy. Using the voice on this device." }, { status: 429 });
  bucket.count++; requests.set(ip, bucket);
  try {
    const client = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY, timeoutInSeconds: 20, maxRetries: 0 });
    const options = { abortSignal: AbortSignal.any([request.signal, AbortSignal.timeout(22_000)]) };
    const text = prepareNaturalSpeech(parsed.data.text);
    const subscription = await client.user.subscription.get(options);
    // This project is free-only: never use a paid plan or spend overage credits.
    if (subscription.tier !== "free" || subscription.characterCount + text.length > subscription.characterLimit) {
      return Response.json({ error: "The free natural-voice allowance is unavailable. Using the voice on this device." }, { status: 429 });
    }
    const configured = process.env.ELEVENLABS_VOICE_ID;
    const voice = configured
      ? await client.voices.get(configured, {}, options)
      : chooseFreeInterviewVoice((await client.voices.search({ pageSize: 100, gender: "female" }, options)).voices);
    if (!voice || !isFreeInterviewVoice(voice)) return Response.json({ error: "The selected voice is unavailable on the free plan. Using the voice on this device." }, { status: 503 });
    const audio = await client.textToSpeech.convert(voice.voiceId, {
      text, modelId: "eleven_flash_v2_5", languageCode: "en", outputFormat: "mp3_44100_128",
      voiceSettings: { stability: 0.42, similarityBoost: 0.75, speed: 0.97, useSpeakerBoost: true },
    }, options);
    return new Response(audio, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store", "X-Voice-Accent": voice.labels?.accent || "english" } });
  } catch {
    return Response.json({ error: "Natural voice is temporarily unavailable. Using the voice on this device." }, { status: 502 });
  }
}
