import { randomUUID } from 'node:crypto';

const personalEmailDomains = new Set([
  'aol.com', 'gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.co.uk', 'icloud.com', 'live.com',
  'me.com', 'msn.com', 'outlook.com', 'proton.me', 'protonmail.com', 'yahoo.com', 'yahoo.com.sg',
  'yahoo.co.uk', 'ymail.com'
]);

function emailDomain(email) {
  return email.slice(email.lastIndexOf('@') + 1).toLowerCase();
}

function validateProfile(body) {
  if (!body || ['name', 'uen', 'industry', 'website'].some(field => typeof body[field] !== 'string')) return null;
  const name = body.name.trim();
  const uen = body.uen.trim().toUpperCase();
  const industry = body.industry.trim();
  if (body.address !== undefined && typeof body.address !== 'string') return null;
  const address = body.address?.trim() ?? '';
  const website = body.website.trim();
  if (!name || name.length > 100 || !uen || uen.length > 30 || !industry ||
      industry.length > 200 || address.length > 300 || website.length > 254) {
    return null;
  }
  if (website) {
    try {
      if (!['http:', 'https:'].includes(new URL(website).protocol)) return null;
    } catch {
      return null;
    }
  }
  return { name, uen, industry, address, website };
}

export function createSmeOrganisations(findAccount) {
  const organisations = new Map();
  const requests = new Map();
  function create(ownerEmail) {
    const id = randomUUID();
    organisations.set(id, { ownerEmail, profile: null });
    return id;
  }

  function matchingOrganisationId(email) {
    const domain = emailDomain(email);
    if (personalEmailDomains.has(domain)) return null;
    let match = null;
    for (const [id, organisation] of organisations) {
      if (!organisation.profile || emailDomain(organisation.ownerEmail) !== domain) continue;
      if (match) return null;
      match = id;
    }
    return match;
  }

  function context(account) {
    const organisation = organisations.get(account?.smeOrganisationId);
    if (!organisation) return null;
    const joinPending = requests.has(account.email);
    return {
      id: account.smeOrganisationId,
      accountEmail: account.email,
      accountName: account.displayName ?? '',
      businessProfile: organisation.profile,
      canManageProfile: organisation.ownerEmail === account.email,
      joinPending,
      canRequestByDomain: !organisation.profile && !joinPending && Boolean(matchingOrganisationId(account.email))
    };
  }

  function saveProfile(account, body) {
    const workspace = context(account);
    if (!workspace?.canManageProfile) {
      return { status: 403, error: 'Log in to the SME account that owns this business profile.' };
    }
    if (workspace.joinPending) {
      return { status: 409, error: 'Cancel your join request before setting up a new SME.' };
    }
    const { id } = workspace;
    const profile = validateProfile(body);
    if (!profile) return { status: 400, error: 'Enter a business name, UEN and industry, and check the website address.' };
    if ([...organisations].some(([otherId, organisation]) => otherId !== id && organisation.profile?.uen === profile.uen)) {
      return { status: 409, error: 'This UEN already has a business profile. Choose Join using a UEN to request access.' };
    }
    organisations.get(id).profile = profile;
    return { status: 200, profile };
  }

  function requestAccess(account, body) {
    const profile = context(account);
    if (!profile?.canManageProfile || profile.businessProfile) {
      return { status: 409, error: 'Your account is already attached to a business profile.' };
    }
    if (profile.joinPending) return { status: 200, pending: true };
    let targetId;
    if (body?.byDomain === true) {
      targetId = matchingOrganisationId(account.email);
      if (!targetId) return { status: 409, error: 'No single SME matches your email domain. Choose Join using a UEN to request access.' };
    } else {
      const uen = typeof body?.uen === 'string' ? body.uen.trim().toUpperCase() : '';
      if (!uen || uen.length > 30) return { status: 400, error: 'Enter your SME’s UEN.' };
      const target = [...organisations].find(([, organisation]) => organisation.profile?.uen === uen);
      if (!target) return { status: 404, error: 'No profile was found for that UEN in this preview. Check the UEN with the person who set it up.' };
      targetId = target[0];
    }
    requests.set(account.email, {
      id: randomUUID(), email: account.email, name: account.displayName,
      fromId: account.smeOrganisationId, toId: targetId
    });
    return { status: 201, pending: true };
  }

  function listRequests(id) {
    return [...requests.values()].filter(request => request.toId === id)
      .map(({ id, email, name }) => ({ id, email, name }));
  }

  function decideRequest(organisationId, requestId, action) {
    if (!['approve', 'decline'].includes(action)) return { status: 400, error: 'Choose Approve or Decline.' };
    const request = [...requests.values()].find(item => item.id === requestId && item.toId === organisationId);
    if (!request) return { status: 404, error: 'This access request is no longer pending.' };
    const applicant = findAccount(request.email);
    if (action === 'approve') {
      if (applicant?.smeOrganisationId !== request.fromId || organisations.get(request.fromId)?.profile) {
        requests.delete(request.email);
        return { status: 409, error: 'The requester’s workspace changed. Ask them to submit a new request.' };
      }
      applicant.smeOrganisationId = organisationId;
      organisations.delete(request.fromId);
    }
    requests.delete(request.email);
    return { status: 200, requests: listRequests(organisationId) };
  }

  function cancelRequest(account) {
    requests.delete(account.email);
    return { pending: false };
  }

  return { create, context, saveProfile, requestAccess, listRequests, decideRequest, cancelRequest };
}
