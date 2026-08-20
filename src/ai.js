'use strict';

const hs = require('./hsSearch');

/**
 * OpenAI를 이용한 HS 코드 추천 (선택 기능).
 * OPENAI_API_KEY 가 없으면 조용히 비활성화되고, 키워드 검색만 동작한다.
 */

let cachedClient = null;

function isConfigured() {
  return Boolean(process.env.OPENAI_API_KEY);
}

function getClient() {
  if (!cachedClient) {
    const OpenAI = require('openai');
    cachedClient = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return cachedClient;
}

const SYSTEM_PROMPT = `당신은 HS 품목분류 전문가입니다. 사용자가 설명한 물품을 HS 6단위 소호로 분류하세요.

규칙:
- HS 2022 기준 6단위 코드를 사용합니다.
- 후보를 1~4개 제시하고, 가장 유력한 것을 맨 앞에 둡니다.
- 각 후보마다 왜 그 소호인지, 어떤 정보가 더 있어야 확정할 수 있는지 한국어로 간단히 씁니다.
- 확실하지 않으면 confidence 를 낮게 주고 추측임을 밝힙니다. 없는 코드를 지어내지 마세요.
- 반드시 아래 JSON 스키마로만 답합니다.

{"candidates":[{"hs6":"851830","nameKo":"헤드폰·이어폰","reason":"...","confidence":0.0~1.0,"needMoreInfo":"..."}],"note":"분류 시 주의점"}`;

/**
 * @param {string} query 물품 설명
 * @returns {Promise<{candidates: Array, note: string, model: string}>}
 */
async function suggest(query) {
  const local = hs.search(query, { limit: 8 });
  const hint = local.length
    ? `\n\n참고로 내장 사전의 키워드 검색 결과는 다음과 같습니다(정답이 아닐 수 있음):\n${local
        .map((r) => `- ${r.hs6} ${r.ko}`)
        .join('\n')}`
    : '';

  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const completion = await getClient().chat.completions.create({
    model,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `물품 설명: ${query}${hint}` },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.2,
    max_tokens: 900,
  });

  const raw = completion.choices[0].message.content || '{}';
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('AI 응답을 해석하지 못했습니다.');
  }

  const candidates = (Array.isArray(parsed.candidates) ? parsed.candidates : [])
    .map((c) => {
      const code = hs.normalizeCode(c.hs6).slice(0, 6);
      if (code.length !== 6) return null;
      const known = hs.lookup(code);
      return {
        hs6: code,
        hs6Formatted: hs.formatHs6(code),
        nameKo: (known && !known.unknown ? known.ko : c.nameKo) || c.nameKo || '',
        chapterKo: known ? known.chapterKo : '',
        inDictionary: Boolean(known && !known.unknown),
        reason: c.reason || '',
        needMoreInfo: c.needMoreInfo || '',
        confidence: typeof c.confidence === 'number' ? Math.max(0, Math.min(1, c.confidence)) : null,
      };
    })
    .filter(Boolean);

  return { candidates, note: parsed.note || '', model };
}

module.exports = { suggest, isConfigured };
