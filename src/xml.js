'use strict';

/**
 * 의존성 없는 최소 XML 파서.
 * UNIPASS(REST/XML)와 WITS(SDMX/XML) 응답을 다루기 위한 용도로,
 * 네임스페이스 접두사는 무시하고 태그명·속성·텍스트만 뽑아낸다.
 */

const TOKEN = new RegExp(
  [
    '<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>', // 1: CDATA
    '<\\?[\\s\\S]*?\\?>', //    선언
    '<!--[\\s\\S]*?-->', //    주석
    '<!DOCTYPE[^>]*>', //    doctype
    '</\\s*([^>\\s]+)\\s*>', // 2: 닫는 태그
    '<\\s*([^\\s/>]+)((?:"[^"]*"|\'[^\']*\'|[^>"\'])*?)(/?)\\s*>', // 3,4,5: 여는 태그
    '([^<]+)', // 6: 텍스트
  ].join('|'),
  'g'
);

const ATTR = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;

function decodeEntities(s) {
  return s.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e] || m;
  });
}

function localName(name) {
  const i = name.indexOf(':');
  return i === -1 ? name : name.slice(i + 1);
}

function parseAttrs(raw) {
  const attrs = {};
  if (!raw) return attrs;
  ATTR.lastIndex = 0;
  let m;
  while ((m = ATTR.exec(raw))) {
    attrs[localName(m[1])] = decodeEntities(m[3] !== undefined ? m[3] : m[4] || '');
  }
  return attrs;
}

/** XML 문자열을 { name, attrs, text, children[] } 트리로 변환한다. */
function parseXML(xml) {
  const root = { name: '#document', attrs: {}, text: '', children: [] };
  const stack = [root];
  TOKEN.lastIndex = 0;
  let m;
  while ((m = TOKEN.exec(xml))) {
    const [, cdata, closeTag, openTag, attrRaw, selfClose, text] = m;
    const top = stack[stack.length - 1];
    if (cdata !== undefined) {
      top.text += cdata;
    } else if (closeTag !== undefined) {
      // 짝이 맞는 가장 가까운 여는 태그까지 되감는다 (깨진 XML에도 견디도록).
      const name = localName(closeTag);
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].name === name) {
          stack.length = i;
          break;
        }
      }
    } else if (openTag !== undefined) {
      const node = {
        name: localName(openTag),
        attrs: parseAttrs(attrRaw),
        text: '',
        children: [],
      };
      top.children.push(node);
      if (!selfClose) stack.push(node);
    } else if (text !== undefined) {
      top.text += decodeEntities(text);
    }
  }
  return root;
}

/** 트리 전체에서 이름이 일치하는 노드를 모두 찾는다. */
function findAll(node, name, out = []) {
  for (const child of node.children) {
    if (child.name === name) out.push(child);
    findAll(child, name, out);
  }
  return out;
}

/** 자식 요소 중 첫 번째로 이름이 일치하는 것의 텍스트를 반환한다. */
function childText(node, names) {
  const list = Array.isArray(names) ? names : [names];
  for (const name of list) {
    const hit = node.children.find((c) => c.name === name);
    if (hit && hit.text.trim()) return hit.text.trim();
  }
  return '';
}

/** 자식 요소들을 { 태그명: 텍스트 } 로 평탄화한다 (하위 요소가 없는 것만). */
function leafMap(node) {
  const out = {};
  for (const child of node.children) {
    if (child.children.length === 0) {
      const v = child.text.trim();
      if (v) out[child.name] = v;
    }
  }
  return out;
}

module.exports = { parseXML, findAll, childText, leafMap, localName };
