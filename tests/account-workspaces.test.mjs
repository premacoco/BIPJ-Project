import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

test('both sign-ins open workspace pages with loadable scripts and styles', { timeout: 10000 }, async t => {
  const server = spawn(process.execPath, ['preview.mjs', '0', '--demo'], {
    cwd: new URL('../', import.meta.url), windowsHide: true
  });
  const stopped = once(server, 'exit');
  const output = createInterface({ input: server.stdout });

  try {
    let origin;
    for await (const line of output) {
      origin = line.match(/Preview available at (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
      if (origin) break;
    }
    assert.ok(origin, 'Preview started');

    // The two demo accounts share one browser cookie but have separate account URLs.
    let cookie = '';
    async function openRole(role) {
      const login = await fetch(`${origin}/api/auth/demo/${role}`, {
        method: 'POST', headers: { Origin: origin, Cookie: cookie }, redirect: 'manual'
      });
      assert.equal(login.status, 303);
      cookie = login.headers.get('set-cookie')?.split(';', 1)[0] ?? cookie;
      assert.ok(cookie);
      const destination = new URL(login.headers.get('location'), origin);
      const prefix = destination.href.slice(0, destination.href.lastIndexOf('/account/'));
      return { destination, prefix };
    }

    async function checkPage(url, heading) {
      const response = await fetch(url, { headers: { Cookie: cookie } });
      assert.equal(response.status, 200, response.url);
      const html = await response.text();
      assert.match(html, heading);
      const references = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)];
      assert.ok(references.length > 0, response.url);
      for (const [, path] of references) {
        const asset = await fetch(new URL(path, response.url), { headers: { Cookie: cookie } });
        assert.equal(asset.status, 200, asset.url);
        assert.match(asset.headers.get('content-type'), path.endsWith('.css') ? /css/ : /javascript/);
        await asset.arrayBuffer();
      }
      return { url: new URL(response.url), html };
    }

    await t.test('login, signup and password reset pages load their assets', async () => {
      for (const page of ['login', 'signup', 'forgot-password', 'verify-reset-code', 'reset-password']) {
        await checkPage(new URL('/' + page + '.html', origin), /<h1>[^<]+<\/h1>/);
      }
    });

    const sme = await openRole('sme');
    const dashboard = await checkPage(sme.destination, /<h1>Overview<\/h1>/);
    await checkPage(sme.prefix + '/business-profile.html?account=1', /<h1>Business profile<\/h1>/);
    await checkPage(new URL('./claims.html', dashboard.url), /<h1>Claims Centre<\/h1>/);

    const insurer = await openRole('insurer');
    const overview = await checkPage(insurer.destination, /<h1>Insurer overview<\/h1>/);
    await checkPage(insurer.prefix + '/account/profile', /<h1>Account<\/h1>/);
    const inbox = overview.html.match(/href="([^"]+)">Claims inbox<\/a>/)?.[1];
    const policies = overview.html.match(/href="([^"]+)">Policies<\/a>/)?.[1];
    assert.ok(inbox && policies, 'Insurer navigation links');
    await checkPage(new URL(inbox, overview.url), /Claims inbox/);
    await checkPage(new URL(policies, overview.url), /Issued policies/);

    await t.test('the SME sees the insurer decision on the same ticket', async () => {
      const headers = { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' };
      const context = await fetch(sme.prefix + '/api/auth/workspace-context.js', { headers });
      assert.equal(context.status, 200);
      const window = {};
      runInNewContext(await context.text(), { window });
      const { source } = window.ShieldSmeWorkspace.sample;
      const smeUrl = sme.prefix + '/api/preview/claim-tickets';
      const insurerUrl = insurer.prefix + '/api/insurer/claim-tickets';
      async function request(url, method, body) {
        const result = await fetch(url, { method, headers, body: JSON.stringify(body) });
        const data = await result.json();
        assert.equal(result.status, 200, data.error ?? url);
        return data;
      }

      const { tickets } = await request(insurerUrl, 'GET');
      const ticket = tickets.find(item => item.number === 'TKT-001-01');
      const { id } = ticket;
      const policyId = ticket.issuedPolicies[0].id;
      await request(smeUrl, 'PATCH', {
        action: 'record-expenses', source, ids: [id], expenses: [{ description: 'Door repair', amount: 50000 }]
      });
      await request(smeUrl, 'PATCH', {
        source, id, requestId: ticket.review.requests[0].id,
        document: { name: 'stockroom-door-repair.pdf', type: 'Repair quotation' }
      });
      await request(insurerUrl, 'PATCH', { id, status: 'In review' });
      await request(insurerUrl, 'PATCH', {
        id, status: 'Record decision', reason: 'Covered door repair',
        items: [{ allocations: [{ policyId, covered: 50000 }], reason: '' }], excesses: [{ policyId, excess: 5000 }]
      });
      const { updates } = await request(smeUrl, 'POST', { source });
      const { review } = updates.find(item => item.id === id);
      assert.equal(review.decision.approved, 45000);
      assert.equal(review.decisionReason, 'Covered door repair');
    });
  } finally {
    output.close();
    server.kill();
    await stopped;
  }
});
