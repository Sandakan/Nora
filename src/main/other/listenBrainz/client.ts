import logger from '@main/logger';
import { net } from 'electron';

import { version } from '../../../../package.json';
import { DEFAULT_LISTENBRAINZ_SERVER_URL, LISTENBRAINZ_REQUEST_TIMEOUT_MS } from './constants';

export function isOnline(): boolean {
  return typeof net?.isOnline === 'function' ? net.isOnline() : true;
}

export class ListenBrainzApiError extends Error {
  readonly status: number;
  readonly isPermanent: boolean;
  readonly isRateLimited: boolean;
  readonly retryAfterMs?: number;

  constructor(
    message: string,
    status: number,
    options?: { isPermanent?: boolean; retryAfterMs?: number }
  ) {
    super(message);
    this.name = 'ListenBrainzApiError';
    this.status = status;
    this.isRateLimited = status === 429;
    this.isPermanent =
      options?.isPermanent ??
      (status === 400 || status === 401 || status === 403 || status === 404);
    this.retryAfterMs = options?.retryAfterMs;
  }
}

export function normalizeServerUrl(url?: string | null): string {
  const trimmed = url?.trim();
  if (!trimmed) return DEFAULT_LISTENBRAINZ_SERVER_URL;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_LISTENBRAINZ_SERVER_URL;
    }
    let pathname = parsed.pathname;
    while (pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }
    return parsed.origin + pathname;
  } catch {
    return DEFAULT_LISTENBRAINZ_SERVER_URL;
  }
}

export function isOfficialListenBrainzServer(serverUrl?: string | null): boolean {
  const normalized = normalizeServerUrl(serverUrl);
  try {
    const parsed = new URL(normalized);
    return parsed.hostname === 'api.listenbrainz.org';
  } catch {
    return false;
  }
}

let rateLimitResetAtMs = 0;

export function resetRateLimitState(): void {
  rateLimitResetAtMs = 0;
}

async function waitForRateLimitGate(): Promise<void> {
  const now = Date.now();
  if (rateLimitResetAtMs > now) {
    const waitMs = Math.min(rateLimitResetAtMs - now, 15_000);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
}

function updateRateLimitFromHeaders(headers: Headers): void {
  const remainingRaw = headers.get('X-RateLimit-Remaining');
  const resetInRaw = headers.get('X-RateLimit-Reset-In');

  const remaining = remainingRaw !== null ? Number.parseInt(remainingRaw, 10) : Number.NaN;
  const resetInSecs = resetInRaw !== null ? Number.parseFloat(resetInRaw) : Number.NaN;

  if (!Number.isNaN(remaining) && remaining <= 1 && !Number.isNaN(resetInSecs) && resetInSecs > 0) {
    rateLimitResetAtMs = Date.now() + Math.ceil(resetInSecs * 1000);
  }
}

export interface ListenBrainzFetchOptions {
  baseUrl?: string;
  token?: string;
  method?: 'GET' | 'POST';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  timeoutMs?: number;
}

export async function listenBrainzFetch<T>(
  path: string,
  options: ListenBrainzFetchOptions = {}
): Promise<T> {
  await waitForRateLimitGate();

  const baseUrl = normalizeServerUrl(options.baseUrl);
  const url = new URL(`${baseUrl}${path.startsWith('/') ? path : `/${path}`}`);

  if (options.query) {
    for (const [key, value] of Object.entries(options.query)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': `Nora/${version} (https://github.com/Sandakan/Nora)`
  };

  if (options.token) {
    headers.Authorization = `Token ${options.token}`;
  }

  let bodyStr: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyStr = JSON.stringify(options.body);
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? LISTENBRAINZ_REQUEST_TIMEOUT_MS;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await net.fetch(url.toString(), {
      method: options.method ?? (bodyStr !== undefined ? 'POST' : 'GET'),
      headers,
      body: bodyStr,
      signal: controller.signal
    });

    updateRateLimitFromHeaders(res.headers);

    if (!res.ok) {
      const resetInHeader = res.headers.get('X-RateLimit-Reset-In');
      const retryAfterMs = resetInHeader
        ? Math.ceil(Number.parseFloat(resetInHeader) * 1000)
        : undefined;
      if (res.status === 429 && retryAfterMs) {
        rateLimitResetAtMs = Date.now() + Math.min(retryAfterMs, 30_000);
      }

      let errorDetail = res.statusText;
      try {
        const text = await res.text();
        if (text) errorDetail = text.slice(0, 300);
      } catch {
        // ignore body read failure
      }

      logger.warn('ListenBrainz API request failed', {
        path,
        status: res.status,
        errorDetail
      });

      throw new ListenBrainzApiError(
        `ListenBrainz API error (${res.status}): ${errorDetail}`,
        res.status,
        { retryAfterMs }
      );
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      return (await res.json()) as T;
    }

    const text = await res.text();
    if (!text) return {} as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      return {} as T;
    }
  } finally {
    clearTimeout(timeoutId);
  }
}
