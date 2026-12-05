import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { loadModule } from "./load-module.mjs";

const fields = { role: "Frontend Developer", level: "Junior", type: "Technical", techstack: "React, TypeScript", amount: "5" };
function fixture(t, storageError, source = "curated", generationError) {
  const saved = [], navigations = [], states = [];
  t.mock.method(globalThis, "FormData", function () { return new Map(Object.entries(fields)); });
  const questions = Array.from({ length: 5 }, (_, index) => "Explain your approach to requirement " + (index + 1) + ".");
  const fetch = t.mock.method(globalThis, "fetch", async () => generationError ? Response.json({ error: generationError }, { status: 503 }) : Response.json({ questions }));
  const { default: GenerationForm } = loadModule("components/GenerationForm.tsx", {
    react: { ...React, useRef: (value) => ({ current: value }), useState: (initial) => [initial === "ai" ? source : initial, (value) => states.push(value)] },
    "next/navigation": { useRouter: () => ({ push: (path) => navigations.push(path) }) },
    "@/lib/local-interviews": { saveInterview: (input, prepared) => { if (storageError) throw storageError; saved.push({ input, prepared }); return { id: "prepared-interview" }; } },
  });
  const form = GenerationForm().props.children[0];
  return { saved, questions, navigations, states, fetch, submit: () => form.props.onSubmit({ preventDefault() {}, currentTarget: {} }) };
}

test("free creation saves locally and opens the interview without a network request", async (t) => {
  const { submit, saved, navigations, fetch } = fixture(t);
  await submit();
  assert.deepEqual(saved, [{ input: fields, prepared: undefined }]);
  assert.deepEqual(navigations, ["/interview/prepared-interview"]);
  assert.equal(fetch.mock.callCount(), 0);
});

test("AI creation saves the generated questions rather than replacing them with the bank", async (t) => {
  const { submit, saved, questions, navigations, fetch } = fixture(t, undefined, "ai");
  await submit();
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(saved[0].prepared, { questions, source: "ai" });
  assert.deepEqual(navigations, ["/interview/prepared-interview"]);
});

test("provider failure preserves the form and never creates a misleading interview", async (t) => {
  const { submit, saved, states, navigations } = fixture(t, undefined, "ai", "Choose Question bank to continue.");
  await submit();
  assert.equal(saved.length, 0);
  assert.equal(navigations.length, 0);
  assert.ok(states.includes("Choose Question bank to continue."));
});

test("unavailable storage displays the error and preserves the form", async (t) => {
  const { submit, states, navigations } = fixture(t, new Error("Browser storage is unavailable or full."));
  await submit();
  assert.ok(states.includes("Browser storage is unavailable or full."));
  assert.equal(navigations.length, 0);
  assert.equal(states.at(-1), false);
});
