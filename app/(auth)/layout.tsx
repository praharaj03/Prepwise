import type { ReactNode } from "react";
import Link from "next/link";
import Brand from "@/components/Brand";
import { getCurrentUser } from "@/lib/actions/auth.action";
import { redirect } from "next/navigation";
export default async function AuthLayout({ children }: { children: ReactNode }) {
  if (await getCurrentUser()) redirect("/");
  return <div className="auth-shell"><aside className="auth-story"><Brand /><div className="auth-story-copy"><span className="eyebrow">YOUR NEXT CHAPTER STARTS HERE</span><h1>A little practice.<br />A lot more confidence.</h1><p>Keep your interviews, feedback, and progress together. Pick up where you left off, on any device.</p></div><span className="auth-story-footer">PrepWise · Practice with purpose</span></aside><main className="auth-main"><div className="mobile-brand"><Brand /></div>{children}<Link href="/" className="back-link">Continue without an account →</Link></main></div>;
}
