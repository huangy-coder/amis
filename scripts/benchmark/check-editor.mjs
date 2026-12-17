import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {launchBrowser} from './common.mjs';

// Use a fresh registry. Importing the full editor first would hide eager imports.
const server = await createServer({
  server: {host: '127.0.0.1', port: 0, hmr: false, open: false},
  logLevel: 'error',
  plugins: [
    {
      name: 'blank-editor-page',
      configureServer(server) {
        server.middlewares.use('/check-plugins', (request, response) => {
          response.setHeader('Content-Type', 'text/html');
          response.end('<!doctype html><meta charset="utf-8">');
        });
      }
    }
  ]
});

// Test the inspector's actual AMIS form renderer. Hidden menus must not create
// option labels, and typed values must still update the suggestion list.
async function verifyThemeSelect(page) {
  await page.evaluate(async () => {
    const {embed} = await import('/examples/embed.tsx');
    const root = document.createElement('div');
    document.body.appendChild(root);
    window.renderedOptions = 0;
    window.themeForm = embed(root, {
      type: 'form',
      actions: [],
      body: [
        {
          type: 'amis-theme-select',
          name: 'spacing',
          options: [
            {value: '12px', label: 'Small'},
            {value: '16px', label: 'Large'}
          ],
          menuLabelRender(item) {
            window.renderedOptions++;
            return item.label;
          }
        }
      ]
    });
  });
  const input = '.ThemeSelectContent-input';
  const options = '.ThemeSelectContent-input-select';
  await page.waitForSelector(input);
  assert.equal(await page.evaluate(() => window.renderedOptions), 0);
  await page.click(input);
  await page.waitForSelector(options);
  assert.match(await page.$eval(options, el => el.textContent), /Small.*Large/);
  await page.type(input, '8');
  await page.waitForFunction(
    selector => document.querySelector(selector)?.textContent.includes('8px'),
    {},
    options
  );
  await page.click(options + ' > div');
  await page.waitForSelector(options, {hidden: true});
  await page.evaluate(() => themeForm.unmount());
}

// Editing a label must keep the data belonging to panes that have never mounted.
async function verifyInspector(page, origin) {
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin === origin || ['blob:', 'data:'].includes(url.protocol)) {
      return request.continue();
    }
    return request.respond({status: 204});
  });
  await page.evaluateOnNewDocument(() => {
    window.resizeErrors = [];
    window.addEventListener('error', event => {
      if (event.message?.includes('ResizeObserver'))
        window.resizeErrors.push(event.message);
    });
    localStorage.setItem(
      'editting_schema',
      JSON.stringify({
        type: 'page',
        title: 'Bench',
        body: [
          {
            type: 'form',
            body: [
              {
                type: 'input-text',
                name: 'title',
                label: 'Before',
                className: 'keep-my-style',
                onEvent: {
                  change: {
                    actions: [{actionType: 'toast', args: {msg: 'SAVED'}}]
                  }
                }
              }
            ]
          }
        ]
      })
    );
  });
  await page.goto(origin + '/packages/amis-editor/', {
    waitUntil: 'networkidle0'
  });
  const panel = '.editor-right-panel .editor-prop-config-tabs';
  const panes = panel + ' .editor-prop-config-tabs-cont > div';
  const count = async () => page.$$eval(panes, nodes => nodes.length);
  const checkPanes = async () => {
    await page.waitForSelector(panes);
    assert.equal(await count(), 1);
    for (const [index, total] of [
      [2, 2],
      [3, 3],
      [1, 3]
    ]) {
      await page.click(
        panel + ' .editor-prop-config-tabs-links li:nth-child(' + index + ') a'
      );
      await page.waitForFunction(
        (panes, index) => {
          const el = document.querySelectorAll(panes)[index - 1];
          return (
            el?.classList.contains('is-active') && el.textContent.length > 0
          );
        },
        {},
        panes,
        index
      );
      assert.equal(await count(), total);
    }
  };
  await checkPanes();
  await page.$eval('.ae-Main .cxd-Panel--form', el => el.click());
  await page.waitForFunction(
    sel => document.querySelectorAll(sel).length === 1,
    {},
    panes
  );
  await checkPanes();
  await page.click('.ae-Main input[type=text]');
  const label = await page.waitForFunction(
    sel =>
      Array.from(document.querySelectorAll(sel + ' input')).find(
        e => e.value === 'Before'
      ),
    {},
    panel
  );
  assert.equal(await count(), 1);
  await label.asElement().press('End');
  await label.asElement().type('!');
  await label.asElement().press('Tab');
  await page.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem('editting_schema')).body[0].body[0]
        .label === 'Before!'
  );
  await checkPanes();
  const field = await page.evaluate(
    () => JSON.parse(localStorage.getItem('editting_schema')).body[0].body[0]
  );
  assert.equal(field.className, 'keep-my-style');
  assert.equal(field.onEvent.change.actions[0].args.msg, 'SAVED');
  assert.equal(field.label, 'Before!');
  assert.deepEqual(await page.evaluate(() => window.resizeErrors), []);
}

let browser;
try {
  await server.listen();
  browser = await launchBrowser();
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  const page = await browser.newPage();
  const requests = [];
  const errors = [];
  let stale = false;
  page.on('response', response => {
    if (response.status() === 504 && response.url().includes('/.vite/'))
      stale = true;
  });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (
      message.type() === 'error' &&
      /downshift: .*ref prop|ref. is not a prop|Cannot update .*render|Cannot update during an existing state transition/.test(
        message.text()
      )
    ) {
      errors.push(message.text());
    }
  });
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.includes('/amis-editor/src/plugin/'))
      requests.push(url.pathname);
  });
  for (let attempt = 0; attempt < 4; attempt++) {
    stale = false;
    errors.length = requests.length = 0;
    await page.goto(origin + '/check-plugins');
    try {
      const names = await page.evaluate(async () => {
        const editor = await import('/packages/amis-editor/src/minimal.ts');
        window.plugins = editor;
        return editor.getEditorPlugins().map(plugin => plugin.name);
      });
      assert.ok(
        names.includes('PagePlugin') && names.includes('TextControlPlugin')
      );
      for (const name of ['Chart', 'PdfViewer', 'OfficeViewer', 'Video']) {
        assert.ok(!names.includes(name + 'Plugin'));
        assert.ok(!requests.some(url => url.endsWith('/' + name + '.tsx')));
      }
      const loaded = await page.evaluate(async () => {
        await Promise.all([
          plugins.loadEditorPlugins(['chart', 'chart']),
          plugins.loadEditorPlugins(['chart'])
        ]);
        return plugins.getEditorPlugins().map(plugin => plugin.name);
      });
      assert.equal(loaded.filter(name => name === 'ChartPlugin').length, 1);
      assert.equal(
        requests.filter(url => url.endsWith('/Chart.tsx')).length,
        1
      );
      assert.ok(!loaded.includes('VideoPlugin'));
      const all = await page.evaluate(async () => {
        await plugins.loadEditorPlugins(['all']);
        return plugins.getEditorPlugins().map(plugin => plugin.name);
      });
      assert.ok(
        all.includes('VideoPlugin') &&
          all.includes('PdfViewerPlugin') &&
          all.includes('OfficeViewerPlugin')
      );
      assert.equal(all.filter(name => name === 'ChartPlugin').length, 1);
      await verifyThemeSelect(page);
      assert.deepEqual(errors, []);
      console.log('Plugin counts', names.length, loaded.length, all.length);
      break;
    } catch (error) {
      if (stale && attempt < 3) continue;
      throw error;
    }
  }
  await verifyInspector(page, origin);
  assert.deepEqual(errors, []);
  console.log('Inspector panels verified');
} finally {
  await browser?.close();
  await server.close();
}
