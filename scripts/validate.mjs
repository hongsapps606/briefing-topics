import { lstatSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const maxBytes = 128 * 1024;
const lengths = { name: 40, category: 16, author: 60, description: 140, criteria: 400 };
const hidden = /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u;
const link = /:\/\/|www\.|\]\(|(?:https?|file|javascript|data|mailto|content|intent|tel):|[\p{L}\d-]\.(?!js\b)[a-z]{2,63}(?![a-z])|(?:\d{1,3}\.){3}\d/iu;
const markup = /[<>`]|\$\(|\$\{|(?:^|\n)\s*(?:system|developer|assistant|tool)\s*:/iu;

class Invalid extends Error {}
function check(ok, reason) {
  if (!ok) throw new Invalid(reason);
}

// Scan only syntactically valid JSON. JSON.parse alone silently replaces an earlier key.
function uniqueKeys(raw) {
  const stack = [];
  for (const [token, quoted, key] of raw.matchAll(/("(?:[^"\\]|\\.)*")(\s*:)?|[{}]/g)) {
    if (token === '{') stack.push(new Set());
    if (token === '}') stack.pop();
    if (key) {
      const name = JSON.parse(quoted);
      check(!stack.at(-1).has(name), '한 객체 안에 같은 필드가 두 번 있어요.');
      stack.at(-1).add(name);
    }
  }
}

function fields(value, keys, where) {
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(k => keys.includes(k)), where + '의 항목 구성을 확인하세요.');
}

function isText(value, limit, multiline) {
  if (typeof value !== 'string' || !value || value.length > limit || value.trim() !== value) return false;
  if (hidden.test(multiline ? value.replaceAll('\n', '') : value)) return false;
  const plain = value.normalize('NFKC');
  return !markup.test(plain) && !(multiline && link.test(plain));
}

function feedAddress(raw) {
  if (typeof raw !== 'string' || raw.length > 8192 || /%(?![\da-f]{2})/i.test(raw)) return false;
  let url;
  try { url = new URL(raw); } catch { return false; }
  if (raw !== url.href || url.protocol !== 'https:' || url.hostname.length > 253) return false;
  const labels = url.hostname.split('.');
  const tld = labels.at(-1);
  if (labels.length < 2 || !/^[a-z]{2,63}$/.test(tld) ||
      ['internal', 'local', 'localhost', 'lan', 'home', 'arpa', 'onion', 'test', 'invalid', 'corp', 'alt', 'example'].includes(tld)) return false;
  if (!labels.every(v => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(v))) return false;
  return raw === 'https://' + url.hostname + url.pathname && /^\/[a-z\d._~!$&'()*+,;=:@%/-]*$/i.test(url.pathname);
}

export function validate(input) {
  check(Buffer.byteLength(input) <= maxBytes, '목록은 최대 128 KiB입니다.');
  let raw, page;
  try {
    raw = typeof input === 'string' ? input : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input);
    page = JSON.parse(raw);
  } catch {
    throw new Invalid('UTF-8 인코딩과 JSON 문법을 확인하세요.');
  }
  uniqueKeys(raw);
  fields(page, ['schemaVersion', 'title', 'contact', 'topics'], '목록');
  check(page.schemaVersion === 1 && page.title === '브리핑 공동 주제' &&
    page.contact === 'https://github.com/hongsapps606/briefing-topics/issues', '목록의 버전, 제목, 문의 주소를 확인하세요.');
  check(Array.isArray(page.topics) && page.topics.length <= 40, 'topics 배열에 주제 40개까지 넣을 수 있어요.');
  const ids = new Set(), feeds = new Set();
  for (const [i, t] of page.topics.entries()) {
    const where = '주제 ' + (i + 1);
    fields(t, [...Object.keys(lengths), 'id', 'days', 'feedUrl', 'publisher'], where);
    check(typeof t.id === 'string' && /^[a-z\d][a-z\d_-]{0,63}$/i.test(t.id) && !ids.has(t.id),
      where + '의 ID 형식과 중복 여부를 확인하세요.');
    ids.add(t.id);
    check(t.days === 1 || t.days === 7, where + '의 기간은 1일 또는 7일입니다.');
    for (const [field, max] of Object.entries(lengths)) {
      check(isText(t[field], max, field === 'criteria'), where + '의 ' + field + ' 값과 길이를 확인하세요.');
    }
    check(Object.hasOwn(t, 'publisher') === Object.hasOwn(t, 'feedUrl'), where + '의 발행처와 구독 주소를 함께 적어 주세요.');
    if (Object.hasOwn(t, 'publisher')) check(isText(t.publisher, 60), where + '의 발행처를 확인하세요.');
    if (Object.hasOwn(t, 'feedUrl')) {
      check(feedAddress(t.feedUrl) && !feeds.has(t.feedUrl), where + '의 공개 HTTPS 피드 주소와 중복 여부를 확인하세요.');
      feeds.add(t.feedUrl);
    }
  }
  check(Buffer.byteLength(JSON.stringify(page)) <= maxBytes, '정규화한 목록이 128 KiB를 넘어요.');
  return page.topics.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const folder = new URL('../public', import.meta.url);
    check(lstatSync(folder).isDirectory(), '목록 폴더를 확인하세요.');
    const file = new URL('../public/catalog.json', import.meta.url);
    const stats = lstatSync(file);
    check(stats.isFile() && stats.size <= maxBytes, '목록 파일과 크기를 확인하세요.');
    console.log('목록 검사 통과 · 주제 ' + validate(readFileSync(file)) + '개');
  } catch (error) {
    console.error(error instanceof Invalid ? error.message : '목록을 확인할 수 없어요.');
    process.exitCode = 1;
  }
}
