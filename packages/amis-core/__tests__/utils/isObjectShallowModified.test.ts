import {isObjectShallowModified} from '../../src/utils/helper';

test('相同引用跳过遍历，仍保留自定义比较器', () => {
  const read = jest.fn(() => 1);
  const shared = Object.defineProperty({}, 'id', {get: read, enumerable: true});
  expect(isObjectShallowModified([shared], [shared])).toBe(false);
  expect(read).not.toHaveBeenCalled();
  expect(isObjectShallowModified(shared, shared, () => true)).toBe(true);
});

test('键顺序、带逗号的键、undefined 和松散比较', () => {
  expect(isObjectShallowModified({a: 1, b: 2}, {b: 2, a: 1})).toBe(false);
  expect(
    isObjectShallowModified(
      {'a,b': undefined, 'c': undefined},
      {'a': undefined, 'b,c': undefined}
    )
  ).toBe(true);
  expect(isObjectShallowModified({a: undefined}, {}, true, true)).toBe(false);
  expect(isObjectShallowModified({id: '1'}, {id: 1}, false)).toBe(false);
  expect(isObjectShallowModified({id: '1'}, {id: 1})).toBe(true);
});
