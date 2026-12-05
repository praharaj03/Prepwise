import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";

const clerk = clerkMiddleware({ signInUrl: "/sign-in", signUpUrl: "/sign-up" });

export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) return NextResponse.next();
  const response = await clerk(request, event);
  const rewrite = response?.headers.get("x-middleware-rewrite");
  if (response && rewrite) {
    const target = new URL(rewrite), current = new URL(request.url);
    // Clerk forwards verified auth headers using a rewrite to the current URL.
    // Next 16.4 can rerun Proxy for that rewrite indefinitely. Resume the same
    // request with the existing header overrides; keep genuine redirects intact.
    if (target.href === current.href) {
      response.headers.delete("x-middleware-rewrite");
      response.headers.set("x-middleware-next", "1");
    }
  }
  return response;
}

export const config = { matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)", "/(api|trpc)(.*)"] };
