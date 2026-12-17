import React from 'react';
import {render} from '@testing-library/react';
import {DomRef, findDomCompat} from '../../src/utils/findDomCompat';

test('tracks the first rendered element without taking over a child ref', () => {
  const host = new DomRef();
  const input = React.createRef<HTMLInputElement>();
  const Child = ({visible}: {visible: boolean}) =>
    visible ? <input ref={input} /> : null;

  const view = (visible: boolean) =>
    host.wrap(
      <>
        <Child visible={visible} />
        <button>second</button>
      </>
    );

  const {container, rerender, unmount} = render(view(true));
  expect(host.current).toBe(input.current);
  expect(findDomCompat(host)).toBe(container.querySelector('input'));
  rerender(view(false));
  expect(input.current).toBeNull();
  expect(host.current).toBe(container.querySelector('button'));
  rerender(host.wrap(null));
  expect(host.current).toBeNull();
  unmount();
  expect(host.current).toBeNull();
});

test('accepts explicit element handles and rejects cycles and text nodes', () => {
  const element = document.createElement('section');
  const ref = {current: element};
  const instance = {getWrappedInstance: () => ref};
  const cycle = {getWrappedInstance: () => cycle};
  expect(findDomCompat(instance)).toBe(element);
  expect(findDomCompat({getDOMNode: () => element})).toBe(element);
  expect(findDomCompat(cycle)).toBeNull();
  expect(findDomCompat(document.createTextNode('text'))).toBeNull();
});
