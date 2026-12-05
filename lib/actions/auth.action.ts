"use server";

import { auth, currentUser } from "@clerk/nextjs/server";

export async function getCurrentUser(): Promise<User | null> {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) return null;
  const session = await auth();
  if (!session.userId) return null;
  const profile = await currentUser();
  if (!profile || profile.id !== session.userId) return null;
  const metadataName = typeof profile.unsafeMetadata.displayName === "string" ? profile.unsafeMetadata.displayName.trim().slice(0, 100) : "";
  const email = profile.primaryEmailAddress?.emailAddress || "";
  return { id: session.userId, name: profile.fullName || metadataName || profile.firstName || email.split("@")[0] || "Your workspace", email };
}

export async function isAuthenticated() { return !!(await getCurrentUser()); }
