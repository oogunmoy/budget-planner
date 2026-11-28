// Runs the engine tests in Node (used by CI): node tests/run-node.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const context = vm.createContext({ console });
for (const file of ['../js/tax-data.js', '../js/engine.js', '../js/reminders.js', '../js/sync-core.js', 'engine.test.js', 'sync.test.js', 'reminders.test.js']) {
    vm.runInContext(readFileSync(join(here, file), 'utf8'), context, { filename: file });
}

const results = context.BUDGET_TESTS.run();
let failed = 0;
for (const r of results) {
    if (r.ok) console.log(`  ✓ ${r.name}`);
    else { failed++; console.log(`  ✗ ${r.name}\n      ${r.error}`); }
}
console.log(`\n${results.length - failed}/${results.length} tests passed`);
process.exit(failed ? 1 : 0);
