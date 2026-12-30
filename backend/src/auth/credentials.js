import { scrypt } from 'node:crypto';
import { promisify } from 'node:util';

export const deriveKey = promisify(scrypt);
const emailPattern = /^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]+$/;

export function displayNameFrom(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name && name.length <= 80 ? name : null;
}

export function emailFrom(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && emailPattern.test(email) ? email : null;
}

export function validPassword(value) {
  return typeof value === 'string' && value.length >= 6 && value.length <= 128;
}

export function credentials(body) {
  const email = emailFrom(body?.email);
  return email && validPassword(body.password) ? { email, password: body.password } : null;
}
