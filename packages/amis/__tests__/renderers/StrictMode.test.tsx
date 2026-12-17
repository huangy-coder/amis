import React from 'react';
import {act, fireEvent, render, waitFor} from '@testing-library/react';
import {clearStoresCache, render as renderAmis} from '../../src';
import {Evaluator, resolveVariableAndFilter} from 'amis-core';
import type {
  IScopedContext,
  IRendererStore,
  IComboStore,
  IFormItemStore
} from 'amis-core';

const session = 'strict-mode';

const stores = () =>
  Object.values(((window as any).amisStore as IRendererStore).stores);

afterEach(() => {
  clearStoresCache(session);
});

test.each([false, true])(
  'submitOnInit submits exactly once (initApi=%s)',
  async remote => {
    const onInit = jest.fn();
    const onSubmit = jest.fn((_data: {department: string}) => false);
    const fetcher = jest.fn(async () => ({
      status: 200,
      data: {status: 0, msg: '', data: {department: 'Finance'}}
    }));
    const {unmount} = render(
      <React.StrictMode>
        {renderAmis(
          {
            type: 'form',
            initApi: remote ? '/mock/init' : undefined,
            submitOnInit: true,
            body: [{type: 'input-text', name: 'department', value: 'Sales'}]
          },
          {onInit, onSubmit},
          {session, fetcher}
        )}
      </React.StrictMode>
    );
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls.map(([values]) => values.department)).toEqual([
      remote ? 'Finance' : 'Sales'
    ]);
    expect(fetcher).toHaveBeenCalledTimes(remote ? 1 : 0);
    expect(onInit).toHaveBeenCalledTimes(1);
    unmount();
    await act(async () => {});
    expect(stores()).toHaveLength(0);
  }
);

test('StrictMode registers each Combo row once and releases it on removal', async () => {
  const {container, unmount} = render(
    <React.StrictMode>
      {renderAmis(
        {
          type: 'form',
          body: [
            {
              type: 'combo',
              name: 'lines',
              multiple: true,
              value: [{sku: 'a'}, {sku: 'b'}],
              items: [
                {
                  type: 'select',
                  name: 'sku',
                  options: ['a', 'b', 'c'],
                  unique: true
                }
              ]
            }
          ]
        },
        {},
        {session}
      )}
    </React.StrictMode>
  );
  const combo = () =>
    stores().find(s => s.storeType === 'ComboStore') as IComboStore;
  await waitFor(() =>
    expect(container.querySelectorAll('.cxd-Combo-delBtn')).toHaveLength(2)
  );
  const field = stores().find(
    s => s.storeType === 'FormItemStore' && 'name' in s && s.name === 'lines'
  ) as IFormItemStore;
  expect(field.getSubStore() === combo()).toBe(true);
  expect(combo().formsRef.slice()).toEqual(combo().childrenIds.slice());
  expect(combo().forms.map(form => form.data.sku)).toEqual(['a', 'b']);
  fireEvent.click(container.querySelector('.cxd-Combo-delBtn')!);
  await waitFor(() => expect(combo().formsRef).toHaveLength(1));
  expect(combo().forms[0].data.sku).toBe('b');
  expect(combo().uniques.get('sku')!.items).toHaveLength(1);
  unmount();
  await act(async () => {});
  expect(stores()).toHaveLength(0);
});

test.each(['dialog', 'drawer'])(
  'StrictMode can correct a failed %s submission',
  async kind => {
    const {unmount, getByText, findByText, findByRole, queryByText} = render(
      <React.StrictMode>
        {renderAmis(
          {
            type: 'page',
            body: {
              type: 'button',
              label: 'Open',
              actionType: kind,
              [kind]: {
                title: 'Approval',
                body: {
                  type: 'form',
                  body: [{type: 'input-text', name: 'code', required: true}]
                },
                actions: [
                  {type: 'button', actionType: 'confirm', label: 'Save'}
                ]
              }
            }
          },
          {},
          {session, notify: () => {}}
        )}
      </React.StrictMode>
    );
    fireEvent.click(getByText('Open'));
    const code = await findByRole('textbox');
    fireEvent.click(await findByText('Save'));
    await findByText('这是必填项');
    await waitFor(() =>
      expect(getByText('Save').closest('button')).toBeEnabled()
    );
    fireEvent.change(code, {target: {value: 'OK'}});
    fireEvent.click(getByText('Save'));
    await waitFor(() => expect(queryByText('Approval')).toBeNull());
    unmount();
    await act(async () => {});
    expect(stores()).toHaveLength(0);
  }
);

test('Renderer formulas resolve live scopes without registering a closure per mount', async () => {
  const functions = Evaluator.defaultFunctions;
  const scopes: Record<string, IScopedContext | null> = {};
  const form = (name: string) =>
    render(
      <React.StrictMode>
        {renderAmis(
          {
            type: 'form',
            id: 'shared-id',
            name,
            data: {field: name},
            body: [{type: 'input-text', name: 'field'}]
          },
          {scopeRef: (scope: IScopedContext | null) => (scopes[name] = scope)},
          {session}
        )}
      </React.StrictMode>
    );
  const get = (expression: string, data = {}) =>
    resolveVariableAndFilter('${' + expression + '}', data, '| raw');
  const read = 'GETRENDERERDATA("shared-id", "field")';
  const prop = 'GETRENDERERPROP("shared-id", "name")';
  const first = form('first');
  await waitFor(() => expect(get(read)).toBe('first'));
  const second = form('second');
  await waitFor(() => expect(get(prop)).toBe('second'));

  const event = {context: {scoped: scopes.first}};
  expect(get(read, {event})).toBe('first');
  expect(get(prop, {event})).toBe('first');
  expect(
    get('GETRENDERERDATA("shared-id", "field", scope)', {
      event,
      scope: scopes.second
    })
  ).toBe('second');
  second.unmount();
  expect(get(read)).toBe('first');
  first.unmount();
  await act(async () => {});
  expect(get(prop)).toBeUndefined();
  expect(Evaluator.defaultFunctions.fnGETRENDERERDATA).toBe(
    functions.fnGETRENDERERDATA
  );
  expect(Evaluator.defaultFunctions.fnGETRENDERERPROP).toBe(
    functions.fnGETRENDERERPROP
  );
});

test('StrictMode can remount a page and form without orphaned stores', async () => {
  let scope: IScopedContext | null = null;
  const scopeRef = (ref: IScopedContext | null) => {
    scope = ref;
  };
  const getScope = () => scope;
  const view = (title: string) => (
    <React.StrictMode>
      {renderAmis(
        {
          type: 'page',
          title,
          name: 'page1',
          body: {
            type: 'form',
            name: 'form1',
            body: [
              {type: 'input-text', name: 'code'},
              {type: 'input-text', name: 'linked', disabledOn: '!this.code'}
            ]
          }
        },
        {scopeRef},
        {session}
      )}
    </React.StrictMode>
  );

  const {container, rerender, unmount, getByText} = render(view('One'));
  const fields = () => container.querySelectorAll('input[type=text]');
  await waitFor(() => expect(fields()).toHaveLength(2));
  expect(scope).toBeTruthy();
  const getForm = () => scope?.getComponentByName('page1.form1');
  expect(getForm()).toBeTruthy();
  expect(
    getScope()
      ?.getComponents()
      .map(c => c.props.$path)
      .filter(p => p === 'page')
  ).toHaveLength(1);
  const form = getForm();
  const rootScope = getScope()!;
  expect(
    stores().filter(store => store.storeType === 'RootStore')
  ).toHaveLength(1);
  expect(
    stores().filter(store => store.storeType === 'FormStore')
  ).toHaveLength(1);
  expect(
    stores().filter(store => store.storeType === 'FormItemStore')
  ).toHaveLength(2);
  const ids = stores().map(store => store.id);
  expect(fields()[1]).toBeDisabled();
  fireEvent.change(fields()[0], {target: {value: 'done'}});
  await waitFor(() => expect(fields()[1]).toBeEnabled());
  rerender(view('Two'));
  await waitFor(() => expect(getByText('Two')).toBeInTheDocument());
  expect(getForm() === form).toBe(true);
  expect(fields()[0]).toHaveValue('done');
  expect(stores().map(store => store.id)).toEqual(ids);

  unmount();
  await act(async () => {});
  expect(scope).toBeNull();
  expect(rootScope.getComponents().length).toBe(0);
  expect(rootScope.children?.length ?? 0).toBe(0);
  expect(stores().map(store => store.storeType)).toEqual([]);
});

test('StrictMode registers the current CRUD and can reopen its page dialog', async () => {
  let scope: IScopedContext | null = null;
  const scopeRef = (ref: IScopedContext | null) => {
    scope = ref;
  };
  const rows = Array.from({length: 30}, (_, id) => ({id, name: 'Row ' + id}));
  const {getByText, findByText, queryByText, unmount} = render(
    <React.StrictMode>
      {renderAmis(
        {
          type: 'page',
          name: 'list',
          body: [
            {
              type: 'button',
              name: 'open',
              label: 'Open',
              actionType: 'dialog',
              dialog: {title: 'Modal', body: 'Details'}
            },
            {
              type: 'crud',
              name: 'rows',
              source: '$entries',
              syncLocation: false,
              perPage: 2,
              columns: [{name: 'name', label: 'Name'}]
            }
          ]
        },
        {scopeRef, data: {entries: rows}},
        {session}
      )}
    </React.StrictMode>
  );
  const resolve = (name: string) => scope?.getComponentByName('list.' + name);
  expect(await findByText('Row 1')).toBeInTheDocument();
  expect(queryByText('Row 2')).toBeNull();
  expect(resolve('rows')).toBeTruthy();
  expect(resolve('open')).toBeTruthy();
  const types = () =>
    stores()
      .map(store => store.storeType)
      .sort();
  const initial = types();
  expect(initial.filter(type => type === 'CRUDStore')).toHaveLength(1);
  expect(initial.filter(type => type === 'TableStore')).toHaveLength(1);

  for (let i = 0; i < 2; i++) {
    fireEvent.click(getByText('Open'));
    expect(await findByText('Details')).toBeInTheDocument();
    fireEvent.click(document.querySelector('.cxd-Modal-close')!);
    await waitFor(() => expect(queryByText('Details')).toBeNull());
    await waitFor(() => expect(types()).toEqual(initial));
  }
  unmount();
  await act(async () => {});
  expect(scope).toBeNull();
  expect(types()).toEqual([]);
});
