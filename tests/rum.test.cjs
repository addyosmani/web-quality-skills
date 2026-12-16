// npm install --no-save --no-package-lock playwright
// npx playwright install chromium
// node --test tests/rum.test.cjs
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { join } = require('node:path');
const { test, before, after } = require('node:test');
const { chromium } = require('playwright');

const guide = readFileSync(join(__dirname, '../skills/performance/references/RUM.md'), 'utf8');
const example = guide.split('```javascript')[1].split('```')[0];
const received = [];

// Run the guide's module with a deterministic metric and real browser requests.
const server = createServer(async (req, res) => {
  if (req.url === '/rum') {
    let body = '';
    for await (const chunk of req) body += chunk;
    received.push({ body, headers: req.headers });
    return res.writeHead(204).end();
  }
  if (req.url === '/vitals.js') {
    res.setHeader('Content-Type', 'text/javascript');
    return res.end(`
      export function onCLS() {}
      export function onINP() {}
      export function onLCP(report) {
        window.emit = () => report({name: 'LCP', value: 1200, rating: 'good', id: 'metric-id'});
      }`);
  }
  res.setHeader('Content-Type', 'text/html');
  res.end(`<script type="importmap">{"imports":{"web-vitals":"/vitals.js"}}</script>
    <script type="module">${example}</script>`);
});

let browser, origin;
before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server.close();
});

async function visit(t, id, route = 'product', allowed = true) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(() => page.close());
  await page.addInitScript(({ route, allowed }) => {
    window.APP_ROUTE_NAME = route;
    if (allowed !== null) window.rumAllowed = () => allowed;
    document.cookie = 'session=fixture; Path=/';
  }, { route, allowed });
  await page.goto(`${origin}/products/${id}?q=sample-query`);
  assert.deepEqual(errors, []);
  return page;
}

async function collect(t, id) {
  const page = await visit(t, id);
  const sent = page.waitForResponse(origin + '/rum', { timeout: 5000 });
  await page.evaluate(() => window.emit());
  await sent;
  return received.at(-1);
}

test('two product IDs share a template without sending either path', async t => {
  const a = await collect(t, 'item-101');
  const b = await collect(t, 'item-202');
  assert.doesNotMatch(a.body + b.body, /item-101|item-202|sample-query/);
  for (const { body } of [a, b]) {
    const metric = JSON.parse(body);
    assert.equal(metric.route, '/products/:id');
    assert.equal(metric.value, 1200);
  }
});

test('the endpoint receives neither a Referer nor a cookie', async t => {
  const { headers: { referer, cookie } } = await collect(t, 'item-303');
  assert.deepEqual({ referer, cookie }, { referer: undefined, cookie: undefined });
});

for (const [scenario, route, allowed] of [
  ['unknown route', 'unknown', true],
  ['missing decision', 'product', null],
  ['denied', 'product', false],
  ['revoked', 'product', true],
]) {
  test(`no report when collection is blocked: ${scenario}`, async t => {
    const page = await visit(t, 'item-404', route, allowed);
    // Count attempts synchronously so a blocked report needs no sleep or timeout.
    const attempts = await page.evaluate(revoke => {
      if (revoke) window.rumAllowed = () => false;
      let calls = 0;
      navigator.sendBeacon = () => { calls++; return true; };
      window.fetch = async () => { calls++; };
      window.emit?.();
      return calls;
    }, scenario === 'revoked');
    assert.equal(attempts, 0);
  });
}
