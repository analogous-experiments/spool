import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { StoredCredentials } from './types.js';

export const DEFAULT_API_BASE_URL = 'https://mcp.slinky.so';
export const DEFAULT_WEB_BASE_URL = 'https://slinky.so';
export const MCP_ENDPOINT_URL = 'https://mcp.slinky.so/mcp';

export const CONFIG_DIR = join(homedir(), '.spool');
export const CREDENTIALS_PATH = join(CONFIG_DIR, 'credentials.json');

export function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  const candidate = (raw ?? '').trim() || fallback;
  const parsed = new URL(candidate);
  const isLoopback = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    throw new Error(`Insecure URL rejected (${parsed.protocol}//${parsed.host}); use https://.`);
  }
  return candidate.replace(/\/+$/, '');
}

export function getApiBaseUrl(): string {
  return normalizeBaseUrl(
    process.env.SPOOL_API_URL ?? process.env.SLINKY_WIRE_API_URL,
    DEFAULT_API_BASE_URL
  );
}

export function getWebBaseUrl(): string {
  return normalizeBaseUrl(
    process.env.SPOOL_WEB_URL ?? process.env.SLINKY_WIRE_WEB_URL,
    DEFAULT_WEB_BASE_URL
  );
}

export function loadCredentials(path: string = CREDENTIALS_PATH): StoredCredentials | null {
  try {
    if (!existsSync(path)) return null;
    const raw = readFileSync(path, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredCredentials>;
    if (
      typeof parsed.access_token !== 'string' ||
      !parsed.access_token.startsWith('slw_') ||
      typeof parsed.expires_at !== 'string'
    ) {
      return null;
    }
    return {
      access_token: parsed.access_token,
      token_type: 'bearer',
      scope: parsed.scope ?? 'wire:read',
      policy_id: parsed.policy_id ?? 'wire_global_v1',
      expires_at: parsed.expires_at,
      api_base_url: parsed.api_base_url ?? DEFAULT_API_BASE_URL,
      user_email: parsed.user_email ?? null,
      user_tier: parsed.user_tier ?? 'free'
    };
  } catch {
    return null;
  }
}

export function saveCredentials(creds: StoredCredentials, path: string = CREDENTIALS_PATH): void {
  const dir = path.slice(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')));
  if (dir) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  writeFileSync(path, JSON.stringify(creds, null, 2), { encoding: 'utf8', mode: 0o600 });
  try {
    chmodSync(path, 0o600);
  } catch {
    // Windows NTFS ignores POSIX chmod; file resides under user profile directory.
  }
}

export function clearCredentials(path: string = CREDENTIALS_PATH): void {
  try {
    if (existsSync(path)) {
      rmSync(path, { force: true });
    }
  } catch {
    // Best-effort cleanup.
  }
}
