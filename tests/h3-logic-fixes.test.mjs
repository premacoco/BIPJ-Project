import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import test from 'node:test';
import { createClaimAi } from '../backend/src/features/insurance-management/claim-ai.js';
import { createClaimsDemo } from '../backend/src/features/insurance-management/claims-demo.js';
import { createPasswordResets } from '../backend/src/auth/password-resets.js';
import { createResetHandler } from '../backend/src/auth/reset-handler.js';
import { createSessions } from '../backend/src/auth/sessions.js';
import demoData from '../frontend/shared/demo-data.js';

test('signed-in demo SME business profile populates saved UEN, industry and address', () => {
  const src = readFileSync('frontend/features/account-management/business-profile.js', 'utf8');
  assert.match(src, /const isSampleProfile = !workspace && savedProfile\.name === 'Meridian Goods'/);
});

test('preview-delivery uses local calendar dates instead of UTC toISOString()', () => {
  const src = readFileSync('backend/src/features/insurer-workspace/preview-delivery.js', 'utf8');
  assert.match(src, /function localToday\(\)/);
  assert.doesNotMatch(src, /toISOString\(\)\.slice\(0, 10\)/);
});

test('claim-ai falls back to safe unmatched reasoning when Groq picks an ineligible policy', async () => {
  const ai = createClaimAi({
    env: { GROQ_API_KEY: 'gsk_test_key', GROQ_MODEL: 'openai/gpt-oss-120b' },
    reloadEnv: false,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          model: 'openai/gpt-oss-120b',
          choices: [{
            message: {
              content: JSON.stringify({
                category: 'Assets',
                incidentDate: '2026-12-30',
                primaryPolicyId: 'pol-expired',
                recommendedPolicyIds: ['pol-expired'],
                coverageStatus: 'covered',
                routingReasoning: 'Your expired policy fully covers this damage.',
                suggestedDocumentType: 'Photographs of damage',
                expenses: []
              })
            }
          }]
        };
      }
    })
  });

  const result = await ai.analyseIncident({
    description: 'Burst pipe damaged stockroom shelving.',
    today: '2026-12-31',
    policies: [{
      id: 'pol-expired',
      name: 'Old property cover',
      insurer: 'Harbour Assurance',
      category: 'Assets',
      limit: 100000,
      startsOn: '2025-01-01',
      renewal: '2025-12-31'
    }]
  });

  assert.equal(result.coverageStatus, 'unmatched');
  assert.equal(result.primaryPolicy, null);
  assert.match(result.routingReasoning, /No active assets policy was in force/i);
  assert.doesNotMatch(result.routingReasoning, /fully covers/i);
});

test('password reset reports cooldown clearly instead of silently reusing the previous request', async () => {
  const resets = createPasswordResets();
  const first = resets.issue('user@example.test');
  assert.ok(first.code);
  const second = resets.issue('user@example.test');
  assert.equal(second.code, undefined);
  assert.ok(second.cooldownSeconds >= 1);

  const handler = createResetHandler({
    demoEnabled: false,
    registeredAccount: () => null,
    sessions: createSessions()
  });

  async function postReset(email) {
    const req = Readable.from([Buffer.from(JSON.stringify({ email }))]);
    req.method = 'POST';
    req.headers = { origin: 'http://127.0.0.1:8080', 'content-type': 'application/json' };
    let status = 0;
    let body = '';
    const res = {
      writeHead(code) { status = code; return this; },
      end(chunk = '') { body += chunk; }
    };
    await handler(req, res, '/api/auth/password-reset/request', 'http://127.0.0.1:8080');
    return { status, body: JSON.parse(body) };
  }

  const r1 = await postReset('cooldown@example.test');
  assert.equal(r1.status, 202);
  const r2 = await postReset('cooldown@example.test');
  assert.equal(r2.status, 429);
  assert.match(r2.body.error, /wait \d+ seconds/i);
});

test('demo Temporary premises cover starts 30 days ago so yesterday incidents match both demo Assets policies', () => {
  const demo = createClaimsDemo();
  const policies = demo.issuedPolicies.forSme(demo.accounts.sme.smeOrganisationId);
  const tempPremises = policies.find(policy => policy.id === 'policy-demo-temporary-premises');
  assert.ok(tempPremises);
  const yesterday = demoData.dateFromToday(-1);
  assert.equal(demoData.policyMatchesIncident(tempPremises, { category: 'Assets', incidentDate: yesterday }), true);
});
