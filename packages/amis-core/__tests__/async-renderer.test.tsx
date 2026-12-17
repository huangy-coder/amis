import React from 'react';
import {
  hasAsyncRenderers,
  loadAsyncRenderer,
  loadAsyncRenderersByType,
  registerRenderer,
  resolveRenderer,
  unRegisterRenderer
} from '../src/factory';

const type = 'test-async-input';
const alias = type + '-alias';
const Input = () => <input />;

afterEach(() => unRegisterRenderer(type));

test('coalesces duplicate types, aliases and concurrent renderer loads', async () => {
  const getComponent = jest.fn(async () => ({default: Input}));
  const renderer = registerRenderer({type, alias: [alias], getComponent});

  expect(hasAsyncRenderers([alias])).toBe(true);
  await Promise.all([
    loadAsyncRenderersByType([alias, type, type]),
    loadAsyncRenderer(renderer),
    loadAsyncRenderersByType(alias)
  ]);
  expect(getComponent).toHaveBeenCalledTimes(1);
  expect(resolveRenderer(alias, {type: alias})?.component).toBe(Input);
  expect(resolveRenderer(type, {type})?.component).toBe(Input);
  expect(hasAsyncRenderers([alias, type])).toBe(false);
  await loadAsyncRenderersByType(type);
  expect(getComponent).toHaveBeenCalledTimes(1);
});

test('retries a failed load and respects side-effect registration', async () => {
  const getComponent = jest
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockImplementationOnce(async () => {
      registerRenderer({type, component: Input});
      return {default: () => null};
    });
  registerRenderer({type, getComponent});
  await expect(loadAsyncRenderersByType([type, type])).rejects.toThrow(
    'offline'
  );
  expect(getComponent).toHaveBeenCalledTimes(1);
  await loadAsyncRenderersByType(type);
  expect(getComponent).toHaveBeenCalledTimes(2);
  expect(resolveRenderer(type, {type})?.component).toBe(Input);
});

test('checks unknown types before loading and still supports ignore mode', async () => {
  const getComponent = jest.fn(async () => ({default: Input}));
  registerRenderer({type, getComponent});
  const missing = 'unknown-async-renderer';
  await expect(loadAsyncRenderersByType([type, missing])).rejects.toThrow(
    missing
  );
  expect(getComponent).not.toHaveBeenCalled();
  await loadAsyncRenderersByType([type, missing, type], true);
  expect(getComponent).toHaveBeenCalledTimes(1);
});

test('ignores completions after a loader is replaced or unregistered', async () => {
  const old = registerRenderer({
    type,
    getComponent: async () => ({default: Input})
  });
  const pending = loadAsyncRenderer(old);
  const NewInput = () => <input type="number" />;
  registerRenderer({type, getComponent: async () => ({default: NewInput})});
  await Promise.all([pending, loadAsyncRenderersByType(type)]);
  expect(resolveRenderer(type, {type})?.component).toBe(NewInput);
  unRegisterRenderer(type);

  registerRenderer({type, getComponent: async () => ({default: Input})});
  const removed = loadAsyncRenderersByType(type);
  unRegisterRenderer(type);
  await removed;
  expect(resolveRenderer(type, {type})).toBeNull();
});
