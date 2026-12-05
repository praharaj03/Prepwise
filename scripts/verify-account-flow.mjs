import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import nextEnv from '@next/env';
import { createClerkClient } from '@clerk/backend';
import { clerkSetup, setupClerkTestingToken } from '@clerk/testing/playwright';
import { initializeApp, cert, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { chromium } from 'playwright';

nextEnv.loadEnvConfig(process.cwd());
const originalFetch = globalThis.fetch;
globalThis.fetch = (input, options = {}) => originalFetch(input, { ...options, signal: options.signal || AbortSignal.timeout(20_000) });
const base = 'http://127.0.0.1:3191';
const testId = 'prepwise-e2e-' + Date.now();
const email = testId + '+clerk_test@example.com';
const password = randomBytes(24).toString('base64url') + 'aA9!';
assert.ok(process.env.CLERK_SECRET_KEY?.startsWith('sk_test_'), 'Use a Clerk development instance for disposable accounts.');
fs.mkdirSync('.tmp', { recursive: true });
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
const app = initializeApp({ credential: cert({ projectId: process.env.FIREBASE_PROJECT_ID, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n') }) }, testId);
const db = getFirestore(app);
let browser, server, uid;
try {
  await clerkSetup({ publishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, dotenv: false });
  console.log('Clerk testing token ready.');
  let serverLogs = '';
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3191'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', data => { serverLogs += data; });
  server.stderr.on('data', data => { serverLogs += data; });
  let ready = false;
  for (let attempt = 0; attempt < 15; attempt++) { try { if ((await fetch(base + '/icon.svg', { signal: AbortSignal.timeout(2000) })).ok) { ready = true; break; } } catch {} if (server.exitCode !== null) break; await new Promise(resolve => setTimeout(resolve, 250)); }
  assert.ok(ready, 'Account test server did not start: ' + serverLogs);
  console.log('Account test server ready.');
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await setupClerkTestingToken({ context });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const authResponses = [];
  page.on('response', response => { const path = new URL(response.url()).pathname; if (response.request().method() === 'POST' && /sign_ins|sign_ups|sessions/.test(path)) authResponses.push({ path, status: response.status() }); });
  try { await page.goto(base + '/sign-up', { waitUntil: 'domcontentloaded' }); }
  catch (error) { console.error('Sign-up navigation:', page.url().split('?')[0], serverLogs); await page.screenshot({ path: '.tmp/account-navigation-failure.png', fullPage: true }); throw error; }
  assert.equal(await page.locator('.cl-signIn-root, .cl-signUp-root').count(), 0, 'Authentication must use the custom PrepWise forms.');
  await page.getByLabel('Your name').fill('PrepWise Test');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create your account', exact: true }).click();
  try { await page.getByLabel('Verification code').waitFor({ timeout: 20_000 }); }
  catch (error) { console.error('Sign-up form:', await page.locator('[role="alert"]').allTextContents()); await page.screenshot({ path: '.tmp/account-signup-failure.png', fullPage: true }); throw error; }
  await page.screenshot({ path: '.tmp/account-verification.png', fullPage: true });
  await page.getByLabel('Verification code').fill('424242');
  await page.getByRole('button', { name: 'Verify and continue', exact: true }).click();
  await page.waitForURL(base + '/', { timeout: 30_000 });
  const testUsers = await clerk.users.getUserList({ emailAddress: [email] });
  assert.equal(testUsers.data.length, 1);
  uid = testUsers.data[0].id;
  await page.getByRole('button', { name: 'Sign out', exact: true }).first().click();
  await page.getByRole('link', { name: 'Sign in to save your sessions', exact: true }).waitFor();
  await page.goto(base + '/sign-in', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in to your workspace', exact: true }).click();
  try { await page.waitForFunction(() => location.pathname === '/' || document.getElementById('verification-code') || document.querySelector('[role="alert"]'), null, { timeout: 45_000 }); }
  catch (error) { console.error('Sign-in did not settle:', authResponses, errors, await page.locator('[role="alert"]').allTextContents()); await page.screenshot({ path: '.tmp/account-signin-failure.png', fullPage: true }); throw error; }
  if (await page.getByLabel('Verification code').isVisible()) {
    await page.getByLabel('Verification code').fill('424242');
    await page.getByRole('button', { name: 'Verify and continue', exact: true }).click();
  }
  try { await page.waitForURL(base + '/', { timeout: 30_000 }); }
  catch (error) { console.error('Sign-in form:', await page.locator('[role="alert"]').allTextContents()); await page.screenshot({ path: '.tmp/account-signin-failure.png', fullPage: true }); throw error; }
  await page.getByText('Saved to your account', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Create interview', exact: true }).click();
  await page.getByRole('button', { name: 'Question bank', exact: true }).click();
  await page.getByLabel('What role are you preparing for?').fill('Account Sync Verification');
  await page.getByLabel('Skills & technologies').fill('Testing');
  await page.getByRole('button', { name: 'Create interview', exact: true }).click();
  await page.waitForURL(/\/interview\/[^/]+$/);
  const interviewId = page.url().split('/').at(-1);
  await page.getByRole('button', { name: 'Solo practice', exact: true }).click();
  await page.getByRole('button', { name: 'Start free practice', exact: true }).click();
  for (let index = 0; index < 5; index++) {
    await page.getByLabel('Your answer or notes').fill('Saved session answer ' + index);
    await page.getByRole('button', { name: index === 4 ? 'Finish practice' : 'Next question', exact: true }).click();
  }
  for (let attempt = 0; attempt < 30; attempt++) { const result = await page.request.get(base + '/api/library'); const data = await result.json(); if (data.interviews?.some(interview => interview.soloSessions?.length)) break; await new Promise(resolve => setTimeout(resolve, 500)); }
  const cloud = await page.request.get(base + '/api/library');
  const saved = (await cloud.json()).interviews.find(interview => interview.id === interviewId);
  assert.equal(saved.soloSessions[0].transcript[0].answer, 'Saved session answer 0');
  await page.goto(base + '/interview/' + interviewId + '/feedback', { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Your solo sessions', exact: true }).waitFor();
  await page.screenshot({ path: '.tmp/account-feedback.png', fullPage: true });
  // A fresh browser storage context proves that this is a cloud restore.
  const second = await browser.newContext();
  await second.addCookies(await context.cookies());
  const restored = await second.newPage();
  restored.on('pageerror', error => errors.push(error.message));
  await restored.goto(base + '/interview/' + interviewId + '/feedback', { waitUntil: 'domcontentloaded' });
  try { await restored.getByRole('heading', { name: 'Your solo sessions', exact: true }).waitFor(); }
  catch (error) { console.error('Fresh-browser restore:', (await restored.locator('body').innerText()).slice(0, 1500), errors); await restored.screenshot({ path: '.tmp/account-restore-failure.png', fullPage: true }); throw error; }
  assert.match(await restored.locator('.solo-session').innerText(), /answers/);
  assert.equal((await db.collection('users').doc(uid).collection('sessions').get()).size, 1);
  await second.close();
  await page.getByRole('button', { name: 'Sign out', exact: true }).first().click();
  await page.getByRole('link', { name: 'Sign in to save your sessions', exact: true }).waitFor();
  assert.equal((await page.request.get(base + '/api/library')).status(), 401);
  assert.deepEqual(errors, []);
  console.log('Passed: custom Clerk sign-up, email verification and sign-in; automatic session saving; cloud restore into fresh browser storage; sign-out; private account access.');
} finally {
  await browser?.close(); server?.kill();
  const testUsers = await clerk.users.getUserList({ emailAddress: [email] });
  for (const user of testUsers.data) {
    assert.ok(user.emailAddresses.some(address => address.emailAddress === email));
    assert.match(email, /^prepwise-e2e-\d+\+clerk_test@example\.com$/);
    await db.recursiveDelete(db.collection('users').doc(user.id));
    await clerk.users.deleteUser(user.id);
    console.log('Disposable test account and records deleted.');
  }
  await deleteApp(app);
}
