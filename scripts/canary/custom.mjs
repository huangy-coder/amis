import assert from 'node:assert/strict';
import {clickText, closeForm, fill} from './interaction.mjs';

export async function checkCustom(page) {
  await page.waitForFunction(
    () =>
      document.body.innerText.includes('放表单外的情况') &&
      document.querySelectorAll('input[name=x]').length === 2
  );
  assert.equal(
    await page.$$eval(
      'button',
      nodes => nodes.filter(el => el.innerText === '点击修改姓名').length
    ),
    1
  );
  await clickText(page, '点击修改姓名');
  for (const link of await page.$$('a.btn')) await link.click();
  await fill(page, 'input[name=x]', '874');
  await fill(page, 'input[name=y]', 'A');
  await page.waitForFunction(() =>
    document.body.innerText.includes('通过变量获取 x 的值为：874')
  );
  // Submit directly after editing both child controls. No debounce wait.
  await fill(page, 'input[name=x]', '11', 1);
  await fill(page, 'input[name=y]', '22', 1);
  await clickText(page, '提交');
  await page.waitForFunction(() => window.canary.calls.length > 0);
  const calls = await page.evaluate(() => window.canary.calls);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'post');
  const {a, b, ...data} = calls[0].data;
  assert.ok(Number.isInteger(a) && Number.isInteger(b));
  assert.deepEqual(data, {
    name: 'new name',
    x: '874',
    y: 'A',
    c: {x: '11', y: '22'}
  });
  assert.equal(
    await page.$eval('.approval-route .cxd-Select-valueWrap', n => n.innerText),
    '本地'
  );
  await page.click('.approval-route .cxd-Select-arrow');
  await clickText(page, '跨区', '.cxd-Select-option');
  await clickText(page, '已办', '.approval-route .cxd-Tabs-link');
  await page.waitForFunction(() => {
    const route = document.querySelector('.approval-route').innerText;
    return route.includes('跨区') && route.includes('签批完成');
  });
  assert.deepEqual(await page.evaluate(() => window.canary.route()), {
    registered: 1,
    changes: ['global', 'done']
  });
  await closeForm(page);
  assert.equal(await page.evaluate(() => window.canary.route().registered), 0);
}
