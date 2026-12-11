import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import test from 'node:test';

test('both sign-ins open workspace pages with loadable scripts and styles', { timeout: 10000 }, async () => {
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

    async function openRole(role) {
      const login = await fetch(`${origin}/api/auth/demo/${role}`, {
        method: 'POST', headers: { Origin: origin }, redirect: 'manual'
      });
      assert.equal(login.status, 303);
      const cookie = login.headers.get('set-cookie').split(';', 1)[0];
      const destination = new URL(login.headers.get('location'), origin);
      return { cookie, destination };
    }

    async function checkPage(url, cookie, heading) {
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

    const sme = await openRole('sme');
    const dashboard = await checkPage(sme.destination, sme.cookie, /<h1>Overview<\/h1>/);
    await checkPage(new URL('./claims.html', dashboard.url), sme.cookie, /<h1>Claims Centre<\/h1>/);

    const insurer = await openRole('insurer');
    const overview = await checkPage(insurer.destination, insurer.cookie, /<h1>Insurer overview<\/h1>/);
    const inbox = overview.html.match(/href="([^"]+)">Claims inbox<\/a>/)?.[1];
    const policies = overview.html.match(/href="([^"]+)">Policies<\/a>/)?.[1];
    assert.ok(inbox && policies, 'Insurer navigation links');
    await checkPage(new URL(inbox, overview.url), insurer.cookie, /Claims inbox/);
    await checkPage(new URL(policies, overview.url), insurer.cookie, /Issued policies/);
  } finally {
    output.close();
    server.kill();
    await stopped;
  }
});
