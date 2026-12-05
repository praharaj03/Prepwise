"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { acknowledgeCloudChanges, getPendingCloudChanges, mergeCloudLibrary, setWorkspaceUser, useWorkspaceReady } from "@/lib/local-interviews";

type SyncStatus = "guest" | "syncing" | "synced" | "offline";
const AccountContext = createContext<{ user: User | null; status: SyncStatus; message: string; retry(): void }>({ user: null, status: "guest", message: "", retry() {} });
export const useAccount = () => useContext(AccountContext);

export default function AccountProvider({ user, children }: { user: User | null; children: React.ReactNode }) {
  const [status, setStatus] = useState<SyncStatus>(user ? "syncing" : "guest");
  const [message, setMessage] = useState("");
  const ready = useWorkspaceReady(user?.id || null);
  const retry = useRef<() => void>(() => {});
  const userId = user?.id;
  useEffect(() => {
    setWorkspaceUser(userId || null);
    if (!userId) return;
    let disposed = false, running = false, again = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function sync() {
      if (disposed) return;
      if (running) { again = true; return; }
      running = true;
      setStatus("syncing");
      try {
        while (!disposed) {
          const pending = getPendingCloudChanges();
          if (!pending.length) break;
          const sent = pending.slice(0, 1);
          const response = await fetch("/api/library", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ changes: sent.map((item) => item.change) }), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)]) });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "Cloud saving is unavailable. Your changes are kept on this browser.");
          if (disposed) return;
          acknowledgeCloudChanges(sent);
        }
        if (disposed) return;
        const response = await fetch("/api/library", { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)]) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not open your cloud library.");
        if (disposed) return;
        mergeCloudLibrary(data.interviews); setStatus("synced"); setMessage("");
      } catch (error) {
        if (disposed) return;
        setStatus("offline"); setMessage(error instanceof Error && error.name !== "TimeoutError" ? error.message : "Cloud sync timed out. Your browser copy is safe; retry when connected.");
      } finally {
        running = false;
        if (!disposed && again) { again = false; timer = setTimeout(() => void sync(), 600); }
      }
    }
    function schedule() { clearTimeout(timer); timer = setTimeout(() => void sync(), 600); }
    function changed() { try { if (getPendingCloudChanges().length) schedule(); } catch { setStatus("offline"); setMessage("Your browser library could not be read. Export a backup before changing it."); } }
    retry.current = () => void sync();
    window.addEventListener("prepwise:interviews-changed", changed); window.addEventListener("storage", changed); window.addEventListener("online", schedule); window.addEventListener("focus", schedule);
    void sync();
    return () => { disposed = true; clearTimeout(timer); controller.abort(); window.removeEventListener("prepwise:interviews-changed", changed); window.removeEventListener("storage", changed); window.removeEventListener("online", schedule); window.removeEventListener("focus", schedule); };
  }, [userId]);
  return <AccountContext.Provider value={{ user, status, message, retry: () => retry.current() }}>{ready ? children : <div className="workspace-loading" role="status"><span className="skeleton skeleton-heading" /><div className="skeleton skeleton-panel" /><span className="sr-only">Opening your workspace…</span></div>}</AccountContext.Provider>;
}
