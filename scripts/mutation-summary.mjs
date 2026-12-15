#!/usr/bin/env node
/**
 * Prints a compact markdown mutation score summary for the GitHub job summary.
 * Usage: node scripts/mutation-summary.mjs [reports/mutation/mutation.json]
 *
 * Score = (Killed + Timeout) / (Killed + Timeout + Survived + NoCoverage), the Stryker definition; other statuses
 * (Ignored, errors) are left out. A missing report prints one line and exits 0.
 */
import { existsSync, readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'reports/mutation/mutation.json';
if (!existsSync(file)) {
  console.log('Mutation score: no report (mutation.json missing)');
  process.exit(0);
}
const files = JSON.parse(readFileSync(file, 'utf8')).files;
const rows = [];
let det = 0;
let tot = 0;
for (const [name, entry] of Object.entries(files)) {
  let d = 0;
  let u = 0;
  for (const m of entry.mutants) {
    if (m.status === 'Killed' || m.status === 'Timeout') d++;
    else if (m.status === 'Survived' || m.status === 'NoCoverage') u++;
  }
  det += d;
  tot += d + u;
  rows.push([name, d, u]);
}
const pct = (d, t) => (t ? ((d / t) * 100).toFixed(2) : '100.00');
rows.sort((a, b) => Number(pct(a[1], a[1] + a[2])) - Number(pct(b[1], b[1] + b[2])));
const out = [
  `## Mutation score: ${pct(det, tot)}%`,
  '',
  `${det} of ${tot} mutants detected. The full report is the \`mutation-report\` artifact.`,
  '',
  '| File | Score | Survived or uncovered |',
  '| --- | ---: | ---: |',
];
for (const [name, d, u] of rows) out.push(`| \`${name}\` | ${pct(d, d + u)}% | ${u} |`);
console.log(out.join('\n'));
