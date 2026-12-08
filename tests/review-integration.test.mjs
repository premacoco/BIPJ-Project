import { readFileSync, readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
let server;
let origin;
before(async () => {
  server = spawn(process.execPath, ['preview.mjs', '0'], { cwd: root, windowsHide: true });
  origin = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Preview startup timed out')), 10000);
    server.once('error', error => { clearTimeout(timeout); reject(error); });
    server.once('exit', code => { clearTimeout(timeout); reject(new Error('Preview exited: ' + code)); });
    server.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/Preview available at (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
  });
});
after(async () => {
  if (server && server.exitCode === null) {
    const stopped = once(server, 'exit');
    server.kill();
    await stopped;
  }
});

test('tracker page and every referenced script/style are served by the existing preview', async () => {
  const url = origin + '/features/review-renewal/index.html';
  const response = await fetch(url);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Business Change Tracker/);
  const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(match => match[1]);
  assert.ok(assets.length >= 8);
  await Promise.all(assets.map(async path => {
    const asset = await fetch(new URL(path, url));
    assert.equal(asset.status, 200, path);
    assert.match(asset.headers.get('content-type'), path.endsWith('.js') ? /javascript/ : /css/);
  }));
});
test('every existing shared-state page loads the monitor first and has no stale feature links', () => {
  function walk(directory) {
    return readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(directory + '/' + entry.name) : [directory + '/' + entry.name]);
  }
  for (const file of walk(root + '/frontend').filter(file => file.endsWith('.html'))) {
    const html = readFileSync(file, 'utf8');
    if (!html.includes('shared/main.js')) continue;
    assert.ok(html.indexOf('shared/review-monitor.js') >= 0, file);
    assert.ok(html.indexOf('shared/review-monitor.js') < html.indexOf('shared/main.js'), file);
    assert.equal((html.match(/shared\/review-monitor.js/g) || []).length, 1, file);
    assert.ok(!html.includes('features/reviews-alerts/'), file);
  }
});
test('shared-state startup persists a due reminder and supplies it to the existing bell', () => {
  const saved = new Map();
  let bellRecords = [];
  const context = {
    crypto: webcrypto, Date, Intl, structuredClone,
    localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
    document: { body: { dataset: { root: '../../', page: 'reviews' } }, getElementById: () => null,
      querySelectorAll: () => [], dispatchEvent() {}, addEventListener() {} },
    CustomEvent: class { constructor(type) { this.type = type; } },
    addEventListener() {}, setInterval() {},
    ShieldShell: { render: (_root, _page, _name, options) => {
      bellRecords = options.reviews;
      return {
        updateTickets: (_claims, reviews) => { bellRecords = reviews; },
        updateCart: () => {}
      };
    } }
  };
  context.window = context;
  for (const file of ['demo-data.js', 'review-monitor.js']) runInNewContext(readFileSync(root + '/frontend/shared/' + file, 'utf8'), context);
  const state = context.ShieldDemoData.create();
  state.reminder.date = '2000-01-01';
  saved.set('sme-shield-demo-v1', JSON.stringify(state));
  runInNewContext(readFileSync(root + '/frontend/shared/main.js', 'utf8'), context);
  assert.equal(bellRecords.length, 1);
  assert.equal(bellRecords[0].type, 'periodic');
  assert.equal(JSON.parse(saved.get('sme-shield-demo-v1')).reviewMonitor.notifications.length, 1);
  context.Shield.refresh();
  assert.equal(context.Shield.state.reviewMonitor.notifications.length, 1);
  const updated = { ...context.Shield.state.reviewMonitor.business, equipment: 200000 };
  context.ShieldReview.confirm(context.Shield.state, updated, 'Manual check-in');
  assert.equal(context.Shield.save(), true);
  assert.ok(context.Shield.state.reviewMonitor.assessment.gaps.length > 0);
  assert.equal(context.Shield.state.changes.at(-1).updated, 200000);
  assert.ok(bellRecords.some(notification => notification.type === 'gap'));
  context.Shield.refresh();
  assert.equal(context.Shield.state.reviewMonitor.business.equipment, 200000);
  assert.ok(context.Shield.state.reviewMonitor.assessment);
  assert.equal(context.Shield.state.changes.at(-1).updated, 200000);
});

test('insurer pages can use shared workspace helpers without starting the SME review monitor', () => {
  const context = {
    document: { body: { dataset: {} }, getElementById: () => null },
    localStorage: { getItem: () => null, setItem: () => assert.fail('Insurer startup should not save SME review data') },
    ShieldShell: { render: () => undefined }
  };
  context.window = context;
  for (const file of ['demo-data.js', 'main.js']) {
    runInNewContext(readFileSync(root + '/frontend/shared/' + file, 'utf8'), context);
  }
  assert.equal(context.Shield.escape('<claim>'), '&lt;claim&gt;');
  assert.equal(context.Shield.state.reviewMonitor, undefined);
});
