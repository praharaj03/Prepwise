interface InterviewVoice {
  voiceId: string;
  name?: string;
  category?: string;
  labels?: Record<string, string>;
  availableForTiers?: string[];
}

export function isFreeInterviewVoice(voice: InterviewVoice) {
  return ["premade", "generated"].includes(voice.category || "")
    && (!voice.availableForTiers?.length || voice.availableForTiers.includes("free"));
}

export function chooseFreeInterviewVoice(voices: InterviewVoice[]) {
  const candidates = voices.filter((voice) => isFreeInterviewVoice(voice) && voice.labels?.gender === "female");
  return candidates.find((voice) => /indian/i.test(voice.labels?.accent || "") && voice.labels?.language === "en")
    || candidates.find((voice) => /sarah/i.test(voice.name || ""))
    || candidates.find((voice) => voice.labels?.language === "en");
}

export function prepareNaturalSpeech(text: string) {
  // Only our own short paragraph breaks become SSML. Never execute supplied tags.
  const paragraphs = text.trim().split(/\n\s*\n/).filter(Boolean);
  const escape = (part: string) => part.replace(/<[^>]*>/g, "").replace(/\[[^\]]*\]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\s+/g, " ").trim();
  return paragraphs.map(escape).join(' <break time="0.45s" /> ');
}

export function browserSpeechParts(text: string) {
  return text.trim().split(/\n\s*\n|(?<=[.!?])\s+(?=[A-Z])/).map((part) => part.trim()).filter(Boolean);
}
