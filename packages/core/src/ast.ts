export interface Loc {
  /** 0-based offset */
  start: number;
  end: number;
}

export type Node =
  | ElementNode
  | TextNode
  | CommentNode
  | DoctypeNode
  | IfBlock
  | SwitchBlock
  | EachBlock
  | AwaitBlock
  | KeyBlock
  | SnippetBlock
  | DeferBlock
  | SpecialTag;

export type Attribute =
  | { kind: 'static'; name: string; value: string | null; loc: Loc }
  /** `shorthand` marks `{src}` inside `tag(` … `)`, which is `src={src}` */
  | { kind: 'expression'; name: string; expression: string; shorthand?: true; loc: Loc }
  | { kind: 'spread'; expression: string; loc: Loc }
  /** Svelte attachment `{@attach expression}` */
  | { kind: 'attach'; expression: string; loc: Loc };

export interface ElementNode {
  type: 'Element';
  name: string;
  /** true when the tag name starts with an upper-case letter */
  component: boolean;
  /** a component's TypeScript type arguments as written, with the `<` and `>`; react only */
  typeArguments?: string;
  id: string | null;
  classes: string[];
  attributes: Attribute[];
  /** null = no body at all (void or empty element) */
  children: Node[] | null;
  loc: Loc;
  /** how the element was written, for tools that reprint it */
  syntax?: ElementSyntax;
}

export interface ElementSyntax {
  /** offset just after the selector */
  selectorEnd: number;
  /** the attributes were in `tag(` ... `)` across several lines */
  multilineGroup: boolean;
  /** `//` comments inside `tag(` ... `)`; only with the keepComments option */
  groupComments: string[];
  body: 'block' | 'text' | 'chain' | null;
}

export interface TextNode {
  type: 'Text';
  /** unescaped text */
  value: string;
  /** the language named before the quotes, `js'''…'''`, which only editors use */
  lang?: 'html' | 'js' | 'md';
  /** the text is inside `script` or `style`: `{` in it is an ordinary character, and it is printed as it is */
  raw?: true;
  loc: Loc;
}

export interface CommentNode {
  type: 'Comment';
  value: string;
  /**
   * `line` is a `//` comment and `node` a `/-` comment that drops `node`. Both
   * only exist with the keepComments option.
   */
  style?: 'line' | 'block' | 'node';
  /** the node a `/-` comment drops */
  node?: Node;
  loc: Loc;
}

/** `doctype html`; html targets only */
export interface DoctypeNode {
  type: 'Doctype';
  value: string;
  loc: Loc;
}

export interface IfBlock {
  type: 'If';
  /** last branch may have test === null (else) */
  branches: { test: string | null; children: Node[] }[];
  loc: Loc;
}

export interface SwitchBlock {
  type: 'Switch';
  subject: string;
  /** `tests === null` is the `default` case, which comes last */
  cases: { tests: string[] | null; children: Node[] }[];
  loc: Loc;
}

export interface EachBlock {
  type: 'Each';
  /** raw header, e.g. `users as user, i (user.id)` */
  header: string;
  collection: string;
  pattern: string;
  index: string | null;
  key: string | null;
  children: Node[];
  fallback: Node[] | null;
  loc: Loc;
}

export interface AwaitBlock {
  type: 'Await';
  expression: string;
  pending: Node[] | null;
  thenValue: string | null;
  then: Node[] | null;
  catchError: string | null;
  catch: Node[] | null;
  loc: Loc;
}

export interface KeyBlock {
  type: 'Key';
  expression: string;
  children: Node[];
  loc: Loc;
}

export interface SnippetBlock {
  type: 'Snippet';
  /** e.g. `row(user)` */
  signature: string;
  children: Node[];
  loc: Loc;
}

/** a `placeholder`, `loading` or `error` branch of a `defer` block */
export interface DeferBranch {
  /** what is written between the keyword and its `{`, such as `minimum 500ms` */
  params: string | null;
  children: Node[];
}

/** Angular's `@defer`; the angular target only */
export interface DeferBlock {
  type: 'Defer';
  /** the triggers as written, such as `on viewport; prefetch on idle` */
  trigger: string | null;
  children: Node[];
  placeholder: DeferBranch | null;
  loading: DeferBranch | null;
  error: DeferBranch | null;
  loc: Loc;
}

export interface SpecialTag {
  type: 'Special';
  /** `preview` is only a node with the keepComments option: see `Template.preview` */
  kind: 'render' | 'html' | 'const' | 'debug' | 'props' | 'preview';
  expression: string;
  loc: Loc;
}

export interface Template {
  type: 'Template';
  children: Node[];
  /** the object or array of each `@preview`, which `children` doesn't hold */
  preview?: string[];
}
