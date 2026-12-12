export class ConfigError extends Error {}

export function loadConfig(env) {
  const problems = [];

  const port = intSetting(env, 'PORT', 3000, 0, 65535, problems);
  const gatewayTimeoutMs = intSetting(env, 'GATEWAY_TIMEOUT_MS', 10000, 1, 600000, problems);

  const gatewayUrl = (env.TODO_GATEWAY_URL || 'http://localhost:8000').replace(/\/+$/, '');
  if (!isHttpUrl(gatewayUrl)) problems.push(`TODO_GATEWAY_URL must be an http(s) URL, got "${gatewayUrl}"`);

  const apiKey = env.TODO_API_KEY ?? 'demo-api-key';
  if (apiKey.trim() === '') problems.push('TODO_API_KEY must not be empty');

  const corsAllowedOrigins = (env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o !== '');
  for (const origin of corsAllowedOrigins) {
    if (!isOrigin(origin)) problems.push(`CORS_ALLOWED_ORIGINS entry "${origin}" is not an origin like http://localhost:5173`);
  }

  if (problems.length > 0) throw new ConfigError(`Invalid configuration:\n  - ${problems.join('\n  - ')}`);
  return { port, gatewayUrl, apiKey, corsAllowedOrigins, gatewayTimeoutMs };
}

function intSetting(env, name, fallback, min, max, problems) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!/^[0-9]+$/.test(raw) || n < min || n > max) {
    problems.push(`${name} must be an integer between ${min} and ${max}, got "${raw}"`);
    return fallback;
  }
  return n;
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function isOrigin(value) {
  try {
    return isHttpUrl(value) && new URL(value).origin === value;
  } catch {
    return false;
  }
}
