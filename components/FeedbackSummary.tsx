"use client";

import { Check, Download, X } from "lucide-react";
import type { InterviewReport } from "@/lib/interview-bot";

export default function FeedbackSummary({ report, children, onDownload }: { report: InterviewReport; children?: React.ReactNode; onDownload?: () => void }) {
  return <div className="interview-result">
    <div className={report.verdict === "SELECTED" ? "result-heading selected" : "result-heading rejected"}><span className="result-symbol">{report.verdict === "SELECTED" ? <Check size={29} /> : <X size={29} />}</span><div><span className="eyebrow">YOUR MOCK INTERVIEW RESULT</span><h2>{report.verdict === "SELECTED" ? "Selected" : "Rejected"}<span>{report.score}<small>/100</small></span></h2></div></div>
    <p>{report.summary}</p>
    <div className="score-breakdown">{Object.entries(report.scores).map(([key, score]) => <div key={key}><span>{key === "roleFit" ? "Role fit" : key}</span><strong>{score}<small>/100</small></strong><progress value={score} max={100} aria-label={key + " score"} /></div>)}</div>
    <div className="result-notes"><div><h3>What worked</h3><ul>{report.strengths.length ? report.strengths.map((text) => <li key={text}>{text}</li>) : <li>Complete more answers to demonstrate your strengths.</li>}</ul></div><div><h3>What to work on</h3><ul>{report.improvements.map((text) => <li key={text}>{text}</li>)}</ul></div></div>
    {report.delivery && <div className="delivery-result"><div><h3>Camera presentation</h3><strong>{report.delivery.score}<small>/100</small></strong></div><p>{report.delivery.summary}</p><div className="result-notes"><div><h3>What the camera showed</h3><ul>{report.delivery.observations.map((text) => <li key={text}>{text}</li>)}</ul></div><div><h3>For your next interview</h3><ul>{report.delivery.improvements.map((text) => <li key={text}>{text}</li>)}</ul></div></div><p className="result-context">Based on limited camera snapshots. This presentation score is separate from your answer marks.</p></div>}
    <p className="result-context">Practice outcome only. Selected means a score of 70 or more; this is not a company hiring decision. {report.answered}/{report.total} questions answered.</p>
    <div className="free-practice-actions">{onDownload && <button className="secondary-button" onClick={onDownload}><Download size={15} />Download report</button>}{children}</div>
  </div>;
}
