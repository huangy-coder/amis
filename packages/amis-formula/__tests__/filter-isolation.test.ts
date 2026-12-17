import {Evaluator, evaluateForAsync, parse} from '../src';

test('shares default filter lookups without sharing mutable instance filters', async () => {
  const context = {value: 'x'};
  const ast = parse('${value | raw}', {allowFilter: true});
  const original = Evaluator.defaultFilters;
  const first = new Evaluator(context);
  const second = new Evaluator(context);
  try {
    Evaluator.extendDefaultFilters({raw: input => 'registered ' + input});
    const options = {filters: {raw: (value: string) => 'override ' + value}};
    const custom = new Evaluator(context, options);
    expect(first.evalute(ast)).toBe('x');
    first.filters.raw = input => 'local ' + input;
    expect(first.evalute(ast)).toBe('local x');
    expect(second.evalute(ast)).toBe('x');
    expect(new Evaluator(context).evalute(ast)).toBe('registered x');
    expect(custom.evalute(ast)).toBe('override x');
    expect(await evaluateForAsync(ast, context, options)).toBe('override x');
    expect(await evaluateForAsync(ast, context)).toBe('registered x');
    expect(Object.keys(second.filters)).toContain('raw');
  } finally {
    Evaluator.defaultFilters = original;
  }
});
