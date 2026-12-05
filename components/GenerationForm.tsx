"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, LoaderCircle, Sparkles } from "lucide-react";
import { saveInterview } from "@/lib/local-interviews";
import { practiceDetailsSchema } from "@/lib/practice-questions";
import { validateGeneratedQuestions } from "@/lib/interview-generation";

export default function GenerationForm() {
  const router = useRouter();
  const [role, setRole] = useState("");
  const [amount, setAmount] = useState("5");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState<"ai" | "curated">("ai");
  const busy = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const fields = new FormData(event.currentTarget);
    const details = Object.fromEntries(fields);
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const parsed = practiceDetailsSchema.safeParse(details);
      if (!parsed.success) throw new Error("Enter a role and at least one skill, and check your session details.");
      let prepared: { questions: string[]; source: "ai" } | undefined;
      if (source === "ai") {
        const response = await fetch("/api/interview/generate", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(details), signal: AbortSignal.timeout(45_000),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Could not prepare your questions. Please try again.");
        prepared = { questions: validateGeneratedQuestions(data, parsed.data.amount), source: "ai" };
      }
      const interview = saveInterview(details, prepared);
      router.push("/interview/" + interview.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Something went wrong. Please try again.");
    } finally { busy.current = false; setPending(false); }
  }

  return <div className="creation-grid"><form className="creation-form panel" onSubmit={submit} aria-busy={pending}><div className="panel-heading"><span className="square-icon"><Sparkles size={20} /></span><div><h2>Make it your interview</h2><p>Choose your role and complexity. Meet your AI interviewer.</p></div></div><fieldset className="creation-fields" disabled={pending}><div className="field-group"><span className="field-label">Prepare your questions</span><div className="interview-mode-tabs generation-source" role="group" aria-label="Question source"><button type="button" className={source === "ai" ? "selected" : ""} aria-pressed={source === "ai"} onClick={() => { setSource("ai"); setError(""); }}><Sparkles size={13} />AI tailored</button><button type="button" className={source === "curated" ? "selected" : ""} aria-pressed={source === "curated"} onClick={() => { setSource("curated"); setError(""); }}>Question bank</button></div><p className="field-hint">{source === "ai" ? "Fresh questions shaped around your role, skills, and job description." : "Curated questions, ready instantly. No AI connection required to create."}</p></div><div className="field-group"><label htmlFor="role">What role are you preparing for?</label><input id="role" name="role" required maxLength={200} placeholder="e.g. Frontend Developer" value={role} onChange={(event) => setRole(event.target.value)} /><div className="role-suggestions">{["Frontend Developer", "Product Manager", "Data Analyst"].map((value) => <button key={value} type="button" onClick={() => setRole(value)}>{value}</button>)}</div></div><div className="field-row"><div className="field-group"><label htmlFor="level">Experience level</label><select name="level" id="level" defaultValue="Junior"><option>Junior</option><option>Mid-level</option><option>Senior</option><option>Lead</option></select></div><div className="field-group"><label htmlFor="type">Interview focus</label><select name="type" id="type" defaultValue="Technical"><option>Technical</option><option>Behavioral</option><option>Mixed</option></select></div></div><div className="field-group"><label htmlFor="techstack">Skills & technologies</label><input name="techstack" id="techstack" required maxLength={1000} placeholder="e.g. React, TypeScript, system design" /><p className="field-hint">Separate skills with commas. Include the ones in your job description.</p></div><div className="field-group"><label htmlFor="difficulty">Question complexity</label><select name="difficulty" id="difficulty" defaultValue="Medium"><option value="Easy">Easy - Core concepts and simple examples</option><option value="Medium">Medium - Practical application and tradeoffs</option><option value="Hard">Hard - Deeper reasoning and complex scenarios</option></select></div><div className="field-group"><label htmlFor="amount">Number of questions</label><select name="amount" id="amount" value={amount} onChange={(event) => setAmount(event.target.value)}><option value="5">5 questions · A quick practice</option><option value="10">10 questions · Go a little deeper</option><option value="15">15 questions · A full session</option><option value="20">20 questions · The complete rehearsal</option></select></div><div className="field-group"><label htmlFor="jobDescription">Job description <span className="optional-label">Optional</span></label><textarea name="jobDescription" id="jobDescription" rows={4} maxLength={6000} placeholder="Paste the responsibilities and requirements you want to practice for..." /><p className="field-hint">AI uses these details to make your questions more relevant.</p></div></fieldset>{error && <p className="form-error" role="alert">{error}</p>}<div className="form-footer"><span>Good preparation starts with one step.</span><button className="primary-button" disabled={pending} type="submit">{pending ? <><LoaderCircle size={17} className="spin" />Preparing your questions…</> : <>Create interview <ArrowRight size={17} /></>}</button></div></form><aside className="creation-aside"><span className="eyebrow">BUILT AROUND YOU</span><h2>Your role.<br />Your pace.<br /><span>Your next step.</span></h2><p>Turn a job description into a conversation you feel ready for.</p><div className="session-preview"><span className="preview-label">YOUR PRACTICE SESSION</span><h3>{role || "Your next opportunity"}</h3><div><span>{amount} tailored questions</span><span>Voice practice</span></div></div><ul className="benefit-list"><li><Check size={16} />Questions matched to your experience</li><li><Check size={16} />Review the questions before you begin</li><li><Check size={16} />Practice again, whenever you need</li></ul><p className="quiet-note">You can review questions without a microphone. Voice practice needs microphone access.</p></aside></div>;
}
