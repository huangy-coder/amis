import assert from 'node:assert/strict';

export async function verifyCustomHooks(page) {
  await page.evaluate(async () => {
    const {embed} = amisRequire('amis/embed');
    await amisRequire('amis-core').loadAsyncRenderersByType(['custom']);
    const host = document.createElement('div');
    host.id = 'approval-host';
    document.body.prepend(host);
    const log = [];
    window.approvalLog = log;
    window.approval = embed(
      host,
      {
        type: 'custom',
        html: '<strong></strong>',
        onMount: "dom.querySelector('strong').textContent=props.data.stage",
        onUpdate: "dom.querySelector('strong').textContent=data.stage",
        onUnmount: "window.approvalLog.push('unmounted')"
      },
      {data: {stage: 'pending'}},
      {session: 'approval-host'}
    );
  });
  await page.waitForFunction(
    () =>
      document.querySelector('#approval-host strong')?.textContent === 'pending'
  );
  await page.evaluate(() => {
    const status = () =>
      document.querySelector('#approval-host strong').textContent;
    window.approval.updateProps({data: {stage: 'processing'}}, () => {
      window.approvalLog.push('first:' + status());
      window.approval.updateProps({data: {stage: 'archived'}}, () =>
        window.approvalLog.push('nested:' + status())
      );
    });
    window.approval.updateProps({data: {stage: 'approved'}}, () =>
      window.approvalLog.push('second:' + status())
    );
  });
  await page.waitForFunction(
    () =>
      document.querySelector('#approval-host strong')?.textContent ===
      'archived'
  );
  const log = await page.evaluate(() => {
    window.approval.unmount();
    return window.approvalLog;
  });
  assert.deepEqual(log, [
    'first:approved',
    'second:approved',
    'nested:archived',
    'unmounted'
  ]);
}
