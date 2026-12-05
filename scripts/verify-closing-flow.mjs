import assert from 'node:assert/strict';

export async function verifyClosingFlow(browser, base) {
  for (const manual of [false, true]) {
    const context = await browser.newContext({ permissions: ['camera', 'microphone'] });
    try {
      await context.addInitScript(() => {
        window.__players = [];
        window.Audio = class {
          constructor() { window.__players.push(this); }
          async play() { this.played = true; }
          pause() { this.paused = true; }
        };
      });
      const spoken = [], requests = [];
      await context.route('**/api/interview/speech', route => {
        if (route.request().method() === 'GET') return route.fulfill({ json: { available: true } });
        spoken.push(route.request().postDataJSON().text);
        return route.fulfill({ contentType: 'audio/mpeg', body: Buffer.from([73, 68, 51]) });
      });
      await context.route('**/api/interview/delivery', route => route.fulfill({ json: { assessable: false, score: null, summary: 'Synthetic camera.', observations: [], improvements: [] } }));
      await context.route('**/api/interview/turn', route => {
        const data = route.request().postDataJSON(); requests.push(data);
        const complete = data.action !== 'start', score = manual ? 0 : 85;
        const report = complete ? { score, verdict: manual ? 'REJECTED' : 'SELECTED', summary: 'Practice feedback.', scores: { knowledge: score, reasoning: score, communication: score, roleFit: score }, strengths: [], improvements: [], answered: data.turns.length, total: 5 } : null;
        return route.fulfill({ json: { reply: complete ? 'MODEL SUMMARY MUST NOT BE SPOKEN AFTER END' : 'Welcome.', nextQuestion: complete ? '' : 'Explain your approach.', complete, report } });
      });
      const page = await context.newPage();
      await page.goto(base + '/interview/starter-google', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Enable camera & microphone', exact: true }).click();
      await page.getByRole('button', { name: 'Start video interview', exact: true }).click();
      await page.waitForFunction(() => window.__players[0]?.played);
      await page.evaluate(() => { window.__oldEnd = window.__players[0].onended; });
      if (manual) {
        page.once('dialog', dialog => dialog.accept());
        await page.getByRole('button', { name: 'End interview', exact: true }).click();
      } else {
        await page.getByLabel('Your answer', { exact: false }).fill('I would explain the tradeoffs and test the result.');
        await page.getByRole('button', { name: 'Send answer', exact: true }).click();
      }
      await page.waitForFunction(() => window.__players[1]?.played);
      assert.equal(await page.evaluate(() => window.__players[0].paused), true);
      assert.match(spoken[1], /^Thank you for your time\./);
      assert.match(spoken[1], /goodbye/i);
      assert.ok(!spoken[1].includes('MODEL SUMMARY'));
      assert.equal(await page.locator('.interview-result').count(), 0, 'Farewell must finish before the completed result appears');
      assert.equal(await page.evaluate(() => document.querySelector('video').srcObject), null);
      await page.evaluate(() => { window.__lateClosingEnd = window.__players[1].onended; });
      if (manual) await page.getByRole('button', { name: 'End interview', exact: true }).click();
      else await page.evaluate(() => window.__players[1].onended());
      await page.getByRole('heading', { name: manual ? /^Rejected/ : /^Selected/ }).waitFor();
      assert.equal(await page.evaluate(() => window.__players[1].paused), true);
      await page.evaluate(() => { window.__oldEnd?.(); window.__lateClosingEnd?.(); });
      await page.waitForTimeout(400);
      assert.equal(spoken.length, 2);
      assert.equal(requests.length, 2);
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains('interview-focus')), false);
    } finally { await context.close(); }
  }
  console.log('Closing: natural completion and early end cancel the question, play one farewell, then stop all audio and ignore stale callbacks.');
}
