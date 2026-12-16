// Run with node --test tests/core-web-vitals.test.cjs
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');

const read = path => readFileSync(join(__dirname, '..', path), 'utf8');
const readme = read('README.md');
const audit = read('skills/web-quality-audit/SKILL.md');
const guide = read('skills/core-web-vitals/SKILL.md');

// One field cohort at the good cutoffs. Times are in milliseconds.
const p75 = { LCP: 2500, INP: 200, CLS: 0.1 };

for (const [source, text] of [['README', readme], ['audit checklist', audit]]) {
  test(`${source} accepts all three p75 cutoffs and rejects values just above them`, () => {
    // Apply the operators and units printed in the actual bullet points.
    const rules = {};
    for (const [, metric, op, n, unit] of text.matchAll(
      /^[-*] \*\*(LCP|INP|CLS)\b.*?(≤|<)\s*(\d+(?:\.\d+)?)(ms|s)?/gm
    )) {
      const limit = Number(n) * (unit === 's' ? 1000 : 1);
      rules[metric] = value => op === '≤' ? value <= limit : value < limit;
    }
    const outside = values => Object.keys(values).filter(key => !rules[key](values[key]));
    assert.deepEqual(outside(p75), []);
    for (const [key, value] of Object.entries(p75)) {
      const step = key === 'CLS' ? 0.001 : 1;
      assert.deepEqual(outside({ ...p75, [key]: value + step }), [key]);
    }
  });
}

for (const [source, text] of [['README', readme], ['Core Web Vitals guide', guide]]) {
  test(`${source} assigns each boundary to a single rating`, () => {
    for (const [metric, good, upper] of [
      ['LCP', '2.5s', '4s'], ['INP', '200ms', '500ms'], ['CLS', '0.1', '0.25'],
    ]) {
      const row = text.replaceAll('**', '').split(/\r?\n/).find(line => line.startsWith(`| ${metric} |`));
      const cells = row.split('|').slice(-4, -1).map(s => s.trim());
      assert.deepEqual(cells, [`≤ ${good}`, `> ${good} and ≤ ${upper}`, `> ${upper}`], metric);
    }
  });
}

test('the three-metric audit distinguishes missing field data from a failure', () => {
  const section = audit.split('### Performance')[1].split('### ')[0];
  assert.match(section, /p75|75th percentile/i);
  assert.match(section, /missing.*insufficient evidence/i);
});
