import React from 'react';
import {act, render, waitFor} from '@testing-library/react';
import {FormItemProps, FormItemWrap} from '../../src/renderers/Item';
import {FormItemStore} from '../../src/store/formItem';
import {makeClassnames} from '../../src/theme';

test('defers field overlays until first open and preserves their close callbacks', async () => {
  const model = FormItemStore.create(
    {id: 'overlay', name: 'field', storeType: 'FormItemStore'},
    {}
  );
  const renderRegion = jest.fn((region, schema, props) =>
    region === 'modal' && props.show ? <div>{schema.title}</div> : null
  );
  const props = {
    formItem: model,
    formMode: 'normal',
    classnames: makeClassnames('cxd-'),
    addHook: () => () => {},
    render: renderRegion,
    renderControl: () => <input />
  } as unknown as FormItemProps;
  const {getByText, queryByText} = render(<FormItemWrap {...props} />);
  expect(renderRegion.mock.calls.map(([region]) => region)).not.toContain(
    'modal'
  );
  expect(renderRegion.mock.calls.map(([region]) => region)).not.toContain(
    'popOver-auto-fill-form'
  );
  const callback = jest.fn();
  act(() => {
    model.openDialog({title: 'Pick item'}, {}, callback);
  });
  expect(getByText('Pick item')).toBeInTheDocument();
  const modal = renderRegion.mock.calls.find(([region]) => region === 'modal')!;
  act(() => {
    modal[2].onClose(false);
  });
  expect(queryByText('Pick item')).toBeNull();
  await waitFor(() => expect(callback).toHaveBeenCalledTimes(1));
  act(() => {
    model.openPopOver({body: 'list'}, {});
  });
  expect(renderRegion.mock.calls.map(([region]) => region)).toContain(
    'popOver-auto-fill-form'
  );
  act(() => {
    model.closePopOver();
  });
  expect(model.popOverOpen).toBe(false);
});
