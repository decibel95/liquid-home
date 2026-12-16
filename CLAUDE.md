## QA

Level 2 (ts-vitest), recorded in `qa.json`. Run the commands through qa-run so the results are recorded:

- test: `npm test`
- typecheck: `npm run typecheck`
- validate: none
- mutation: `npm run mutation` (scope: the writer.ts and model.ts files, sensors/format.ts, selects/choice.ts, migrate.ts, cards/sheet/history.ts, locks/index.ts, weather/layout.ts, cards/weather/migrate.ts, and the Liquid Climate logic: climate/shared/writer.ts, write-queue.ts, capabilities.ts, detect/**, config.ts, domain.ts, cluster/model.ts, cluster/grouping.ts, ui/geometry.ts, ui/modes.ts and the four cards/climate-*/migrate.ts; break 82)

Run: `node ~/.claude/qa/run.mjs <test|typecheck|validate|mutation|all|show>`. Work is not done until a recorded green test run exists after the last change; a change inside the mutation scope also needs `mutation --changed <files>`.
A full mutation run takes about 5 hours at concurrency 2 (the Liquid Climate logic is 15 scope entries, 21 files, about 2825 mutants): start it detached. Liquid Home 1.0 added the 1.0 card models and writers to the scope. On GitHub it runs (`.github/workflows/mutation.yml`) only when code or tests change on main, or by hand. Module-level constants are not measured (`ignoreStatic`).
