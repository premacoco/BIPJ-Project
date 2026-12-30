import { randomBytes } from 'node:crypto';
import { respond } from '../http.js';

const sessionCookie = 'shield_session';
const sessionSeconds = 8 * 60 * 60;

function cookie(value, maxAge = sessionSeconds) {
  return `${sessionCookie}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
}

// Each browser session can hold multiple accounts, one per workspace URL.
export function createSessions() {
  const sessions = new Map();

  function sessionToken(request) {
    return request.headers.cookie?.split(';').map(part => part.trim())
      .find(part => part.startsWith(sessionCookie + '='))?.slice(sessionCookie.length + 1);
  }

  function browserSession(request) {
    const token = sessionToken(request);
    const session = sessions.get(token);
    if (!session) return null;
    if (session.expires <= Date.now()) {
      sessions.delete(token);
      return null;
    }
    return session;
  }

  function accountFor(request, accountId) {
    const session = browserSession(request);
    if (!session) return null;
    const id = accountId ?? (session.accountsById.size === 1 ? session.accountsById.keys().next().value : null);
    return session.accountsById.get(id) ?? null;
  }

  function beginSession(request) {
    let session = browserSession(request);
    const headers = {};
    if (!session) {
      const token = randomBytes(32).toString('base64url');
      session = { accountsById: new Map(), expires: Date.now() + sessionSeconds * 1000 };
      sessions.set(token, session);
      headers['Set-Cookie'] = cookie(token);
    }
    return { session, headers };
  }

  function openAccount(session, account) {
    session.accountsById.set(account.id, account);
    const workspace = account.role === 'insurer' ? '/account/insurer/overview' : '/account/sme';
    return `/account/as/${account.id}${workspace}`;
  }

  function signIn(request, response, account, status) {
    const { session, headers } = beginSession(request);
    respond(response, status, { destination: openAccount(session, account) }, headers);
  }

  function endSession(request, response, accountId) {
    const session = browserSession(request);
    const account = accountFor(request, accountId);
    if (account) session.accountsById.delete(account.id);
    const headers = {};
    if (!session || (!session.sample && !session.demoSmeAccounts?.size && session.accountsById.size === 0)) {
      sessions.delete(sessionToken(request));
      headers['Set-Cookie'] = cookie('', 0);
    }
    respond(response, 200, { destination: '/login.html' }, headers);
  }

  function signOutEverywhere(accountId) {
    for (const session of sessions.values()) session.accountsById.delete(accountId);
  }

  return { browserSession, accountFor, beginSession, openAccount, signIn, endSession, signOutEverywhere };
}
