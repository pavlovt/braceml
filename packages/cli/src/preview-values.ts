/** What a template does with a value, and a sample value that looks like real data for it. */
import { skipBalanced, typeArgumentsEnd, walkCode } from '@braceml/core';

/** what the template does with a value, as far as it shows */
export interface Shape {
  props: Map<string, Shape>;
  item?: Shape;
  kinds: Set<'array' | 'object' | 'string' | 'number' | 'boolean' | 'function'>;
  literals: (string | number)[];
  /** read by a key that another value gives, as in `cells[column.key]` */
  keyed?: { key: Shape; keyName: string; value: Shape };
  /** only tested, never typed: `if x` */
  truthy?: boolean;
  /** the text it is used as, such as an address */
  hint?: 'url';
}

export const shape = (): Shape => ({ props: new Map(), kinds: new Set(), literals: [] });

const PEOPLE = ['Ada Lovelace', 'Grace Hopper', 'Alan Turing', 'Katherine Johnson'];
const TITLES = ['Customer satisfaction survey', 'Quarterly planning review', 'Product feedback form', 'Team onboarding checklist'];
const SENTENCES = [
  'The quick brown fox jumps over the lazy dog.',
  'A short note that shows how longer text wraps.',
  'Another line of sample text for this field.',
];
const WORDS = ['Alpha', 'Bravo', 'Charlie', 'Delta'];

const words = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
const singular = (name: string) => name.replace(/ies$/i, 'y').replace(/(ss|us)$/i, '$1').replace(/s$/i, '') || name;

function dateText(i: number, day = true): string {
  const date = new Date(Date.UTC(2026, 11, 1 + i * 3, 10, 30));
  return day ? date.toISOString() : date.toISOString().slice(0, 10);
}

function stringFor(name: string, i: number, hint?: 'url'): string {
  const n = name.toLowerCase();
  const w = words(name);
  if (hint === 'url' || /(^|\s)(url|href|link|website|src|image|img|photo|avatar|thumbnail|icon|logo)$/.test(w)) {
    return /image|img|photo|avatar|thumbnail|icon|logo|src/.test(w) ? `https://example.com/images/${i + 1}.png` : `https://example.com/${i + 1}`;
  }
  if (/(^|\s)(id|uuid|key)$/.test(w)) return `${/^id$/.test(n) ? '' : `${w.split(' ')[0].slice(0, 1)}_`}${1001 + i}`;
  if (/e-?mail/.test(n)) return ['ada@example.com', 'grace@example.com', 'alan@example.com'][i % 3];
  if (/^(first ?name)$/.test(w)) return ['Ada', 'Grace', 'Alan'][i % 3];
  if (/^(last ?name|surname)$/.test(w)) return ['Lovelace', 'Hopper', 'Turing'][i % 3];
  if (/(^|\s)(name|author|user|username|owner|customer|assignee|member|person|contact|respondent|reviewer)$/.test(w) && !/(file|class|tag|column|field)\s?name/.test(w)) return PEOPLE[i % PEOPLE.length];
  if (/(^|\s)(title|heading|headline|subject)$/.test(w)) return TITLES[i % TITLES.length];
  if (/(^|\s)(date|time|timestamp)$|(^|\s)(at|on|since|until)$|^(created|updated|modified|deleted|due|start|end)(\s|$)/.test(w)) return /date$/.test(w) ? dateText(i, false) : dateText(i);
  if (/(description|summary|message|body|content|text|comment|note|bio|excerpt|caption)$/.test(w)) return SENTENCES[i % SENTENCES.length];
  if (/(^|\s)(label|placeholder|tooltip|hint)$/.test(w)) return WORDS[i % WORDS.length];
  if (/(^|\s)(phone|tel|mobile)$/.test(w)) return `+1 555 01${10 + i}`;
  if (/(^|\s)(city)$/.test(w)) return ['Berlin', 'Lisbon', 'Sofia'][i % 3];
  if (/(^|\s)(country)$/.test(w)) return ['Germany', 'Portugal', 'Bulgaria'][i % 3];
  if (/(^|\s)(address)$/.test(w)) return `${12 + i} Example Street`;
  if (/colou?r$/.test(w)) return ['#4f46e5', '#059669', '#d97706'][i % 3];
  if (/(^|\s)(status|state|stage|phase)$/.test(w)) return ['active', 'pending', 'complete'][i % 3];
  if (/(^|\s)(type|kind|category|role|variant|size|tone|level)$/.test(w)) return ['default', 'primary', 'secondary'][i % 3];
  if (/(^|\s)(class|classes|class name|cls|style)$|class$/.test(w)) return '';
  if (/slug/.test(w)) return `sample-item-${i + 1}`;
  if (/^(lang|locale)$/.test(w)) return 'en';
  return `Sample ${w || 'text'}`.replace(/\s+$/, '') + (i ? ` ${i + 1}` : '');
}

function numberFor(name: string, i: number): number {
  const w = words(name);
  if (/(^|\s)(page|index|idx|i|offset|position|selected)$/.test(w)) return i;
  if (/(pages|page count|total pages)$/.test(w)) return 5;
  if (/(price|amount|cost|fee|balance|total price|revenue)$/.test(w)) return [19.99, 4.5, 129][i % 3];
  if (/(percent|progress|score|rating|ratio)$/.test(w)) return [72, 45, 90][i % 3];
  if (/year$/.test(w)) return 2026 - i;
  if (/age$/.test(w)) return 34 + i * 7;
  return [12, 7, 3][i % 3];
}

function booleanFor(name: string): boolean {
  return !/(^|\s)(loading|busy|error|invalid|disabled|pending|submitting|saving|collapsed|hidden|readonly|empty|deleted|archived|dirty|failed|open|reviewing|editing)$/.test(words(name));
}

/** A value for a shape: `name` is what it is called, `i` the position among its siblings. */
export function valueFor(s: Shape | undefined, name: string, i: number, depth = 0): unknown {
  if (!s) return stringFor(name, i);
  if (depth > 6) return null;
  if (s.keyed) {
    const { key, keyName, value } = s.keyed;
    return Object.fromEntries([0, 1, 2].map((k) => [String(valueFor(key, keyName, k, depth + 1)), valueFor(value, singular(name), k, depth + 1)]));
  }
  if (s.kinds.has('array') || s.item) {
    const item = s.item ?? shape();
    return [0, 1, 2].map((k) => valueFor(item, singular(name), k, depth + 1));
  }
  if (s.props.size) {
    return Object.fromEntries([...s.props].filter(([, p]) => !p.kinds.has('function')).map(([key, p]) => [key, valueFor(p, key, i, depth + 1)]));
  }
  if (s.kinds.has('string')) return s.literals.length ? String(s.literals[i % s.literals.length]) : stringFor(name, i, s.hint);
  if (s.kinds.has('number')) {
    const numbers = s.literals.filter((l): l is number => typeof l === 'number');
    return numbers.length ? numbers[i % numbers.length] : numberFor(name, i);
  }
  if (s.kinds.has('boolean')) return booleanFor(name);
  // only tested: whatever the name says, or true
  if (s.truthy && /^(is|has|show|can|should|are|was)[A-Z_ ]|^(loading|busy|error|disabled|open|active|selected|checked|visible|hidden|empty)$/.test(name)) return booleanFor(name);
  if (s.kinds.has('object')) return {};
  return stringFor(name, i, s.hint);
}

/** `text` cut at each of `separators` that is outside brackets, strings and type arguments */
function splitTop(text: string, separators: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let skipTo = 0;
  walkCode(text, 0, (i, depth) => {
    if (i < skipTo || depth > 0) return;
    if (text[i] === '<') skipTo = Math.max(typeArgumentsEnd(text, i), i + 1);
    else if (separators.includes(text[i])) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  });
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** true when `type` is a function type: `(a: T) => R` or `<T>(a: T) => R`, but not `(() => void)[]` */
function isFunctionType(type: string): boolean {
  let at = 0;
  if (type[0] === '<') {
    at = typeArgumentsEnd(type, 0);
    if (at === -1) return false;
    while (/\s/.test(type[at] ?? '')) at++;
  }
  if (type[at] !== '(') return false;
  const close = skipBalanced(type, at);
  return !close.unclosed && /^\s*=>/.test(type.slice(close.end));
}

/** true when the `{` that `type` starts with closes at its last character */
function isObjectType(type: string): boolean {
  if (type[0] !== '{') return false;
  const close = skipBalanced(type, 0);
  return !close.unclosed && close.end === type.length;
}

/** one type that is not a union, as a shape, or null when it isn't one of the few written out here */
function memberShape(type: string): Shape | null {
  const parts = splitTop(type, '&');
  if (parts.length > 1) {
    // an intersection has the fields of each of its types
    const all = parts.map((p) => memberShape(p));
    if (all.some((p) => !p)) return null;
    const joined = shape();
    for (const p of all) mergeShape(joined, p!);
    return joined;
  }
  const s = shape();
  const literal = /^(?:(['"])(.*)\1|(-?\d+(?:\.\d+)?))$/s.exec(type);
  if (literal) {
    s.kinds.add(literal[3] !== undefined ? 'number' : 'string');
    s.literals.push(literal[3] !== undefined ? Number(literal[3]) : literal[2]);
    return s;
  }
  if (type === 'string') s.kinds.add('string');
  else if (type === 'number') s.kinds.add('number');
  else if (type === 'boolean' || type === 'true' || type === 'false') s.kinds.add('boolean');
  else if (isFunctionType(type)) s.kinds.add('function');
  else if (isObjectType(type)) {
    s.kinds.add('object');
    for (const field of splitTop(type.slice(1, -1), ';,\n')) {
      const m = /^(?:readonly\s+)?(?:(['"])(.+?)\1|([\w$]+))\s*\??\s*:\s*([\s\S]+)$/.exec(field);
      if (m) s.props.set(m[2] ?? m[3], typeShape(m[4]) ?? shape());
    }
  } else {
    const list = /^(?:Readonly)?Array<([\s\S]+)>$/.exec(type) ?? /^([\s\S]+)\[\]$/.exec(type);
    if (!list) return null;
    s.kinds.add('array');
    s.item = typeShape(list[1].replace(/^\(([\s\S]*)\)$/, '$1')) ?? shape();
  }
  return s;
}

/**
 * What a prop's declared type says about its value, for sample data: the first member of a union that isn't
 * `null` or `undefined`, with the other literals of a union of literals. Null for a type it can't read, such
 * as a name of a type: the sample is then made from the template, as for a prop with no type.
 */
export function typeShape(type: string): Shape | null {
  const members = splitTop(type, '|').filter((m) => !/^(null|undefined|void)$/.test(m));
  const first = members[0] === undefined ? null : memberShape(members[0]);
  if (!first) return null;
  if (first.literals.length) {
    for (const m of members.slice(1)) {
      const other = memberShape(m);
      if (other?.literals.length && [...other.kinds].every((k) => first.kinds.has(k))) first.literals.push(...other.literals);
    }
  }
  return first;
}

/** adds what `from` says to `into`: kinds and literals, the fields it has, the type of the items */
export function mergeShape(into: Shape, from: Shape): void {
  for (const kind of from.kinds) into.kinds.add(kind);
  into.literals.push(...from.literals);
  for (const [key, field] of from.props) {
    const own = into.props.get(key);
    if (own) mergeShape(own, field);
    else into.props.set(key, field);
  }
  if (from.item) {
    if (into.item) mergeShape(into.item, from.item);
    else into.item = from.item;
  }
}
