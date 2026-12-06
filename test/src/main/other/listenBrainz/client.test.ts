import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  isOfficialListenBrainzServer,
  ListenBrainzApiError,
  listenBrainzFetch,
  normalizeServerUrl,
  resetRateLimitState
} from '../../../../../src/main/other/listenBrainz/client';
import { DEFAULT_LISTENBRAINZ_SERVER_URL } from '../../../../../src/main/other/listenBrainz/constants';

vi.mock('../../../../../src/main/logger', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}));

describe('ListenBrainz client', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetRateLimitState();
    vi.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('normalizes server URLs and detects official ListenBrainz server', () => {
    expect(normalizeServerUrl(undefined)).toBe(DEFAULT_LISTENBRAINZ_SERVER_URL);
    expect(normalizeServerUrl('   ')).toBe(DEFAULT_LISTENBRAINZ_SERVER_URL);
    expect(normalizeServerUrl('https://api.listenbrainz.org///')).toBe(
      DEFAULT_LISTENBRAINZ_SERVER_URL
    );
    expect(normalizeServerUrl('https://maloja.example.com/apis/listenbrainz/')).toBe(
      'https://maloja.example.com/apis/listenbrainz'
    );
    expect(normalizeServerUrl('ftp://invalid.example.com')).toBe(DEFAULT_LISTENBRAINZ_SERVER_URL);

    expect(isOfficialListenBrainzServer(null)).toBe(true);
    expect(isOfficialListenBrainzServer('https://api.listenbrainz.org')).toBe(true);
    expect(isOfficialListenBrainzServer('https://maloja.example.com')).toBe(false);
  });

  it('sends Authorization Token header, User-Agent, and query params', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ valid: true, user_name: 'alice' }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await listenBrainzFetch<{ valid: boolean; user_name: string }>(
      '/1/validate-token',
      {
        token: 'my-secret-token',
        query: { foo: 'bar' }
      }
    );

    expect(result).toEqual({ valid: true, user_name: 'alice' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.listenbrainz.org/1/validate-token?foo=bar');
    expect((init.headers as Record<string, string>).Authorization).toBe('Token my-secret-token');
    expect((init.headers as Record<string, string>)['User-Agent']).toMatch(/^Nora\//);
  });

  it('classifies 401 as permanent error and 429 as rate-limited transient error', async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('Unauthorized', { status: 401, statusText: 'Unauthorized' })
      )
      .mockResolvedValueOnce(
        new Response('Too Many Requests', {
          status: 429,
          statusText: 'Too Many Requests',
          headers: { 'X-RateLimit-Reset-In': '2' }
        })
      ) as typeof fetch;

    await expect(listenBrainzFetch('/1/submit-listens', { token: 'bad' })).rejects.toSatisfy(
      (err: unknown) => err instanceof ListenBrainzApiError && err.status === 401 && err.isPermanent
    );

    await expect(listenBrainzFetch('/1/submit-listens', { token: 'ok' })).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ListenBrainzApiError &&
        err.status === 429 &&
        err.isRateLimited &&
        !err.isPermanent &&
        err.retryAfterMs === 2000
    );
  });
});
