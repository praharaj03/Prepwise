import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./load-module.mjs";

function fixture(t, projectId) {
  const previous = process.env.FIREBASE_PROJECT_ID;
  process.env.FIREBASE_PROJECT_ID = projectId;
  t.after(() => { if (previous === undefined) delete process.env.FIREBASE_PROJECT_ID; else process.env.FIREBASE_PROJECT_ID = previous; });
  const apps = [], configurations = [];
  const client = loadModule("firebase/admin.ts", {
    "server-only": {},
    "firebase-admin/app": { getApps: () => apps, cert: (value) => value, initializeApp: (config, name) => { const app = { config, name }; apps.push(app); configurations.push(config); return app; } },
    "firebase-admin/firestore": { getFirestore: (app) => ({ app, collection: () => ({ app }) }) },
  });
  return { client, configurations };
}
test("guest rendering does not initialize Firestore when optional cloud settings are missing", (t) => {
  const { client, configurations } = fixture(t, "");
  assert.equal(configurations.length, 0);
  assert.throws(() => client.db.collection("interviews"), /not configured/);
  assert.equal(configurations.length, 0);
});
test("Firestore uses one project-scoped Admin app without a browser Firebase configuration", (t) => {
  const { client, configurations } = fixture(t, "session-storage-project");
  const first = client.db.collection("users"), second = client.db.collection("users");
  assert.equal(configurations.length, 1);
  assert.equal(configurations[0].projectId, "session-storage-project");
  assert.equal(first.app, second.app);
});
