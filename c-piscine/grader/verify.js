#!/usr/bin/env node
// Self-check: every reference solution must pass its own tests.
//   node grader/verify.js            (all)
//   node grader/verify.js q03        (only ids/units containing "q03")
const { load } = require('./content');
const { grade } = require('./grade');

(async () => {
  const filter = process.argv[2] || '';
  const { byId } = load();
  const list = [...byId.entries()].filter(([k]) => k.includes(filter));
  let bad = 0;
  let i = 0;
  const workers = Array.from({ length: 6 }, async () => {
    while (i < list.length) {
      const [key, ex] = list[i++];
      const r = await grade(ex, ex.solution);
      if (!r.ok) {
        bad++;
        console.log(`✗ ${key} [${r.stage}]\n${(r.message || '').replace(/^/gm, '    ')}`);
      } else console.log(`✓ ${key}`);
    }
  });
  await Promise.all(workers);
  console.log(`\n${list.length - bad}/${list.length} reference solutions pass`);
  process.exit(bad ? 1 : 0);
})();
