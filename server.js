'use strict';

require('dotenv').config();
const express = require('express');
const path = require('path');

const hs = require('./src/hsSearch');
const ai = require('./src/ai');
const unipass = require('./src/providers/unipass');
const { lookupTariffs } = require('./src/tariff');
const { COUNTRIES, DEFAULT_CODES } = require('./src/countries');

const app = express();
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

/** 라우트 핸들러의 예외를 한곳에서 처리하기 위한 래퍼 */
const wrap = (fn) => (req, res) => {
  Promise.resolve(fn(req, res)).catch((err) => {
    const status = err.statusCode || 500;
    if (status >= 500) console.error(`[${req.method} ${req.path}]`, err);
    res.status(status).json({ error: err.message || '서버 오류가 발생했습니다.' });
  });
};

// ── 메타 ────────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    hsEntries: hs.count,
    chapters: hs.CHAPTERS.length,
    countries: COUNTRIES.length,
    providers: {
      wits: { configured: true, keyRequired: false, note: '다국가 MFN 실행세율' },
      usitc: { configured: true, keyRequired: false, note: '미국 HTSUS' },
      unipass: {
        configured: unipass.isConfigured(),
        keyRequired: true,
        note: unipass.isConfigured()
          ? '관세청 관세율기본조회 사용 가능'
          : 'UNIPASS_API_KEY 미설정 - 한국은 WITS 평균세율로 대체됩니다',
      },
    },
    ai: { configured: ai.isConfigured(), model: process.env.OPENAI_MODEL || 'gpt-4o-mini' },
  });
});

app.get('/api/countries', (req, res) => {
  res.json({ countries: COUNTRIES, defaults: DEFAULT_CODES });
});

app.get('/api/chapters', (req, res) => {
  res.json({ chapters: hs.CHAPTERS });
});

// ── HS 코드 검색 ────────────────────────────────────────────────────────
app.get('/api/hs/search', (req, res) => {
  const q = String(req.query.q || '');
  const limit = Math.min(Number(req.query.limit) || 15, 50);
  res.json({ query: q, results: hs.search(q, { limit }) });
});

app.post('/api/hs/ai', wrap(async (req, res) => {
  const query = String((req.body && req.body.query) || '').trim();
  if (!query) {
    const err = new Error('물품 설명(query)을 입력해 주세요.');
    err.statusCode = 400;
    throw err;
  }
  if (!ai.isConfigured()) {
    return res.status(503).json({
      error: 'AI 추천이 꺼져 있습니다. OPENAI_API_KEY 를 설정하면 사용할 수 있습니다.',
      fallback: hs.search(query, { limit: 10 }),
    });
  }
  const result = await ai.suggest(query);
  res.json({ query, ...result });
}));

// ── 관세 조회 ───────────────────────────────────────────────────────────
app.get('/api/tariff', wrap(async (req, res) => {
  const code = String(req.query.hs || '');
  const countries = String(req.query.countries || '');
  res.json(await lookupTariffs(code, countries));
}));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use((req, res) => res.status(404).json({ error: '없는 API 경로입니다.' }));

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`📦 HS코드·관세 조회 서버 시작: http://localhost:${PORT}`);
    if (!unipass.isConfigured()) console.log('   ⚠️  UNIPASS_API_KEY 미설정 - 한국 세율은 WITS 평균값으로 대체됩니다.');
    if (!ai.isConfigured()) console.log('   ⚠️  OPENAI_API_KEY 미설정 - AI 추천 없이 키워드 검색만 동작합니다.');
  });
}

module.exports = app;
