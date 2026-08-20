'use strict';

const { getText, TtlCache, describe } = require('../http');
const { parseXML, leafMap } = require('../xml');

/**
 * 관세청 UNIPASS 오픈API - 관세율기본조회.
 * 인증키(crkyCn)는 https://unipass.customs.go.kr 에서 서비스별로 발급받는다.
 *
 * 서비스 경로가 개편될 수 있어 UNIPASS_TARIFF_PATH 로 덮어쓸 수 있게 해 두었다.
 */

const BASE = process.env.UNIPASS_BASE || 'https://unipass.customs.go.kr:38010/ext/rest';
const PATH = process.env.UNIPASS_TARIFF_PATH || 'trrtQry/retrieveTrrt';
const cache = new TtlCache(6 * 60 * 60 * 1000);

/** 응답에서 세율 값을 담고 있을 법한 필드 이름들 */
const RATE_KEYS = ['trrt', 'bassRt', 'aplyRt', 'trrtRt', 'rt'];
const LABEL_KEYS = ['trrtTpcdCntnt', 'trrtTpcdNm', 'trrtTpNm', 'trrtSeCdNm', 'trrtTpcd', 'trrtSeCd'];
const NAME_KEYS = ['korNm', 'prnmKorNm', 'hsSgnKorNm', 'engNm'];
const START_KEYS = ['aplyStrtDt', 'aplyStrtYmd', 'strtDt'];
const END_KEYS = ['aplyEndDt', 'aplyEndYmd', 'endDt'];

function isConfigured() {
  return Boolean(process.env.UNIPASS_API_KEY);
}

function pick(obj, keys) {
  for (const k of keys) {
    if (obj[k]) return obj[k];
  }
  return '';
}

/** 트리를 순회하며 세율 값을 가진 노드를 모두 행으로 뽑는다. */
function extractRows(node, out = []) {
  const leaves = leafMap(node);
  if (RATE_KEYS.some((k) => k in leaves)) out.push(leaves);
  for (const child of node.children) extractRows(child, out);
  return out;
}

/** 트리 전체의 텍스트를 모아 오류 안내문을 찾는다. */
function collectText(node, out = []) {
  if (node.text && node.text.trim()) out.push(node.text.trim());
  for (const child of node.children) collectText(child, out);
  return out;
}

function formatDate(ymd) {
  const s = String(ymd || '').replace(/[^0-9]/g, '');
  if (s.length !== 8) return ymd || '';
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

function formatRate(value) {
  const s = String(value).trim();
  if (!s) return '-';
  return /%|원|이하|이상|무세/.test(s) ? s : `${s}%`;
}

function parseValue(value) {
  const n = Number(String(value).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : null;
}

/**
 * @param {string} hs10 10자리 세번부호
 */
async function fetchRate(country, hs6, { hs10 } = {}) {
  const code = String(hs10 || hs6).replace(/[^0-9]/g, '').slice(0, 10).padEnd(10, '0');

  if (!isConfigured()) {
    return {
      ok: false,
      provider: 'unipass',
      configured: false,
      rates: [],
      message: 'UNIPASS_API_KEY 가 설정되지 않아 관세청 조회를 건너뛰었습니다.',
      source: { name: '관세청 UNIPASS', url: 'https://unipass.customs.go.kr' },
    };
  }

  const cacheKey = `unipass:${code}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;

  const url = `${BASE}/${PATH}?crkyCn=${encodeURIComponent(process.env.UNIPASS_API_KEY)}&hsSgn=${code}`;
  const publicUrl = `${BASE}/${PATH}?crkyCn=***&hsSgn=${code}`;

  try {
    const xml = await getText(url, { retries: 1 });
    const doc = parseXML(xml);
    const rows = extractRows(doc);

    if (!rows.length) {
      const texts = collectText(doc).filter((t) => t.length > 4);
      return {
        ok: false,
        provider: 'unipass',
        configured: true,
        rates: [],
        message: texts.length
          ? `관세청 응답에 세율이 없습니다: ${texts.slice(0, 2).join(' / ').slice(0, 200)}`
          : `세번 ${code} 에 대한 세율 자료를 받지 못했습니다. 10단위 세번을 정확히 입력해 보세요.`,
        source: { name: '관세청 UNIPASS', url: publicUrl },
      };
    }

    const rates = rows.map((row) => {
      const raw = pick(row, RATE_KEYS);
      const from = formatDate(pick(row, START_KEYS));
      const to = formatDate(pick(row, END_KEYS));
      return {
        label: pick(row, LABEL_KEYS) || '세율',
        rate: formatRate(raw),
        value: parseValue(raw),
        note: from || to ? `적용기간 ${from || '?'} ~ ${to || '?'}` : '',
        raw: row,
      };
    });

    const result = {
      ok: true,
      provider: 'unipass',
      configured: true,
      hs10: code,
      itemName: pick(rows[0], NAME_KEYS),
      rates,
      source: { name: '관세청 UNIPASS 관세율기본조회', url: publicUrl },
    };
    return cache.set(cacheKey, result);
  } catch (err) {
    return {
      ok: false,
      provider: 'unipass',
      configured: true,
      rates: [],
      message: `관세청 UNIPASS 조회 실패: ${describe(err)}`,
      source: { name: '관세청 UNIPASS', url: publicUrl },
    };
  }
}

module.exports = { fetchRate, isConfigured };
