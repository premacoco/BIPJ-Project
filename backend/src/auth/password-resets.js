import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';

export const resetMinutes = 10;
const lifetime = resetMinutes * 60 * 1000;
const resendDelay = 60 * 1000;
const maxAttempts = 5;

export function createPasswordResets({ sample = false } = {}) {
  const requests = new Map();
  const secret = randomBytes(32);
  const digest = (id, code) => createHmac('sha256', secret).update(`${id}:${code}`).digest();

  function issue(accountKey) {
    const now = Date.now();
    for (const [key, request] of requests) {
      if (request.expiresAt <= now) requests.delete(key);
    }
    const previous = requests.get(accountKey);
    if (previous?.resendAfter > now) {
      return { id: previous.id, cooldownSeconds: Math.max(1, Math.ceil((previous.resendAfter - now) / 1000)) };
    }
    if (requests.size >= 1024 && !previous) return { id: randomUUID() };
    const id = randomUUID();
    const code = sample ? null : String(randomInt(1000000)).padStart(6, '0');
    requests.set(accountKey, {
      id, hash: sample ? null : digest(id, code), expiresAt: now + lifetime,
      resendAfter: sample ? now : now + resendDelay, attempts: 0
    });
    return { id, code };
  }

  function verify(accountKey, id, code) {
    const request = requests.get(accountKey);
    if (!request || request.tokenHash || request.id !== id || request.expiresAt <= Date.now() || request.attempts >= maxAttempts) return null;
    request.attempts++;
    if (!sample && !timingSafeEqual(request.hash, digest(id, code))) return null;
    const token = randomBytes(32).toString('base64url');
    request.tokenHash = digest(id, token);
    return token;
  }

  function authorise(accountKey, id, token) {
    const request = requests.get(accountKey);
    if (!request?.tokenHash || request.id !== id || request.expiresAt <= Date.now() ||
        typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return null;
    return timingSafeEqual(request.tokenHash, digest(id, token)) ? request : null;
  }

  function consume(accountKey, request) {
    if (requests.get(accountKey) !== request || request.expiresAt <= Date.now()) return false;
    requests.delete(accountKey);
    return true;
  }

  return { issue, verify, authorise, consume };
}
