'use strict';

const wits = require('./providers/wits');
const usitc = require('./providers/usitc');
const unipass = require('./providers/unipass');
const { resolveCountries } = require('./countries');
const hs = require('./hsSearch');

const DETAIL_PROVIDERS = { usitc, unipass };

/**
 * 국가별 조회 전략
 *  1) 전용 제공자(한국=UNIPASS, 미국=USITC)가 있고 사용 가능하면 그것을 먼저 쓴다.
 *  2) 실패하거나 전용 제공자가 없으면 WITS(무료·다국가)로 넘어간다.
 * 어느 쪽도 성공하지 못하면 세율을 추정하지 않고 실패 사유를 그대로 돌려준다.
 */
async function fetchForCountry(country, hs6, { hs10 } = {}) {
  const detailName = country.detail;
  let primary = null;

  if (detailName && DETAIL_PROVIDERS[detailName]) {
    primary = await DETAIL_PROVIDERS[detailName].fetchRate(country, hs6, { hs10 });
    if (primary.ok) {
      return { country: summary(country), ...primary, fallbackUsed: false };
    }
  }

  const fallback = await wits.fetchRate(country, hs6);
  return {
    country: summary(country),
    ...fallback,
    fallbackUsed: Boolean(primary),
    primaryMessage: primary ? primary.message : undefined,
    primaryProvider: primary ? primary.provider : undefined,
  };
}

function summary(country) {
  return {
    code: country.code,
    ko: country.ko,
    en: country.en,
    flag: country.flag,
    group: country.group,
    note: country.note || '',
  };
}

/**
 * 여러 수입국의 세율을 동시에 조회한다.
 * @param {string} hsInput  HS 코드(6~10자리, 구분기호 무관)
 * @param {string} countryParam 쉼표로 구분된 국가코드. 비우면 기본 국가 목록.
 */
async function lookupTariffs(hsInput, countryParam) {
  const digits = hs.normalizeCode(hsInput);
  if (digits.length < 6) {
    const err = new Error('HS 코드는 최소 6자리여야 합니다.');
    err.statusCode = 400;
    throw err;
  }

  const hs6 = digits.slice(0, 6);
  const hs10 = digits.length > 6 ? digits.slice(0, 10).padEnd(10, '0') : `${hs6}0000`;
  const { countries, unknown } = resolveCountries(countryParam);

  if (!countries.length) {
    const err = new Error('조회할 국가를 찾지 못했습니다.');
    err.statusCode = 400;
    throw err;
  }

  const results = await Promise.all(
    countries.map((country) =>
      fetchForCountry(country, hs6, { hs10 }).catch((err) => ({
        country: summary(country),
        ok: false,
        provider: 'unknown',
        rates: [],
        message: `조회 중 예기치 못한 오류: ${err.message}`,
      }))
    )
  );

  return {
    hs6,
    hs6Formatted: hs.formatHs6(hs6),
    hs10Used: hs10,
    item: hs.lookup(hs6),
    unknownCountries: unknown,
    results,
    disclaimer:
      '표시된 세율은 각 기관의 공개 자료를 그대로 옮긴 참고값입니다. 실제 통관 세율은 세번 10단위 분류, 원산지, 협정 적용 여부, 조정관세·할당관세 등에 따라 달라지므로 신고 전 관세사 또는 각국 세관에 확인하세요.',
  };
}

module.exports = { lookupTariffs, fetchForCountry };
