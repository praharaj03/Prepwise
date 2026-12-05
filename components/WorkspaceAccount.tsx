"use client";

import { useState } from "react";
import Link from "next/link";
import { useClerk } from "@clerk/nextjs";
import { Cloud, CloudOff, HardDrive, LoaderCircle, LogOut } from "lucide-react";
import { useAccount } from "./AccountProvider";

function AccountDetails({ compact = false, signOut }: { compact?: boolean; signOut?: () => Promise<void> }) {
  const { user, status, retry } = useAccount();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function leave() {
    setPending(true);
    try { await signOut?.(); }
    catch { setError("Could not sign out. Please try again."); }
    finally { setPending(false); }
  }
  if (compact) return <div className="mobile-account">{user ? <button className="text-link" onClick={() => void leave()} disabled={pending}>Sign out <LogOut size={13} /></button> : <Link className="text-link" href="/sign-in">Sign in</Link>}{error && <span role="alert">{error}</span>}</div>;
  return <div className="workspace-account-wrap"><div className="sidebar-account"><span className="user-initial">{user ? status === "syncing" ? <LoaderCircle size={16} className="spin" /> : status === "offline" ? <CloudOff size={16} /> : <Cloud size={16} /> : <HardDrive size={16} />}</span><div><strong>{user?.name || "Your personal workspace"}</strong><span>{user ? status === "syncing" ? "Syncing your library…" : status === "offline" ? "Saved here · Sync pending" : "Saved to your account" : "Saved on this browser"}</span></div>{user && <button className="icon-button" onClick={() => void leave()} disabled={pending} aria-label="Sign out"><LogOut size={15} /></button>}</div>{user ? status === "offline" && <button className="text-link account-link" onClick={retry}>Retry cloud sync</button> : <Link href="/sign-in" className="text-link account-link">Sign in to save your sessions</Link>}{error && <p className="form-error" role="alert">{error}</p>}</div>;
}
function ConnectedAccount({ compact }: { compact?: boolean }) {
  const clerk = useClerk();
  return <AccountDetails compact={compact} signOut={() => clerk.signOut({ redirectUrl: "/" })} />;
}
export default function WorkspaceAccount({ compact = false }: { compact?: boolean }) {
  return process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ? <ConnectedAccount compact={compact} /> : <AccountDetails compact={compact} />;
}
