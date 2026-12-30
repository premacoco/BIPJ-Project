import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { loadEnvFiles, parseEnvText } from '../backend/src/env.js';
import { createClaimAi } from '../backend/src/features/insurance-management/claim-ai.js';

test('parseEnvText and loadEnvFiles read external .env values without overwriting active env vars', () => {
  const parsed = parseEnvText(`
    # Comment line
    GROQ_API_KEY="gsk_test_secret_123"
    export GROQ_MODEL='llama-3.3-70b-versatile'
    INLINE_VAL=hello # trailing comment
  `);
  assert.equal(parsed.GROQ_API_KEY, 'gsk_test_secret_123');
  assert.equal(parsed.GROQ_MODEL, 'llama-3.3-70b-versatile');
  assert.equal(parsed.INLINE_VAL, 'hello');

  const dir = mkdtempSync(join(tmpdir(), 'shield-env-'));
  try {
    const envFile = join(dir, '.env');
    writeFileSync(envFile, 'GROQ_API_KEY=gsk_from_file\nGROQ_MODEL=custom-model\n', 'utf8');
    const target = { GROQ_MODEL: 'preset-model', EMPTY_KEY: '' };
    loadEnvFiles({ paths: [envFile], target });
    assert.equal(target.GROQ_API_KEY, 'gsk_from_file');
    assert.equal(target.GROQ_MODEL, 'preset-model');

    writeFileSync(envFile, 'EMPTY_KEY=filled_later\n', 'utf8');
    loadEnvFiles({ paths: [envFile], target, overrideEmpty: true });
    assert.equal(target.EMPTY_KEY, 'filled_later');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createClaimAi requires GROQ_API_KEY and validates Groq JSON policy routing and expenses', async () => {
  const unconfigured = createClaimAi({ env: { GROQ_API_KEY: '' }, reloadEnv: false });
  assert.equal(unconfigured.status().configured, false);
  await assert.rejects(
    () => unconfigured.analyseIncident({ description: 'Warehouse water leak' }),
    error => error.statusCode === 503 && /GROQ_API_KEY/.test(error.message)
  );

  let capturedRequest = null;
  const mockFetch = async (url, options) => {
    capturedRequest = { url, headers: options.headers, body: JSON.parse(options.body) };
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          model: 'llama-3.3-70b-versatile',
          choices: [{
            message: {
              content: JSON.stringify({
                category: 'Supply chain',
                incidentDate: '2026-12-15',
                primaryPolicyId: 'policy-delay',
                recommendedPolicyIds: ['policy-delay', 'policy-expired', 'policy-cargo', 'hallucinated-id'],
                coverageStatus: 'covered',
                routingReasoning: 'Freight & delivery delay cover directly reimburses delayed shipment revenue loss and air-freight expedite fees, whereas standard Marine cargo excludes pure delay.',
                suggestedDocumentType: 'Bill of lading or delivery record',
                expenses: [
                  { description: 'Spoiled perishable shipment revenue loss', amountSgd: 6400 },
                  { description: 'Emergency air-freight rerouting', amountSgd: '1,850.50' }
                ]
              })
            }
          }]
        };
      }
    };
  };

  const ai = createClaimAi({
    env: { GROQ_API_KEY: 'gsk_unit_test_key', GROQ_MODEL: 'llama-3.3-70b-versatile' },
    fetchImpl: mockFetch,
    reloadEnv: false
  });

  const policies = [
    { id: 'policy-cargo', number: 'POL-1', name: 'Marine cargo', insurer: 'Strait Mutual', category: 'Supply chain', limit: 75000, startsOn: '2026-01-01', renewal: '2027-03-01' },
    { id: 'policy-delay', number: 'POL-2', name: 'Freight & delivery delay cover', insurer: 'Strait Mutual', category: 'Supply chain', limit: 45000, startsOn: '2026-02-01', renewal: '2027-02-01' },
    { id: 'policy-expired', number: 'POL-3', name: 'Old transit cover', insurer: 'Harbour Assurance', category: 'Supply chain', limit: 50000, startsOn: '2025-01-01', renewal: '2025-12-31' }
  ];

  const result = await ai.analyseIncident({
    description: 'Two days ago port congestion delayed our shipment by 72 hours, causing $6,400 revenue loss and $1,850.50 air-freight rerouting.',
    today: '2026-12-17',
    policies
  });

  assert.equal(capturedRequest.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(capturedRequest.headers.Authorization, 'Bearer gsk_unit_test_key');
  assert.equal(capturedRequest.body.response_format.type, 'json_object');

  assert.equal(result.category, 'Supply chain');
  assert.equal(result.incidentDate, '2026-12-15');
  assert.equal(result.primaryPolicy.id, 'policy-delay');
  assert.deepEqual(result.recommendedPolicyIds, ['policy-delay', 'policy-cargo']);
  assert.deepEqual(result.recommendedInsurerKeys, ['strait mutual']);
  assert.equal(result.suggestedDocumentType, 'Bill of lading or delivery record');
  assert.deepEqual(result.expenses, [
    { description: 'Spoiled perishable shipment revenue loss', amountSgd: 6400, amountCents: 640000 },
    { description: 'Emergency air-freight rerouting', amountSgd: 1850.5, amountCents: 185050 }
  ]);
});

test('createClaimAi automatically falls back to an accessible Groq chat model when configured model is retired', async () => {
  const calls = [];
  const mockFetch = async (url, options = {}) => {
    calls.push({ url, body: options.body ? JSON.parse(options.body) : null });
    if (url.endsWith('/models')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            data: [
              { id: 'whisper-large-v3' },
              { id: 'meta-llama/llama-prompt-guard-2-86m' },
              { id: 'openai/gpt-oss-120b' },
              { id: 'openai/gpt-oss-20b' }
            ]
          };
        }
      };
    }
    const requestedModel = JSON.parse(options.body).model;
    if (requestedModel === 'llama-3.3-70b-versatile') {
      return {
        ok: false,
        status: 404,
        async json() {
          return {
            error: {
              code: 'model_not_found',
              message: 'The model `llama-3.3-70b-versatile` does not exist or you do not have access to it.'
            }
          };
        }
      };
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          model: requestedModel,
          choices: [{
            message: {
              content: JSON.stringify({
                category: 'Assets',
                incidentDate: '2026-12-16',
                primaryPolicyId: 'policy-1',
                recommendedPolicyIds: ['policy-1'],
                coverageStatus: 'covered',
                routingReasoning: 'Commercial property covers premises water damage.',
                suggestedDocumentType: 'Photographs of damage',
                expenses: [{ description: 'Shelving repair', amountSgd: 4000 }]
              })
            }
          }]
        };
      }
    };
  };

  const ai = createClaimAi({
    env: { GROQ_API_KEY: 'gsk_fallback_test', GROQ_MODEL: 'llama-3.3-70b-versatile' },
    fetchImpl: mockFetch,
    reloadEnv: false
  });

  const result = await ai.analyseIncident({
    description: 'Water pipe burst yesterday damaging $4,000 of shelving.',
    today: '2026-12-17',
    policies: [{
      id: 'policy-1', name: 'Commercial property', insurer: 'Harbour Assurance',
      category: 'Assets', limit: 150000, startsOn: '2026-01-01', renewal: '2027-06-01'
    }]
  });

  assert.equal(calls.length, 3);
  assert.equal(calls[0].body.model, 'llama-3.3-70b-versatile');
  assert.ok(calls[1].url.endsWith('/models'));
  assert.equal(calls[2].body.model, 'openai/gpt-oss-120b');
  assert.equal(result.model, 'openai/gpt-oss-120b');
  assert.equal(result.primaryPolicy.id, 'policy-1');
  assert.equal(ai.status().model, 'openai/gpt-oss-120b');
});

test('ClaimRecords prioritises AI-routed policies and pre-marks recommended insurers', () => {
  const context = { Date, Intl };
  context.window = context;
  const read = path => readFileSync(new URL('../frontend/' + path, import.meta.url), 'utf8');
  runInNewContext(read('shared/demo-data.js'), context);
  const state = context.ShieldDemoData.create();
  state.policies.push({
    id: 'policy-extra-assets',
    name: 'Equipment breakdown cover',
    insurer: 'Summit Digital',
    category: 'Assets',
    limit: 120000,
    startsOn: context.ShieldDemoData.dateFromToday(-60),
    renewal: context.ShieldDemoData.dateFromToday(305),
    source: 'Sample bundle checkout'
  });
  context.Shield = { state, smeWorkspace: null, refresh() {} };
  runInNewContext(read('features/insurance-management/claim-records.js'), context);

  const claim = {
    category: 'Assets',
    incidentDate: context.ShieldDemoData.dateFromToday(-1),
    aiRouting: {
      primaryPolicyId: 'policy-extra-assets',
      recommendedPolicyIds: ['policy-extra-assets'],
      recommendedInsurerKeys: ['summit digital']
    }
  };
  claim.packs = context.ClaimRecords.matchingPacks(claim);
  assert.equal(claim.packs[0].policyId, 'policy-extra-assets');
  assert.equal(claim.packs[0].aiPrimary, true);
  assert.equal(claim.packs[1].policyId, 'policy-1');
  assert.equal(claim.packs[1].aiPrimary, false);

  const recipients = context.ClaimRecords.recipients(claim);
  assert.equal(recipients[0].insurer, 'Summit Digital');
  assert.equal(recipients[0].aiRecommended, true);
  assert.equal(recipients[1].insurer, 'Harbour Assurance');
  assert.equal(recipients[1].aiRecommended, false);
});

test('preview server serves /api/ai/status and protects /api/ai/claim-assist', { timeout: 10000 }, async () => {
  const server = spawn(process.execPath, ['preview.mjs', '0', '--demo'], {
    cwd: new URL('../', import.meta.url),
    env: { ...process.env, GROQ_API_KEY: '' },
    windowsHide: true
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

    const statusRes = await fetch(`${origin}/api/ai/status`);
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.provider, 'groq');
    assert.equal(typeof statusBody.configured, 'boolean');

    const crossOriginRes = await fetch(`${origin}/api/ai/claim-assist`, {
      method: 'POST',
      headers: { Origin: 'http://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: 'Test incident' })
    });
    assert.equal(crossOriginRes.status, 403);
  } finally {
    output.close();
    server.kill();
    await stopped;
  }
});
