'use strict';

const CODES = require('../data/hs-codes.json');
const CHAPTERS = require('../data/hs-chapters.json');

const CHAPTER_BY_CODE = new Map(CHAPTERS.map((c) => [c.c, c]));

/** 검색용으로 미리 정규화한 색인 */
const INDEX = CODES.map((item) => {
  const chapter = CHAPTER_BY_CODE.get(item.c.slice(0, 2));
  return {
    ...item,
    chapterKo: chapter ? chapter.ko : '',
    chapterEn: chapter ? chapter.en : '',
    haystack: normalize([item.ko, item.en, item.kw, chapter ? chapter.ko : ''].join(' ')),
    tokens: tokenize([item.ko, item.en, item.kw].join(' ')),
  };
});

/** 공백·기호를 없애고 소문자로 바꾼 비교용 문자열 */
function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\s·,()[\]{}/\\'"~!@#$%^&*+=|<>?:;.-]+/g, '');
}

function tokenize(s) {
  return String(s || '')
    .toLowerCase()
    .split(/[\s·,()[\]{}/\\'"~!@#$%^&*+=|<>?:;.-]+/)
    .filter((t) => t.length >= 2);
}

/** "8471.30", "8471 30 00", "847130" → "847130" */
function normalizeCode(input) {
  return String(input || '').replace(/[^0-9]/g, '');
}

function isCodeQuery(q) {
  const digits = normalizeCode(q);
  return digits.length >= 4 && digits.length === String(q).replace(/[\s.,-]/g, '').length;
}

function formatHs6(code) {
  const d = normalizeCode(code).padEnd(6, '0').slice(0, 6);
  return `${d.slice(0, 4)}.${d.slice(4, 6)}`;
}

/** HS 6단위를 국가별 세번 자릿수에 맞춰 0으로 채운다. */
function padHs(code, length) {
  return normalizeCode(code).slice(0, length).padEnd(length, '0');
}

function decorate(item, score, matchedBy) {
  return {
    hs6: item.c,
    hs6Formatted: formatHs6(item.c),
    ko: item.ko,
    en: item.en,
    chapter: item.c.slice(0, 2),
    chapterKo: item.chapterKo,
    chapterEn: item.chapterEn,
    heading: item.c.slice(0, 4),
    score,
    matchedBy,
  };
}

/**
 * 제품명(한글/영문) 또는 HS 코드로 내장 사전을 검색한다.
 * 점수: 코드 완전일치 > 코드 접두일치 > 품명 완전포함 > 토큰 일치 수
 */
function search(query, { limit = 15 } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];

  const digits = normalizeCode(q);
  const results = [];

  if (digits.length >= 2 && isCodeQuery(q)) {
    for (const item of INDEX) {
      if (item.c === digits) results.push(decorate(item, 1000, 'code-exact'));
      else if (item.c.startsWith(digits)) results.push(decorate(item, 900 - (6 - digits.length), 'code-prefix'));
      else if (digits.length > 6 && digits.slice(0, 6) === item.c) results.push(decorate(item, 950, 'code-exact'));
    }
    if (results.length) {
      return results.sort((a, b) => b.score - a.score).slice(0, limit);
    }
  }

  const nq = normalize(q);
  const qTokens = tokenize(q);

  for (const item of INDEX) {
    let score = 0;
    const matched = [];

    if (nq.length >= 2 && item.haystack.includes(nq)) {
      score += 400 + Math.min(nq.length, 20);
      matched.push('phrase');
    }
    if (normalize(item.ko).includes(nq) && nq.length >= 2) {
      score += 120;
      matched.push('ko');
    }

    for (const token of qTokens) {
      if (item.tokens.includes(token)) {
        score += 60;
        matched.push(token);
      } else if (token.length >= 3 && item.haystack.includes(normalize(token))) {
        score += 30;
        matched.push(token);
      }
    }

    if (score > 0) results.push(decorate(item, score, matched.join(',')));
  }

  return results.sort((a, b) => b.score - a.score || a.hs6.localeCompare(b.hs6)).slice(0, limit);
}

/** 사전에 있는 HS6이면 품명을 붙여 돌려준다. */
function lookup(code) {
  const digits = normalizeCode(code).slice(0, 6);
  const item = INDEX.find((x) => x.c === digits);
  if (item) return decorate(item, 1000, 'code-exact');
  const chapter = CHAPTER_BY_CODE.get(digits.slice(0, 2));
  if (digits.length < 6) return null;
  return {
    hs6: digits,
    hs6Formatted: formatHs6(digits),
    ko: '(내장 사전에 없는 소호)',
    en: '(not in bundled dictionary)',
    chapter: digits.slice(0, 2),
    chapterKo: chapter ? chapter.ko : '',
    chapterEn: chapter ? chapter.en : '',
    heading: digits.slice(0, 4),
    score: 0,
    matchedBy: 'unknown',
    unknown: true,
  };
}

module.exports = {
  search,
  lookup,
  normalizeCode,
  formatHs6,
  padHs,
  CHAPTERS,
  count: CODES.length,
};
