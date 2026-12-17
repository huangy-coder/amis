// Each exported function executes inside the browser against the production SDK.
export function setupPage() {
  const root = document.querySelector('#root');
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const until = async (check, label) => {
    const deadline = performance.now() + 120000;
    while (!check()) {
      if (performance.now() > deadline) {
        throw new Error(label + ' timed out: ' + root.innerText.slice(0, 160));
      }
      await frame();
    }
  };
  window.bench = {root, frame, until};
}

export async function mountTable(renderer) {
  const {embed} = amisRequire('amis/embed');
  const {root, frame, until} = window.bench;
  const rows = Array.from({length: 10000}, (_, i) => ({
    id: i,
    name: 'Item ' + i,
    price: i % 100,
    quantity: i * 2
  }));
  let built = 0;
  const schema = {
    type: renderer,
    ...(renderer === 'crud'
      ? {
          syncLocation: false,
          perPage: rows.length,
          headerToolbar: [],
          footerToolbar: []
        }
      : {}),
    source: '$rows',
    autoFillHeight: {height: 640},
    lazyRenderAfter: 100,
    columns: Object.keys(rows[0]).map(name => ({name, label: name})),
    buildItemProps() {
      built++;
    }
  };
  const start = performance.now();
  embed(root, schema, {data: {rows}});
  await until(() => root.querySelector('tr[data-index="0"]'), 'Table mount');
  const wrapper = root.querySelector('.use-virtual-list');
  if (!wrapper || wrapper.scrollHeight < 100000) {
    throw new Error('Expected a scrollable virtual table');
  }
  const tableMountMs = performance.now() - start;
  await frame();
  await frame();
  window.bench.wrapper = wrapper;
  return {tableMountMs, tableRowBuilds: built};
}

export async function scrollTable() {
  const {frame, wrapper, until} = window.bench;
  const max = wrapper.scrollHeight - wrapper.clientHeight;
  // Start at the lower end so that offset lookup also exercises deep ranges.
  wrapper.scrollTop = Math.round(max * 0.85);
  await until(
    () => Number(wrapper.querySelector('tr[data-index]').dataset.index) > 7500,
    'Table seek'
  );
  await frame();
  const start = Number(wrapper.querySelector('tr[data-index]').dataset.index);
  const frameMs = [];
  let last = await frame();
  for (let step = 0; step < 60; step++) {
    wrapper.scrollTop += 88;
    const now = await frame();
    frameMs.push(now - last);
    last = now;
  }
  await frame();
  await frame();
  const rows = wrapper.querySelectorAll('tr[data-index]');
  const first = Number(rows[0].dataset.index);
  if (
    first <= start + 50 ||
    rows.length > 100 ||
    !rows[0].textContent.includes('Item ' + first)
  ) {
    throw new Error(
      'Virtual table did not advance correctly: ' + [start, first, rows.length]
    );
  }
  return {frameMs};
}

// WeakRef must not be dereferenced until a later task, after forced GC.
export async function unmountTable(quickEdit) {
  const {embed} = amisRequire('amis/embed');
  const {root, frame, until} = window.bench;
  const items = Array.from({length: 2500}, (_, id) => ({
    id,
    name: 'Item ' + id,
    price: id * 2
  }));
  const app = embed(
    root,
    {
      type: 'table',
      source: '$items',
      autoFillHeight: {height: 440},
      lazyRenderAfter: 100,
      columns: [
        {name: 'name', label: 'Name', quickEdit},
        {name: 'price', label: 'Price'}
      ],
      buildItemProps(row, index) {
        if (index === 0 && !window.bench.firstRow) {
          window.bench.firstRow = new WeakRef(row);
        }
      }
    },
    {data: {items}}
  );
  await until(
    () => root.querySelector('tr[data-index="0"]'),
    'Table before unmount'
  );
  await frame();
  await frame();
  if (
    !window.bench.firstRow ||
    !!root.querySelector('.cxd-Field--quickEditable') !== quickEdit
  ) {
    throw new Error('Unexpected table editing mode');
  }
  app.unmount();
  amisRequire('amis-core').clearStoresCache();
  await frame();
  await frame();
  if (root.querySelector('tr[data-index]'))
    throw new Error('Table did not unmount');
}

export async function measureForm() {
  const {root, frame, until} = window.bench;
  const {embed} = amisRequire('amis/embed');
  const core = amisRequire('amis-core');
  const input = core.resolveRenderer('input-text', {type: 'input-text'});
  let calls = 0;
  const original = input.getComponent;
  input.getComponent = function () {
    calls++;
    return original.apply(this, arguments);
  };
  const fields = Array.from({length: 200}, (_, i) => ({
    type: 'input-text',
    name: i === 0 ? 'driver' : 'field' + i,
    label: 'Field ' + i,
    disabledOn: i === 0 ? undefined : '${driver === "yes"}'
  }));
  const schema = {type: 'form', lazyChange: false, actions: [], body: fields};
  const start = performance.now();
  const app = embed(root, schema);
  const inputs = () => root.querySelectorAll('input[type="text"]');
  await until(() => inputs().length === fields.length, '200 fields');
  const formMountMs = performance.now() - start;
  await frame();
  await frame();
  const driver = inputs()[0];
  const target = inputs()[fields.length - 1];
  const set = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value'
  ).set;
  const inputMs = [];
  for (let i = 0; i < 22; i++) {
    const disable = i % 2 === 0;
    const time = performance.now();
    set.call(driver, disable ? 'yes' : 'no');
    driver.dispatchEvent(new Event('input', {bubbles: true}));
    await until(() => target.disabled === disable, 'Form change');
    if (i >= 2) inputMs.push(performance.now() - time);
    if ([...inputs()].slice(1).some(field => field.disabled !== disable)) {
      throw new Error('Partial form update');
    }
    await frame();
  }
  if (!driver.isConnected || !target.isConnected || inputs().length !== 200) {
    throw new Error('Form lost a field');
  }
  app.unmount();
  return {formMountMs, inputLoads: calls, inputMs};
}

export function measureExpressions() {
  const {getExprProperties} = amisRequire('amis-core');
  const fields = Array.from({length: 200}, (_, i) => ({
    type: 'input-text',
    name: 'field' + i,
    label: 'Field ' + i,
    required: false,
    clearable: true,
    mode: 'normal',
    size: 'md',
    trimContents: true,
    placeholder: 'Field ' + i,
    value: '',
    disabledOn: '${count > 2}',
    visibleOn: '${count > 0}'
  }));
  const samples = [];
  for (let round = 0; round < 9; round++) {
    let checksum = 0;
    const start = performance.now();
    for (let count = 0; count < 50; count++) {
      const data = {count};
      for (const field of fields) {
        const props = getExprProperties(field, data);
        checksum += Number(props.disabled) + Number(props.visible);
      }
    }
    if (checksum !== (47 + 49) * fields.length)
      throw new Error('Expression mismatch');
    if (round >= 2) samples.push(performance.now() - start);
  }
  return {expressionsMs: samples};
}

// Use a separate page so the WeakRefs do not affect the heap time series.
export function trackDialogReferences() {
  const nodes = [];
  const stores = [];
  const seen = new WeakSet();
  window.bench.captureDialog = dialog => {
    nodes.push(new WeakRef(dialog));
    for (const store of Object.values(window.amisStore.stores)) {
      if (store.storeType === 'ModalStore' && !seen.has(store)) {
        seen.add(store);
        stores.push(new WeakRef(store));
      }
    }
  };
  window.bench.dialogReferences = () => {
    const live = refs => refs.filter(ref => ref.deref()).length;
    if (!nodes.length || !stores.length)
      throw new Error('Missing dialog references');
    return {
      nodesTracked: nodes.length,
      nodesRetained: live(nodes),
      storesTracked: stores.length,
      storesRetained: live(stores)
    };
  };
}

export async function measurePage(memory = false, dialogOpens = 50) {
  const {embed} = amisRequire('amis/embed');
  const {root, frame, until} = window.bench;
  const schema = {
    type: 'page',
    title: 'Orders',
    body: [
      {
        type: 'form',
        actions: [],
        body: Array.from({length: 40}, (_, i) => ({
          type: 'input-text',
          name: 'field' + i,
          label: 'Field ' + i
        }))
      },
      {
        type: 'button',
        label: 'Details',
        className: 'open-details',
        actionType: 'dialog',
        dialog: {title: 'Order details', body: 'Details loaded'}
      },
      {
        type: 'table',
        source: '$items',
        columns: ['id', 'name', 'price'].map(name => ({name, label: name}))
      }
    ]
  };
  const items = Array.from({length: 30}, (_, id) => ({
    id,
    name: 'Order ' + id,
    price: id * 2
  }));
  const start = performance.now();
  const app = embed(root, schema, {data: {items}});
  await until(
    () =>
      root.querySelectorAll('input[type="text"]').length === 40 &&
      root
        .querySelector('tr[data-index="29"]')
        ?.textContent.includes('Order 29'),
    'Composite page'
  );
  const navigationMs = performance.now();
  const pageMountMs = navigationMs - start;
  // Startup measures this same DOM condition from the start of navigation.
  if (dialogOpens === 0) return {navigationMs, pageMountMs};
  await frame();
  const dialog = () => document.querySelector('[role="dialog"]');
  const dialogOpenMs = [];
  for (let i = 0; i < (memory ? dialogOpens : 6); i++) {
    const start = performance.now();
    root.querySelector('.open-details').click();
    await until(
      () => dialog()?.textContent.includes('Details loaded'),
      'Dialog open'
    );
    if (i) dialogOpenMs.push(performance.now() - start);
    window.bench.captureDialog?.(dialog());
    dialog().querySelector('.cxd-Modal-close').click();
    await until(() => !dialog(), 'Dialog close');
    if (memory && (i + 1) % 10 === 0) {
      await frame();
      await frame();
      await window.sampleHeap(i + 1);
    }
  }
  app.unmount();
  return {pageMountMs, dialogOpenMs};
}
