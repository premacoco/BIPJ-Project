import { loadEnvFiles } from '../../env.js';

export const defaultGroqModel = 'openai/gpt-oss-120b';
const groqChatUrl = 'https://api.groq.com/openai/v1/chat/completions';
const groqModelsUrl = 'https://api.groq.com/openai/v1/models';
const nonChatModelPattern = /(?:whisper|orpheus|tts|playai|guard|safeguard|embed|rerank|vision-preview)/i;
const preferredModelOrder = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b'
];

const categories = ['Cyber', 'Supply chain', 'Assets', 'Liability'];
const claimDocumentTypes = {
  Cyber: ['Incident timeline and affected systems', 'Incident response report', 'Recovery invoices or cost estimates'],
  'Supply chain': ['Commercial invoice', 'Bill of lading or delivery record', 'Photos or records of the affected goods'],
  Assets: ['Photographs of damage', 'Asset inventory or proof of ownership', 'Repair or replacement quotations'],
  Liability: ['Medical or injury report', 'Incident witness statement', 'MOM work injury or third-party notice']
};

function todayIso() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function validIsoDate(value, maxDate) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return false;
  if (value < '2000-01-01') return false;
  return !maxDate || value <= maxDate;
}

function insurerKey(name) {
  const key = String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const previousLabel = /^(harbour assurance|strait mutual|summit digital)(?: demo| \(demo\))$/.exec(key);
  return previousLabel?.[1] ?? key;
}

function sanitizePolicies(rawPolicies) {
  if (!Array.isArray(rawPolicies)) return [];
  return rawPolicies.slice(0, 50).flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const id = String(item.id ?? '').trim().slice(0, 80);
    const name = String(item.name ?? '').trim().slice(0, 140);
    const insurer = String(item.insurer ?? '').trim().slice(0, 100);
    const category = categories.includes(item.category) ? item.category : null;
    if (!id || !name || !insurer || !category) return [];
    const limit = Number.isFinite(Number(item.limit)) ? Math.max(0, Number(item.limit)) : 0;
    const startsOn = validIsoDate(item.startsOn) ? item.startsOn : '2000-01-01';
    const renewal = validIsoDate(item.renewal) ? item.renewal : '2099-12-31';
    const cancelledOn = validIsoDate(item.cancelledOn) ? item.cancelledOn : null;
    const number = typeof item.number === 'string' ? item.number.trim().slice(0, 60) : '';
    const clauses = Array.isArray(item.clauses)
      ? item.clauses.slice(0, 8).map(clause => String(clause ?? '').trim().slice(0, 220)).filter(Boolean)
      : [];
    const exclusions = typeof item.exclusions === 'string' ? item.exclusions.trim().slice(0, 260) : '';
    return [{ id, number, name, insurer, category, limit, startsOn, renewal, cancelledOn, clauses, exclusions }];
  });
}

function policyMatchesIncident(policy, category, incidentDate) {
  return policy.category === category &&
    policy.startsOn <= incidentDate &&
    incidentDate <= policy.renewal &&
    (!policy.cancelledOn || incidentDate < policy.cancelledOn);
}

function sanitizeExpenses(rawExpenses) {
  if (!Array.isArray(rawExpenses)) return [];
  return rawExpenses.slice(0, 10).flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const description = String(item.description ?? '').trim().slice(0, 140);
    if (!description) return [];
    const numeric = item.amountSgd === null || item.amountSgd === undefined || item.amountSgd === ''
      ? null
      : Number(String(item.amountSgd).replace(/[$,\sSGDsgd]/g, ''));
    const validAmount = Number.isFinite(numeric) && numeric > 0 && numeric <= 999_999_999.99;
    const amountCents = validAmount ? Math.round(numeric * 100) : null;
    const amountSgd = amountCents !== null ? Number((amountCents / 100).toFixed(2)) : null;
    return [{ description, amountSgd, amountCents }];
  });
}

function extractJsonObject(text) {
  const withoutThink = String(text ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  try {
    return JSON.parse(withoutThink);
  } catch {
    const start = withoutThink.indexOf('{');
    const end = withoutThink.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(withoutThink.slice(start, end + 1));
    }
    throw new Error('The AI service returned an unreadable response. Try again.');
  }
}

function selectBestAvailableChatModel(modelIds, excludedModel) {
  const candidates = modelIds
    .filter(id => typeof id === 'string' && id !== excludedModel && !nonChatModelPattern.test(id));
  if (!candidates.length) return null;
  for (const preferred of preferredModelOrder) {
    if (candidates.includes(preferred)) return preferred;
  }
  return candidates.find(id => /gpt-oss|llama|qwen|deepseek|gemma|mixtral/i.test(id)) ?? candidates[0];
}

export function createClaimAi({
  env = process.env,
  fetchImpl = globalThis.fetch,
  reloadEnv = env === process.env
} = {}) {
  let discoveredFallbackModel = null;

  function resolveConfig() {
    if (reloadEnv) {
      const fromDisk = loadEnvFiles({ target: env, overrideEmpty: true });
      if (fromDisk.GROQ_MODEL) env.GROQ_MODEL = fromDisk.GROQ_MODEL;
    }
    const apiKey = String(env.GROQ_API_KEY ?? '').trim();
    const configuredModel = String(env.GROQ_MODEL ?? '').trim() || defaultGroqModel;
    const model = discoveredFallbackModel || configuredModel;
    return { apiKey, model, configured: Boolean(apiKey) };
  }

  async function discoverAccessibleModel(apiKey, failedModel) {
    try {
      const response = await fetchImpl(groqModelsUrl, {
        headers: { Authorization: `Bearer ${apiKey}` }
      });
      if (!response.ok) return null;
      const body = await response.json().catch(() => null);
      const ids = Array.isArray(body?.data) ? body.data.map(entry => entry?.id) : [];
      return selectBestAvailableChatModel(ids, failedModel);
    } catch {
      return null;
    }
  }

  async function requestChatCompletion({ apiKey, model, systemPrompt, userPrompt, useJsonFormat = true }) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const response = await fetchImpl(groqChatUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_completion_tokens: 2048,
          ...(useJsonFormat ? { response_format: { type: 'json_object' } } : {}),
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        }),
        signal: controller.signal
      });
      const body = await response.json().catch(() => null);
      return { response, body };
    } catch (networkError) {
      const error = new Error(
        networkError?.name === 'AbortError'
          ? 'Groq AI request timed out. Please try again.'
          : 'Could not reach the Groq API. Check your internet connection and try again.'
      );
      error.statusCode = 502;
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  function status() {
    const { configured, model } = resolveConfig();
    return { configured, provider: 'groq', model };
  }

  async function analyseIncident(payload) {
    const { apiKey, model } = resolveConfig();
    if (!apiKey) {
      const error = new Error('GROQ_API_KEY is not configured. Add GROQ_API_KEY=gsk_... to your .env file and try again.');
      error.statusCode = 503;
      throw error;
    }
    if (typeof fetchImpl !== 'function') {
      const error = new Error('Server fetch is unavailable in this Node environment.');
      error.statusCode = 500;
      throw error;
    }

    const description = typeof payload?.description === 'string' ? payload.description.trim() : '';
    if (!description) {
      const error = new Error('Enter what was impacted before running AI claim routing.');
      error.statusCode = 400;
      throw error;
    }
    if (description.length > 1500) {
      const error = new Error('Keep the incident description under 1,500 characters.');
      error.statusCode = 400;
      throw error;
    }

    const today = validIsoDate(payload?.today) ? payload.today : todayIso();
    const fallbackDate = validIsoDate(payload?.incidentDateHint, today) ? payload.incidentDateHint : today;
    const policies = sanitizePolicies(payload?.policies);

    const systemPrompt = [
      'You are an insurance claims triage and routing assistant for Singapore SMEs using SME Shield AI.',
      `Today's date is ${today}.`,
      'Analyse the SME incident description against their existing recorded policies and output a single valid JSON object matching this exact structure:',
      '{',
      '  "category": "Cyber" | "Supply chain" | "Assets" | "Liability",',
      '  "incidentDate": "YYYY-MM-DD",',
      '  "primaryPolicyId": "string or null",',
      '  "recommendedPolicyIds": ["ordered list of matching policy ids, best match first"],',
      '  "coverageStatus": "covered" | "partial" | "unmatched",',
      '  "routingReasoning": "1-3 concise sentences explaining which policy/insurer best covers this incident (citing specific cover, clauses, limits or exclusions), or explaining the coverage gap if no existing policy matches.",',
      '  "suggestedDocumentType": "exact document type string from the allowed list for the chosen category",',
      '  "expenses": [{ "description": "concise expense item", "amountSgd": 1234.50 or null }]',
      '}',
      '',
      'Rules:',
      '1. Category definitions:',
      '   - "Cyber": ransomware, data breach, phishing, POS/e-commerce cyberattack, third-party SaaS/cloud/IT outage.',
      '   - "Supply chain": goods in transit damage, marine cargo loss, delayed shipment, freight rerouting, supplier interruption.',
      '   - "Assets": premises property damage (fire, water leak, burst pipe), equipment/machinery breakdown, warehouse stock or contents damage.',
      '   - "Liability": employee work injury (WICA), customer/visitor injury, third-party property damage or legal liability.',
      `2. Resolve relative dates (e.g. "yesterday", "last Tuesday", "3 days ago") against today (${today}). If no date is mentioned, use "${fallbackDate}". Never output a date after ${today}.`,
      '3. A policy can only be recommended if its category matches the incident category, it is active on incidentDate (startsOn <= incidentDate <= renewal and not cancelled on or before incidentDate), and its cover/clauses fit the loss. Rank the most specific matching policy first (e.g. rank a freight delay policy above general cargo for pure delivery delays, or equipment breakdown above general property if specific). If no policy matches, return primaryPolicyId: null, recommendedPolicyIds: [], and coverageStatus: "unmatched".',
      '4. Extract every financial cost or damaged item mentioned into "expenses". Convert shorthand like "$4.2k" to 4200. If no dollar figure is stated for an impacted item, include the item description with "amountSgd": null (up to 3 items).',
      `5. Allowed suggestedDocumentType values by category: ${JSON.stringify(claimDocumentTypes)}.`
    ].join('\n');

    const userPrompt = JSON.stringify({
      incidentDescription: description,
      existingPolicies: policies.map(policy => ({
        id: policy.id,
        policyNumber: policy.number || undefined,
        name: policy.name,
        insurer: policy.insurer,
        category: policy.category,
        limitSgd: policy.limit,
        startsOn: policy.startsOn,
        renewal: policy.renewal,
        cancelledOn: policy.cancelledOn || undefined,
        clauses: policy.clauses.length ? policy.clauses : undefined,
        exclusions: policy.exclusions || undefined
      }))
    }, null, 2);

    let activeModel = model;
    let { response: groqResponse, body: rawBody } = await requestChatCompletion({
      apiKey, model: activeModel, systemPrompt, userPrompt, useJsonFormat: true
    });

    const errorCode = rawBody?.error?.code ?? '';
    const errorMsg = rawBody?.error?.message ?? '';
    const modelUnavailable = !groqResponse.ok && (
      groqResponse.status === 404 ||
      errorCode === 'model_not_found' ||
      errorCode === 'model_decommissioned' ||
      /does not exist or you do not have access|decommissioned/i.test(errorMsg)
    );
    if (modelUnavailable) {
      const fallbackModel = await discoverAccessibleModel(apiKey, activeModel);
      if (fallbackModel) {
        discoveredFallbackModel = fallbackModel;
        activeModel = fallbackModel;
        ({ response: groqResponse, body: rawBody } = await requestChatCompletion({
          apiKey, model: activeModel, systemPrompt, userPrompt, useJsonFormat: true
        }));
      }
    }

    if (!groqResponse.ok && groqResponse.status === 400 && /response_format|json_validate_failed/i.test(rawBody?.error?.message ?? '')) {
      ({ response: groqResponse, body: rawBody } = await requestChatCompletion({
        apiKey, model: activeModel, systemPrompt, userPrompt, useJsonFormat: false
      }));
    }

    if (!groqResponse.ok) {
      const upstreamMessage = rawBody?.error?.message || `Groq API error (HTTP ${groqResponse.status}).`;
      const error = new Error(
        groqResponse.status === 401
          ? 'Invalid GROQ_API_KEY in .env. Check your Groq API key and try again.'
          : upstreamMessage
      );
      error.statusCode = groqResponse.status === 401 ? 401 : 502;
      throw error;
    }

    const content = rawBody?.choices?.[0]?.message?.content;
    if (!content) {
      const error = new Error('Groq AI returned an empty completion.');
      error.statusCode = 502;
      throw error;
    }

    const parsed = extractJsonObject(content);

    const pickedPolicy = policies.find(policy => policy.id === parsed.primaryPolicyId);
    const category = categories.includes(parsed.category)
      ? parsed.category
      : (pickedPolicy?.category ?? 'Assets');
    const incidentDate = validIsoDate(parsed.incidentDate, today) ? parsed.incidentDate : fallbackDate;

    const eligiblePolicies = policies.filter(policy => policyMatchesIncident(policy, category, incidentDate));
    const eligibleById = new Map(eligiblePolicies.map(policy => [policy.id, policy]));

    const orderedRecommendedIds = [];
    const candidateIds = [
      ...(parsed.primaryPolicyId ? [parsed.primaryPolicyId] : []),
      ...(Array.isArray(parsed.recommendedPolicyIds) ? parsed.recommendedPolicyIds : [])
    ];
    for (const id of candidateIds) {
      if (eligibleById.has(id) && !orderedRecommendedIds.includes(id)) {
        orderedRecommendedIds.push(id);
      }
    }
    if (!orderedRecommendedIds.length && eligiblePolicies.length) {
      const bestByLimit = [...eligiblePolicies].sort((a, b) => b.limit - a.limit)[0];
      orderedRecommendedIds.push(bestByLimit.id);
    }

    const primaryPolicy = orderedRecommendedIds.length ? eligibleById.get(orderedRecommendedIds[0]) : null;
    const recommendedPolicies = orderedRecommendedIds.map(id => eligibleById.get(id));
    const otherEligiblePolicies = eligiblePolicies.filter(policy => !orderedRecommendedIds.includes(policy.id));

    const recommendedInsurers = [];
    const recommendedInsurerKeys = [];
    for (const policy of recommendedPolicies) {
      const key = insurerKey(policy.insurer);
      if (key && !recommendedInsurerKeys.includes(key)) {
        recommendedInsurerKeys.push(key);
        recommendedInsurers.push(policy.insurer);
      }
    }

    const expenses = sanitizeExpenses(parsed.expenses);
    const totalClaimedCents = expenses.reduce((sum, item) => sum + (item.amountCents ?? 0), 0);
    const totalRecommendedLimitCents = recommendedPolicies.reduce((sum, policy) => sum + Math.round(policy.limit * 100), 0);

    let coverageStatus = ['covered', 'partial', 'unmatched'].includes(parsed.coverageStatus)
      ? parsed.coverageStatus
      : (recommendedPolicies.length ? 'covered' : 'unmatched');
    if (!recommendedPolicies.length) {
      coverageStatus = 'unmatched';
    } else if (totalClaimedCents > 0 && totalClaimedCents > totalRecommendedLimitCents) {
      coverageStatus = 'partial';
    }

    const allowedDocs = claimDocumentTypes[category] ?? [];
    const suggestedDocumentType = allowedDocs.includes(parsed.suggestedDocumentType)
      ? parsed.suggestedDocumentType
      : (allowedDocs[0] ?? 'General supporting document');

    const defaultReasoning = primaryPolicy
      ? `Routed to ${primaryPolicy.name} (${primaryPolicy.insurer}) as it is active on ${incidentDate} under ${category}.`
      : `No active ${category.toLowerCase()} policy was in force on ${incidentDate}. Consider saving this incident as a draft and reviewing coverage options.`;
    const hallucinatedPrimary = Boolean(parsed.primaryPolicyId && !primaryPolicy);
    const routingReasoning = !hallucinatedPrimary && typeof parsed.routingReasoning === 'string' && parsed.routingReasoning.trim()
      ? parsed.routingReasoning.trim().slice(0, 600)
      : defaultReasoning;

    return {
      provider: 'groq',
      model: rawBody?.model || activeModel,
      category,
      incidentDate,
      coverageStatus,
      primaryPolicy: primaryPolicy ? {
        id: primaryPolicy.id,
        number: primaryPolicy.number,
        name: primaryPolicy.name,
        insurer: primaryPolicy.insurer,
        limit: primaryPolicy.limit
      } : null,
      recommendedPolicyIds: orderedRecommendedIds,
      recommendedPolicies: recommendedPolicies.map(policy => ({
        id: policy.id,
        number: policy.number,
        name: policy.name,
        insurer: policy.insurer,
        limit: policy.limit
      })),
      otherEligiblePolicyIds: otherEligiblePolicies.map(policy => policy.id),
      recommendedInsurers,
      recommendedInsurerKeys,
      routingReasoning,
      suggestedDocumentType,
      expenses
    };
  }

  return { status, analyseIncident };
}
