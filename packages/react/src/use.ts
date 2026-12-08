import { use } from 'react';
import type { ReactNode } from 'react';

/**
 * Renders the `then` branch of an `await` block under a `Suspense`, with the `suspense` option.
 * The compiler generates this component. It imports nothing but `use`, so that a server
 * component can render it.
 */
export function Resolve<T>({ promise, children }: { promise: T | PromiseLike<T>; children: (value: T) => ReactNode }): ReactNode {
  const thenable = typeof (promise as PromiseLike<T> | null | undefined)?.then === 'function';
  // `use` may be called conditionally, unlike a hook
  return children(thenable ? use(promise as PromiseLike<T>) : (promise as T));
}
