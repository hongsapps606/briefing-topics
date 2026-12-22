'use strict';
const $ = id => document.getElementById(id);
const query = $('q'), feeds = $('feeds'), reset = $('reset'), total = $('total');
const categories = $('categories'), results = $('results'), message = $('message');
const manual = $('manual');
const directory = new URL('catalog.json', document.baseURI);
const normalize = s => s.normalize('NFKC').toLocaleLowerCase('ko').trim();
let selected = '', topics = [], timer;

function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function button(label, action) {
  const b = element('button', label);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
}

async function copy(value, note) {
  try {
    await navigator.clipboard.writeText(value);
    clearTimeout(timer);
    $('status').textContent = note;
    timer = setTimeout(() => { $('status').textContent = ''; }, 3200);
  } catch {
    const area = manual.querySelector('textarea');
    area.value = value;
    manual.showModal();
    area.focus();
    area.select();
  }
}

manual.querySelector('button').addEventListener('click', () => manual.close());
$('copy-list').addEventListener('click', () => copy(directory.href, '목록 주소를 복사했어요.'));
$('copy-list').hidden = false;

function topicRow(t) {
  const row = element('details', '', 'topic');
  const header = element('summary');
  const meta = element('span', '', 'meta');
  const period = t.days === 1 ? '지난 24시간' : '지난 7일';
  meta.append(element('strong', t.category), element('span', t.feedUrl ? t.publisher + ' · 구독 가능' : '조사 기준만'));
  header.append(meta, element('span', t.name, 'name'), element('span', t.description, 'desc'));

  const content = element('div', '', 'content');
  const actions = element('div', '', 'actions');
  const recipe = ['브리핑 · 조사 기준', t.name, period, '', t.criteria].join('\n');
  actions.append(button('조사 기준 복사', () => copy(recipe, '조사 기준을 복사했어요.')));
  if (t.feedUrl && new URL(t.feedUrl).protocol === 'https:') {
    const link = element('a', new URL(t.feedUrl).hostname + ' ↗');
    link.href = t.feedUrl;
    link.rel = 'noreferrer';
    actions.append(button('구독 주소 복사', () => copy(t.feedUrl, '구독 주소를 복사했어요.')), link);
  }
  content.append(element('h2', '조사 기준 · ' + period + ' · ' + t.author), element('p', t.criteria), actions);
  row.append(header, content);
  return row;
}

function show() {
  const terms = normalize(query.value).split(/\s+/);
  const visible = topics.filter(t => {
    if (selected && t.category !== selected || feeds.checked && !t.feedUrl) return false;
    const haystack = normalize([t.name, t.description, t.category, t.author, t.publisher, t.criteria].join(' '));
    return terms.every(word => haystack.includes(word));
  });
  for (const item of categories.children) item.setAttribute('aria-pressed', String(item.value === selected));
  results.replaceChildren(...visible.map(topicRow));
  total.textContent = '주제 ' + visible.length + '개';
  message.hidden = visible.length > 0;
  message.textContent = topics.length ? '일치하는 주제가 없어요. 검색어나 분야를 바꿔 보세요.' : '현재 공개된 주제가 없습니다.';
  reset.hidden = !selected && !query.value && !feeds.checked;
}

async function start() {
  try {
    const response = await fetch(directory, { credentials: 'omit' });
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (data.schemaVersion !== 1 || !Array.isArray(data.topics)) throw new Error();
    topics = data.topics;
    for (const value of new Set(['', ...topics.map(t => t.category)])) {
      const item = button(value || '전체', () => { selected = value; show(); });
      item.value = value;
      categories.append(item);
    }
    query.addEventListener('input', show);
    feeds.addEventListener('change', show);
    reset.addEventListener('click', () => {
      selected = query.value = '';
      feeds.checked = false;
      show();
      query.focus();
    });
    show();
    $('controls').hidden = false;
  } catch {
    message.textContent = '목록을 불러오지 못했어요. ';
    message.append(button('다시 시도', () => window.location.reload()));
  }
}

start();
