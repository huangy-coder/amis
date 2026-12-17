/**
 * @file QuickEdit.test.tsx
 * @author xxx
 * @description QuickEdit组件单元测试，主要测试getQuickEditApi函数
 */

import React from 'react';
import {fireEvent, render} from '@testing-library/react';
import QuickEdit, {getQuickEditApi} from '../../src/renderers/QuickEdit';

test('only active quick editors share keyboard listeners and release them on unmount', () => {
  const Cell = QuickEdit()(({contentsOnly, className, tabIndex, children}) =>
    contentsOnly ? null : (
      <td className={className} tabIndex={tabIndex}>
        {children}
      </td>
    )
  );
  const add = jest.spyOn(document.body, 'addEventListener');
  const remove = jest.spyOn(document.body, 'removeEventListener');
  const listeners = () =>
    add.mock.calls.filter(([name]) => ['keypress', 'keydown'].includes(name));
  const view = (first: boolean, active: boolean) => (
    <table>
      <tbody>
        <tr>
          {[0, 1, 2].slice(first ? 0 : 1).map(key => (
            <Cell
              key={key}
              classPrefix="cxd-"
              classnames={(name: string) => 'cxd-' + name}
              quickEdit={active}
              onQuickChange={jest.fn()}
              render={() => null}
            />
          ))}
        </tr>
      </tbody>
    </table>
  );
  try {
    const {container, rerender, unmount} = render(view(true, false));
    expect(listeners()).toHaveLength(0);
    rerender(view(true, true));
    expect(listeners()).toHaveLength(2);
    rerender(view(false, true));
    const cells = container.querySelectorAll('td');
    cells[0].focus();
    fireEvent.keyDown(cells[0], {which: 39, keyCode: 39});
    expect(cells[1]).toHaveFocus();
    rerender(view(false, false));
    for (const [type, fn] of listeners()) {
      expect(remove).toHaveBeenCalledWith(type, fn);
    }
    remove.mockClear();
    rerender(view(false, true));
    expect(listeners()).toHaveLength(4);
    unmount();
    for (const [type, fn] of listeners().slice(2)) {
      expect(remove).toHaveBeenCalledWith(type, fn);
    }
  } finally {
    add.mockRestore();
    remove.mockRestore();
  }
});

describe('getQuickEditApi函数测试', () => {
  test('saveImmediately为true时返回quickSaveItemApi', () => {
    const quickSaveItemApi = '/api/save-item';
    const result = getQuickEditApi(true, quickSaveItemApi);
    expect(result).toBe(quickSaveItemApi);
  });

  test('saveImmediately为对象且包含api属性时返回saveImmediately.api', () => {
    const saveImmediately = {api: '/api/custom-save'};
    const quickSaveItemApi = '/api/save-item';
    const result = getQuickEditApi(saveImmediately, quickSaveItemApi);
    expect(result).toBe(saveImmediately.api);
  });

  test('saveImmediately不存在时,返回undefined', () => {
    expect(getQuickEditApi()).toBeUndefined();
  });
});
