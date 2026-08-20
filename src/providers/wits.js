'use strict';

const { getText, TtlCache, HttpError, describe } = require('../http');
const { parseXML, findAll } = require('../xml');

/**
 * WITS (World Bank / UNCTAD TRAINS) SDMX API.
 * 150개 이상의 신고국(reporter)에 대한 실행세율(MFN applied)을 무료로 제공하며 인증키가 필요 없다.
 * 문서: https://wits.worldbank.org/witsapiintro.aspx
 */

const BASE = process.env.WITS_BASE || 'https://wits.worldbank.org/API/V1/SDMX/V21/datasource/TRN';
const cache = new TtlCache(12 * 60 * 60 * 1000);

/** 실행세율(AHS)과 협정 전 기준세율(MFN)을 구분하기 위한 라벨 */
const DATATYPES = [
  { key: 'reported', label: 'MFN 실행세율(신고 기준)' },
  { key: 'aveestimated', label: 'MFN 실행세율(AVE 추정)' },
];

function buildUrl(reporter, hs6, datatype, year) {
  return `${BASE}/reporter/${reporter}/partner/000/product/${hs6}/year/${year}/datatype/${datatype}`;
}

/** SDMX 응답에서 Series 속성과 Obs 값을 뽑아낸다. */
function extractObservations(xml) {
  const doc = parseXML(xml);
  const out = [];
  for (const series of findAll(doc, 'Series')) {
    for (const obs of findAll(series, 'Obs')) {
      const value = obs.attrs.OBS_VALUE;
      if (value === undefined || value === '') continue;
      const num = Number(value);
      if (!Number.isFinite(num)) continue;
      out.push({
        year: obs.attrs.TIME_PERIOD || series.attrs.TIME_PERIOD || '',
        value: num,
        nomenclature: series.attrs.NOMENCODE || '',
        totalLines: series.attrs.TOTALNOOFLINES || '',
        minRate: series.attrs.MIN_RATE,
        maxRate: series.attrs.MAX_RATE,
        product: series.attrs.PRODUCTCODE || '',
      });
    }
  }
  return out;
}

function recentYears(count = 6) {
  const now = new Date().getUTCFullYear();
  const years = [];
  // 관세 자료는 통상 1~2년 지연되어 등재된다.
  for (let y = now - 1; y > now - 1 - count; y--) years.push(String(y));
  return years;
}

async function tryFetch(reporter, hs6, datatype, year) {
  const url = buildUrl(reporter, hs6, datatype, year);
  const xml = await getText(url, { retries: 1 });
  return { url, observations: extractObservations(xml) };
}

/**
 * 한 국가의 HS6 실행세율을 조회한다.
 * ALL 연도 조회를 먼저 시도하고, 실패하면 최근 연도를 하나씩 되짚는다.
 */
async function fetchRate(country, hs6) {
  const key = `wits:${country.code}:${hs6}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const reporters = [country.wits, country.alt].filter(Boolean);
  const attempts = [];
  let lastError = null;
  let budget = Number(process.env.WITS_MAX_REQUESTS || 8);

  outer: for (const reporter of reporters) {
    for (const datatype of DATATYPES) {
      // 먼저 전체 연도를 한 번에 물어보고, 그래도 없으면 최근 연도를 되짚는다.
      for (const year of ['ALL', ...recentYears()]) {
        if (budget-- <= 0) break outer;
        try {
          const { url, observations } = await tryFetch(reporter, hs6, datatype.key, year);
          attempts.push({ reporter, datatype: datatype.key, year, found: observations.length });
          if (!observations.length) {
            // 전체 연도 조회가 비었다면 이 조합에는 자료 자체가 없다.
            if (year === 'ALL') break;
            continue;
          }
          observations.sort((a, b) => String(b.year).localeCompare(String(a.year)));
          const latest = observations[0];
          const result = {
            ok: true,
            provider: 'wits',
            rates: [
              {
                label: datatype.label,
                rate: formatPercent(latest.value),
                value: latest.value,
                note: rangeNote(latest),
              },
            ],
            year: latest.year,
            nomenclature: latest.nomenclature,
            source: { name: 'World Bank WITS (UNCTAD TRAINS)', url },
            attempts,
          };
          return cache.set(key, result);
        } catch (err) {
          lastError = err;
          attempts.push({ reporter, datatype: datatype.key, year, error: describe(err) });
          const status = err instanceof HttpError ? err.status : 0;
          // 네트워크 오류·타임아웃이면 더 시도해도 같은 결과이므로 즉시 중단한다.
          if (status === 0) break outer;
          // 그 밖의 HTTP 오류(404 포함)는 해당 조합에 자료가 없다는 뜻으로 보고 다음 조합으로.
          break;
        }
      }
    }
  }

  return {
    ok: false,
    provider: 'wits',
    rates: [],
    message: lastError
      ? `WITS 조회 실패: ${describe(lastError)}`
      : '이 국가·품목 조합에 대한 WITS 자료가 없습니다.',
    source: { name: 'World Bank WITS (UNCTAD TRAINS)', url: buildUrl(reporters[0] || '', hs6, 'reported', 'ALL') },
    attempts,
  };
}

function formatPercent(value) {
  const rounded = Math.round(value * 100) / 100;
  return `${rounded}%`;
}

function rangeNote(obs) {
  const min = Number(obs.minRate);
  const max = Number(obs.maxRate);
  if (Number.isFinite(min) && Number.isFinite(max) && max > min) {
    return `세번별 ${min}~${max}% (6단위 단순평균)`;
  }
  if (obs.totalLines) return `${obs.totalLines}개 세번의 단순평균`;
  return '';
}

module.exports = { fetchRate };
