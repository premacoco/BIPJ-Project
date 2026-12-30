import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { insurerKey } from './preview-delivery.js';

export const inviteMinutes = 10;
const lifetime = inviteMinutes * 60 * 1000;
const domainOf = email => email.slice(email.lastIndexOf('@') + 1);
const digest = code => createHash('sha256').update(code).digest();
const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function createInsurerInvites(env, { approvedInsurers = [], startupInvites = [] } = {}) {
  const organisation = env.INSURER_INVITE_ORGANISATION?.trim();
  const email = env.INSURER_INVITE_EMAIL?.trim().toLowerCase();
  const initialCode = env.INSURER_INVITE_CODE?.trim();
  const firstInviteEmail = email || startupInvites[0]?.email;
  const domain = env.INSURER_APPROVED_DOMAIN?.trim() || (organisation && firstInviteEmail ? domainOf(firstInviteEmail) : '');
  const byDomain = new Map();
  const names = new Set();
  const invites = new Map();
  const configuredInsurers = [...approvedInsurers];
  if (domain || organisation) configuredInsurers.push({ domain, organisation });

  for (const entry of configuredInsurers) {
    const domain = entry.domain?.trim().toLowerCase() ?? '';
    const organisation = entry.organisation?.trim();
    if (!organisation || domain.length > 253 || !domainPattern.test(domain)) {
      throw new Error('Each insurer needs an organisation name and a valid approved email domain.');
    }
    const name = insurerKey(organisation);
    if (byDomain.has(domain) || names.has(name)) {
      throw new Error('Each insurer must have a distinct domain and organisation name.');
    }
    byDomain.set(domain, { domain, organisation });
    names.add(name);
  }

  function saveInvite(recipient, code) {
    invites.set(recipient, { hash: digest(code), expiresAt: Date.now() + lifetime });
  }

  function organisationFor(email) {
    return byDomain.get(domainOf(email));
  }

  const initialInvites = [...startupInvites];
  if (email || initialCode) initialInvites.push({ email, code: initialCode });
  for (const invite of initialInvites) {
    const recipient = invite.email?.trim().toLowerCase();
    if (!recipient || !/^[^\s@]+@[^\s@]+$/.test(recipient) || recipient.length > 254 ||
        !organisationFor(recipient) || !invite.code || invite.code.length < 24 || invites.has(recipient)) {
      throw new Error('Each startup invite needs a distinct email on an approved insurer domain and a code of at least 24 characters.');
    }
    saveInvite(recipient, invite.code);
  }

  function activeInvite(email) {
    const invite = invites.get(email);
    if (invite && invite.expiresAt <= Date.now()) {
      invites.delete(email);
      return null;
    }
    return invite ?? null;
  }

  function issue(email) {
    if (!organisationFor(email)) return null;
    const code = randomBytes(24).toString('base64url');
    saveInvite(email, code);
    return code;
  }

  function matches(email, code) {
    const invite = activeInvite(email);
    return Boolean(invite) && typeof code === 'string' && timingSafeEqual(invite.hash, digest(code.trim()));
  }

  return {
    organisations: [...byDomain.values()], organisationFor, activeInvite, issue, matches,
    consume: email => invites.delete(email)
  };
}
