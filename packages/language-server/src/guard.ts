/**
 * Runs a feature for a request and keeps its bug away from the client: a request that throws shows the user an error
 * pop-up, and a handler that throws while diagnostics are computed can leave the document without any. The error is
 * logged, and the request answers with `fallback`, which is what the feature returns when it has nothing to say.
 * `rethrow` says which errors are meant for the client, such as the refusal of a name in a rename.
 */
export function safely<T>(name: string, fallback: T, fn: () => T, log: (message: string) => void, rethrow?: (err: unknown) => boolean): T {
  try {
    return fn();
  } catch (err) {
    if (rethrow?.(err)) throw err;
    log(`${name} failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
    return fallback;
  }
}
