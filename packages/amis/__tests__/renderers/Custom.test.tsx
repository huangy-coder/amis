import React = require('react');
import {act, render} from '@testing-library/react';
import {Custom, CustomProps} from '../../src/renderers/Custom';
import '../../src';
import {render as amisRender} from '../../src';
import {makeEnv} from '../helper';

test('Renderer:custom', () => {
  const {container} = render(
    amisRender(
      {
        type: 'custom',
        name: 'myName',
        className: 'amis-custom-demo',
        html: '<div><h2>hello, world!</h2></div>',
        label: '自定义组件',
        onMount: (dom: HTMLElement, value: any, onChange: any, props: any) => {
          const button = document.createElement('button');
          button.innerText = '点击修改';
          button.onclick = event => {
            event.preventDefault();
          };
          dom.appendChild(button);
        }
      },
      {},
      makeEnv({})
    )
  );

  expect(container).toMatchSnapshot();
});

test('custom receives the same host DOM node on mount and data updates', () => {
  const mounted = jest.fn();
  const updated = jest.fn();
  const props = {
    classnames: () => 'customer',
    onMount: mounted,
    onUpdate: updated
  } as unknown as CustomProps;
  const {container, rerender} = render(
    <Custom {...props} data={{customer: 'A'}} />
  );
  const host = container.firstElementChild;
  expect(mounted.mock.calls[0][0]).toBe(host);
  rerender(<Custom {...props} data={{customer: 'B'}} />);
  expect(updated.mock.calls[0][0] === host).toBe(true);
  expect(updated.mock.calls[0].slice(1, 3)).toEqual([
    {customer: 'B'},
    {customer: 'A'}
  ]);
});

test('custom leaves one imperative control after a StrictMode remount', () => {
  const props = {
    classnames: () => 'custom',
    onMount(dom: HTMLElement) {
      dom.appendChild(document.createElement('button'));
    }
  } as unknown as CustomProps;
  const {container} = render(
    <React.StrictMode>
      <Custom {...props} />
    </React.StrictMode>
  );
  expect(container.querySelectorAll('button')).toHaveLength(1);
});

test('custom restores its template before running SDK hooks a second time', () => {
  const {container} = render(
    <React.StrictMode>
      {amisRender(
        {
          type: 'custom',
          html: '<strong>Invoice</strong>',
          onMount:
            "dom.querySelector('strong').appendChild(document.createElement('button'))"
        },
        {},
        makeEnv({})
      )}
    </React.StrictMode>
  );
  expect(container.querySelectorAll('strong button')).toHaveLength(1);
});

test.each(['', '<strong>Invoice</strong>'])(
  'custom keeps user content on data updates to template %p',
  html => {
    const props = {
      html,
      classnames: () => 'custom',
      onMount(dom: HTMLElement) {
        dom.appendChild(document.createElement('button'));
      }
    } as unknown as CustomProps;
    const {container, rerender} = render(
      <Custom {...props} data={{stage: 'pending'}} />
    );
    const button = container.querySelector('button');
    expect(button).not.toBeNull();
    rerender(<Custom {...props} data={{stage: 'approved'}} />);
    expect(container.querySelector('button')).toBe(button);
    rerender(<Custom {...props} html="<em>Receipt</em>" />);
    expect(container.querySelector('em')).toHaveTextContent('Receipt');
  }
);

test('custom respects its wrapper and drops removed callbacks', () => {
  const updated = jest.fn();
  const disposed = jest.fn();
  const base = {
    classnames: () => 'customer',
    wrapperComponent: 'section'
  } as unknown as CustomProps;
  const {container, rerender, unmount} = render(
    <Custom {...base} onUpdate={updated} onUnmount={disposed} />
  );
  const tag = container.firstElementChild?.tagName;
  rerender(<Custom {...base} data={{status: 'paid'}} />);
  unmount();
  expect([tag, updated.mock.calls.length, disposed.mock.calls.length]).toEqual([
    'SECTION',
    0,
    0
  ]);
});

test('custom child portals update in place and unmount with their owner', () => {
  const target = document.createElement('div');
  target.id = 'external-custom-child';
  document.body.appendChild(target);
  const instance = React.createRef<Custom>();
  const cleanup = jest.fn();
  function Child({label}: {label: string}) {
    React.useEffect(() => cleanup, []);
    return <button>{label}</button>;
  }
  const props = {
    render: (_region: string, label: string) => <Child label={label} />,
    classnames: () => 'custom'
  } as unknown as CustomProps;
  const {unmount} = render(<Custom {...props} ref={instance} />);
  try {
    act(() => {
      instance.current!.renderChild('content', 'one', target.id);
    });
    const button = target.querySelector('button');
    expect(button).toHaveTextContent('one');
    act(() => {
      instance.current!.renderChild('content', 'two', target);
    });
    expect(target.querySelector('button')).toBe(button);
    expect(button).toHaveTextContent('two');
    expect(cleanup).not.toHaveBeenCalled();
    act(() => instance.current!.unmountChildElem());
    expect(target).toBeEmptyDOMElement();
    expect(cleanup).toHaveBeenCalledTimes(1);
    act(() => {
      instance.current!.renderChild('content', 'three', target);
    });
    unmount();
    expect(cleanup).toHaveBeenCalledTimes(2);
    expect(target).toBeEmptyDOMElement();
  } finally {
    target.remove();
  }
});
