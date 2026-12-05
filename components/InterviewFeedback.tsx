"use client";

import { useState } from "react";
import Link from "next/link";
import { useAccount } from "./AccountProvider";
import dayjs from "dayjs";
import { ArrowLeft, ArrowRight, Clock3, FileText, LoaderCircle, RotateCcw } from "lucide-react";
import FeedbackSummary from "./FeedbackSummary";
import { useBrowserReady, useSavedInterviews } from "@/lib/local-interviews";
import { downloadInterviewReport } from "@/lib/download-report";

export default function InterviewFeedback({ id }: { id: string }) {
  const ready = useBrowserReady();
  const { status } = useAccount();
  const interviews = useSavedInterviews();
  const [selected, setSelected] = useState("");
  const interview = interviews.find((item) => item.id === id);
  const attempts = interview?.attempts || [];
  const soloSessions = interview?.soloSessions || [];
  const attempt = attempts.find((item) => item.id === selected) || attempts[0];
  const report = attempt?.report || interview?.lastResult;
  if (!ready || (!interview && status === "syncing")) return <div className="empty-state" role="status"><LoaderCircle className="spin" size={22} /><p>Opening your feedback…</p></div>;
  if (!interview || (!report && !soloSessions.length)) return <div className="empty-state"><span className="square-icon"><FileText size={23} /></span><h1>Your next insight starts with a conversation.</h1><p>Complete an interview to see your feedback, score, and transcript here.</p><Link className="primary-button" href={"/interview/" + id}>Start interview <ArrowRight size={16} /></Link><Link className="back-link" href="/">Back to your workspace</Link></div>;
  const previous = attempt ? attempts[attempts.indexOf(attempt) + 1] : undefined;
  const change = previous && report ? report.score - previous.report.score : undefined;

  return <>
    <Link href="/" className="back-link"><ArrowLeft size={16} />Back to your workspace</Link>
    <div className="page-heading"><div><span className="eyebrow">REFLECT. REFINE. TRY AGAIN.</span><h1>Your interview.<span> Your next step.</span></h1><p>{interview.role} · {interview.level} · {interview.difficulty || "Medium"} complexity</p></div><Link href={"/interview/" + id} className="secondary-button" aria-label="Retake interview"><RotateCcw size={16} />Retake interview</Link></div>
    <div className="feedback-toolbar panel"><div><Clock3 size={15} /><span>{attempt ? dayjs(attempt.createdAt).format("MMM D, YYYY · h:mm A") : report ? "Saved feedback" : "Saved sessions"}</span>{attempt && <span>{Math.floor(attempt.duration / 60)}m {attempt.duration % 60}s</span>}{change !== undefined && <span className={change > 0 ? "score-change improved" : "score-change"}>{change > 0 ? "+" : ""}{change} points from previous attempt</span>}</div>{attempts.length > 0 && <div className="attempt-picker"><label htmlFor="feedback-attempt">Session</label><select id="feedback-attempt" value={attempt?.id || ""} onChange={(event) => setSelected(event.target.value)}>{attempts.map((item, index) => <option value={item.id} key={item.id}>{index === 0 ? "Latest" : "Previous " + (attempts.length - index)} · {item.report.score}/100 · {dayjs(item.createdAt).format("MMM D, h:mm A")}</option>)}</select></div>}</div>
    {report && <section className="feedback-page" aria-label="Interview feedback"><FeedbackSummary report={report} onDownload={() => downloadInterviewReport(interview, report, attempt?.transcript || [], attempt?.createdAt || interview.createdAt, attempt?.duration || 0)}><Link className="primary-button" href={"/interview/" + id}><RotateCcw size={15} />Retake interview</Link></FeedbackSummary></section>}
    {report && <section className="panel feedback-transcript"><div className="panel-heading"><span className="square-icon"><FileText size={18} /></span><div><h2>Your conversation</h2><p>{attempt?.transcript.length || 0} answers · Take the useful details into your next practice.</p></div></div>{attempt?.transcript.length ? <ol>{attempt.transcript.map((turn, index) => <li key={index}><span className="eyebrow">QUESTION {String(index + 1).padStart(2, "0")}</span><h3>{turn.question}</h3><p>{turn.answer}</p></li>)}</ol> : <p>The transcript wasn’t saved for this older result. Future sessions include your complete answers.</p>}</section>}
    {soloSessions.length > 0 && <section className="panel feedback-transcript"><div className="panel-heading"><h2>Your solo sessions</h2><p>Saved notes from {soloSessions.length} practice sessions. Solo practice has no AI score.</p></div>{soloSessions.map((session) => <details className="solo-session" key={session.id}><summary>{dayjs(session.createdAt).format("MMM D, YYYY · h:mm A")} · {session.transcript.filter((turn) => turn.answer.trim()).length} answers</summary><ol>{session.transcript.map((turn, index) => <li key={index}><h3>{turn.question}</h3><p>{turn.answer || "No notes added."}</p></li>)}</ol></details>)}</section>}
  </>;
}
