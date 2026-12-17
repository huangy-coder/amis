import assert from 'node:assert/strict';
import {fill} from './interaction.mjs';

async function checkStopped(page, count) {
  await page.waitForFunction(
    () => !window.canary.state().live && !window.canary.state().cached.length
  );
  const state = await page.evaluate(() => window.canary.state());
  assert.equal(state.debug, false);
  assert.equal(state.created, count);
  assert.equal(state.disposed, count);
  assert.equal(state.unmounted, count);
  assert.equal(state.registered, true);
}

async function switchMobile(page) {
  await page.evaluate(() => window.canary.mobile(true));
  await page.waitForFunction(
    () =>
      document
        .querySelector('.ae-Main iframe')
        ?.contentDocument.querySelector('.approval[data-editor-id]')
        ?.textContent === 'Finance'
  );
  await page.evaluate(() => window.canary.preview(true));
  await page.waitForFunction(
    () =>
      document
        .querySelector('.ae-Main iframe')
        ?.contentDocument.querySelector('.approval:not([data-editor-id])')
        ?.textContent === 'Finance'
  );
  const bubbles = await page.evaluate(() => {
    const doc = document.querySelector('.ae-Main iframe').contentDocument;
    let received = false;
    doc.addEventListener(
      'dragleave',
      () => {
        received = true;
      },
      {once: true}
    );
    doc
      .querySelector('.approval')
      .dispatchEvent(new DragEvent('dragleave', {bubbles: true}));
    return received;
  });
  assert.equal(
    bubbles,
    true,
    'the editor must not intercept drag events during preview'
  );
  await page.evaluate(() => window.canary.preview(false));
  await page.waitForFunction(() =>
    document
      .querySelector('.ae-Main iframe')
      ?.contentDocument.querySelector('.approval[data-editor-id]')
  );
  await page.evaluate(() => window.canary.mobile(false));
  await page.waitForSelector('.ae-Main .approval[data-editor-id]');
  assert.equal(
    await page.evaluate(() => window.canary.hasPageScope()),
    true,
    'switching back from an iframe must keep the page variable scope'
  );
}

async function checkPair(page, initial) {
  await page.evaluate(value => window.canary.openPair(value), initial);
  await page.waitForSelector('.first .ae-Main .approval');
  const saves = [];
  async function save(name) {
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.down('Control');
    await page.keyboard.press('s');
    await page.keyboard.up('Control');
    saves.push(name);
    assert.deepEqual(await page.evaluate(() => window.canary.saved()), {
      active: name,
      saves
    });
  }
  for (const compact of [false, true]) {
    if (compact) await page.evaluate(() => window.canary.showPair(true, true));
    await page.waitForSelector('.second .ae-Main .approval');
    const state = await page.evaluate(() => window.canary.state());
    assert.deepEqual(state.active, compact ? [] : ['审批按钮']);
    assert.deepEqual(state.cached.sort(), [
      'preview-first-edit-smart-preview',
      'preview-second-edit-smart-preview'
    ]);
    for (const name of ['first', 'second']) {
      await page.click('.' + name + ' .ae-Main .approval');
      await save(name);
    }
    await page.evaluate(() => window.canary.showPair(false));
    await page.waitForSelector('.second .ae-Main', {hidden: true});
    await page.waitForFunction(() => window.canary.state().cached.length === 1);
    await save('first');
  }
  // Reuse the session before delayed cleanup from the previous editor runs.
  await page.evaluate(() => window.canary.reopenFirst());
  await page.waitForSelector('.first .ae-Main .approval');
  await page.waitForFunction(() => window.canary.state().live === 1);
  assert.deepEqual(await page.evaluate(() => window.canary.state().cached), [
    'preview-first-edit-smart-preview'
  ]);
  await save('first');
  await page.evaluate(() => window.canary.unmount());
  await checkStopped(page, 7);
}

export async function checkEditor(page) {
  const initial = {
    type: 'page',
    title: '采购申请',
    body: [{type: 'approval', id: 'audit', label: 'Finance', extra: {code: 7}}]
  };
  for (const mini of [false, true]) {
    const count = mini ? 2 : 1;
    await page.evaluate(
      (value, mini) => window.canary.mount(value, mini),
      initial,
      mini
    );
    await page.waitForSelector('.ae-Main .approval[data-editor-id]');
    const state = await page.evaluate(() => window.canary.state());
    assert.equal(state.mounted, count);
    assert.equal(state.created, count, 'one plugin instance per editor');
    assert.equal(state.initialized, count);
    assert.equal(
      state.registered,
      true,
      'overrides must keep the global plugin registry'
    );
    assert.deepEqual(state.active, mini ? [] : ['审批按钮']);
    if (!mini) {
      const search = '.ae-RendererList .editor-InputSearch input';
      await page.waitForSelector('.editor-right-panel input');
      await fill(page, search, '审批');
      await page.waitForFunction(
        () =>
          [...document.querySelectorAll('.ae-RendererList-item')]
            .filter(n => n.getBoundingClientRect().width)
            .map(n => n.innerText)
            .join() === '审批意见'
      );
      await fill(page, search, '');
      await page.waitForFunction(
        () => document.querySelectorAll('.ae-RendererList-item').length > 1
      );
      assert.deepEqual(
        await page.evaluate(() => window.canary.switchRegion()),
        {
          region: 'body',
          title: '审批意见-body'
        }
      );
      await switchMobile(page);
      await page.click('.ae-Main .approval');
      const input = await page.waitForFunction(() =>
        [...document.querySelectorAll('.editor-right-panel input')].find(
          n => n.value === 'Finance'
        )
      );
      await input.asElement().press('End');
      await input.asElement().type('!');
      await input.asElement().press('Tab');
      await page.waitForFunction(
        () => window.canary.schema().body[0].label === 'Finance!'
      );
      await page.evaluate(() => document.activeElement.blur());
      for (const redo of [false, true]) {
        await page.keyboard.down('Control');
        if (redo) await page.keyboard.down('Shift');
        await page.keyboard.press('z');
        if (redo) await page.keyboard.up('Shift');
        await page.keyboard.up('Control');
        await page.waitForFunction(
          label =>
            window.canary.schema().body[0].label === label &&
            document.querySelector('.ae-Main .approval')?.textContent === label,
          {},
          redo ? 'Finance!' : 'Finance'
        );
      }
      const field = await page.evaluate(() => window.canary.schema().body[0]);
      assert.deepEqual(field.extra, {code: 7});
      await page.evaluate(() => window.canary.preview(true));
      await page.waitForSelector('.ae-Editor.preview .approval');
      assert.equal(
        await page.$eval('.ae-Main .approval', node => node.textContent),
        'Finance!'
      );
      await page.evaluate(() => window.canary.preview(false));
      await page.waitForSelector(
        '.ae-Editor:not(.preview) .approval[data-editor-id]'
      );
    }
    await page.evaluate(() => window.canary.unmount());
    await checkStopped(page, count);
  }
  await page.evaluate(() => window.canary.closeDuringInit());
  await checkStopped(page, 3);
  await checkPair(page, initial);
}
