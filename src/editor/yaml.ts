/**
 * The one-line YAML of the action editor's Data field (plan 2.11): what a `perform-action` `data` holds in practice,
 * in the core text field. Parse: `key: value` or a flow mapping (`{ brightness_pct: 100, transition: 2 }`, JSON too);
 * values are flow mappings and lists, numbers, `true` / `false`, `null` / `~`, quoted and plain strings. Dump: the
 * same one-line form, which parses back to the same value. Anything else (anchors, tags, block YAML) is refused, so the
 * editor never saves a value it misread; HA's YAML code editor takes any YAML.
 */

export type YamlValue = string | number | boolean | null | YamlValue[] | { [key: string]: YamlValue };
export type YamlMap = { [key: string]: YamlValue };

class YamlError extends Error {}

const NUMBER = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;

/** A plain (unquoted) scalar: number, boolean, null or the string itself. */
function plain(s: string): YamlValue {
  const v = s.trim();
  if (v === '' || v === '~' || /^(?:null|Null|NULL)$/.test(v)) return null;
  if (/^(?:true|True|TRUE)$/.test(v)) return true;
  if (/^(?:false|False|FALSE)$/.test(v)) return false;
  if (NUMBER.test(v)) return Number(v);
  // Anchors, aliases, tags, block scalars, directives, comments and block lists are not this form.
  if (/^(?:[&*!|>%@`#]|-(?:\s|$))/.test(v)) throw new YamlError('unsupported');
  return v;
}

/** A quoted string at `pos`: double quotes with JSON escapes, single quotes with `''`; returns it and its end. */
function quoted(src: string, pos: number): [string, number] {
  const q = src[pos];
  let i = pos + 1;
  if (q === '"') {
    while (i < src.length && src[i] !== '"') i += src[i] === '\\' ? 2 : 1;
    if (i >= src.length) throw new YamlError('unclosed quote');
    try {
      return [JSON.parse(src.slice(pos, i + 1)) as string, i + 1];
    } catch {
      throw new YamlError('bad escape');
    }
  }
  let out = '';
  for (;;) {
    if (i >= src.length) throw new YamlError('unclosed quote');
    if (src[i] === "'") {
      if (src[i + 1] !== "'") return [out, i + 1];
      i++;
    }
    out += src[i++];
  }
}

/** The value at `pos` (`{...}`, `[...]`, quoted or plain); inside a flow collection a plain value ends at `,` `]` `}`. */
function value(src: string, pos: number, inFlow: boolean): [YamlValue, number] {
  while (/\s/.test(src[pos] ?? '')) pos++;
  const c = src[pos];
  if (c === '"' || c === "'") return quoted(src, pos);
  if (c !== '{' && c !== '[') {
    let end = pos;
    while (end < src.length && !(inFlow && /[,\]}]/.test(src[end]))) end++;
    return [plain(src.slice(pos, end)), end];
  }
  const close = c === '{' ? '}' : ']';
  const map: YamlMap = Object.create(null);
  const list: YamlValue[] = [];
  const ws = () => {
    while (/\s/.test(src[pos] ?? '')) pos++;
  };
  pos++;
  ws();
  if (src[pos] === close) return [c === '{' ? map : list, pos + 1];
  for (;;) {
    if (c === '{') {
      const [k, afterKey] = key(src, pos);
      pos = afterKey;
      ws();
      if (src[pos] !== ':') throw new YamlError('expected :');
      if (Object.hasOwn(map, k)) throw new YamlError('duplicate key');
      [map[k], pos] = value(src, pos + 1, true);
    } else {
      let v: YamlValue;
      [v, pos] = value(src, pos, true);
      list.push(v);
    }
    ws();
    if (src[pos] === ',') {
      pos++;
      ws();
      continue;
    }
    if (src[pos] === close) return [c === '{' ? map : list, pos + 1];
    throw new YamlError('unclosed');
  }
}

/** A mapping key: quoted, or plain up to `:` (followed by a space, the end or a flow mark). */
function key(src: string, pos: number): [string, number] {
  while (/\s/.test(src[pos] ?? '')) pos++;
  if (src[pos] === '"' || src[pos] === "'") return quoted(src, pos);
  let end = pos;
  while (end < src.length && !(src[end] === ':' && /[\s,}\]]|^$/.test(src[end + 1] ?? '')) && !/[,{}[\]]/.test(src[end])) end++;
  const k = src.slice(pos, end).trim();
  if (!k || /^[&*!|>%@`#-]/.test(k)) throw new YamlError('bad key');
  return [k, end];
}

const isMap = (v: unknown): v is YamlMap => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The mapping in one line of `text`; `{}` for empty text; undefined when it is not one of the forms above. */
export function parseYamlMap(text: string): YamlMap | undefined {
  const src = text.trim();
  if (!src) return {};
  try {
    if (/[\r\n\t]/.test(src)) return undefined;
    if (src.startsWith('{')) {
      const [v, end] = value(src, 0, false);
      return isMap(v) && !src.slice(end).trim() ? v : undefined;
    }
    const [k, afterKey] = key(src, 0);
    if (src[afterKey] !== ':') return undefined;
    const [v, end] = value(src, afterKey + 1, false);
    if (src.slice(end).trim()) return undefined;
    // A plain value with `: ` or ` #` in it is a nested block mapping or a comment in YAML: not this form.
    const quotedValue = /^\s*["']/.test(src.slice(afterKey + 1));
    if (!quotedValue && typeof v === 'string' && /:\s|\s#/.test(v)) return undefined;
    return { [k]: v };
  } catch (e) {
    if (e instanceof YamlError) return undefined;
    throw e;
  }
}

/** A scalar or key: quoted when the plain form would read back as something else, or holds a control character (a line break or tab). */
function scalar(v: string | number | boolean | null): string {
  if (typeof v !== 'string') return String(v);
  let safe = v !== '' && v === v.trim() && !/[:#{}[\],&*!|>'"%@`\\]/.test(v) && !/[\x00-\x1f\x7f]/.test(v) && !v.startsWith('-');
  if (safe) {
    try {
      safe = plain(v) === v;
    } catch {
      safe = false;
    }
  }
  return safe ? v : JSON.stringify(v);
}

function flow(v: YamlValue): string {
  if (Array.isArray(v)) return `[${v.map(flow).join(', ')}]`;
  if (isMap(v)) {
    const keys = Object.keys(v);
    return keys.length ? `{ ${keys.map((k) => `${scalar(k)}: ${flow(v[k])}`).join(', ')} }` : '{}';
  }
  return scalar(v);
}

/** The mapping as one line: `brightness_pct: 100` for one plain key, else a flow mapping; `''` for an empty one. */
export function dumpFlowYaml(map: YamlMap): string {
  const keys = Object.keys(map);
  if (!keys.length) return '';
  if (keys.length === 1) {
    const v = map[keys[0]];
    if (!isMap(v) && !Array.isArray(v)) return `${scalar(keys[0])}: ${scalar(v)}`;
  }
  return flow(map);
}
