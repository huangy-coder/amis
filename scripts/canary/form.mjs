import assert from 'node:assert/strict';
import {clickText, closeForm, fill, waitForModal} from './interaction.mjs';

const line = '.cxd-Combo-form input[name=a]';
const dragger = '.cxd-Modal .cxd-Combo-itemDrager';

async function openSort(page) {
  await clickText(page, '独立排序');
  await page.waitForFunction(
    selector => document.querySelectorAll(selector).length === 2,
    {},
    dragger
  );
  const labels = await page.$$eval('.cxd-Modal .cxd-Combo-item', nodes =>
    nodes.map(n => n.innerText.trim())
  );
  assert.deepEqual(labels, ['item1 - a', 'item2 - b']);
}

async function swapRows(page) {
  await waitForModal(page);
  const handles = await page.$$(dragger);
  const [from, to] = await Promise.all(
    handles.map(handle => handle.boundingBox())
  );
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 1, y + 8, {steps: 5});
  await page.mouse.move(x + 1, to.y + to.height * 0.9, {steps: 18});
  await page.waitForFunction(() =>
    document
      .querySelector('.cxd-Modal .cxd-Combo-item')
      ?.innerText.includes('item2')
  );
  await page.mouse.up();
}

export async function checkForm(page) {
  await page.waitForFunction(
    () => document.querySelector('input[name=sum]')?.value === '7'
  );
  await fill(page, '.cxd-Number-input[name=a]', '17');
  await fill(page, '.cxd-Number-input[name=b]', '6');
  await page.waitForFunction(
    () => document.querySelector('input[name=sum]').value === '23'
  );
  await page.click('.cxd-Switch');
  await page.waitForSelector('input[name=reason]', {visible: true});
  await fill(page, 'input[name=reason]', 'expedite');
  await page.click('.cxd-Switch');
  await page.waitForSelector('input[name=reason]', {hidden: true});
  await clickText(page, '提交');
  await page.waitForFunction(
    () =>
      document.body.innerText.includes('这是必填项') &&
      document.querySelector('input[name=reviewer]').getBoundingClientRect()
        .width > 0
  );
  assert.equal(await page.evaluate(() => window.canary.calls.length), 1);
  await fill(page, 'input[name=reviewer]', 'Lin');
  await fill(page, line, 'item1');
  await clickText(page, '新增');
  await page.waitForFunction(
    selector => document.querySelectorAll(selector).length === 2,
    {},
    line
  );
  await fill(page, line, 'item2', 1);
  // No debounce wait. The dialog needs both pending values.
  await openSort(page);
  await swapRows(page);
  await clickText(page, '取消');
  await page.waitForSelector('.cxd-Modal', {hidden: true});
  await openSort(page);
  await swapRows(page);
  await clickText(page, '确认');
  await page.waitForSelector('.cxd-Modal', {hidden: true});
  await page.waitForFunction(
    selector => document.querySelector(selector).value === 'item2',
    {},
    line
  );
  await clickText(page, '提交');
  await page.waitForFunction(() => window.canary.calls.length > 1);
  assert.deepEqual(await page.evaluate(() => window.canary.calls), [
    {url: '/mock/init', method: 'get'},
    {
      url: '/mock/save',
      method: 'post',
      data: {
        department: 'dys',
        a: 17,
        b: 6,
        sum: 23,
        urgent: false,
        reviewer: 'Lin',
        combo1: [
          {a: 'item2', b: 'b'},
          {a: 'item1', b: 'a'}
        ]
      }
    }
  ]);
  await page.click('.cxd-Combo-delBtn');
  await page.waitForFunction(
    selector =>
      document.querySelectorAll(selector).length === 1 &&
      document.querySelector(selector).value === 'item1',
    {},
    line
  );
  await clickText(page, '重置');
  await page.waitForFunction(
    () =>
      document.querySelector('input[name=sum]').value === '7' &&
      document.querySelector('input[name=reviewer]').value === ''
  );
  await closeForm(page);
  // Reopen the same session with a different schema. The eight controls
  // share a name across nested tabs and must submit exactly one value.
  await page.evaluate(() => window.openFieldsets());
  for (const [tab, value, index] of [
    ['Tab A', 'first', 0],
    ['SubTab B', 'second', 3],
    ['Tab B', 'third', 6]
  ]) {
    await clickText(page, tab);
    await page.waitForFunction(
      i =>
        document.querySelectorAll('input[name=a]')[i]?.getBoundingClientRect()
          .width > 0,
      {},
      index
    );
    await fill(page, 'input[name=a]', value, index);
    await page.waitForFunction(
      expected => {
        const fields = [...document.querySelectorAll('input[name=a]')];
        return (
          fields.length === 8 && fields.every(field => field.value === expected)
        );
      },
      {},
      value
    );
  }
  await clickText(page, '提交');
  await page.waitForFunction(() => window.canary.calls.length > 0);
  assert.deepEqual(await page.evaluate(() => window.canary.calls), [
    {url: '/mock/fieldsets', method: 'post', data: {a: 'third'}}
  ]);
  await closeForm(page);

  // The examples must also work without the purchase data or an init API.
  await page.evaluate(() => window.openEmptyForm());
  await page.waitForSelector('.cxd-Combo-form');
  assert.equal(
    await page.evaluate(() => document.body.innerText.includes('独立排序')),
    false
  );
  await fill(page, '.cxd-Number-input[name=a]', '9');
  await page.waitForFunction(
    () => document.querySelector('input[name=sum]')?.value === '9'
  );
  await fill(page, '.cxd-Number-input[name=a]', '31', 1);
  await clickText(page, '计算');
  await page.waitForFunction(
    () => document.querySelectorAll('input[name=sum]')[1].value === '31'
  );
  await fill(page, '.cxd-Number-input[name=b]', '23', 1);
  await clickText(page, '计算');
  await page.waitForFunction(
    () => document.querySelectorAll('input[name=sum]')[1].value === '54'
  );
  await closeForm(page);
}
