// Extension-only urlResolver.ts — uses standard fetch instead of browserFetch native module

import { TTLCache } from './cache';

const SHORTENER_DOMAINS = new Set([
  'bit.ly', 't.co', 'tinyurl.com', 'ow.ly', 'rebrand.ly',
  'short.io', 'buff.ly', 'goo.gl', 'cutt.ly',
  'amzn.in', 'amzn.to', 'a.co',
  'dl.flipkart.com', 'fkrt.co', 'flipkart.com',
  'youtu.be',
  'vm.tiktok.com', 'vt.tiktok.com',
  'instagr.am',
  'fb.me', 'm.me',
  'redd.it',
  'pin.it',
  'wp.me',
]);

const FIRST_ATTEMPT_TIMEOUT_MS = 5000;
const RETRY_TIMEOUT_MS = 10000;
const BODY_CHECK_MAX_BYTES = 8192;
const BODY_CHECK_MIN_LEN = 200;

const resolveCache = new TTLCache<{ status: number; responseURL: string }>(5 * 60 * 1000, 200);

export type LinkErrorDetail = 'connection_failed' | 'auth_gated' | 'bot_blocked' | 'rate_limited' | 'bad_request' | 'timeout';

export function isShortenerUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return SHORTENER_DOMAINS.has(hostname);
  } catch {
    return false;
  }
}

function evaluateStatus(code: number): {
  status: 'ok' | 'dead' | 'unknown';
  httpStatus: number;
  isAuthGated: boolean;
  errorDetail?: LinkErrorDetail;
} {
  if (code === 401) {
    return { status: 'unknown', httpStatus: code, isAuthGated: true, errorDetail: 'auth_gated' };
  }
  if (code === 403) {
    return { status: 'unknown', httpStatus: code, isAuthGated: true, errorDetail: 'bot_blocked' };
  }
  if (code === 429) {
    return { status: 'unknown', httpStatus: code, isAuthGated: true, errorDetail: 'rate_limited' };
  }
  if (code === 404 || code === 410 || code >= 500) {
    return { status: 'dead', httpStatus: code, isAuthGated: false };
  }
  if (code >= 200 && code < 400) {
    return { status: 'ok', httpStatus: code, isAuthGated: false };
  }
  if (code === 400) {
    return { status: 'unknown', httpStatus: code, isAuthGated: false, errorDetail: 'bad_request' };
  }
  return { status: 'unknown', httpStatus: code, isAuthGated: false };
}

function bodyLooksLikeHtml(body: string): boolean {
  if (body.length < BODY_CHECK_MIN_LEN) return false;
  return body.includes('<html') || body.includes('<!doctype') || body.includes('<!DOCTYPE');
}

async function fetchWithRetry(url: string): Promise<{ status: number; responseURL: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FIRST_ATTEMPT_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'HEAD',
      signal: controller.signal,
      redirect: 'follow',
    });

    if (response.status < 200 || response.status >= 400) {
      const getController = new AbortController();
      const getTimer = setTimeout(() => getController.abort(), RETRY_TIMEOUT_MS);
      try {
        const getResponse = await fetch(url, {
          method: 'GET',
          signal: getController.signal,
          redirect: 'follow',
        });
        const body = await getResponse.text();
        const truncated = body.substring(0, BODY_CHECK_MAX_BYTES);

        if (getResponse.status >= 400
          && getResponse.status !== 404
          && getResponse.status !== 410
          && getResponse.status < 500) {
          if (bodyLooksLikeHtml(truncated)) {
            return { status: 200, responseURL: getResponse.url || url };
          }
        }
        return { status: getResponse.status, responseURL: getResponse.url || url };
      } finally {
        clearTimeout(getTimer);
      }
    }

    return { status: response.status, responseURL: response.url || url };
  } catch {
    // Retry with GET directly
    const getController = new AbortController();
    const getTimer = setTimeout(() => getController.abort(), RETRY_TIMEOUT_MS);
    try {
      const getResponse = await fetch(url, {
        method: 'GET',
        signal: getController.signal,
        redirect: 'follow',
      });
      return { status: getResponse.status, responseURL: getResponse.url || url };
    } finally {
      clearTimeout(getTimer);
    }
  } finally {
    clearTimeout(timer);
  }
}

function classifyFetchError(e: unknown): LinkErrorDetail {
  const err = e as { name?: string; message?: string; code?: string } | undefined;
  if (err?.name === 'AbortError') return 'timeout';
  if (err?.code === 'BROWSER_FETCH_TIMEOUT') return 'timeout';
  const msg = err?.message ?? '';
  if (msg.toLowerCase().includes('timeout') || msg.toLowerCase().includes('abort')) return 'timeout';
  return 'connection_failed';
}

export async function resolveUrl(url: string): Promise<{
  resolvedUrl: string;
  originalUrl: string;
  isShortened: boolean;
  httpStatus: number;
  status: 'ok' | 'dead' | 'unknown';
  isAuthGated: boolean;
  errorDetail?: LinkErrorDetail;
}> {
  console.log('[resolveUrl] ▶ input:', url);
  const isShortened = isShortenerUrl(url);
  console.log('[resolveUrl] isShortened:', isShortened);

  const cached = resolveCache.get(url);
  if (cached) {
    const evalResult = evaluateStatus(cached.status);
    console.log('[resolveUrl] cache hit → status:', evalResult.status, 'httpStatus:', evalResult.httpStatus);
    return { resolvedUrl: cached.responseURL, originalUrl: url, isShortened, ...evalResult };
  }

  try {
    console.log('[resolveUrl] attempting fetch...');
    const result = await fetchWithRetry(url);
    console.log('[resolveUrl] status:', result.status, 'resolvedUrl:', result.responseURL);
    resolveCache.set(url, result);
    const evalResult = evaluateStatus(result.status);
    console.log('[resolveUrl]', evalResult.status === 'ok' ? '✓' : '✗', 'status:', evalResult.status);
    return {
      resolvedUrl: result.responseURL,
      originalUrl: url,
      isShortened,
      ...evalResult,
    };
  } catch (e) {
    console.warn('[resolveUrl] fetch failed:', e);
    const errorDetail = classifyFetchError(e);
    return {
      resolvedUrl: url,
      originalUrl: url,
      isShortened,
      httpStatus: 0,
      status: 'unknown',
      isAuthGated: false,
      errorDetail,
    };
  }
}

export async function checkUrlStatus(url: string): Promise<{
  status: 'ok' | 'dead' | 'unknown';
  httpStatus: number;
  isAuthGated: boolean;
  errorDetail?: LinkErrorDetail;
}> {
  try {
    const result = await fetchWithRetry(url);
    return evaluateStatus(result.status);
  } catch (e) {
    return {
      status: 'unknown',
      httpStatus: 0,
      isAuthGated: false,
      errorDetail: classifyFetchError(e),
    };
  }
}
