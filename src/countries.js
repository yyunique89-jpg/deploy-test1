'use strict';

/**
 * 조회 대상 수입국 목록.
 *
 * wits  : WITS(World Bank/UNCTAD TRAINS)에서 쓰는 reporter 코드.
 * alt   : 위 코드로 자료가 없을 때 다시 시도할 코드.
 * detail: 해당 국가의 전용 상세 조회 제공자(있는 경우).
 *
 * EU 회원국은 개별 세율이 아니라 EU 공통관세(TARIC)를 적용하므로 'EU' 하나로 묶는다.
 */
const COUNTRIES = [
  { code: 'KR', ko: '한국', en: 'Korea, Rep.', flag: '🇰🇷', wits: '410', detail: 'unipass', group: '아시아' },
  { code: 'US', ko: '미국', en: 'United States', flag: '🇺🇸', wits: '840', detail: 'usitc', group: '미주' },
  { code: 'EU', ko: 'EU(유럽연합)', en: 'European Union', flag: '🇪🇺', wits: '918', group: '유럽', note: 'EU 27개 회원국 공통관세(TARIC) 기준' },
  { code: 'JP', ko: '일본', en: 'Japan', flag: '🇯🇵', wits: '392', group: '아시아' },
  { code: 'CN', ko: '중국', en: 'China', flag: '🇨🇳', wits: '156', group: '아시아' },
  { code: 'TW', ko: '대만', en: 'Taiwan, China', flag: '🇹🇼', wits: '158', alt: '490', group: '아시아' },
  { code: 'HK', ko: '홍콩', en: 'Hong Kong SAR', flag: '🇭🇰', wits: '344', group: '아시아' },
  { code: 'VN', ko: '베트남', en: 'Viet Nam', flag: '🇻🇳', wits: '704', group: '아시아' },
  { code: 'TH', ko: '태국', en: 'Thailand', flag: '🇹🇭', wits: '764', group: '아시아' },
  { code: 'ID', ko: '인도네시아', en: 'Indonesia', flag: '🇮🇩', wits: '360', group: '아시아' },
  { code: 'MY', ko: '말레이시아', en: 'Malaysia', flag: '🇲🇾', wits: '458', group: '아시아' },
  { code: 'SG', ko: '싱가포르', en: 'Singapore', flag: '🇸🇬', wits: '702', group: '아시아' },
  { code: 'PH', ko: '필리핀', en: 'Philippines', flag: '🇵🇭', wits: '608', group: '아시아' },
  { code: 'IN', ko: '인도', en: 'India', flag: '🇮🇳', wits: '699', alt: '356', group: '아시아' },
  { code: 'BD', ko: '방글라데시', en: 'Bangladesh', flag: '🇧🇩', wits: '050', group: '아시아' },
  { code: 'PK', ko: '파키스탄', en: 'Pakistan', flag: '🇵🇰', wits: '586', group: '아시아' },
  { code: 'KH', ko: '캄보디아', en: 'Cambodia', flag: '🇰🇭', wits: '116', group: '아시아' },
  { code: 'MN', ko: '몽골', en: 'Mongolia', flag: '🇲🇳', wits: '496', group: '아시아' },
  { code: 'KZ', ko: '카자흐스탄', en: 'Kazakhstan', flag: '🇰🇿', wits: '398', group: '아시아' },
  { code: 'AU', ko: '호주', en: 'Australia', flag: '🇦🇺', wits: '036', group: '오세아니아' },
  { code: 'NZ', ko: '뉴질랜드', en: 'New Zealand', flag: '🇳🇿', wits: '554', group: '오세아니아' },
  { code: 'CA', ko: '캐나다', en: 'Canada', flag: '🇨🇦', wits: '124', group: '미주' },
  { code: 'MX', ko: '멕시코', en: 'Mexico', flag: '🇲🇽', wits: '484', group: '미주' },
  { code: 'BR', ko: '브라질', en: 'Brazil', flag: '🇧🇷', wits: '076', group: '미주' },
  { code: 'CL', ko: '칠레', en: 'Chile', flag: '🇨🇱', wits: '152', group: '미주' },
  { code: 'PE', ko: '페루', en: 'Peru', flag: '🇵🇪', wits: '604', group: '미주' },
  { code: 'CO', ko: '콜롬비아', en: 'Colombia', flag: '🇨🇴', wits: '170', group: '미주' },
  { code: 'AR', ko: '아르헨티나', en: 'Argentina', flag: '🇦🇷', wits: '032', group: '미주' },
  { code: 'GB', ko: '영국', en: 'United Kingdom', flag: '🇬🇧', wits: '826', group: '유럽' },
  { code: 'CH', ko: '스위스', en: 'Switzerland', flag: '🇨🇭', wits: '757', alt: '756', group: '유럽' },
  { code: 'NO', ko: '노르웨이', en: 'Norway', flag: '🇳🇴', wits: '578', alt: '579', group: '유럽' },
  { code: 'TR', ko: '튀르키예', en: 'Türkiye', flag: '🇹🇷', wits: '792', group: '유럽' },
  { code: 'RU', ko: '러시아', en: 'Russian Federation', flag: '🇷🇺', wits: '643', group: '유럽' },
  { code: 'UA', ko: '우크라이나', en: 'Ukraine', flag: '🇺🇦', wits: '804', group: '유럽' },
  { code: 'AE', ko: '아랍에미리트', en: 'United Arab Emirates', flag: '🇦🇪', wits: '784', group: '중동·아프리카' },
  { code: 'SA', ko: '사우디아라비아', en: 'Saudi Arabia', flag: '🇸🇦', wits: '682', group: '중동·아프리카' },
  { code: 'IL', ko: '이스라엘', en: 'Israel', flag: '🇮🇱', wits: '376', group: '중동·아프리카' },
  { code: 'EG', ko: '이집트', en: 'Egypt', flag: '🇪🇬', wits: '818', group: '중동·아프리카' },
  { code: 'ZA', ko: '남아프리카공화국', en: 'South Africa', flag: '🇿🇦', wits: '710', group: '중동·아프리카' },
  { code: 'NG', ko: '나이지리아', en: 'Nigeria', flag: '🇳🇬', wits: '566', group: '중동·아프리카' },
  { code: 'KE', ko: '케냐', en: 'Kenya', flag: '🇰🇪', wits: '404', group: '중동·아프리카' },
];

const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));

/** 기본으로 조회하는 국가 (사용자가 고르지 않았을 때) */
const DEFAULT_CODES = ['KR', 'US', 'EU', 'JP', 'CN', 'TW'];

function getCountry(code) {
  return BY_CODE.get(String(code || '').toUpperCase()) || null;
}

/** 쉼표로 구분된 국가코드 문자열을 국가 객체 배열로 바꾼다. */
function resolveCountries(param) {
  const raw = String(param || '').trim();
  const codes = raw
    ? raw.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
    : DEFAULT_CODES;
  const seen = new Set();
  const out = [];
  const unknown = [];
  for (const code of codes) {
    if (seen.has(code)) continue;
    seen.add(code);
    const country = getCountry(code);
    if (country) out.push(country);
    else unknown.push(code);
  }
  return { countries: out, unknown };
}

module.exports = { COUNTRIES, DEFAULT_CODES, getCountry, resolveCountries };
