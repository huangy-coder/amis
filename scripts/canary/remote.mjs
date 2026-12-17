import assert from 'node:assert/strict';

export async function checkRemote(page) {
  const search = '.cxd-Select-input input';
  const option = '.cxd-Select-option';
  await page.waitForSelector('.cxd-Select');
  await page.click('.cxd-Select');
  await page.waitForSelector(search, {visible: true});
  await page.click(search);
  // Clearing blocks the next lookup via sendOn. Resolve the old request
  // both before and after the search debounce expires.
  for (const delay of [0, 350]) {
    await page.keyboard.type('A');
    await page.waitForFunction(() => window.canary.pending('A'));
    await page.keyboard.press('Backspace');
    await page.evaluate(async delay => {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      window.canary.finish('A');
      await new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      );
    }, delay);
    await page.waitForSelector('.cxd-Select:not(.is-disabled)');
    assert.deepEqual(
      await page.$$eval(option, nodes => nodes.map(n => n.textContent)),
      [],
      'cleared search got stale options after ' + delay + 'ms'
    );
  }
  const lookups = await page.evaluate(() =>
    window.canary.calls
      .map(call => call.url)
      .filter(url => url.includes('/autoComplete?'))
  );
  assert.deepEqual(
    lookups,
    Array(2).fill('/api/mock2/options/autoComplete?term=A')
  );
  await page.keyboard.type('B');
  await page.waitForFunction(() => window.canary.pending('B'));
  await page.keyboard.press('Backspace');
  await page.keyboard.type('C');
  await page.waitForFunction(
    selector => document.querySelector(selector)?.textContent === 'Project C',
    {},
    option
  );
  await page.evaluate(() => window.canary.finish('B'));
  await page.evaluate(
    () =>
      new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      )
  );
  assert.equal(await page.$eval(option, n => n.textContent), 'Project C');
  await page.click(option);
  await page.click('.cxd-Select');
  await page.waitForSelector(search, {visible: true});
  await page.click(search, {clickCount: 3});
  await page.keyboard.type('D');
  await page.waitForFunction(() => window.canary.pending('D'));
  await page.click('input[name=text2]');
  await page.keyboard.type('E');
  // Close with a request in flight and a text suggestion still debounced.
  const calls = await page.evaluate(async () => {
    const current = window.canary;
    current.unmount();
    current.finish('D');
    await new Promise(resolve => setTimeout(resolve, 350));
    return current.calls;
  });
  assert.ok(!calls.some(call => call.url.endsWith('term=E')));
  assert.equal(await page.evaluate(() => window.canary.remaining()), 0);
  await page.evaluate(() => window.canary.clear());
}
