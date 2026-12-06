import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Plan 2.9: no raw error object, state, config or user text reaches a log; every console call passes string literals
 * or errorCode(...). Ported from liquid-core test/no-raw-logs.test.ts, with its per-file allowances.
 */
const SRC = join(__dirname, '../src');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.ts$/.test(name) ? [path] : [];
  });
}

/** The argument text of every `console.<method>(...)` call, taken to the matching parenthesis. */
function consoleCalls(code: string): string[] {
  const calls: string[] = [];
  const re = /\bconsole\.(log|info|warn|error|debug|trace)\s*\(/g;
  while (re.exec(code)) {
    let depth = 1;
    let i = re.lastIndex;
    let quote = '';
    for (; i < code.length && depth > 0; i++) {
      const c = code[i]!;
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = '';
      } else if (c === "'" || c === '"' || c === '`') quote = c;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
    }
    calls.push(code.slice(re.lastIndex, i - 1));
  }
  return calls;
}

/**
 * The only allowances beyond string literals and errorCode(...), each bound to one file (relative to src/):
 * a `${name}` substitution inside a template, or a bare constant as a whole argument.
 */
const ALLOW: Record<string, { subs?: string[]; consts?: string[]; why: string }> = {
  'config.ts': { consts: ['CODE_DROPPED'], why: 'a fixed string constant, no data (config.ts:34)' },
  'sensors/bands.ts': { subs: ['i'], why: 'the threshold rule index, a number, never the rule itself (bands.ts:61)' },
};

/** Strip the allowed parts: string literals, template literals whose every ${} is errorCode(...) or an allowed substitution, and the file's allowed constants. */
function nonLiteral(args: string, file: string): string {
  const allow = ALLOW[file.replace(/\\/g, '/')];
  let own = args;
  for (const sub of allow?.subs ?? []) own = own.split('${' + sub + '}').join('');
  own = own
    .replace(/`(?:[^`\\$]|\\.|\$(?!\{)|\$\{errorCode\([a-zA-Z]+\)\})*`/g, '')
    .replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, '');
  const parts = own.split(',').map((p) => p.replace(/[\s+]/g, ''));
  return parts.filter((p) => p !== '' && !(allow?.consts ?? []).includes(p)).join(',');
}

/** The offending calls in one source text, as `file: args`. */
function offenders(file: string, code: string): string[] {
  return consoleCalls(code)
    .filter((args) => nonLiteral(args, file) !== '')
    .map((args) => `${file}: ${args.trim()}`);
}

describe('no raw values in logs (plan 2.9)', () => {
  const files = sources(SRC).map((path) => ({ file: relative(SRC, path).replace(/\\/g, '/'), code: readFileSync(path, 'utf8') }));

  it('src has console calls to check (the scan is not empty)', () => {
    expect(files.flatMap(({ code }) => consoleCalls(code)).length).toBeGreaterThan(0);
  });

  it('every allowance names a file that exists and still uses it', () => {
    for (const [file, { subs = [], consts = [] }] of Object.entries(ALLOW)) {
      const src = files.find((f) => f.file === file);
      expect(src, file).toBeDefined();
      const args = consoleCalls(src!.code).join('\n');
      for (const sub of subs) expect(args, `${file} \${${sub}}`).toContain('${' + sub + '}');
      for (const c of consts) expect(args, `${file} ${c}`).toContain(c);
    }
  });

  it('every console call passes only string literals, errorCode(...) or a per-file allowance', () => {
    expect(files.flatMap(({ file, code }) => offenders(file, code))).toEqual([]);
  });

  it('the matcher rejects a raw error object', () => {
    expect(nonLiteral('err', 'media/writer.ts')).not.toBe('');
    expect(nonLiteral("'x', err", 'media/writer.ts')).not.toBe('');
    expect(nonLiteral('`x ${String(err)}`', 'media/writer.ts')).not.toBe('');
    expect(nonLiteral('`x ${errorCode(err)}`', 'media/writer.ts')).toBe('');
    expect(nonLiteral('`x ${errorCode(err)}`, err', 'media/writer.ts')).not.toBe('');
  });

  it('the matcher catches planted bad lines (self-check)', () => {
    // SEC1's repro: the invalid rule object as a second argument.
    expect(offenders('sensors/bands.ts', "console.warn('liquid-home: bad rule', rule);")).toHaveLength(1);
    expect(offenders('sensors/bands.ts', 'console.warn(`liquid-home: bad rule ${rule}`);')).toHaveLength(1);
    expect(offenders('sensors/bands.ts', 'console.warn(`liquid-home: rule ${i}`, rule);')).toHaveLength(1);
    expect(offenders('config.ts', 'console.warn(CODE_DROPPED, raw);')).toHaveLength(1);
    expect(offenders('config.ts', 'console.log(raw.code);')).toHaveLength(1);
    // Allowances are bound to their own file.
    expect(offenders('media/writer.ts', 'console.warn(`liquid-home: rule ${i}`);')).toHaveLength(1);
    expect(offenders('media/writer.ts', 'console.warn(CODE_DROPPED);')).toHaveLength(1);
    expect(offenders('media/writer.ts', 'console.warn(`liquid-home: ${name}`);')).toHaveLength(1);
    expect(offenders('media/writer.ts', 'console.error(`liquid-home: failed (${errorCode(err)})`, err);')).toHaveLength(1);
  });

  it('the matcher passes the fixed warnings', () => {
    expect(offenders('config.ts', 'console.warn(CODE_DROPPED);')).toEqual([]);
    expect(offenders('sensors/bands.ts', 'console.warn(`liquid-home: threshold rule ${i} is invalid and was ignored`);')).toEqual([]);
    expect(offenders('media/writer.ts', 'console.error(`liquid-home: service call failed (${errorCode(err)})`);')).toEqual([]);
  });
});
