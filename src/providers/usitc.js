'use strict';

const { getJson, TtlCache, describe } = require('../http');

/**
 * 미국 HTSUS (USITC Harmonized Tariff Schedule) 공개 REST 엔드포인트.
 * 인증키가 필요 없다. https://hts.usitc.gov
 */

const BASE = process.env.USITC_BASE || 'https://hts.usitc.gov/reststop';
const cache = new TtlCache(12 * 60 * 60 * 1000);

function dotted6(hs6) {
  return `${hs6.slice(0, 4)}.${hs6.slice(4, 6)}`;
}

/** "Free" / "2.6%" / "1.9¢/kg" 형태의 문자열에서 종가세율(%)만 뽑아본다. */
function parsePercent(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  if (/^free$/i.test(s)) return 0;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*%/);
  return m ? Number(m[1]) : null;
}

async function fetchRate(country, hs6) {
  const key = `usitc:${hs6}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const prefix = dotted6(hs6);
  const url = `${BASE}/search?keyword=${encodeURIComponent(prefix)}`;

  try {
    const data = await getJson(url, { retries: 1 });
    const rows = Array.isArray(data) ? data : Array.isArray(data && data.results) ? data.results : [];

    const lines = rows
      .filter((r) => String(r.htsno || '').startsWith(prefix))
      .map((r) => ({
        hts: r.htsno,
        description: String(r.description || '').trim(),
        unit: Array.isArray(r.units) ? r.units.join(', ') : r.units || '',
        general: String(r.general || '').trim(),
        special: String(r.special || '').trim(),
        other: String(r.other || '').trim(),
      }))
      .filter((r) => r.general || r.special || r.other);

    if (!lines.length) {
      const result = {
        ok: false,
        provider: 'usitc',
        rates: [],
        message: `HTSUS에서 ${prefix} 로 시작하는 세율 항목을 찾지 못했습니다. 10단위 세번으로 직접 확인해 보세요.`,
        source: { name: 'USITC HTS', url: `https://hts.usitc.gov/search?query=${encodeURIComponent(prefix)}` },
      };
      return result;
    }

    // 대표 세율은 첫 번째 세율 보유 라인의 General(=MFN)로 삼는다.
    const head = lines[0];
    const rates = [
      { label: 'General (MFN 실행세율)', rate: head.general || '-', value: parsePercent(head.general), note: head.hts },
    ];
    if (head.special) {
      rates.push({ label: 'Special (FTA·특혜세율)', rate: head.special, value: parsePercent(head.special), note: '적용 대상국 기호는 HTS 원문 참조' });
    }
    if (head.other) {
      rates.push({ label: 'Column 2 (비협정국)', rate: head.other, value: parsePercent(head.other), note: '' });
    }

    const result = {
      ok: true,
      provider: 'usitc',
      rates,
      lines,
      source: { name: 'USITC HTS', url: `https://hts.usitc.gov/search?query=${encodeURIComponent(prefix)}` },
    };
    return cache.set(key, result);
  } catch (err) {
    return {
      ok: false,
      provider: 'usitc',
      rates: [],
      message: `HTSUS 조회 실패: ${describe(err)}`,
      source: { name: 'USITC HTS', url: `https://hts.usitc.gov/search?query=${encodeURIComponent(prefix)}` },
    };
  }
}

module.exports = { fetchRate, parsePercent };
