// Optional live check: spends only the short sample's ElevenLabs free credits.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from 'playwright';

const base = 'http://127.0.0.1:3192';
fs.mkdirSync('.tmp', { recursive: true });
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3192'], { windowsHide: true, stdio: 'ignore' });
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) { try { if ((await fetch(base + '/icon.svg', { signal: AbortSignal.timeout(2000) })).ok) { ready = true; break; } } catch {} await new Promise(resolve => setTimeout(resolve, 250)); }
  assert.ok(ready, 'Build the app before the voice check.');
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true });
  const page = await browser.newPage();
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  let requests = 0;
  page.on('request', request => { if (request.url().endsWith('/api/interview/speech') && request.method() === 'POST') requests++; });
  await page.addInitScript(() => {
    window.__voicePlayers = [];
    const OriginalAudio = window.Audio;
    window.Audio = function(...args) { const player = new OriginalAudio(...args); window.__voicePlayers.push(player); return player; };
  });
  await page.route('**/api/interview/turn', route => route.fulfill({ json: { reply: 'Hmm, okay.', nextQuestion: 'Tell me about your approach.', complete: false, report: null } }));
  await page.goto(base + '/interview/starter-google', { waitUntil: 'domcontentloaded' });
  const responsePromise = page.waitForResponse(response => response.url().endsWith('/api/interview/speech') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Start with typed answers', exact: true }).click();
  const response = await responsePromise;
  assert.equal(response.status(), 200, 'The configured voice must work within the free allowance.');
  const clip = await response.body();
  assert.ok(clip.length > 1000);
  fs.writeFileSync('.tmp/natural-voice-preview.mp3', clip);
  await page.waitForFunction(() => window.__voicePlayers[0]?.ended, null, { timeout: 30_000 });
  assert.ok(await page.evaluate(() => window.__voicePlayers[0].duration > 0));
  await page.getByRole('button', { name: 'Replay interviewer question', exact: true }).click();
  await page.waitForFunction(() => window.__voicePlayers[1]?.currentTime > 0);
  assert.equal(requests, 1, 'Replay must not generate another paid or free-credit request.');
  await page.getByRole('button', { name: 'Stop interviewer audio', exact: true }).click();
  assert.equal(await page.evaluate(() => window.__voicePlayers[1].paused), true);
  assert.deepEqual(errors, []);
  console.log('Passed: real ElevenLabs audio response, Chrome decoding/playback, cached free replay and interruption. Sample: .tmp/natural-voice-preview.mp3');
} finally { await browser?.close(); server.kill(); }
