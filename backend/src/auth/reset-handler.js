import { randomBytes } from 'node:crypto';
import { readBody, respond } from '../http.js';
import { deriveKey, emailFrom, validPassword } from './credentials.js';
import { createPasswordResets, resetMinutes } from './password-resets.js';

export function createResetHandler({ demoEnabled, registeredAccount, sessions }) {
  const { browserSession, beginSession, signIn, signOutEverywhere } = sessions;
  const passwordResets = createPasswordResets();

  function replaceAccountPassword(account, salt, key) {
    account.salt = salt;
    account.key = key;
    signOutEverywhere(account.id);
  }

  function accountForSampleReset(request, email) {
    const session = browserSession(request);
    const account = registeredAccount(request, email);
    if (account && (session?.sample?.signupAccounts.get(email) === account || session?.demoSmeAccounts?.has(account.id))) {
      return account;
    }
  }

  async function handleSamplePasswordReset(request, response, path, body, email, account) {
    // Keep simulated codes in the current browser session and separate from issued codes.
    const accountKey = account?.id ?? email;
    if (path.endsWith('/request')) {
      const { session, headers } = beginSession(request);
      session.samplePasswordResets ??= createPasswordResets({ sample: true });
      const { id } = session.samplePasswordResets.issue(accountKey);
      respond(response, 202, { requestId: id, sample: true }, headers);
      return;
    }

    const session = browserSession(request);
    const resets = session?.samplePasswordResets;
    if (path.endsWith('/verify')) {
      const token = resets?.verify(accountKey, body.requestId);
      if (token) respond(response, 200, { resetToken: token });
      else respond(response, 400, { error: 'Request a new sample reset to continue.' });
      return;
    }

    const challenge = resets?.authorise(accountKey, body.requestId, body.resetToken);
    if (!challenge) {
      respond(response, 400, { error: 'Request a new sample reset to continue.' });
      return;
    }
    const salt = account ? randomBytes(16) : null;
    const key = salt ? await deriveKey(body.password, salt, 64) : null;
    if (browserSession(request) !== session || session.samplePasswordResets !== resets ||
        accountForSampleReset(request, email) !== account ||
        !resets.consume(accountKey, challenge)) {
      respond(response, 400, { error: 'Request a new sample reset to continue.' });
      return;
    }
    if (account) {
      replaceAccountPassword(account, salt, key);
      signIn(request, response, account, 200);
      return;
    }
    respond(response, 200, { destination: '/login.html?samplePasswordReset=1' });
  }

  async function handlePasswordReset(request, response, path, origin) {
    if (request.method !== 'POST') {
      respond(response, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
      return;
    }
    if (request.headers.origin !== origin) {
      respond(response, 403, { error: 'Open Forgot password from the preview login page.' });
      return;
    }
    const body = await readBody(request);
    const email = emailFrom(body?.email);
    if (!email) {
      respond(response, 400, { error: 'Enter a valid email address.' });
      return;
    }
    const { code, requestId, resetToken, password, confirmPassword } = body;
    if (path.endsWith('/complete') && (!validPassword(password) || password !== confirmPassword)) {
      respond(response, 400, { error: 'Enter matching passwords between 6 and 128 characters.' });
      return;
    }
    const account = registeredAccount(request, email);
    if (demoEnabled) {
      const sampleAccount = accountForSampleReset(request, email);
      const sampleRequest = !account || Boolean(sampleAccount);
      if (path.endsWith('/request') ? sampleRequest : body.sample === true) {
        await handleSamplePasswordReset(request, response, path, body, email, sampleAccount);
        return;
      }
    }
    const accountKey = account?.id ?? email;
    if (path.endsWith('/request')) {
      const { id, code, cooldownSeconds } = passwordResets.issue(accountKey);
      if (cooldownSeconds) {
        respond(response, 429, {
          error: `Please wait ${cooldownSeconds} seconds before requesting another reset code, or enter the code already issued.`
        });
        return;
      }
      if (account && code) {
        console.log(`Password reset email for ${email} (${resetMinutes} minutes)`);
        console.log(`Reset code: ${code}`);
      }
      respond(response, 202, { requestId: id });
      return;
    }

    if (path.endsWith('/verify')) {
      const token = account && typeof code === 'string' && /^\d{6}$/.test(code) &&
        passwordResets.verify(accountKey, requestId, code);
      if (token) respond(response, 200, { resetToken: token });
      else respond(response, 400, { error: 'The code is incorrect or expired. Request a new code if needed.' });
      return;
    }
    const challenge = account && passwordResets.authorise(accountKey, requestId, resetToken);
    if (!challenge) {
      respond(response, 400, { error: 'Your reset session has expired. Request a new code.' });
      return;
    }
    const salt = randomBytes(16);
    const key = await deriveKey(password, salt, 64);
    if (registeredAccount(request, email) !== account || !passwordResets.consume(accountKey, challenge)) {
      respond(response, 409, { error: 'Your reset session has expired or already been used. Request a new code.' });
      return;
    }
    replaceAccountPassword(account, salt, key);
    respond(response, 200, { destination: '/login.html?reset=1' });
  }

  return handlePasswordReset;
}
