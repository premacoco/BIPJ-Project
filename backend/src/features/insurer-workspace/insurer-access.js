import { randomUUID } from 'node:crypto';

export function createInsurerAccess() {
  const members = new Map();
  const owners = new Map();

  function addAccount(account, { approved = false } = {}) {
    const domain = account.organisationDomain;
    if (!owners.has(domain)) owners.set(domain, account.id);
    members.set(account.id, {
      account, status: approved || account.id === owners.get(domain) ? 'approved' : 'not-requested', requestId: null
    });
  }

  function context(account) {
    const member = members.get(account?.id);
    return member ? { status: member.status, canManageAccess: account.id === owners.get(account.organisationDomain) } : null;
  }

  function overview(account) {
    const access = context(account);
    const requests = access?.canManageAccess
      ? [...members.values()].filter(member => member.status === 'pending' &&
        member.account.organisationDomain === account.organisationDomain).map(member => ({
        id: member.requestId, name: member.account.displayName, email: member.account.email
      }))
      : [];
    return { access, requests };
  }

  function requestAccess(account) {
    const member = members.get(account?.id);
    if (!member || member.status === 'approved') {
      return { status: 409, error: 'This account does not need to request insurer access.' };
    }
    if (member.status === 'pending') return { status: 200, ...overview(account) };

    member.status = 'pending';
    member.requestId = randomUUID();
    return { status: 201, ...overview(account) };
  }

  function decideRequest(owner, body) {
    if (!context(owner)?.canManageAccess) {
      return { status: 403, error: 'The insurer account owner manages access requests.' };
    }
    if (!['approve', 'decline'].includes(body?.action)) {
      return { status: 400, error: 'Choose Approve or Decline.' };
    }
    const member = [...members.values()].find(entry => entry.status === 'pending' && entry.requestId === body.id &&
      entry.account.organisationDomain === owner.organisationDomain);
    if (!member) return { status: 404, error: 'This access request is no longer pending.' };

    member.status = body.action === 'approve' ? 'approved' : 'declined';
    member.requestId = null;
    return { status: 200, ...overview(owner) };
  }

  return { addAccount, context, overview, requestAccess, decideRequest };
}
