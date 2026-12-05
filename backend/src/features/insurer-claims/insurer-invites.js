import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const inviteMinutes = 10;
const lifetime = inviteMinutes * 60 * 1000;
const domainOf = email => email.slice(email.lastIndexOf('@') + 1);
const digest = code => createHash('sha256').update(code).digest();
const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function createInsurerInvites(env) {
  const organisation = env.INSURER_INVITE_ORGANISATION?.trim();
  const email = env.INSURER_INVITE_EMAIL?.trim().toLowerCase();
  const initialCode = env.INSURER_INVITE_CODE?.trim();
  const domain = env.INSURER_APPROVED_DOMAIN?.trim().toLowerCase() || (email ? domainOf(email) : '');
  const invites = new Map();

  const invalidDomain = (domain || organisation) && (!organisation || domain.length > 253 || !domainPattern.test(domain));
  const invalidStartupCode = (email || initialCode) &&
    (!email?.includes('@') || !initialCode || initialCode.length < 24 || domainOf(email) !== domain);
  if (invalidDomain || invalidStartupCode) {
    throw new Error('Configure an insurer organisation and an approved email domain. A startup invite needs an email on that domain and a code of at least 24 characters.');
  }

  function saveInvite(recipient, code) {
    invites.set(recipient, { hash: digest(code), expiresAt: Date.now() + lifetime });
  }

  if (email && initialCode) saveInvite(email, initialCode);

  function accepts(email) {
    return Boolean(organisation) && domainOf(email) === domain;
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
    if (!accepts(email)) return null;
    const code = randomBytes(24).toString('base64url');
    saveInvite(email, code);
    return code;
  }

  function matches(email, code) {
    const invite = activeInvite(email);
    return Boolean(invite) && typeof code === 'string' && timingSafeEqual(invite.hash, digest(code.trim()));
  }

  return { organisation, domain, accepts, activeInvite, issue, matches, consume: email => invites.delete(email) };
}
