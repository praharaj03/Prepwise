import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useForm } from "react-hook-form";
import { loadModule } from "./load-module.mjs";

function configureClerk(t, configured = true) {
  for (const key of ["NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"]) {
    const previous = process.env[key];
    process.env[key] = configured ? "test-configured" : "";
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
}
function authFixture({ userId = "verified-user", profileId = "verified-user", fullName = null } = {}) {
  let checks = 0, profiles = 0;
  const actions = loadModule("lib/actions/auth.action.ts", {
    "@clerk/nextjs/server": {
      auth: async () => { checks++; return { userId }; },
      currentUser: async () => { profiles++; return { id: profileId, fullName, firstName: null, unsafeMetadata: { displayName: "Custom Name" }, primaryEmailAddress: { emailAddress: "user@example.com" } }; },
    },
  });
  return { actions, checks: () => checks, profiles: () => profiles };
}
test("missing Clerk configuration leaves guest practice available without auth requests", async (t) => {
  configureClerk(t, false);
  const fixture = authFixture();
  assert.equal(await fixture.actions.getCurrentUser(), null);
  assert.equal(fixture.checks(), 0);
});
test("signed-out Clerk sessions never fetch a profile or accept a legacy browser identity", async (t) => {
  configureClerk(t);
  const fixture = authFixture({ userId: null });
  assert.equal(await fixture.actions.getCurrentUser(), null);
  assert.equal(fixture.profiles(), 0);
});
test("the verified Clerk identity scopes the account while custom names remain presentation data", async (t) => {
  configureClerk(t);
  const fixture = authFixture();
  assert.deepEqual(await fixture.actions.getCurrentUser(), { id: "verified-user", name: "Custom Name", email: "user@example.com" });
  assert.equal(await fixture.actions.isAuthenticated(), true);
});
test("a mismatched profile cannot become another account's workspace", async (t) => {
  configureClerk(t);
  const fixture = authFixture({ profileId: "another-user" });
  assert.equal(await fixture.actions.getCurrentUser(), null);
});

test("missing interview documents return null; existing documents include their actual ID", async () => {
  const load = (exists) => loadModule("lib/actions/general.action.ts", {
    "server-only": {},
    "@/firebase/admin": { db: { collection: () => ({ doc: () => ({
      get: async () => ({ exists, id: "actual-id", data: () => ({ id: "stale-id", role: "Frontend" }) }),
    }) }) } },
  });
  assert.equal(await load(false).getInterviewById("missing"), null);
  assert.deepEqual(await load(true).getInterviewById("actual-id"), { id: "actual-id", role: "Frontend" });
});

test("form fields associate labels and validation messages with the correct input", () => {
  // Share one module cache so the wrapper and field use the same React context.
  const cache = new Map();
  const { Form } = loadModule("components/ui/form.tsx", {}, cache);
  const { default: FormField } = loadModule("components/FormField.tsx", {}, cache);
  function Example() {
    const form = useForm({ defaultValues: { email: "" }, errors: { email: { type: "required", message: "Email is required" } } });
    return React.createElement(Form, { ...form }, React.createElement(FormField, {
      control: form.control, name: "email", label: "Email", type: "email",
    }));
  }
  const html = renderToStaticMarkup(React.createElement(Example));
  const inputId = /<input[^>]*\bid="([^"]+)"/.exec(html)?.[1];
  assert.ok(inputId);
  assert.ok(html.includes(`for="${inputId}"`));
  assert.ok(html.includes("Email is required"));
  assert.ok(html.includes('aria-invalid="true"'));
});
