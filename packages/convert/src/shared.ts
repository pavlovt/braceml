/** A construct that has no BraceML form, or that a converter doesn't read yet. */
export class UnsupportedError extends Error {
  constructor(
    message: string,
    readonly offset: number,
  ) {
    super(message);
    this.name = 'UnsupportedError';
  }
}

/** A text as a quoted BraceML text, with the quote that needs the fewest escapes. */
export function quoteText(body: string): string {
  if (!body.includes("'")) return `'${body}'`;
  if (!body.includes('"')) return `"${body}"`;
  return `'${body.replace(/'/g, "\\'")}'`;
}
