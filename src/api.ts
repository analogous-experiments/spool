import { getApiBaseUrl } from './config.js';
import type { WireExchangeResponse, WireFeedPayload, WireMePayload } from './types.js';

export class WireApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'WireApiError';
    this.status = status;
    this.code = code;
  }
}

async function parseError(res: Response): Promise<WireApiError> {
  try {
    const body = (await res.json()) as { detail?: { code?: string; message?: string } | string };
    if (typeof body.detail === 'object' && body.detail !== null) {
      return new WireApiError(
        res.status,
        body.detail.code ?? `http_${res.status}`,
        body.detail.message ?? `Request failed (${res.status}).`
      );
    }
    if (typeof body.detail === 'string') {
      return new WireApiError(res.status, `http_${res.status}`, body.detail);
    }
  } catch {
    // Fall through to generic error.
  }
  return new WireApiError(res.status, `http_${res.status}`, `Spool API error (${res.status}).`);
}

export async function exchangeWireAuthCode(
  params: { code: string; code_verifier: string; redirect_uri: string },
  apiBaseUrl: string = getApiBaseUrl()
): Promise<WireExchangeResponse> {
  const res = await fetch(`${apiBaseUrl}/v1/wire/auth/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as WireExchangeResponse;
}

export const WIRE_FEED_TIMEOUT_MS = 65_000;

function resolveFeedTimeoutMs(overrideMs?: number): number {
  if (typeof overrideMs === 'number' && Number.isFinite(overrideMs) && overrideMs > 0) {
    return Math.round(overrideMs);
  }
  const envRaw = Number(process.env.SPOOL_FEED_TIMEOUT_MS);
  if (Number.isFinite(envRaw) && envRaw >= 5_000) {
    return Math.round(envRaw);
  }
  return WIRE_FEED_TIMEOUT_MS;
}

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  return name === 'TimeoutError' || name === 'AbortError';
}

export type FeedFetchResult =
  | { notModified: true; etag: string | null }
  | { notModified: false; etag: string | null; payload: WireFeedPayload };

export async function fetchWireFeed(
  token: string | null,
  options: { etag?: string | null; apiBaseUrl?: string; timeoutMs?: number } = {}
): Promise<FeedFetchResult> {
  const apiBaseUrl = options.apiBaseUrl ?? getApiBaseUrl();
  const timeoutMs = resolveFeedTimeoutMs(options.timeoutMs);
  const headers: Record<string, string> = {
    Accept: 'application/json'
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.etag) {
    headers['If-None-Match'] = options.etag;
  }

  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl}/v1/wire/feed`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err: unknown) {
    if (isTimeoutError(err)) {
      const secs = Math.max(1, Math.round(timeoutMs / 1000));
      throw new WireApiError(
        408,
        'timeout',
        `Feed refresh timed out after ${secs}s (server cache warming) — press r to retry.`
      );
    }
    throw err;
  }
  if (res.status === 304) {
    return { notModified: true, etag: res.headers.get('etag') ?? options.etag ?? null };
  }
  if (!res.ok) throw await parseError(res);
  const payload = (await res.json()) as WireFeedPayload;
  return {
    notModified: false,
    etag: res.headers.get('etag'),
    payload
  };
}

export async function fetchWireMe(
  token: string,
  apiBaseUrl: string = getApiBaseUrl()
): Promise<WireMePayload> {
  const res = await fetch(`${apiBaseUrl}/v1/wire/me`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json'
    },
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as WireMePayload;
}

export async function logoutWireSession(
  token: string,
  apiBaseUrl: string = getApiBaseUrl()
): Promise<void> {
  try {
    await fetch(`${apiBaseUrl}/v1/wire/auth/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    // Local credentials will still be cleared.
  }
}
