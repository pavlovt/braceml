import { typeArgumentsEnd, walkCode } from './scan.js';

/** One name a component declares with `@props`. */
export interface Prop {
  /** the attribute a caller passes */
  name: string;
  /** the name the template reads: the same, unless written `name: local` */
  local: string;
  /** the expression used when the attribute isn't passed, or null */
  default: string | null;
  /** the TypeScript type after `as`, as written; absent when the prop is untyped */
  type?: string;
  /** written `name?`: a caller may leave it out */
  optional?: true;
}

export interface Props {
  props: Prop[];
  /** the name that collects the other attributes (`...rest`), or null */
  rest: string | null;
  /** the type after `...rest as`, absent when there is none */
  restType?: string;
}

const NAME = /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u;
/** a local name that is a type written as in TypeScript: `title: string` */
const TYPE_NAMES = new Set(['string', 'number', 'boolean', 'any', 'unknown', 'object', 'never', 'bigint', 'symbol']);
const RESERVED = new Set(
  ('break case catch class const continue debugger default delete do else enum export extends false finally for ' +
    'function if implements import in instanceof interface let new null package private protected public return ' +
    'static super switch this throw true try typeof var void while with yield await arguments eval').split(' '),
);

/** One item of the list, with its parts cut out. Every index is into the list with its comments blanked. */
interface Item {
  /** the name part, before `as` and `=` */
  head: string;
  type: string | null;
  /** a second `as` was found */
  twice: boolean;
  unclosedType: boolean;
  default: string | null;
  /** the item as written, for messages */
  text: string;
}

/** Cuts the list into items at its top-level commas, each into head, type (after `as`) and default (after `=`). */
function splitItems(list: string): Item[] {
  // by UTF-16 unit, as the indices of walkCode are
  const chars = list.split('');
  walkCode(list, 0, () => {}, {
    literal: (kind, start, end) => {
      if (kind === 'comment') for (let i = start; i < end; i++) if (chars[i] !== '\n' && chars[i] !== '\r') chars[i] = ' ';
    },
  });
  const text = chars.join('');
  const items: Item[] = [];
  let start = 0;
  let asAt = -1;
  let equalsAt = -1;
  let twice = false;
  let unclosedType = false;
  let skipTo = 0;
  const finish = (end: number) => {
    const headEnd = asAt !== -1 ? asAt : equalsAt !== -1 ? equalsAt : end;
    const typeText = asAt === -1 ? null : text.slice(asAt + 2, equalsAt !== -1 ? equalsAt : end).trim();
    items.push({
      head: text.slice(start, headEnd).trim(),
      type: typeText,
      twice,
      unclosedType,
      default: equalsAt === -1 ? null : text.slice(equalsAt + 1, end).trim(),
      text: text.slice(start, end).trim(),
    });
    start = end + 1;
    asAt = equalsAt = -1;
    twice = unclosedType = false;
  };
  walkCode(text, 0, (i, depth) => {
    if (i < skipTo || depth > 0) return;
    const c = text[i];
    if (c === ',') finish(i);
    else if (equalsAt !== -1) return;
    else if (c === '=') {
      if (text[i + 1] !== '>' && text[i + 1] !== '=' && text[i - 1] !== '=') equalsAt = i;
    } else if (c === '<' && asAt !== -1) {
      const close = typeArgumentsEnd(text, i);
      if (close === -1) unclosedType = true;
      skipTo = Math.max(close, i + 1);
    } else if (c === 'a' && text[i + 1] === 's' && /[\s?]/.test(text[i - 1] ?? '') && (i + 2 === text.length || /[\s,=]/.test(text[i + 2])) && !/^$|:$/.test(text.slice(start, i).trim())) {
      if (asAt === -1) asAt = i;
      else twice = true;
    }
  });
  finish(text.length);
  return items.filter((item) => item.text !== '');
}

/**
 * Parses what follows `@props`: a destructuring pattern without its braces, such as
 * `title, class: className, items = [], ...rest`, where a name may have a type, `title as string`.
 * Throws an `Error` that says what is wrong. Defaults and types are returned as written and not checked.
 */
export function parseProps(expression: string): Props {
  const out: Props = { props: [], rest: null };
  const names = new Set<string>();
  const locals = new Set<string>();
  const local = (name: string) => {
    if (RESERVED.has(name)) throw new Error(`'${name}' is a reserved word. Rename it, as in '${name}: ${name}Value'`);
    if (!NAME.test(name) || name.startsWith('$$')) throw new Error(`'${name}' is not a valid prop name`);
    if (name === 'children') throw new Error("'children' is always available. Leave it out of '@props'");
    if (locals.has(name)) throw new Error(`'${name}' is declared twice in '@props'`);
    locals.add(name);
    return name;
  };
  for (const item of splitItems(expression)) {
    if (out.rest !== null) throw new Error(`'...${out.rest}' must be the last name in '@props'`);
    const rest = item.head.startsWith('...');
    let name: string;
    let localName: string;
    let optional = false;
    if (rest) {
      optional = item.head.endsWith('?');
      localName = local(item.head.slice(3, optional ? -1 : undefined).trim());
      name = localName;
      if (optional) throw new Error(`'...${localName}' can't be optional. Remove the '?'`);
      if (item.default !== null) throw new Error(`'...${localName}' can't have a default: it holds the other attributes`);
    } else {
      // name, 'quoted-name', then `?`, `: local`
      const m = /^(?:(['"])(.+?)\1|([^\s:='"?]+))\s*(\?)?\s*(?::\s*([^\s=?]+))?$/u.exec(item.head);
      if (!m) throw new Error(`Can't read '${item.text}' in '@props'. Write names, as in 'title, items = [], ...rest'`);
      name = m[2] ?? m[3];
      optional = m[4] !== undefined;
      if (m[5] === undefined && m[2] !== undefined) throw new Error(`Give '${name}' a name to read it by, as in "${m[1]}${name}${m[1]}: value"`);
      if (names.has(name)) throw new Error(`'${name}' is declared twice in '@props'`);
      names.add(name);
      if (m[5] !== undefined && TYPE_NAMES.has(m[5])) {
        throw new Error(`'${name}${optional ? '?' : ''}: ${m[5]}' renames '${name}' to a variable called '${m[5]}'. Write the type after 'as', as in '${name} as ${m[5]}'`);
      }
      localName = local(m[5] ?? name);
    }
    if (item.unclosedType) throw new Error(`Unclosed '<' in the type of '${name}'`);
    if (item.twice) throw new Error(`'${name}' has two types. Write one after 'as', as in 'title as string | number'`);
    if (item.type === '') throw new Error("Write a type after 'as', as in 'title as string'");
    if (item.default === '') throw new Error(`Write a default after '=', as in '${name} = 0', or remove the '='`);
    if (rest) {
      out.rest = localName;
      if (item.type !== null) out.restType = item.type;
      continue;
    }
    if (optional && item.default !== null) throw new Error(`'${name}' has a default, so it is optional already. Remove the '?'`);
    const prop: Prop = { name, local: localName, default: item.default };
    if (item.type !== null) prop.type = item.type;
    if (optional) prop.optional = true;
    out.props.push(prop);
  }
  return out;
}

/** A typed prop with no `?` and no default must be passed. */
export function isRequired(prop: Prop): boolean {
  return prop.type !== undefined && !prop.optional && prop.default === null;
}
