import React from 'react';
import {act, render} from '@testing-library/react';
import {RendererStore, ServiceStore, IIRendererStore} from '../src/store';
import {RootStoreContext} from '../src/WithRootStore';
import {HocStoreFactory} from '../src/WithStore';
import type {RendererProps} from '../src/factory';

test('updates expression props when data or the active schema changes', () => {
  const root = RendererStore.create({}, {});
  const Wrapped = HocStoreFactory({storeType: ServiceStore.name})(
    (props: RendererProps) => (
      <button disabled={props.disabled}>{props.label}</button>
    )
  );
  const data = {active: false, name: 'before'};
  let store: IIRendererStore;
  const view = (rules: object) => (
    <RootStoreContext.Provider value={root}>
      <Wrapped
        $path="test"
        data={data}
        label="fallback"
        storeRef={(ref: any) => (store = ref)}
        {...rules}
      />
    </RootStoreContext.Provider>
  );
  const rules = {
    hiddenOn: '${!active}',
    disabledOn: '${active}',
    labelExpr: '${name}'
  };
  const {queryByRole, getByText, rerender} = render(view(rules));
  expect(queryByRole('button')).toBeNull();
  act(() => {
    store.updateData({active: true, name: 'after'});
  });
  expect(getByText('after')).toBeDisabled();
  rerender(view({...rules, disabledOn: '${!active}'}));
  expect(getByText('after')).not.toBeDisabled();
  rerender(view({}));
  expect(getByText('fallback')).not.toBeDisabled();
  rerender(view({...rules, detectField: 'parent'}));
  expect(getByText('fallback')).not.toBeDisabled();
  rerender(view(rules));
  expect(getByText('after')).toBeDisabled();
  act(() => {
    store.updateData({active: false});
  });
  expect(queryByRole('button')).toBeNull();
});
