import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const defaultEnvPaths = [
  fileURLToPath(new URL('../../.env', import.meta.url)),
  fileURLToPath(new URL('../.env', import.meta.url))
];

export function parseEnvText(content) {
  const parsed = {};
  for (const rawLine of String(content ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const cleaned = line.startsWith('export ') ? line.slice(7).trim() : line;
    const equals = cleaned.indexOf('=');
    if (equals < 1) continue;
    const key = cleaned.slice(0, equals).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = cleaned.slice(equals + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\"/g, '"');
      }
    } else {
      const commentIndex = value.indexOf(' #');
      if (commentIndex >= 0) value = value.slice(0, commentIndex).trim();
    }
    parsed[key] = value;
  }
  return parsed;
}

export function loadEnvFiles({
  paths = defaultEnvPaths,
  target = process.env,
  overrideEmpty = false
} = {}) {
  const loaded = {};
  for (const filePath of paths) {
    if (!existsSync(filePath)) continue;
    try {
      const entries = parseEnvText(readFileSync(filePath, 'utf8'));
      for (const [key, value] of Object.entries(entries)) {
        if (loaded[key] === undefined || (overrideEmpty && loaded[key] === '' && value !== '')) {
          loaded[key] = value;
        }
        const current = target[key];
        if (current === undefined || (overrideEmpty && String(current).trim() === '' && value !== '')) {
          target[key] = value;
        }
      }
    } catch {
      // Ignore unreadable env files and fall back to existing process.env values.
    }
  }
  return loaded;
}
