import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./load-module.mjs";

test("Clerk auth header forwarding resumes the same request without a rewrite loop", async (t) => {
  const previous = [process.env.CLERK_SECRET_KEY, process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY];
  process.env.CLERK_SECRET_KEY = "configured"; process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "configured";
  t.after(() => { for (const [index, key] of ["CLERK_SECRET_KEY", "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY"].entries()) { if (previous[index] === undefined) delete process.env[key]; else process.env[key] = previous[index]; } });
  let response;
  const { default: proxy } = loadModule("proxy.ts", {
    "@clerk/nextjs/server": { clerkMiddleware: () => async () => response },
    "next/server": { NextResponse: { next: () => new Response() } },
  });
  const request = new Request("http://localhost:3000/sign-in");
  response = new Response(null, { headers: { "x-middleware-rewrite": request.url, "x-middleware-override-headers": "x-clerk-auth-status", "x-middleware-request-x-clerk-auth-status": "signed-in" } });
  assert.equal(await proxy(request, {}), response);
  assert.equal(response.headers.get("x-middleware-rewrite"), null);
  assert.equal(response.headers.get("x-middleware-next"), "1");
  assert.equal(response.headers.get("x-middleware-request-x-clerk-auth-status"), "signed-in");
  response = new Response(null, { status: 307, headers: { location: "https://clerk.example/handshake" } });
  await proxy(request, {});
  assert.equal(response.status, 307);
  assert.equal(response.headers.get("x-middleware-next"), null);
  response = new Response(null, { headers: { "x-middleware-rewrite": "https://other.example/path" } });
  await proxy(request, {});
  assert.equal(response.headers.get("x-middleware-rewrite"), "https://other.example/path");
});
