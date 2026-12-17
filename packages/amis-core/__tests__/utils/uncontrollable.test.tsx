import React from 'react';
import {fireEvent, render} from '@testing-library/react';
import {uncontrollable} from '../../src/utils/uncontrollable';

class Field extends React.Component<{
  value?: string;
  defaultValue?: string;
  onChange?: (value: string, reason: string) => void;
}> {
  static fieldType = 'code';
  read() {
    return this.props.value;
  }
  render() {
    return (
      <button onClick={() => this.props.onChange?.('b', 'user')}>
        {this.props.value}
      </button>
    );
  }
}

const Input = uncontrollable(Field, {value: 'onChange'}, ['read']);

test('uncontrolled fields keep responding to changes after StrictMode mount', () => {
  const change = jest.fn();
  const ref = React.createRef<Field>();
  const view = (value?: string) => (
    <React.StrictMode>
      <Input ref={ref} value={value} defaultValue="a" onChange={change} />
    </React.StrictMode>
  );
  const {getByRole, rerender, unmount} = render(view());
  const button = getByRole('button');
  expect(Input.fieldType).toBe('code');
  expect(ref.current!.read()).toBe('a');
  fireEvent.click(button);
  expect(change.mock.calls).toEqual([['b', 'user']]);
  expect(button.textContent).toBe('b');
  expect(ref.current!.read()).toBe('b');
  rerender(view('c'));
  fireEvent.click(button);
  expect(button.textContent).toBe('c');
  rerender(view());
  expect(button.textContent).toBe('a');
  unmount();
  expect(ref.current).toBeNull();
});
