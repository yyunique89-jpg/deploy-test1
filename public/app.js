'use strict';

const state = {
  countries: [],
  defaults: [],
  selectedCountries: new Set(),
  selectedHs: null,
};

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}, children = []) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const child of [].concat(children)) {
    if (child != null) node.append(child);
  }
  return node;
};

async function api(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `요청 실패 (${res.status})`), { data });
  return data;
}

// ── 시작 ────────────────────────────────────────────────────────────────
async function init() {
  renderStatus();
  await loadCountries();
  bindEvents();
}

async function renderStatus() {
  const box = $('#provider-status');
  try {
    const health = await api('/api/health');
    const pills = [
      ['내장 HS 사전', true, `${health.hsEntries}개 소호`],
      ['관세청 UNIPASS', health.providers.unipass.configured, health.providers.unipass.configured ? '연동됨' : '키 미설정'],
      ['미국 HTSUS', true, '공개 API'],
      ['WITS 다국가', true, `${health.countries}개국`],
      ['AI 추천', health.ai.configured, health.ai.configured ? health.ai.model : '키 미설정'],
    ];
    box.replaceChildren(
      ...pills.map(([name, on, detail]) =>
        el('span', { className: `status-pill ${on ? 'on' : 'off'}`, textContent: `${on ? '●' : '○'} ${name}: ${detail}` })
      )
    );
  } catch (err) {
    box.replaceChildren(el('span', { className: 'status-pill off', textContent: `서버 상태 확인 실패: ${err.message}` }));
  }
}

async function loadCountries() {
  const data = await api('/api/countries');
  state.countries = data.countries;
  state.defaults = data.defaults;
  state.selectedCountries = new Set(data.defaults);
  renderCountries();
}

function renderCountries() {
  const list = $('#country-list');
  const groups = new Map();
  for (const c of state.countries) {
    if (!groups.has(c.group)) groups.set(c.group, []);
    groups.get(c.group).push(c);
  }

  const nodes = [];
  for (const [group, members] of groups) {
    nodes.push(el('div', { className: 'country-group-title', textContent: group }));
    for (const c of members) {
      const input = el('input', { type: 'checkbox', value: c.code, checked: state.selectedCountries.has(c.code) });
      input.addEventListener('change', () => {
        if (input.checked) state.selectedCountries.add(c.code);
        else state.selectedCountries.delete(c.code);
        updateCountryCount();
      });
      nodes.push(el('label', { title: c.note || c.en }, [input, `${c.flag} ${c.ko}`]));
    }
  }
  list.replaceChildren(...nodes);
  updateCountryCount();
}

function updateCountryCount() {
  $('#country-count').textContent = `${state.selectedCountries.size}개국 선택됨`;
}

function applyPreset(preset) {
  const codes = {
    default: state.defaults,
    asia: state.countries.filter((c) => c.group === '아시아').map((c) => c.code),
    all: state.countries.map((c) => c.code),
    none: [],
  }[preset];
  state.selectedCountries = new Set(codes);
  renderCountries();
}

// ── HS 검색 ─────────────────────────────────────────────────────────────
function bindEvents() {
  $('#search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch($('#query').value);
  });

  $('#ai-btn').addEventListener('click', () => runAiSearch($('#query').value));

  document.querySelectorAll('[data-example]').forEach((btn) =>
    btn.addEventListener('click', () => {
      $('#query').value = btn.dataset.example;
      runSearch(btn.dataset.example);
    })
  );

  document.querySelectorAll('[data-preset]').forEach((btn) =>
    btn.addEventListener('click', () => applyPreset(btn.dataset.preset))
  );

  $('#calc-form').addEventListener('input', renderCalc);
}

async function runSearch(query) {
  const box = $('#search-results');
  if (!query.trim()) return;
  box.replaceChildren(el('p', { className: 'spinner', textContent: '검색 중…' }));
  try {
    const data = await api(`/api/hs/search?q=${encodeURIComponent(query)}&limit=12`);
    if (!data.results.length) {
      box.replaceChildren(
        el('p', { className: 'muted', textContent: '내장 사전에서 찾지 못했습니다. 🤖 AI 추천을 눌러보거나 HS 코드를 직접 입력해 보세요.' })
      );
      return;
    }
    box.replaceChildren(...data.results.map((r) => hsItem(r)));
  } catch (err) {
    box.replaceChildren(el('p', { className: 'error-box', textContent: err.message }));
  }
}

async function runAiSearch(query) {
  const box = $('#search-results');
  if (!query.trim()) return;
  const btn = $('#ai-btn');
  btn.disabled = true;
  box.replaceChildren(el('p', { className: 'spinner', textContent: 'AI가 품목분류를 추천하는 중…' }));
  try {
    const data = await api('/api/hs/ai', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    const nodes = data.candidates.map((c) =>
      hsItem({
        hs6: c.hs6,
        hs6Formatted: c.hs6Formatted,
        ko: c.nameKo || '(품명 미상)',
        chapterKo: c.chapterKo,
        en: c.reason,
        confidence: c.confidence,
        needMoreInfo: c.needMoreInfo,
        inDictionary: c.inDictionary,
      })
    );
    if (data.note) nodes.push(el('p', { className: 'muted', textContent: `📌 ${data.note}` }));
    box.replaceChildren(...(nodes.length ? nodes : [el('p', { className: 'muted', textContent: 'AI가 후보를 찾지 못했습니다.' })]));
  } catch (err) {
    const fallback = err.data && err.data.fallback;
    const nodes = [el('p', { className: 'error-box', textContent: err.message })];
    if (Array.isArray(fallback) && fallback.length) {
      nodes.push(el('p', { className: 'muted', textContent: '대신 키워드 검색 결과를 보여드립니다:' }));
      nodes.push(...fallback.map((r) => hsItem(r)));
    }
    box.replaceChildren(...nodes);
  } finally {
    btn.disabled = false;
  }
}

function hsItem(r) {
  const sub = [r.chapterKo ? `${r.chapter || r.hs6.slice(0, 2)}류 ${r.chapterKo}` : '', r.en]
    .filter(Boolean)
    .join(' · ');
  const conf = typeof r.confidence === 'number' ? `신뢰도 ${Math.round(r.confidence * 100)}%` : '';

  const button = el('button', { type: 'button', className: 'hs-item' }, [
    el('code', { textContent: r.hs6Formatted || r.hs6 }),
    el('div', { className: 'body' }, [
      el('div', { className: 'name', textContent: r.ko }),
      sub ? el('div', { className: 'sub', textContent: sub }) : null,
      r.needMoreInfo ? el('div', { className: 'sub', textContent: `❓ ${r.needMoreInfo}` }) : null,
      r.inDictionary === false ? el('div', { className: 'sub', textContent: '⚠️ 내장 사전에 없는 코드입니다. 확인이 필요합니다.' }) : null,
    ]),
    conf ? el('span', { className: 'conf', textContent: conf }) : null,
  ]);

  button.addEventListener('click', () => selectHs(r, button));
  return button;
}

// ── 관세 조회 ───────────────────────────────────────────────────────────
async function selectHs(item, button) {
  state.selectedHs = item;
  document.querySelectorAll('.hs-item').forEach((n) => n.classList.remove('selected'));
  if (button) button.classList.add('selected');

  $('#selected-hs').replaceChildren(
    el('span', {}, [
      '선택한 품목: ',
      el('strong', { textContent: `${item.hs6Formatted || item.hs6} ` }),
      item.ko,
    ])
  );

  if (!state.selectedCountries.size) {
    $('#tariff-results').replaceChildren(el('p', { className: 'muted', textContent: '2단계에서 수입국을 하나 이상 선택하세요.' }));
    return;
  }

  const box = $('#tariff-results');
  box.replaceChildren(el('p', { className: 'spinner', textContent: `${state.selectedCountries.size}개국 세율을 조회하는 중… (최대 20초)` }));

  try {
    const codes = [...state.selectedCountries].join(',');
    const data = await api(`/api/tariff?hs=${encodeURIComponent(item.hs6)}&countries=${encodeURIComponent(codes)}`);
    renderTariffs(data);
  } catch (err) {
    box.replaceChildren(el('p', { className: 'error-box', textContent: err.message }));
  }
}

function renderTariffs(data) {
  const box = $('#tariff-results');
  const ok = data.results.filter((r) => r.ok);
  const failed = data.results.filter((r) => !r.ok);

  const header = el('p', { className: 'muted' }, [
    `HS ${data.hs6Formatted} · ${data.results.length}개국 조회 · 성공 ${ok.length}건`,
    failed.length ? ` · 실패 ${failed.length}건` : '',
  ]);

  box.replaceChildren(header, ...[...ok, ...failed].map(countryCard));
}

function countryCard(result) {
  const c = result.country;
  const badges = [el('span', { className: 'badge', textContent: providerLabel(result.provider) })];
  if (result.year) badges.push(el('span', { className: 'badge', textContent: `${result.year}년 자료` }));
  if (result.hs10) badges.push(el('span', { className: 'badge', textContent: `세번 ${result.hs10}` }));
  if (result.fallbackUsed) badges.push(el('span', { className: 'badge', textContent: '대체 자료' }));

  const children = [
    el('header', {}, [el('h3', { textContent: `${c.flag} ${c.ko}` }), ...badges]),
  ];

  if (c.note) children.push(el('p', { className: 'muted', textContent: c.note }));

  if (result.ok && result.rates.length) {
    const rows = result.rates.map((rate) =>
      el('tr', {}, [
        el('td', { textContent: rate.label }),
        el('td', { className: 'rate', textContent: rate.rate }),
        el('td', { className: 'note', textContent: rate.note || '' }),
        el('td', {}, [
          typeof rate.value === 'number'
            ? el('button', {
                type: 'button',
                className: 'chip',
                textContent: '계산에 넣기',
                onclick: () => {
                  $('#calc-rate').value = rate.value;
                  $('#calc-vat').value = c.code === 'KR' ? 10 : 0;
                  renderCalc();
                  $('#calc-rate').scrollIntoView({ behavior: 'smooth', block: 'center' });
                },
              })
            : null,
        ]),
      ])
    );
    children.push(
      el('table', { className: 'rates' }, [
        el('thead', {}, el('tr', {}, [
          el('th', { textContent: '구분' }),
          el('th', { textContent: '세율' }),
          el('th', { textContent: '비고' }),
          el('th', { textContent: '' }),
        ])),
        el('tbody', {}, rows),
      ])
    );
    if (result.itemName) children.push(el('p', { className: 'muted', textContent: `품명: ${result.itemName}` }));
  } else {
    children.push(el('p', { className: 'msg', textContent: result.message || '세율 자료를 가져오지 못했습니다.' }));
    if (result.primaryMessage) {
      children.push(el('p', { className: 'msg', textContent: `1차 조회(${providerLabel(result.primaryProvider)}): ${result.primaryMessage}` }));
    }
  }

  if (result.source) {
    children.push(
      el('div', { className: 'source-line' }, [
        '출처: ',
        result.source.url && /^https?:\/\//.test(result.source.url) && !result.source.url.includes('crkyCn')
          ? el('a', { href: result.source.url, target: '_blank', rel: 'noopener noreferrer', textContent: result.source.name })
          : el('span', { textContent: result.source.name }),
      ])
    );
  }

  return el('article', { className: `country-card ${result.ok ? '' : 'failed'}` }, children);
}

function providerLabel(provider) {
  return { unipass: '관세청 UNIPASS', usitc: '미국 USITC HTS', wits: 'World Bank WITS' }[provider] || provider || '알 수 없음';
}

// ── 예상 세액 계산 ──────────────────────────────────────────────────────
function renderCalc() {
  const num = (sel) => {
    const v = Number($(sel).value);
    return Number.isFinite(v) && v >= 0 ? v : 0;
  };
  const value = num('#calc-value');
  const freight = num('#calc-freight');
  const insurance = num('#calc-insurance');
  const rate = num('#calc-rate');
  const vatRate = num('#calc-vat');

  const box = $('#calc-result');
  if (!value) {
    box.className = 'calc-result muted';
    box.replaceChildren('물품가격을 입력하면 예상 세액을 계산합니다.');
    return;
  }

  const cif = value + freight + insurance;
  const duty = (cif * rate) / 100;
  const vat = ((cif + duty) * vatRate) / 100;
  const total = duty + vat;
  const fmt = (n) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

  box.className = 'calc-result';
  box.replaceChildren(
    el('table', {}, el('tbody', {}, [
      el('tr', {}, [el('td', { textContent: '과세가격 (CIF)' }), el('td', { textContent: fmt(cif) })]),
      el('tr', {}, [el('td', { textContent: `관세 (${rate}%)` }), el('td', { textContent: fmt(duty) })]),
      el('tr', {}, [el('td', { textContent: `부가세 (${vatRate}%)` }), el('td', { textContent: fmt(vat) })]),
      el('tr', { className: 'total' }, [el('td', { textContent: '예상 세액 합계' }), el('td', { textContent: fmt(total) })]),
    ])),
    el('p', { className: 'muted', textContent: '통화 단위는 입력값 기준입니다. 종량세·조정관세·개별소비세 등은 반영되지 않습니다.' })
  );
}

init();
