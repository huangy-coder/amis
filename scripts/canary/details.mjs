import assert from 'node:assert/strict';
import {clickText, closeForm, fill, waitForModal} from './interaction.mjs';

async function edit(page, name, action) {
  const field = '.cxd-Modal input[name=a]';
  await page.waitForSelector(field, {visible: true});
  await waitForModal(page);
  await fill(page, field, name);
  await clickText(page, action);
  await page.waitForSelector('.cxd-Modal', {hidden: true});
}

export async function checkDetails(page) {
  await page.waitForSelector('.cxd-SubForm-valueLabel');
  await page.click('.cxd-SubForm-valueLabel');
  await edit(page, 'Lin', '确认');
  await clickText(page, '新增一项');
  await edit(page, 'discard', '取消');
  await clickText(page, '新增一项');
  await edit(page, 'Wang', '确认');
  const sku = 'input[name=aa]';
  await fill(page, sku, 'N1');
  await fill(page, sku, 'N2', 1);
  await clickText(page, '提交');
  await page.waitForSelector(sku + ':disabled');
  await page.waitForFunction(() => window.canary.calls.length > 0);
  await page.evaluate(() => window.canary.finish());
  await page.waitForSelector(sku + ':enabled');
  assert.deepEqual(await page.evaluate(() => window.canary.calls), [
    {
      url: '/mock/details',
      method: 'post',
      data: {
        tableAffixHeader: [
          {aa: 'N1', cc: 'aa'},
          {aa: 'N2', cc: 'cc'}
        ],
        subForm1: {a: 'Lin'},
        subForm2: [{a: 'Wang'}]
      }
    }
  ]);
  assert.deepEqual(await page.$$eval(sku, nodes => nodes.map(n => n.value)), [
    'N1',
    'N2'
  ]);
  await closeForm(page);
}
