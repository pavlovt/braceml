// @vitest-environment jsdom
import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Await } from '@braceml/react';

it('Await shows the pending, resolved and rejected states', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const props = {
    pending: 'wait',
    resolved: (v: string) => `ok ${v}`,
    rejected: (e: unknown) => `bad ${(e as Error).message}`,
  };
  const show = (promise: Promise<string>) => createElement(Await<string>, { ...props, promise });

  const host = document.createElement('div');
  const root = createRoot(host);
  await act(async () => root.render(show(Promise.resolve('a'))));
  expect(host.textContent).toBe('ok a');

  await act(async () => root.render(show(Promise.reject(new Error('b')))));
  expect(host.textContent).toBe('bad b');

  await act(async () => root.render(show(new Promise<string>(() => {}))));
  expect(host.textContent).toBe('wait');
});

it('Await warns in development when every render passes a new promise', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const root = createRoot(document.createElement('div'));
  // StrictMode runs effects twice, which must not count as two renders
  const render = (promise: Promise<string>) =>
    act(async () => root.render(createElement(StrictMode, null, createElement(Await<string>, { promise }))));

  // a promise that stays the same between renders resets the count
  const kept = Promise.resolve('kept');
  for (let i = 0; i < 4; i++) await render(Promise.resolve('new'));
  await render(kept);
  await render(kept);
  for (let i = 0; i < 4; i++) await render(Promise.resolve('new'));
  expect(warn).not.toHaveBeenCalled();

  for (let i = 0; i < 4; i++) await render(Promise.resolve('new'));
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls[0][0]).toContain('useMemo');
  warn.mockRestore();
});

it('Await does not warn in production', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const root = createRoot(document.createElement('div'));
  for (let i = 0; i < 8; i++) {
    await act(async () => root.render(createElement(Await<string>, { promise: Promise.resolve('new') })));
  }
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
  vi.unstubAllEnvs();
});

it('Await shows the value of a promise that is NaN (audit 12-20 WP22)', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  const root = createRoot(host);
  let renders = 0;
  const resolved = (v: unknown) => {
    renders++;
    return `ok ${String(v)}`;
  };
  await act(async () => root.render(createElement(Await<number>, { promise: NaN as unknown as Promise<number>, pending: 'wait', resolved })));
  expect(host.textContent).toBe('ok NaN');
  expect(renders).toBeLessThan(10);
});
