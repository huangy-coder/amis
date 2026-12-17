import {
  getExprProperties,
  hasExprPropertiesChanged
} from '../../src/utils/filter-schema';

test('reuses property names, never cached data or results', () => {
  const schema: any = {
    type: 'button',
    labelExpr: '${label}',
    hiddenOn: '${count < 2}',
    disabledOnRaw: '${count > 1}',
    addOn: 'true'
  };
  expect(getExprProperties(schema, {count: 1, label: 'one'})).toEqual({
    label: 'one',
    hidden: true,
    disabled: false
  });
  schema.labelExpr = '${name}';
  const data = {name: 'two', count: 2};
  expect(getExprProperties(schema, data, ['labelExpr', 'addOn'])).toEqual({
    hidden: false,
    disabled: true
  });
  expect(getExprProperties(schema, data)).toEqual({
    label: 'two',
    hidden: false,
    disabled: true
  });
  const prev = {...schema};
  delete schema.hiddenOn;
  expect(hasExprPropertiesChanged(schema, prev)).toBe(true);
  schema.visibleOn = '${count === 2}';
  expect(getExprProperties(schema, data)).toEqual({
    label: 'two',
    visible: true,
    disabled: true
  });
});

test('supports non-enumerable rules, __props, className and ignored fields', () => {
  const schema = Object.freeze(
    Object.defineProperty(
      {
        className: {active: '${n > 0}'},
        wrapClassNameExpr: 'custom',
        classNameExpr: 'extra',
        disabledOn: '${__props.locked}'
      },
      'visibleOn',
      {value: '${n > 0}'}
    )
  );
  expect(
    getExprProperties(schema, {n: 1}, undefined, {
      wrapClassName: 'base',
      locked: true
    })
  ).toMatchObject({
    disabled: true,
    visible: true,
    className: 'extra',
    classNameRaw: {active: '${n > 0}'},
    wrapClassName: 'custom base'
  });
  expect(
    getExprProperties(schema, {n: 0}, ['classNameExpr'], {locked: false})
  ).toMatchObject({
    visible: false,
    className: {active: false},
    disabled: false
  });
});
