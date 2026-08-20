'use strict';

const DEFAULT_TIMEOUT = Number(process.env.HTTP_TIMEOUT_MS || 12000);

/** 아주 단순한 TTL 메모리 캐시 (서버리스에서도 인스턴스 수명 동안은 유효) */
class TtlCache {
  constructor(ttlMs = 6 * 60 * 60 * 1000, maxEntries = 500) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.map = new Map();
  }

  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (Date.now() > hit.expires) {
      this.map.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key, value) {
    if (this.map.size >= this.maxEntries) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
    this.map.set(key, { value, expires: Date.now() + this.ttlMs });
    return value;
  }
}

class HttpError extends Error {
  constructor(message, { status = 0, url = '', body = '' } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.url = url;
    this.body = body;
  }
}

/** 타임아웃이 걸린 텍스트 GET. 5xx/네트워크 오류는 지정 횟수만큼 재시도한다. */
async function getText(url, { timeout = DEFAULT_TIMEOUT, retries = 1, headers = {} } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { accept: '*/*', 'user-agent': 'hs-tariff-finder/1.0', ...headers },
      });
      const body = await res.text();
      if (!res.ok) {
        const err = new HttpError(`HTTP ${res.status}`, { status: res.status, url, body: body.slice(0, 500) });
        if (res.status >= 500 && attempt < retries) {
          lastError = err;
          continue;
        }
        throw err;
      }
      return body;
    } catch (err) {
      lastError = err instanceof HttpError ? err : new HttpError(describe(err), { url });
      if (attempt >= retries) throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

async function getJson(url, options) {
  const text = await getText(url, options);
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new HttpError('응답을 JSON으로 해석하지 못했습니다.', { url, body: text.slice(0, 200) });
  }
}

function describe(err) {
  if (err && err.name === 'AbortError') return '요청 시간이 초과되었습니다.';
  return (err && err.message) || String(err);
}

module.exports = { getText, getJson, TtlCache, HttpError, describe };
