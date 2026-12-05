import { splitList } from './interpolation.js';

/** One name a component declares with `@props`. */
export interface Prop {
  /** the attribute a caller passes */
  name: string;
  /** the name the template reads: the same, unless written `name: local` */
  local: string;
  /** the expression used when the attribute isn't passed, or null */
  default: string | null;
}

export interface Props {
  props: Prop[];
  /** the name that collects the other attributes (`...rest`), or null */
  rest: string | null;
}

const NAME = /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u;
const RESERVED = new Set(
  ('break case catch class const continue debugger default delete do else enum export extends false finally for ' +
    'function if implements import in instanceof interface let new null package private protected public return ' +
    'static super switch this throw true try typeof var void while with yield await arguments eval').split(' '),
);

/**
 * Parses what follows `@props`: a destructuring pattern without its braces, such as
 * `title, class: className, items = [], ...rest`. Throws an `Error` that says what is wrong.
 * Defaults are returned as written and not checked.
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
  for (const item of splitList(expression)) {
    if (out.rest !== null) throw new Error(`'...${out.rest}' must be the last name in '@props'`);
    if (item.startsWith('...')) {
      out.rest = local(item.slice(3).trim());
      continue;
    }
    // name, 'quoted-name', then `: local` and `= default`
    const m = /^(?:(['"])(.+?)\1|([^\s:='"]+))\s*(?::\s*([^\s=]+)\s*)?(?:=\s*([\s\S]+))?$/.exec(item);
    if (!m) throw new Error(`Can't read '${item}' in '@props'. Write names, as in 'title, items = [], ...rest'`);
    const name = m[2] ?? m[3];
    if (m[4] === undefined && m[2] !== undefined) throw new Error(`Give '${name}' a name to read it by, as in '${item}: value'`);
    if (names.has(name)) throw new Error(`'${name}' is declared twice in '@props'`);
    names.add(name);
    out.props.push({ name, local: local(m[4] ?? name), default: m[5]?.trim() ?? null });
  }
  return out;
}
