import { ReactNode } from "react";
import WorkspaceNav, { WorkspaceHeader } from "@/components/WorkspaceNav";

import AccountProvider from "@/components/AccountProvider";
import { getCurrentUser } from "@/lib/actions/auth.action";

export default async function Layout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  return <AccountProvider key={user?.id || "guest"} user={user}><div className="workspace"><a className="skip-link" href="#main-content">Skip to content</a><WorkspaceNav /><div className="workspace-body"><WorkspaceHeader /><main id="main-content" className="workspace-content">{children}</main><footer className="workspace-footer"><span>Made for your next chapter.</span><span>PrepWise · Practice with purpose</span></footer></div></div></AccountProvider>;
}
