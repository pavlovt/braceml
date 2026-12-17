// jsdom has no types here: tests/same-data.test.ts only builds a page and reads its document
declare module 'jsdom' {
  export class JSDOM {
    constructor(html?: string);
    window: Window & typeof globalThis;
  }
}
