"use client";

import Link from "next/link";
import { useAccount } from "./AccountProvider";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, BookmarkPlus, Headphones, LoaderCircle, ShieldCheck } from "lucide-react";
import BrowserPractice from "./BrowserPractice";
import InterviewRoom from "./InterviewRoom";
import DisplayTechIcons from "./DisplayTechIcons";
import { interviewTemplates } from "@/lib/interview-templates";
import { saveInterview, saveSoloSession, useBrowserReady, useSavedInterviews } from "@/lib/local-interviews";

export default function LocalInterview({ id }: { id: string }) {
  const router = useRouter();
  const ready = useBrowserReady();
  const { status } = useAccount();
  const own = useSavedInterviews();
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"ai" | "solo">("ai");
  const [sessionActive, setSessionActive] = useState(false);
  const immersive = mode === "ai" && sessionActive;
  function switchMode(next: "ai" | "solo") {
    if (next === mode || (sessionActive && !window.confirm("Leave this interview? Finish it first to save your feedback."))) return;
    setMode(next);
  }
  const saved = own.find((interview) => interview.id === id);
  const interview = saved || interviewTemplates.find((template) => template.id === id);

  if (!ready || (!interview && status === "syncing")) return <div className="empty-state"><LoaderCircle className="spin" size={22} /><p>Opening your practice room…</p></div>;
  if (!interview) return <div className="empty-state"><h1>This interview isn’t on this browser.</h1><p>Open a starter set, create an interview, or import your library backup.</p><Link href="/" className="primary-button"><ArrowLeft size={16} />Back to your library</Link></div>;

  function saveTemplate() {
    if (!interview) return;
    try {
      const copy = saveInterview({ role: interview.role, level: interview.level, difficulty: interview.difficulty, type: interview.type, techstack: interview.techstack.join(", "), amount: interview.questions.length, company: interview.company, companyLogo: interview.companyLogo, jobDescription: interview.jobDescription }, { questions: interview.questions, source: interview.questionSource || "curated" });
      router.replace("/interview/" + copy.id);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save this interview."); }
  }

  return <div className="interview-page">
    <div className="interview-context" hidden={immersive}>
      <Link href="/" className="back-link"><ArrowLeft size={16} />Back to your workspace</Link>
      <div className="page-heading room-heading">
        <div><span className="eyebrow">YOUR PRACTICE ROOM</span>{!immersive && <h1>{interview.role}<span> interview.</span></h1>}<div className="room-meta"><span className="focus-badge">{interview.type}</span><span>{interview.questions.length} questions</span><span>{interview.level}</span><span>{interview.difficulty || "Medium"} complexity</span><DisplayTechIcons techStack={interview.techstack} /></div></div>
        {saved ? <span className="room-reassurance"><Headphones size={17} />Find a quiet spot. Take a breath.</span> : <button className="secondary-button" onClick={saveTemplate} aria-label="Save this template to your library"><BookmarkPlus size={16} />Save to my library</button>}
      </div>
      {(saved?.lastResult || saved?.soloSessions?.length) && <div className="saved-feedback-link"><Link className="text-link" href={"/interview/" + id + "/feedback"}>View previous feedback</Link><span>{(saved.attempts?.length || 0) + (saved.soloSessions?.length || 0) || 1} saved attempts</span></div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="interview-mode-tabs" role="group" aria-label="Practice mode"><button className={mode === "ai" ? "selected" : ""} aria-pressed={mode === "ai"} onClick={() => switchMode("ai")}>AI video interview</button><button className={mode === "solo" ? "selected" : ""} aria-pressed={mode === "solo"} onClick={() => switchMode("solo")}>Solo practice</button></div>
    </div>
    {mode === "ai" ? <InterviewRoom key={interview.id} interview={interview} onActiveChange={setSessionActive} /> : <BrowserPractice key={interview.id} questions={interview.questions} role={interview.role} onActiveChange={setSessionActive} onComplete={(session) => saveSoloSession(interview, session)} />}
    <div hidden={immersive}><div className="room-bottom"><p><ShieldCheck size={16} />Your space. Your pace. One conversation closer.</p><span>AI evaluation is for mock interview practice.</span></div><details className="question-preview panel"><summary>Review your prepared questions <span>{interview.questions.length} questions</span></summary><ol>{interview.questions.map((question, index) => <li key={index}><span>{String(index + 1).padStart(2, "0")}</span><p>{question}</p></li>)}</ol></details></div>
  </div>;
}
