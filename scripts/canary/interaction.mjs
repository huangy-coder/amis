import assert from 'node:assert/strict';

export async function clickText(
  page,
  text,
  selector = 'button, a, .cxd-Tabs-link'
) {
  const handle = await page.waitForFunction(
    (text, selector) =>
      [...document.querySelectorAll(selector)].find(
        n => n.innerText.trim() === text && n.getBoundingClientRect().width
      ),
    {},
    text,
    selector
  );
  await handle.asElement().click();
  await handle.dispose();
}

export async function fill(page, selector, value, index = 0) {
  await page.waitForSelector(selector);
  const input = (await page.$$(selector))[index];
  assert.ok(input, selector + ' at index ' + index);
  await input.click({clickCount: 3});
  await input.press('Backspace');
  await input.type(value);
  await input.press('Tab');
}

export async function closeForm(page) {
  await page.evaluate(() => window.canary.unmount());
  await page.waitForFunction(() => window.canary.remaining() === 0);
  await page.evaluate(() => window.canary.clear());
}

export async function waitForModal(page) {
  // A visible modal can still be outside the viewport during its entrance.
  await page.waitForFunction(() => {
    const modal = document.querySelector('.cxd-Modal');
    const rect = modal?.getBoundingClientRect();
    return rect?.height && rect.top >= 0 && rect.top < window.innerHeight;
  });
  await page.evaluate(async () => {
    const modal = document.querySelector('.cxd-Modal');
    await Promise.allSettled(
      modal
        .getAnimations({subtree: true})
        .filter(a => a.effect.getTiming().iterations === 1)
        .map(a => a.finished)
    );
  });
}
