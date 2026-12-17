import React from 'react';
import {act, fireEvent, render, waitFor} from '@testing-library/react';
import type {IRow, ITableStore} from 'amis-core';
import {render as amisRender} from '../../../src';
import {RowHeights} from '../../../src/renderers/Table/RowHeights';
import {makeEnv} from '../../helper';

test('locates equal and measured rows, including exact boundaries and remeasurement', () => {
  const index = new RowHeights(127, 44);
  const rows = Array(127).fill(44);
  const check = () => {
    let top = 0;
    expect(index.indexAt(-10)).toBe(0);
    rows.forEach((height, i) => {
      expect(index.offset(i)).toBe(top);
      expect(index.indexAt(top)).toBe(i);
      expect(index.indexAt(top + height - 0.5)).toBe(i);
      top += height;
    });
    expect(index.offset(rows.length)).toBe(top);
    expect(index.indexAt(top)).toBe(rows.length);
    expect(index.indexAt(top + 1)).toBe(rows.length);
  };
  check();
  for (let i = 0; i < rows.length; i += 3) {
    rows[i] = 20 + i;
    index.measure(i, rows[i]);
  }
  check();
  expect(index.measure(0, rows[0])).toBe(false);
  expect(index.measure(0, 0)).toBe(false);
  rows[0] = 86;
  index.measure(0, rows[0]);
  check();
  expect(new RowHeights(0, 44).indexAt(500)).toBe(0);
});

function renderTable(config: object = {}) {
  return render(
    amisRender(
      {
        type: 'table',
        data: {
          items: Array.from({length: 250}, (_, id) => ({
            id,
            group: Math.floor(id / 8),
            name: 'Row ' + id
          }))
        },
        autoFillHeight: {height: 640},
        lazyRenderAfter: 10,
        columns: [
          {name: 'group', label: 'Group'},
          {name: 'name', label: 'Name'}
        ],
        ...config
      },
      {},
      makeEnv()
    )
  );
}

test('creates only window rows with absolute indexes and correct spacer sizes', async () => {
  const buildItemProps = jest.fn();
  const {container, getByText, queryByText} = renderTable({buildItemProps});
  const wrapper = container.querySelector('.use-virtual-list')!;
  const visible = () => Array.from(wrapper.querySelectorAll('tr[data-index]'));
  const firstIndex = () => Number(visible()[0].getAttribute('data-index'));
  expect(getByText('Row 0')).toBeInTheDocument();
  expect(queryByText('Row 100')).toBeNull();
  expect(buildItemProps.mock.calls.length).toBeLessThan(125);
  buildItemProps.mockClear();
  fireEvent.scroll(wrapper, {target: {scrollTop: 110 * 44}});
  await waitFor(() => expect(firstIndex()).toBe(100));
  expect(getByText('Row 110')).toBeInTheDocument();
  expect(queryByText('Row 0')).toBeNull();
  expect(buildItemProps.mock.calls[0][1]).toBe(100);
  const spacer = wrapper.querySelector<HTMLElement>('tbody.leading')!.style;
  expect(spacer.getPropertyValue('--Table-scroll-offset')).toBe('4400px');
  expect(spacer.getPropertyValue('--Table-frame-height')).toBe(
    visible().length * 44 + 'px'
  );
  expect(spacer.getPropertyValue('--Table-scroll-height')).toBe('11000px');
  fireEvent.scroll(wrapper, {target: {scrollTop: 11000}});
  await waitFor(() => expect(getByText('Row 249')).toBeInTheDocument());
});

test('shows offscreen edits, follows reordered heights and handles a shorter result', async () => {
  let first!: IRow;
  const {container, getByText, queryByText} = renderTable({
    buildItemProps: (item: IRow, index: number) => {
      if (index === 0) first = item;
    }
  });
  const store = first.table as ITableStore;
  const wrapper = container.querySelector('.use-virtual-list')!;
  const leading = () =>
    container.querySelector<HTMLElement>('tbody.leading')!.style;
  const total = () => leading().getPropertyValue('--Table-scroll-height');
  const offset = () => leading().getPropertyValue('--Table-scroll-offset');
  act(() => {
    store.rows[200].change({name: 'Edited'});
    store.rows[200].setHeight(88);
  });
  expect(queryByText('Edited')).toBeNull();
  fireEvent.scroll(wrapper, {target: {scrollTop: 200 * 44}});
  await waitFor(() => expect(getByText('Edited')).toBeInTheDocument());
  expect(getByText('Edited').closest('tr')).toHaveAttribute(
    'data-index',
    '200'
  );
  act(() => {
    store.exchange(200, 100);
  });
  await waitFor(() => expect(queryByText('Edited')).toBeNull());
  expect(getByText('Row 199').closest('tr')).toHaveAttribute(
    'data-index',
    '200'
  );
  expect(total()).toBe('11044px');
  expect(offset()).toBe(189 * 44 + 44 + 'px');
  act(() => {
    store.initRows(
      Array.from({length: 40}, (_, id) => ({id, name: 'New ' + id}))
    );
  });
  await waitFor(() => expect(getByText('New 39')).toBeInTheDocument());
  expect(total()).toBe('1760px');
  expect(queryByText('Row 199')).toBeNull();
});

test('keeps entire merged cells at both boundaries of the virtual window', async () => {
  const {container} = renderTable({combineNum: 1});
  const wrapper = container.querySelector('.use-virtual-list')!;
  fireEvent.scroll(wrapper, {target: {scrollTop: 110 * 44}});
  await waitFor(() => {
    const rows = wrapper.querySelectorAll('tr[data-index]');
    expect(rows[0]).toHaveAttribute('data-index', '96');
    expect(rows[0].querySelector('td')).toHaveAttribute('rowspan', '8');
    expect(rows.length % 8).toBe(0);
  });
});

test('uses the body position when content precedes a table without a fixed header', async () => {
  const {container, getByText} = renderTable({
    autoFillHeight: false,
    affixHeader: false
  });
  const leading = container.querySelector<HTMLElement>('tbody.leading div')!;
  const rect = jest.spyOn(leading, 'getBoundingClientRect');
  rect.mockReturnValue({top: -110 * 44} as DOMRect);
  fireEvent.scroll(document);
  await waitFor(() => expect(getByText('Row 110')).toBeInTheDocument());
  rect.mockReturnValue({top: 300} as DOMRect);
  fireEvent.scroll(document);
  await waitFor(() => expect(getByText('Row 0')).toBeInTheDocument());
});

test('can merge and unmerge a cell when the same row is reused', () => {
  let second: IRow;
  const {container} = renderTable({
    buildItemProps: (item: IRow, index: number) => {
      if (index === 1) second = item;
    }
  });
  const cells = () => container.querySelectorAll('tr[data-index="1"] > td');
  const initial = cells().length;
  expect(initial).toBeGreaterThanOrEqual(2);
  act(() => {
    second.replaceWith({rowSpans: {group: 0}});
  });
  expect(cells()).toHaveLength(initial - 1);
  act(() => {
    second.replaceWith({rowSpans: {group: 1}});
  });
  expect(cells()).toHaveLength(initial);
});

test('keeps the last row in view when late measurements increase its height', async () => {
  const OriginalObserver = global.ResizeObserver;
  const observers = new Map<Element, MockObserver>();
  class MockObserver {
    constructor(readonly callback: ResizeObserverCallback) {}
    observe(row: Element) {
      observers.set(row, this);
    }
    unobserve(row: Element) {
      observers.delete(row);
    }
    disconnect() {
      observers.forEach((observer, row) => {
        if (observer === this) this.unobserve(row);
      });
    }
  }
  global.ResizeObserver = MockObserver;
  try {
    const {container, findByText, unmount} = renderTable();
    const wrapper = container.querySelector<HTMLElement>('.use-virtual-list')!;
    const spacer = container.querySelector<HTMLElement>('tbody.leading')!;
    const total = () =>
      parseInt(spacer.style.getPropertyValue('--Table-scroll-height'), 10);
    Object.defineProperties(wrapper, {
      scrollHeight: {get: total},
      clientHeight: {value: 440}
    });
    fireEvent.scroll(wrapper, {target: {scrollTop: total() - 440}});
    const last = (await findByText('Row 249')).closest('tr')!;
    Object.defineProperty(last, 'offsetHeight', {value: 132});
    act(() => {
      const observer = observers.get(last)!;
      observer.callback(
        [
          {
            target: last,
            contentRect: last.getBoundingClientRect(),
            borderBoxSize: [],
            contentBoxSize: [],
            devicePixelContentBoxSize: []
          }
        ],
        observer
      );
    });
    expect(total()).toBe(250 * 44 + 88);
    expect(wrapper.scrollTop + 440).toBeGreaterThanOrEqual(total());
    unmount();
    expect(observers.has(last)).toBe(false);
  } finally {
    global.ResizeObserver = OriginalObserver;
  }
});

test('window row styles and cells observe edits and current selection', async () => {
  let first: IRow;
  const {getByText} = renderTable({
    buildItemProps: (item: IRow, index: number) => {
      if (index === 0) first = item;
    },
    rowClassNameExpr: '${name === "changed" ? "edited" : ""}',
    columns: [
      {type: 'tpl', name: 'name', tpl: '${name} / ${selectedItems.length}'}
    ]
  });
  expect(getByText('Row 0 / 0')).toBeInTheDocument();
  act(() => {
    first.change({name: 'changed'});
  });
  await waitFor(() =>
    expect(getByText('changed / 0').closest('tr')).toHaveClass('edited')
  );
  act(() => {
    first.toggle(true);
  });
  await waitFor(() => expect(getByText('Row 1 / 1')).toBeInTheDocument());
});

test('counts expanded tree children and summary rows in the virtual height', async () => {
  const items = Array.from({length: 50}, (_, index) => ({
    name: 'Parent ' + index,
    children: index === 0 ? [{name: 'Child A'}, {name: 'Child B'}] : []
  }));
  let parent: IRow;
  const {container, getByText, queryByText} = renderTable({
    data: {items},
    columns: [{name: 'name', label: 'Name'}],
    prefixRow: [{type: 'tpl', tpl: 'Summary'}],
    buildItemProps: (item: IRow) => {
      if (item.data.name === 'Parent 0') parent = item;
    }
  });
  const height = () =>
    container
      .querySelector<HTMLElement>('tbody.leading')!
      .style.getPropertyValue('--Table-scroll-height');
  expect(getByText('Summary')).toBeInTheDocument();
  expect(height()).toBe(51 * 44 + 'px');
  act(() => {
    parent.setExpanded(true);
  });
  await waitFor(() => expect(getByText('Child B')).toBeInTheDocument());
  expect(height()).toBe(53 * 44 + 'px');
  act(() => {
    parent.setExpanded(false);
  });
  expect(queryByText('Child B')).toBeNull();
  expect(height()).toBe(51 * 44 + 'px');
});
