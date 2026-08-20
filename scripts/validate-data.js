'use strict';

/** data/*.json 의 무결성을 확인한다 (npm run check). */
const codes = require('../data/hs-codes.json');
const chapters = require('../data/hs-chapters.json');

const problems = [];
const chapterSet = new Set(chapters.map((c) => c.c));
const seen = new Set();

if (chapters.length !== 96) problems.push(`류(chapter) 개수가 96이 아님: ${chapters.length}`);
for (const ch of chapters) {
  if (!/^[0-9]{2}$/.test(ch.c)) problems.push(`잘못된 류 코드: ${ch.c}`);
  if (!ch.ko || !ch.en) problems.push(`류 ${ch.c} 의 이름 누락`);
}

for (const item of codes) {
  if (!/^[0-9]{6}$/.test(item.c)) problems.push(`잘못된 HS6 코드: ${item.c}`);
  if (seen.has(item.c)) problems.push(`중복 HS6 코드: ${item.c}`);
  seen.add(item.c);
  for (const field of ['ko', 'en', 'kw']) {
    if (!item[field] || !String(item[field]).trim()) problems.push(`${item.c} 의 ${field} 누락`);
  }
  if (!chapterSet.has(item.c.slice(0, 2))) problems.push(`${item.c} 의 류 ${item.c.slice(0, 2)} 가 목록에 없음`);
}

if (problems.length) {
  console.error(`데이터 검증 실패 (${problems.length}건):`);
  problems.forEach((p) => console.error(' -', p));
  process.exit(1);
}

console.log(`데이터 검증 통과: HS6 ${codes.length}개, 류 ${chapters.length}개`);
