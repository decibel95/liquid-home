#!/usr/bin/env node
/**
 * Size of the part of liquid-core that Liquid Home pulls in (plan 2.10): a fixture bundle that imports every value
 * Liquid Home imports from @decibel95/liquid-core, built the same way as dist/liquid-home.js (vite lib, es,
 * unminified). Lit is left external so only liquid-core's own code counts; the size with Lit is printed for reference.
 *
 * Usage: node scripts/e2e/core-share.mjs   (exit 1 above the budget)
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import ts from 'typescript';
import { build } from 'vite';

// Raised from 60,000 to 85,000 (2026-11-18), then to 95,000 for Liquid Home 0.4 (2026-11-27), then to 105,000 (2026-11-27): liquid-core 0.5.0-dev.3 measures 95,254 raw; plan 2.13 rule. The figure is unminified and includes comments.
// Raised from 105,000 to 149,000 for Liquid Home 0.5 (2026-12-01): the core 0.7.0 history module, sparkline, threshold API, class map, icons and strings add about 29,000 (24,000 to 36,000) on a 0.6.0 share measured at 99,575 raw by V0; about 10 % over the high estimate of 135,000, plan 2.15.
// 0.5 final constants from the M3 build: old 450,000/129,000 and 149,000, new 380,000/114,000 and 142,000, measured 379,256/113,860 and 141,735.
// 2026-12-03: raised from 142,000 to 208,000 for Liquid Home 0.6: the core 0.8.0 action handler, gestures, keypad, confirm content, tokens, mdi table, icons, fixes and strings add about 38,000 (30,000 to 47,000) on a share measured at 141,735 raw; about 10 % over the high estimate of 189,000, rounded up to the next 1,000, plan 2.18.
// 2026-12-03: 0.6 final constants from the M3 build (H10x): old 208,000, new 181,000, measured 180,153 (next 1,000; below the 208,000 ceiling).
// 2026-12-03: raised from 181,000 to 182,000, measured 181,511. Reason: core 0.8.0-dev.3 bug hunt fixes (touch ghost click guard, gesture rebind, navigate rule, confirm label fallbacks); next 1,000, below the 208,000 ceiling.
// 2026-12-05: raised from 182,000 to 297,000 for Liquid Home 0.7 (plan 2.11): the core 0.9.0 pickers, action editor, YAML, fields, number and select, popover, badge rules, icons and strings add about 71,000 (55,000 to 88,000) on a share measured at 181,577 raw (DEPh); about 10 % over the high estimate of 269,500, rounded up to the next 1,000.
// 2026-12-06: lowered from 297,000 to 295,000 (H10x). Reason: final constants after M3 (plan 2.11); measured 294,503 (next 1,000; below the 297,000 ceiling).
// 2026-12-06: raised from 295,000 to 299,000 (M4b). Reason: vendoring liquid-core 0.9.0-dev.8 (dev.7 and dev.8 add core code: rollback by flush id with noteFlush, popover focus return and PageUp/PageDown, combobox empty commit, action editor text, actionLabel choice, modeChips minOne) measures 298,283 raw (next 1,000; above the 297,000 plan 2.11 cap, new cap 299,000).
// 2026-12-14: raised from 299,000 to 305,000 (Liquid Home 0.8). Reason: Liquid Climate cards merged (they import core's dial, cluster and menu chrome, write queue and geometry helpers) and liquid-core 0.10.0 (Polish strings); measured 304,517 raw (next 1,000).
export const MAX_CORE_RAW = 305_000;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CORE = '@decibel95/liquid-core';
const VIRTUAL = 'lh-core-fixture.virtual.js';

function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.ts$/.test(name) && !name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

/** Every runtime (non-type) name Liquid Home's src/ imports from liquid-core, per module specifier. */
export function usedCoreImports(srcDir = join(ROOT, 'src')) {
  const bySpecifier = new Map();
  const add = (spec, name) => {
    if (!bySpecifier.has(spec)) bySpecifier.set(spec, new Set());
    bySpecifier.get(spec).add(name);
  };
  for (const file of sourceFiles(srcDir)) {
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.ES2022, true);
    for (const node of sf.statements) {
      const spec = (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : '';
      if (spec !== CORE && !spec.startsWith(`${CORE}/`)) continue;
      if (ts.isImportDeclaration(node)) {
        const clause = node.importClause;
        if (!clause || clause.isTypeOnly) continue;
        if (clause.name) add(spec, 'default');
        const nb = clause.namedBindings;
        if (nb && ts.isNamespaceImport(nb)) add(spec, '*');
        if (nb && ts.isNamedImports(nb)) for (const el of nb.elements) if (!el.isTypeOnly) add(spec, (el.propertyName ?? el.name).text);
      } else if (!node.isTypeOnly) {
        if (!node.exportClause) add(spec, '*');
        else if (ts.isNamedExports(node.exportClause)) for (const el of node.exportClause.elements) if (!el.isTypeOnly) add(spec, (el.propertyName ?? el.name).text);
      }
    }
  }
  return bySpecifier;
}

function entrySource(imports) {
  const lines = [];
  for (const [spec, names] of imports) {
    for (const name of [...names].sort()) {
      if (name === '*') lines.push(`export * from '${spec}';`);
      else if (name === 'default') lines.push(`export { default as default_${spec.replace(/\W/g, '_')} } from '${spec}';`);
      else lines.push(`export { ${name} } from '${spec}';`);
    }
  }
  return lines.join('\n') + '\n';
}

async function bundle(source, external) {
  const result = await build({
    root: ROOT,
    configFile: false,
    logLevel: 'silent',
    resolve: { dedupe: ['lit', 'lit-html', 'lit-element', '@lit/reactive-element'] },
    plugins: [
      {
        name: 'lh-core-fixture',
        resolveId: (id) => (id.endsWith(VIRTUAL) ? `\0${VIRTUAL}` : null),
        load: (id) => (id === `\0${VIRTUAL}` ? source : null),
      },
    ],
    build: {
      target: 'es2022',
      write: false,
      lib: { entry: VIRTUAL, formats: ['es'], fileName: () => 'core-fixture.js' },
      rollupOptions: { external },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output);
  const chunk = outputs.find((o) => o.type === 'chunk');
  return Buffer.from(chunk.code, 'utf8');
}

/** Builds the fixture and returns the sizes (bytes). */
export async function measureCoreShare() {
  const imports = usedCoreImports();
  const source = entrySource(imports);
  const names = [...imports.values()].reduce((n, s) => n + s.size, 0);
  const noLit = await bundle(source, [/^lit(\/|$)/, /^lit-html(\/|$)/, /^lit-element(\/|$)/, /^@lit\//]);
  const withLit = await bundle(source, []);
  return {
    names,
    raw: noLit.length,
    gzip: gzipSync(noLit, { level: 9 }).length,
    rawWithLit: withLit.length,
    gzipWithLit: gzipSync(withLit, { level: 9 }).length,
  };
}

export function reportCoreShare(m) {
  console.log(
    `liquid-core share (fixture of ${m.names} imported names, Lit external): ${m.raw} bytes raw (budget ${MAX_CORE_RAW}), ${m.gzip} bytes gzip; ` +
      `with Lit bundled in: ${m.rawWithLit} raw, ${m.gzipWithLit} gzip`,
  );
  if (m.raw > MAX_CORE_RAW) {
    console.error(`Size budget exceeded: liquid-core share raw ${m.raw} > ${MAX_CORE_RAW}. Raise the budget and record the old value, the new value and the reason in the phase plan and the gates file.`);
    return false;
  }
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  measureCoreShare().then(
    (m) => process.exit(reportCoreShare(m) ? 0 : 1),
    (err) => {
      console.error(err);
      process.exit(1);
    },
  );
}
