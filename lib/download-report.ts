import type { InterviewAttempt, InterviewReport } from "@/lib/interview-bot";

export function downloadInterviewReport(interview: Interview, report: InterviewReport, transcript: InterviewAttempt["transcript"], createdAt: string, duration: number) {
  const data = { role: interview.role, difficulty: interview.difficulty || "Medium", date: createdAt, duration, ...report, transcript };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = "prepwise-interview-result.json"; anchor.click();
  URL.revokeObjectURL(url);
}
