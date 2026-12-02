/* =====================================================================
   Дневник пасечника — одностраничное приложение без зависимостей.
   Данные хранятся в localStorage браузера (ключ beeDiary.v1).
   ===================================================================== */
'use strict';

/* ---------------------------- Константы ---------------------------- */
const KEY = 'beeDiary.v1';
const BACKUP_KEY = 'beeDiary.backup';
const COLLECTIONS = ['hives', 'inspections', 'weights', 'transactions', 'tasks', 'stock', 'apiaries', 'notes', 'treatments', 'harvests'];

const STATUS = {
  active:  { label: 'Активен',    tone: 'good' },
  split:   { label: 'На отводке', tone: 'warn' },
  reserve: { label: 'Резерв',     tone: 'neutral' },
  removed: { label: 'Снят',       tone: 'muted' },
};

const WEATHER = ['☀️ Ясно', '🌤 Переменно', '☁️ Облачно', '🌧 Дождь', '💨 Ветрено'];

// Чек-лист осмотра. single — можно выбрать только один вариант в группе.
const GROUPS = [
  { key: 'eggs',    title: 'Засев',              single: true,  opts: ['Засев есть', 'Засева нет'] },
  { key: 'brood',   title: 'Расплод',                           opts: ['Открытый расплод', 'Печатный расплод', 'Пёстрый расплод', 'Трутневый расплод'] },
  { key: 'queen',   title: 'Матка',              single: true,  opts: ['Матка найдена', 'Матка не найдена', 'Бесматочная'] },
  { key: 'cells',   title: 'Маточники и роение',                opts: ['Роевые маточники', 'Свищевые маточники', 'Тихая смена', 'Роевое настроение'] },
  { key: 'stores',  title: 'Корма / мёд',        single: true,  opts: ['Корма: мало', 'Корма: норма', 'Корма: полно'] },
  { key: 'health',  title: 'Здоровье',                          opts: ['Без проблем', 'Варроатоз', 'Болезни', 'Вредители', 'Подмор'] },
  { key: 'temper',  title: 'Характер семьи',     single: true,  opts: ['Спокойная', 'Нервная', 'Агрессивная'] },
  { key: 'actions', title: 'Что сделано',                       opts: ['Подкормка', 'Обработка', 'Расширение', 'Добавлен корпус', 'Отбор мёда', 'Сделан отвод', 'Подсадка матки', 'Сокращение гнезда'] },
];
const ALL_OPTS = GROUPS.flatMap(g => g.opts);

const TONE = {};
['Засев есть', 'Открытый расплод', 'Печатный расплод', 'Матка найдена', 'Корма: норма', 'Корма: полно', 'Без проблем', 'Спокойная']
  .forEach(t => TONE[t] = 'good');
['Пёстрый расплод', 'Матка не найдена', 'Тихая смена', 'Подмор', 'Нервная']
  .forEach(t => TONE[t] = 'warn');
['Засева нет', 'Трутневый расплод', 'Бесматочная', 'Роевые маточники', 'Свищевые маточники', 'Роевое настроение',
 'Корма: мало', 'Варроатоз', 'Болезни', 'Вредители', 'Агрессивная']
  .forEach(t => TONE[t] = 'bad');
GROUPS.find(g => g.key === 'actions').opts.forEach(t => TONE[t] = 'act');

const CATS = {
  expense: ['Инвентарь', 'Вощина / рамки', 'Лечение / подкормка', 'Тара', 'Перевозка / прочее'],
  income:  ['Продажа мёда', 'Продажа пакетов / отводков', 'Воск / прополис / перга', 'Прочий доход'],
};
const CURRENCIES = ['UAH', 'USD', 'EUR', 'PLN', 'GBP', 'MDL', 'KZT', 'RUB'];
const TASK_TEMPLATES = ['Проверить маточники', 'Обработать от клеща', 'Откачать корпус', 'Подкормить',
  'Расширить гнездо', 'Поставить магазин', 'Проверить засев', 'Утеплить на зиму'];
const SERIES_COLORS = ['#c98a1b', '#5d7d4b', '#b0523c', '#4f6f8f', '#8a5aa0', '#3e8a83'];

// Цвет метки матки по последней цифре года (международная система)
const QUEEN_COLORS = { 1: ['#f4f2ea', 'белая'], 2: ['#f2c230', 'жёлтая'], 3: ['#d9473b', 'красная'], 4: ['#4f9a4a', 'зелёная'], 0: ['#3b7dd8', 'синяя'] };

/* ---------------------------- Утилиты ---------------------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const parseD = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return isoDate(d); };
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
const today = () => isoDate();
const num = v => { if (v === null || v === undefined || v === '') return null; const n = parseFloat(String(v).replace(',', '.').replace(/\s/g, '')); return Number.isFinite(n) ? n : null; };
const fmtNum = (n, d = 1) => (n ?? 0).toLocaleString('ru-RU', { maximumFractionDigits: d });
const byDateDesc = (a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''));
const byDateAsc = (a, b) => -byDateDesc(a, b);

function fmtDate(s, forceYear) {
  if (!s) return '';
  const d = parseD(s);
  const showYear = forceYear || d.getFullYear() !== new Date().getFullYear();
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', ...(showYear ? { year: 'numeric' } : {}) });
}
function fmtDateLong(s) {
  if (!s) return '';
  const d = parseD(s);
  const showYear = d.getFullYear() !== new Date().getFullYear();
  const str = d.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', ...(showYear ? { year: 'numeric' } : {}) });
  const n = daysBetween(s, today());
  const rel = n === 0 ? 'Сегодня · ' : n === 1 ? 'Вчера · ' : '';
  return rel + str;
}
function ago(s) {
  if (!s) return '';
  const n = daysBetween(s, today());
  if (n === 0) return 'сегодня';
  if (n === 1) return 'вчера';
  if (n === -1) return 'завтра';
  if (n < 0) return `через ${-n} дн.`;
  return `${n} дн. назад`;
}
function money(v, cur) {
  try {
    return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: cur || D.settings.currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(v || 0);
  } catch { return `${fmtNum(v, 2)} ${cur}`; }
}

/* ---------------------------- Хранилище ---------------------------- */
let D;
let storageOK = true;

function emptyData() {
  return {
    version: 1,
    settings: { currency: 'UAH', theme: 'auto', apiaryName: 'Моя пасека', customTags: [], welcomeDone: false, location: null, dictLang: 'ru-RU', tipsHidden: '' },
    hives: [], inspections: [], weights: [], transactions: [], tasks: [], stock: [], apiaries: [], notes: [], treatments: [], harvests: [],
  };
}
function normalize(src) {
  const e = emptyData();
  if (!src || typeof src !== 'object') return e;
  const out = { ...e, version: 1, savedAt: src.savedAt || '', settings: { ...e.settings, ...(src.settings || {}) } };
  COLLECTIONS.forEach(c => {
    out[c] = Array.isArray(src[c]) ? src[c].filter(x => x && typeof x === 'object').map(x => ({ ...x, id: String(x.id || uid()) })) : [];
  });
  out.inspections.forEach(i => { if (!Array.isArray(i.tags)) i.tags = i.tags ? String(i.tags).split('|').map(s => s.trim()).filter(Boolean) : []; });
  if (!Array.isArray(out.settings.customTags)) out.settings.customTags = [];
  return out;
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    D = normalize(raw ? JSON.parse(raw) : null);
  } catch (e) {
    storageOK = false;
    D = emptyData();
  }
}
function save() {
  D.savedAt = new Date().toISOString();
  try { localStorage.setItem(KEY, JSON.stringify(D)); storageOK = true; }
  catch (e) { storageOK = false; toast('⚠️ Основное хранилище переполнено — данные сохранены в резервную копию браузера. Сделайте экспорт.'); }
  // Дублируем в IndexedDB + дневные снимки + файл (см. advisor.js)
  if (typeof mirrorSave === 'function') mirrorSave();
  updateBadge();
}
function backup() {
  try { localStorage.setItem(BACKUP_KEY, JSON.stringify({ at: new Date().toISOString(), data: D })); } catch { /* ignore */ }
}
function upsert(list, rec) {
  const i = list.findIndex(x => x.id === rec.id);
  if (i >= 0) list[i] = { ...list[i], ...rec }; else list.push(rec);
}

/* ---------------------------- Доменные помощники ---------------------------- */
const hiveById = id => D.hives.find(h => h.id === id);
const hiveName = id => id === 'all' ? 'Вся пасека' : !id ? 'Вся пасека' : (hiveById(id)?.name ?? 'удалённый улей');
const sortedHives = () => [...D.hives].sort((a, b) => String(a.name).localeCompare(String(b.name), 'ru', { numeric: true }));
const workingHives = () => sortedHives().filter(h => h.status !== 'removed');
const lastInspection = id => D.inspections.filter(i => i.hiveId === id).sort(byDateDesc)[0];
const lastWeight = id => D.weights.filter(w => w.hiveId === id).sort(byDateDesc)[0];
const tagChip = t => `<span class="tag tone-${TONE[t] || 'neutral'}">${esc(t)}</span>`;
const statusBadge = s => `<span class="badge ${STATUS[s]?.tone || 'neutral'}">${STATUS[s]?.label || esc(s)}</span>`;
const emptyBox = (ico, title, text = '') => `<div class="empty"><span class="empty-ico">${ico}</span><b>${title}</b>${text}</div>`;
const taskSort = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || String(a.title).localeCompare(String(b.title));

function queenLine(h) {
  if (!h.queenYear && !h.queenNote) return '';
  const y = parseInt(h.queenYear, 10);
  const c = Number.isFinite(y) ? QUEEN_COLORS[y % 5] : null;
  return `<div class="queen">${c ? `<span class="queen-dot" style="background:${c[0]}" title="Метка: ${c[1]}"></span>` : '👑'}
    <span>Матка ${Number.isFinite(y) ? y + ' г.' : ''}${h.queenNote ? ' · ' + esc(h.queenNote) : ''}</span></div>`;
}
function hiveOptions(selected, { allLabel = '— вся пасека / без привязки —', includeRemoved = false } = {}) {
  const list = includeRemoved ? sortedHives() : sortedHives().filter(h => h.status !== 'removed' || h.id === selected);
  return `<option value="">${allLabel}</option>` +
    list.map(h => `<option value="${h.id}" ${h.id === selected ? 'selected' : ''}>${esc(h.name)}</option>`).join('');
}

/* ---------------------------- UI-состояние ---------------------------- */
const ui = {
  hiveFilter: 'working',
  journal: { hive: '', from: '', to: '', q: '', tags: [], types: { insp: true, weight: false, money: false, notes: true, care: false, harvest: false } },
  weight: { hives: [], range: '90' },
  money: { period: 'month', from: '', to: '', hive: '', type: '' },
  showDone: false,
};

/* =====================================================================
   ЭКРАНЫ
   ===================================================================== */
const VIEWS = {};

/* ---------- Пасека ---------- */
VIEWS.hives = () => {
  let html = '';
  if (!D.settings.welcomeDone && !D.hives.length) {
    html += `<section class="card welcome">
      <h2>Добро пожаловать на пасеку 🐝</h2>
      <p>Можно сразу загрузить демо-данные (3 улья, осмотры, вес, финансы, задачи), чтобы всё потрогать, а потом удалить их одной кнопкой.</p>
      <div class="row">
        <button class="btn btn-primary btn-lg" data-action="demo-load">Загрузить демо-данные</button>
        <button class="btn btn-lg" data-action="welcome-skip">Начать с чистого листа</button>
      </div>
      ${storageOK ? '' : '<p class="warn-box">⚠️ Браузер не разрешает сохранять данные (приватный режим?). Делайте экспорт в JSON.</p>'}
    </section>`;
  }
  const t = today();
  const yStart = `${new Date().getFullYear()}-01-01`;
  const working = D.hives.filter(h => h.status !== 'removed').length;
  const active = D.hives.filter(h => h.status === 'active').length;
  const due = D.tasks.filter(x => !x.done && x.due && x.due <= t);
  const overdue = due.filter(x => x.due < t).length;
  const lastI = [...D.inspections].sort(byDateDesc)[0];
  const honey = D.inspections.filter(i => i.date >= yStart).reduce((a, i) => a + (num(i.honeyKg) || 0), 0);
  html += `<section class="stats">
    <div class="stat"><div class="v">${active}</div><div class="l">Активных семей</div><div class="s">${working} в работе</div></div>
    <div class="stat ${overdue ? 'bad' : ''}"><div class="v">${due.length}</div><div class="l">Задач на сегодня</div><div class="s">${overdue ? overdue + ' просрочено' : 'без просрочек'}</div></div>
    <div class="stat"><div class="v">${lastI ? ago(lastI.date) : '—'}</div><div class="l">Последний осмотр</div><div class="s">${lastI ? esc(hiveName(lastI.hiveId)) : 'пока нет'}</div></div>
    <div class="stat good"><div class="v">${fmtNum(honey)} кг</div><div class="l">Мёда за ${new Date().getFullYear()}</div><div class="s">по отметкам в осмотрах</div></div>
  </section>`;

  html += homeExtras();
  const upcoming = D.tasks.filter(x => !x.done).sort(taskSort).slice(0, 3);
  if (upcoming.length) {
    html += `<section class="card"><div class="card-head"><h3>Ближайшие задачи</h3><a href="#tasks" class="link">Все →</a></div>${upcoming.map(taskRow).join('')}</section>`;
  }

  const f = ui.hiveFilter;
  const filters = [['working', 'В работе'], ['active', 'Активные'], ['split', 'Отводки'], ['reserve', 'Резерв'], ['removed', 'Сняты'], ['all', 'Все']];
  html += `<div class="toolbar">
    <h2>Ульи</h2>
    <button class="btn btn-soft" data-action="hive-new">＋ Улей</button>
  </div>
  <div class="seg">${filters.map(([k, l]) => `<button class="seg-btn ${f === k ? 'on' : ''}" data-action="hive-filter" data-v="${k}">${l}</button>`).join('')}</div>`;

  const list = sortedHives().filter(h => f === 'all' || (f === 'working' ? h.status !== 'removed' : h.status === f));
  html += list.length
    ? `<div class="grid">${list.map(hiveCard).join('')}</div>`
    : emptyBox('🏡', D.hives.length ? 'В этом фильтре ульев нет' : 'Ульев пока нет', D.hives.length ? '' : '<div>Нажмите «＋ Улей», чтобы добавить первую семью.</div>');
  html += `<button class="btn btn-block btn-lg" data-action="insp-new" data-hive="all">📝 Запись «По всей пасеке»</button>`;
  return html;
};

function hiveCard(h) {
  const last = lastInspection(h.id);
  const w = lastWeight(h.id);
  const open = D.tasks.filter(t => !t.done && t.hiveId === h.id).length;
  const tags = last ? [...last.tags].sort((a, b) => (TONE[a] === 'bad' ? -1 : 0) - (TONE[b] === 'bad' ? -1 : 0)) : [];
  return `<article class="hive-card status-${h.status}">
    <a class="hive-main" href="#hive/${h.id}">
      <div class="hive-top">
        <span class="hive-icon">${h.isControl ? '⚖️' : '🐝'}</span>
        <div><div class="hive-name">${esc(h.name)}</div><div class="muted small">${esc(h.breed || 'порода не указана')}</div></div>
        ${statusBadge(h.status)}
      </div>
      ${queenLine(h)}
      ${healthLine(h)}
      <div class="hive-meta">
        <span>🔍 ${last ? 'осмотр ' + ago(last.date) : 'ещё не осматривали'}</span>
        ${w ? `<span>⚖️ ${fmtNum(num(w.kg))} кг</span>` : ''}
        ${open ? `<span>📌 задач: ${open}</span>` : ''}
      </div>
      ${tags.length ? `<div class="tags">${tags.slice(0, 4).map(tagChip).join('')}${tags.length > 4 ? `<span class="tag">+${tags.length - 4}</span>` : ''}</div>` : ''}
    </a>
    <div class="hive-actions">
      <button class="btn btn-primary" data-action="insp-new" data-hive="${h.id}">📝 Осмотр</button>
      <button class="btn" data-action="weight-new" data-hive="${h.id}">⚖️ Вес</button>
    </div>
  </article>`;
}

/* ---------- Карточка улья ---------- */
VIEWS.hive = id => {
  const h = hiveById(id);
  if (!h) return `<a href="#hives" class="back">← Пасека</a>` + emptyBox('🤷', 'Улей не найден');
  const insps = D.inspections.filter(i => i.hiveId === id).sort(byDateDesc);
  const ws = D.weights.filter(w => w.hiveId === id).sort(byDateAsc);
  const tasks = D.tasks.filter(t => t.hiveId === id && !t.done).sort(taskSort);
  const tx = D.transactions.filter(t => t.hiveId === id).sort(byDateDesc);
  const honey = honeyKg(r => r.hiveId === id);
  const lw = ws[ws.length - 1];
  const strength = insps.find(i => num(i.strength) != null);

  let html = `<a href="#hives" class="back">← Пасека</a>
  <section class="card hive-hero">
    <div class="hive-top">
      <span class="hive-icon">${h.isControl ? '⚖️' : '🐝'}</span>
      <div><h2>${esc(h.name)}</h2><div class="muted small">${esc(h.breed || 'порода не указана')}${h.isControl ? ' · контрольный улей' : ''}</div></div>
      ${statusBadge(h.status)}
      <button class="icon-btn" data-action="hive-edit" data-id="${h.id}" aria-label="Редактировать улей">✏️</button>
    </div>
    ${queenLine(h)}
    ${healthLine(h)}
    ${h.notes ? `<p class="notes muted">${esc(h.notes)}</p>` : ''}
    <div class="stats mini" style="margin-top:12px">
      <div class="stat"><div class="v">${insps.length}</div><div class="l">осмотров</div><div class="s">${insps[0] ? 'последний ' + ago(insps[0].date) : '—'}</div></div>
      <div class="stat"><div class="v">${lw ? fmtNum(num(lw.kg)) + ' кг' : '—'}</div><div class="l">вес</div><div class="s">${lw ? fmtDate(lw.date) : 'не взвешивали'}</div></div>
      <div class="stat"><div class="v">${strength ? fmtNum(num(strength.strength)) : '—'}</div><div class="l">улочек пчёл</div><div class="s">${strength ? fmtDate(strength.date) : 'нет данных'}</div></div>
      <div class="stat"><div class="v">${fmtNum(honey)} кг</div><div class="l">мёда отобрано</div><div class="s">за всё время</div></div>
    </div>
    <div class="quick-row">
      <button class="btn btn-primary" data-action="insp-new" data-hive="${h.id}">📝 Осмотр</button>
      <button class="btn" data-action="weight-new" data-hive="${h.id}">⚖️ Вес</button>
      <button class="btn" data-action="task-new" data-hive="${h.id}">📌 Задача</button>
      <button class="btn" data-action="tx-new" data-hive="${h.id}">💰 Операция</button>
    </div>
    ${hiveExtraButtons(h)}
  </section>` + hiveAdviceCard(h) + (typeof hiveBoxCard === 'function' ? hiveBoxCard(h) : '');

  if (ws.length) {
    html += `<section class="card"><div class="card-head"><h3>Динамика веса</h3><a class="link" href="#weight" data-action="weight-focus" data-hive="${h.id}">Подробнее →</a></div>
      ${ws.length > 1 ? lineChart([{ name: h.name, color: SERIES_COLORS[0], points: ws.map(w => ({ d: w.date, v: num(w.kg), id: w.id })) }]) : `<p class="muted">Один замер: ${fmtNum(num(ws[0].kg))} кг (${fmtDate(ws[0].date)}). Добавьте ещё, чтобы увидеть график.</p>`}
      ${storesInsight(h.id)}
    </section>`;
  }
  if (tasks.length) {
    html += `<section class="card"><h3>Задачи по улью</h3>${tasks.map(taskRow).join('')}</section>`;
  }
  html += `<div class="toolbar"><h3>История осмотров</h3><span class="muted small">${insps.length} шт.</span></div>`;
  html += insps.length ? `<div class="list">${insps.map(i => inspCard(i, false)).join('')}</div>` : emptyBox('📝', 'Осмотров ещё нет', '<div>Нажмите «Осмотр» — это займёт полминуты.</div>');
  html += hiveExtraSections(h);
  if (tx.length) {
    html += `<div class="toolbar"><h3>Операции по улью</h3></div><div class="list">${tx.map(txRow).join('')}</div>`;
  }
  return html;
};

function inspCard(i, showHive = true) {
  const nums = [];
  if (num(i.strength) != null) nums.push(`🐝 ${fmtNum(num(i.strength))} улочек`);
  if (num(i.broodFrames) != null) nums.push(`🟫 ${fmtNum(num(i.broodFrames))} рамок расплода`);
  if (num(i.honeyKg) != null && num(i.honeyKg) > 0) nums.push(`🍯 отобрано ${fmtNum(num(i.honeyKg))} кг`);
  const weather = [i.weather, (i.temp !== null && i.temp !== '' && i.temp !== undefined) ? `${i.temp}°C` : ''].filter(Boolean).join(' · ');
  return `<article class="entry" data-action="insp-edit" data-id="${i.id}">
    <div class="entry-head">
      <div><b>${showHive ? '' : fmtDateLong(i.date) + ' '}</b>${showHive ? `<b>📝 ${esc(hiveName(i.hiveId))}</b>` : ''} <span class="muted small">${esc(i.time || '')}</span></div>
      ${weather ? `<span class="muted small">${esc(weather)}</span>` : ''}
    </div>
    ${i.tags?.length ? `<div class="tags">${i.tags.map(tagChip).join('')}</div>` : ''}
    ${i.frames ? frameBar(i.frames) : ''}
    ${nums.length ? `<div class="nums">${nums.map(n => `<span>${n}</span>`).join('')}</div>` : ''}
    ${i.notes ? `<p class="notes">${esc(i.notes)}</p>` : ''}
    ${i.photos?.length ? `<div class="thumbs">${i.photos.map(id => `<img data-photo="${id}" alt="Фото осмотра">`).join('')}</div>` : ''}
    ${i.plan ? `<p class="plan">➡️ ${esc(i.plan)}${i.planDate ? ` <span class="muted">(${fmtDate(i.planDate)})</span>` : ''}</p>` : ''}
  </article>`;
}
function weightRow(w) {
  return `<article class="entry compact" data-action="weight-edit" data-id="${w.id}">
    <span class="ico">⚖️</span>
    <div class="grow"><b>${esc(hiveName(w.hiveId))}</b><div class="muted small">${fmtDate(w.date)}${w.note ? ' · ' + esc(w.note) : ''}</div></div>
    <b>${fmtNum(num(w.kg))} кг</b>
  </article>`;
}
function txRow(t) {
  const inc = t.type === 'income';
  return `<article class="entry compact" data-action="tx-edit" data-id="${t.id}">
    <span class="ico">${inc ? '💰' : '🧾'}</span>
    <div class="grow"><b>${esc(t.category)}</b><div class="muted small">${fmtDate(t.date)}${t.hiveId ? ' · ' + esc(hiveName(t.hiveId)) : ''}${t.comment ? ' · ' + esc(t.comment) : ''}</div></div>
    <span class="${inc ? 'amount-in' : 'amount-out'}">${inc ? '+' : '−'}${money(num(t.amount), t.currency)}</span>
  </article>`;
}
function taskRow(t) {
  const overdue = !t.done && t.due && t.due < today();
  return `<div class="task ${t.done ? 'done' : ''} ${overdue ? 'overdue' : ''}">
    <label class="check"><input type="checkbox" data-action="task-toggle" data-id="${t.id}" ${t.done ? 'checked' : ''} aria-label="Выполнено"><span></span></label>
    <div class="task-body" data-action="task-edit" data-id="${t.id}">
      <div class="task-title">${esc(t.title)}</div>
      <div class="muted small">${t.due ? `<span class="due">📅 ${fmtDate(t.due)} · ${ago(t.due)}</span>` : 'без срока'}${t.hiveId ? ' · ' + esc(hiveName(t.hiveId)) : ' · вся пасека'}</div>
    </div>
  </div>`;
}

/* ---------- Журнал ---------- */
VIEWS.journal = () => {
  const j = ui.journal;
  const freq = {};
  D.inspections.forEach(i => i.tags.forEach(t => freq[t] = (freq[t] || 0) + 1));
  const allTags = Object.keys(freq).sort((a, b) => freq[b] - freq[a]);
  const anyFilter = j.hive || j.from || j.to || j.q || j.tags.length;
  return `<div class="page-head"><h2>Журнал</h2><button class="btn btn-primary" data-action="insp-new">📝 Новый осмотр</button></div>
  <section class="card filters">
    <div class="row">
      <select data-filter="journal.hive" aria-label="Улей">
        <option value="">Все ульи</option>
        <option value="all" ${j.hive === 'all' ? 'selected' : ''}>Только «Вся пасека»</option>
        ${sortedHives().map(h => `<option value="${h.id}" ${j.hive === h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}
      </select>
      <input type="search" placeholder="🔍 Поиск по заметкам и тегам" data-live="journal.q" value="${esc(j.q)}">
    </div>
    <div class="row">
      <label class="date-lbl">с <input type="date" data-filter="journal.from" value="${j.from}"></label>
      <label class="date-lbl">по <input type="date" data-filter="journal.to" value="${j.to}"></label>
    </div>
    <div class="seg">
      <button class="seg-btn ${j.types.insp ? 'on' : ''}" data-action="journal-type" data-v="insp">📝 Осмотры</button>
      <button class="seg-btn ${j.types.weight ? 'on' : ''}" data-action="journal-type" data-v="weight">⚖️ Вес</button>
      <button class="seg-btn ${j.types.money ? 'on' : ''}" data-action="journal-type" data-v="money">💰 Финансы</button>
      <button class="seg-btn ${j.types.notes ? 'on' : ''}" data-action="journal-type" data-v="notes">💭 Мысли</button>
      <button class="seg-btn ${j.types.care ? 'on' : ''}" data-action="journal-type" data-v="care">💊 Обработки</button>
      <button class="seg-btn ${j.types.harvest ? 'on' : ''}" data-action="journal-type" data-v="harvest">🍯 Урожай</button>
    </div>
    ${allTags.length ? `<details ${j.tags.length ? 'open' : ''}><summary>Фильтр по тегам${j.tags.length ? ` (${j.tags.length})` : ''}</summary>
      <div class="chips" style="margin-top:8px">${allTags.map(t => `<button class="chip-btn ${j.tags.includes(t) ? 'on' : ''}" data-action="journal-tag" data-tag="${esc(t)}">${esc(t)} <span class="muted">${freq[t]}</span></button>`).join('')}</div>
    </details>` : ''}
    ${anyFilter ? '<div><button class="link" data-action="journal-reset">✕ Сбросить фильтры</button></div>' : ''}
  </section>
  <div id="journal-list">${journalList()}</div>`;
};

function journalList() {
  const j = ui.journal;
  const q = j.q.trim().toLowerCase();
  const inRange = r => (!j.from || r.date >= j.from) && (!j.to || r.date <= j.to);
  const hiveOk = r => !j.hive || (j.hive === 'all' ? (!r.hiveId || r.hiveId === 'all') : r.hiveId === j.hive);
  const qOk = (...parts) => !q || parts.join(' ').toLowerCase().includes(q);
  const items = [];
  if (j.types.insp) {
    D.inspections.filter(i => inRange(i) && hiveOk(i) && j.tags.every(t => i.tags.includes(t)) &&
      qOk(i.notes, i.plan, i.tags.join(' '), hiveName(i.hiveId), i.weather))
      .forEach(i => items.push({ kind: 'insp', date: i.date, time: i.time || '', r: i }));
  }
  if (!j.tags.length) {
    if (j.types.weight) D.weights.filter(w => inRange(w) && hiveOk(w) && qOk(w.note, hiveName(w.hiveId)))
      .forEach(w => items.push({ kind: 'weight', date: w.date, time: '', r: w }));
    if (j.types.money) D.transactions.filter(t => inRange(t) && hiveOk(t) && qOk(t.comment, t.category, hiveName(t.hiveId)))
      .forEach(t => items.push({ kind: 'money', date: t.date, time: '', r: t }));
    extraFeed(j, inRange, hiveOk, qOk).forEach(x => items.push(x));
  }
  if (!items.length) return emptyBox('📭', 'Записей не найдено', D.inspections.length ? '<div>Попробуйте изменить фильтры.</div>' : '<div>Нажмите «＋», чтобы записать первый осмотр.</div>');
  items.sort(byDateDesc);
  let html = '', cur = '';
  items.forEach(it => {
    if (it.date !== cur) { if (cur) html += '</div>'; cur = it.date; html += `<h4 class="day">${fmtDateLong(it.date)}</h4><div class="list">`; }
    html += it.html || (it.kind === 'insp' ? inspCard(it.r, true) : it.kind === 'weight' ? weightRow(it.r) : txRow(it.r));
  });
  return html + '</div>';
}

/* ---------- Вес ---------- */
VIEWS.weight = () => {
  const withW = sortedHives().filter(h => D.weights.some(w => w.hiveId === h.id));
  let sel = ui.weight.hives.filter(id => withW.some(h => h.id === id));
  if (!sel.length) sel = withW.filter(h => h.isControl).map(h => h.id);
  if (!sel.length && withW[0]) sel = [withW[0].id];
  ui.weight.hives = sel;
  const range = ui.weight.range;
  const from = range === 'all' ? '' : addDays(today(), -parseInt(range, 10));

  let html = `<div class="page-head"><h2>Вес ульев</h2><button class="btn btn-primary" data-action="weight-new">⚖️ Записать вес</button></div>`;
  if (!withW.length) return html + emptyBox('⚖️', 'Замеров веса пока нет', '<div>Взвешивайте контрольный улей раз в 1–3 дня — график покажет взяток, расход кормов на зимовке и резкие потери.</div>');

  html += `<section class="card filters">
    <div class="chips">${withW.map((h, k) => `<button class="chip-btn ${sel.includes(h.id) ? 'on' : ''}" data-action="weight-hive" data-id="${h.id}">${h.isControl ? '⚖️ ' : ''}${esc(h.name)}</button>`).join('')}</div>
    <div class="seg">${[['30', '30 дней'], ['90', '3 месяца'], ['365', 'Год'], ['all', 'Всё время']].map(([k, l]) => `<button class="seg-btn ${range === k ? 'on' : ''}" data-action="weight-range" data-v="${k}">${l}</button>`).join('')}</div>
  </section>`;

  const series = sel.map((id, k) => ({
    id, name: hiveName(id), color: SERIES_COLORS[k % SERIES_COLORS.length],
    points: D.weights.filter(w => w.hiveId === id && (!from || w.date >= from)).sort(byDateAsc).map(w => ({ d: w.date, v: num(w.kg), id: w.id, note: w.note })),
  })).filter(s => s.points.length);

  if (!series.length) return html + emptyBox('📉', 'За этот период замеров нет', '<div>Выберите период побольше.</div>');

  html += `<section class="card">${lineChart(series)}
    <div class="insights">${series.map(weightInsights).join('')}</div>
  </section>`;

  // Таблица с изменениями
  const rows = [];
  series.forEach(s => s.points.forEach((p, k) => {
    const prev = s.points[k - 1];
    const delta = prev ? p.v - prev.v : null;
    const days = prev ? Math.max(1, daysBetween(prev.d, p.d)) : null;
    rows.push({ ...p, hive: s.name, delta, perDay: delta != null ? delta / days : null });
  }));
  rows.sort((a, b) => b.d.localeCompare(a.d));
  html += `<section class="card"><h3 style="margin-bottom:6px">Замеры</h3>
    <table class="tbl"><thead><tr><th>Дата</th>${sel.length > 1 ? '<th>Улей</th>' : ''}<th class="num">Вес</th><th class="num">Δ</th><th class="num">кг/сут</th></tr></thead><tbody>
    ${rows.map(r => `<tr data-action="weight-edit" data-id="${r.id}">
      <td>${fmtDate(r.d)}${r.note ? `<div class="muted small">${esc(r.note)}</div>` : ''}</td>
      ${sel.length > 1 ? `<td>${esc(r.hive)}</td>` : ''}
      <td class="num"><b>${fmtNum(r.v)}</b></td>
      <td class="num ${r.delta > 0 ? 'up' : r.delta < 0 ? 'down' : ''}">${r.delta == null ? '—' : (r.delta > 0 ? '+' : '') + fmtNum(r.delta)}</td>
      <td class="num ${r.perDay > 0 ? 'up' : r.perDay < 0 ? 'down' : ''}">${r.perDay == null ? '—' : (r.perDay > 0 ? '+' : '') + fmtNum(r.perDay, 2)}${r.perDay != null && r.perDay <= -1 ? ' ⚠️' : ''}</td>
    </tr>`).join('')}
    </tbody></table></section>`;
  return html;
};

function weightInsights(s) {
  const p = s.points;
  const first = p[0], last = p[p.length - 1];
  const out = [];
  const total = last.v - first.v;
  const span = Math.max(1, daysBetween(first.d, last.d));
  out.push(`<div class="insight"><b style="color:${s.color}">●</b> <b>${esc(s.name)}</b>: сейчас ${fmtNum(last.v)} кг, за период ${total >= 0 ? '+' : ''}${fmtNum(total)} кг (${total >= 0 ? '+' : ''}${fmtNum(total / span, 2)} кг/сут)</div>`);
  let bestGain = null, worstDrop = null;
  for (let k = 1; k < p.length; k++) {
    const d = Math.max(1, daysBetween(p[k - 1].d, p[k].d));
    const rate = (p[k].v - p[k - 1].v) / d;
    if (!bestGain || rate > bestGain.rate) bestGain = { rate, at: p[k].d };
    if (!worstDrop || rate < worstDrop.rate) worstDrop = { rate, at: p[k].d, delta: p[k].v - p[k - 1].v };
  }
  if (bestGain && bestGain.rate >= 0.5) out.push(`<div class="insight good">📈 Лучший прирост (взяток или подкормка): +${fmtNum(bestGain.rate, 2)} кг/сут (${fmtDate(bestGain.at)})</div>`);
  if (worstDrop && worstDrop.rate <= -1) out.push(`<div class="insight bad">⚠️ Резкая потеря: ${fmtNum(worstDrop.delta)} кг к ${fmtDate(worstDrop.at)} (${fmtNum(worstDrop.rate, 2)} кг/сут). Проверьте: отбор мёда, слёт роя, воровство, подмор.</div>`);
  const sf = storesInsight(s.id);
  if (sf) out.push(sf);
  return out.join('');
}

/* Простой SVG-график без библиотек */
function lineChart(series) {
  const pts = series.flatMap(s => s.points).filter(p => p.v != null);
  if (!pts.length) return '';
  const W = 640, H = 250, pl = 46, pr = 14, pt = 14, pb = 32;
  const ts = pts.map(p => parseD(p.d).getTime());
  let t0 = Math.min(...ts), t1 = Math.max(...ts);
  if (t0 === t1) { t0 -= 3 * 864e5; t1 += 3 * 864e5; }
  let v0 = Math.min(...pts.map(p => p.v)), v1 = Math.max(...pts.map(p => p.v));
  const padv = Math.max((v1 - v0) * 0.12, 1);
  v0 -= padv; v1 += padv;
  const raw = (v1 - v0) / 4, p10 = 10 ** Math.floor(Math.log10(raw)), n = raw / p10;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p10;
  v0 = Math.floor(v0 / step) * step; v1 = Math.ceil(v1 / step) * step;
  const x = t => pl + (t - t0) / (t1 - t0) * (W - pl - pr);
  const y = v => pt + (1 - (v - v0) / (v1 - v0)) * (H - pt - pb);

  let g = '';
  for (let v = v0; v <= v1 + 1e-9; v += step) {
    g += `<line class="grid-l" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 8}" y="${y(v) + 4}" text-anchor="end">${fmtNum(v)}</text>`;
  }
  const ticks = 5;
  for (let k = 0; k < ticks; k++) {
    const t = t0 + (t1 - t0) * k / (ticks - 1);
    const d = new Date(t);
    g += `<text x="${x(t)}" y="${H - 8}" text-anchor="${k === 0 ? 'start' : k === ticks - 1 ? 'end' : 'middle'}">${d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}</text>`;
  }
  g += `<text x="6" y="${pt + 4}">кг</text>`;
  series.forEach(s => {
    const P = s.points.filter(p => p.v != null).map(p => ({ ...p, X: x(parseD(p.d).getTime()), Y: y(p.v) }));
    if (!P.length) return;
    const d = P.map((p, k) => `${k ? 'L' : 'M'}${p.X.toFixed(1)},${p.Y.toFixed(1)}`).join(' ');
    const area = `${d} L${P[P.length - 1].X.toFixed(1)},${H - pb} L${P[0].X.toFixed(1)},${H - pb} Z`;
    if (series.length === 1) g += `<path d="${area}" fill="${s.color}" opacity=".12" stroke="none"/>`;
    g += `<path d="${d}" stroke="${s.color}" stroke-width="2.5" fill="none"/>`;
    P.forEach(p => {
      const label = `${esc(s.name)} · ${fmtDate(p.d)}: ${fmtNum(p.v)} кг`;
      g += `<circle cx="${p.X}" cy="${p.Y}" r="${P.length > 40 ? 2.5 : 4}" fill="${s.color}" stroke="none"/>
        <circle class="hit" cx="${p.X}" cy="${p.Y}" r="12" data-action="chart-pt" data-label="${label}"><title>${label}</title></circle>`;
    });
  });
  const legend = series.length > 1 ? `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="График веса">${g}</svg>${legend}`;
}

/* ---------- Финансы ---------- */
function periodRange() {
  const m = ui.money;
  const t = new Date(), y = t.getFullYear(), mo = t.getMonth();
  switch (m.period) {
    case 'month': return [isoDate(new Date(y, mo, 1)), isoDate(new Date(y, mo + 1, 0))];
    case 'prev': return [isoDate(new Date(y, mo - 1, 1)), isoDate(new Date(y, mo, 0))];
    case 'season': return [`${y}-03-01`, `${y}-10-31`];
    case 'year': return [`${y}-01-01`, `${y}-12-31`];
    case 'lastyear': return [`${y - 1}-01-01`, `${y - 1}-12-31`];
    case 'custom': return [m.from, m.to];
    default: return ['', ''];
  }
}
VIEWS.money = () => {
  const m = ui.money;
  const [from, to] = periodRange();
  const list = D.transactions.filter(t => (!from || t.date >= from) && (!to || t.date <= to) &&
    (!m.hive || (m.hive === 'none' ? !t.hiveId : t.hiveId === m.hive)) && (!m.type || t.type === m.type)).sort(byDateDesc);
  const periods = [['month', 'Этот месяц'], ['prev', 'Прошлый'], ['season', 'Сезон'], ['year', 'Год'], ['lastyear', 'Прошлый год'], ['all', 'Всё'], ['custom', 'Период…']];

  let html = `<div class="page-head"><h2>Доходы и расходы</h2>
    <div class="head-actions"><button class="btn" data-action="tx-new" data-type="expense">− Расход</button><button class="btn btn-primary" data-action="tx-new" data-type="income">＋ Доход</button></div></div>
  <section class="card filters">
    <div class="seg">${periods.map(([k, l]) => `<button class="seg-btn ${m.period === k ? 'on' : ''}" data-action="money-period" data-v="${k}">${l}</button>`).join('')}</div>
    ${m.period === 'custom' ? `<div class="row"><label class="date-lbl">с <input type="date" data-filter="money.from" value="${m.from}"></label><label class="date-lbl">по <input type="date" data-filter="money.to" value="${m.to}"></label></div>` : ''}
    <div class="row">
      <select data-filter="money.hive" aria-label="Улей">
        <option value="">Все операции</option>
        <option value="none" ${m.hive === 'none' ? 'selected' : ''}>Общие (без улья)</option>
        ${sortedHives().map(h => `<option value="${h.id}" ${m.hive === h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}
      </select>
      <select data-filter="money.type" aria-label="Тип">
        <option value="">Доходы и расходы</option>
        <option value="income" ${m.type === 'income' ? 'selected' : ''}>Только доходы</option>
        <option value="expense" ${m.type === 'expense' ? 'selected' : ''}>Только расходы</option>
      </select>
    </div>
    <div class="muted small">${from || to ? `Период: ${from ? fmtDate(from, true) : '…'} — ${to ? fmtDate(to, true) : '…'}` : 'За всё время'}</div>
  </section>`;

  if (!list.length) return html + emptyBox('💰', 'Операций за период нет', '<div>Добавьте доход или расход кнопками выше.</div>');

  const currencies = [...new Set(list.map(t => t.currency || D.settings.currency))];
  currencies.forEach(cur => {
    const L = list.filter(t => (t.currency || D.settings.currency) === cur);
    const inc = L.filter(t => t.type === 'income').reduce((a, t) => a + (num(t.amount) || 0), 0);
    const exp = L.filter(t => t.type === 'expense').reduce((a, t) => a + (num(t.amount) || 0), 0);
    const net = inc - exp;
    html += `<section class="card">
      ${currencies.length > 1 ? `<div class="card-head"><h3>${cur}</h3></div>` : ''}
      <div class="money-tiles">
        <div class="stat good"><div class="l">Доход</div><div class="v">${money(inc, cur)}</div></div>
        <div class="stat bad"><div class="l">Расходы</div><div class="v">${money(exp, cur)}</div></div>
        <div class="stat ${net >= 0 ? 'good' : 'bad'}"><div class="l">Итог</div><div class="v">${net >= 0 ? '+' : '−'}${money(Math.abs(net), cur)}</div></div>
      </div>
      ${['income', 'expense'].map(type => {
        const sums = {};
        L.filter(t => t.type === type).forEach(t => sums[t.category] = (sums[t.category] || 0) + (num(t.amount) || 0));
        const entries = Object.entries(sums).sort((a, b) => b[1] - a[1]);
        if (!entries.length) return '';
        const max = entries[0][1] || 1;
        return `<h3 style="margin:18px 0 10px">${type === 'income' ? 'Доходы по категориям' : 'Расходы по категориям'}</h3>
          <div class="bars">${entries.map(([c, v]) => `<div class="bar-row"><span>${esc(c)}</span><div class="bar ${type === 'expense' ? 'exp' : ''}"><i style="width:${Math.max(3, v / max * 100)}%"></i></div><b>${money(v, cur)}</b></div>`).join('')}</div>`;
      }).join('')}
    </section>`;
  });
  html += `<div class="toolbar"><h3>Операции</h3><span class="muted small">${list.length} шт.</span></div><div class="list">${list.map(txRow).join('')}</div>`;
  return html;
};

/* ---------- Задачи ---------- */
VIEWS.tasks = () => {
  const t = today();
  const open = D.tasks.filter(x => !x.done).sort(taskSort);
  const groups = [
    ['⏰ Просрочено', open.filter(x => x.due && x.due < t)],
    ['📅 Сегодня', open.filter(x => x.due === t)],
    ['🗓 Предстоящие', open.filter(x => x.due && x.due > t)],
    ['📝 Без срока', open.filter(x => !x.due)],
  ];
  const done = D.tasks.filter(x => x.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  let html = `<div class="page-head"><h2>Задачи</h2></div>
  <section class="card">
    <form class="quick-task" data-form="task-quick" autocomplete="off">
      <div class="line"><input type="text" name="title" id="quick-task-title" placeholder="Например: Проверить маточники в №4" required><button class="btn btn-primary" type="submit">＋</button></div>
      <div class="row2">
        <input type="date" name="due" value="${t}" aria-label="Срок">
        <select name="hiveId" aria-label="Улей">${hiveOptions('', { allLabel: 'Вся пасека' })}</select>
      </div>
      <div class="chips">${TASK_TEMPLATES.map(x => `<button type="button" class="chip-btn" data-action="task-tpl" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    </form>
  </section>`;
  if (!open.length && !done.length) return html + emptyBox('✅', 'Задач нет', '<div>Добавьте первую задачу выше или в плане на следующий осмотр.</div>');
  groups.forEach(([title, items]) => {
    if (!items.length) return;
    html += `<section class="card task-group"><h3>${title} <span class="count">${items.length}</span></h3>${items.map(taskRow).join('')}</section>`;
  });
  if (!open.length) html += emptyBox('🎉', 'Все задачи выполнены');
  if (done.length) {
    html += `<section class="card task-group"><div class="card-head"><h3>✔️ Выполнено <span class="count">${done.length}</span></h3>
      <button class="link" data-action="toggle-done">${ui.showDone ? 'Скрыть' : 'Показать'}</button></div>
      ${ui.showDone ? done.map(taskRow).join('') + '<button class="btn btn-sm btn-danger" data-action="tasks-clear-done" style="margin-top:10px">Удалить выполненные</button>' : ''}</section>`;
  }
  return html;
};

/* ---------- Данные и настройки ---------- */
VIEWS.settings = () => {
  const s = D.settings;
  const demoCount = COLLECTIONS.reduce((a, c) => a + D[c].filter(x => x.demo).length, 0);
  let bk = null;
  try { bk = JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null'); } catch { /* ignore */ }
  const counts = `ульев: ${D.hives.length}, осмотров: ${D.inspections.length}, замеров: ${D.weights.length}, операций: ${D.transactions.length}, задач: ${D.tasks.length}`;
  return `<div class="page-head"><h2>Данные и настройки</h2></div>
  <section class="card settings-list">
    <h3>Пасека</h3>
    <label class="field"><span class="label">Название пасеки</span><input type="text" data-setting="apiaryName" value="${esc(s.apiaryName)}"></label>
    <div class="row2">
      <label class="field"><span class="label">Валюта по умолчанию</span><select data-setting="currency">${CURRENCIES.map(c => `<option ${c === s.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label class="field"><span class="label">Тема</span><select data-setting="theme">
        <option value="auto" ${s.theme === 'auto' ? 'selected' : ''}>Как в системе</option>
        <option value="light" ${s.theme === 'light' ? 'selected' : ''}>Светлая</option>
        <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Тёмная</option></select></label>
    </div>
    <label class="field"><span class="label">🎤 Язык голосового ввода заметок</span><select data-setting="dictLang">
      ${[['ru-RU', 'Русский'], ['uk-UA', 'Українська'], ['en-US', 'English']].map(([v, l]) => `<option value="${v}" ${s.dictLang === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="field"><span class="label">Свои теги осмотра (нажмите, чтобы удалить)</span>
      <div class="chips">${s.customTags.length ? s.customTags.map(t => `<button class="tag tag-x" data-action="customtag-del" data-tag="${esc(t)}">${esc(t)}</button>`).join('') : '<span class="muted small">Пока нет — добавляются прямо в форме осмотра.</span>'}</div></div>
  </section>

  <section class="card settings-list">
    <h3>💾 Резервная копия</h3>
    <p class="muted small" style="margin:0">Данные хранятся только в этом браузере на этом устройстве. Регулярно делайте экспорт в JSON — это полная копия, которую можно импортировать на другом телефоне или компьютере. Сейчас: ${counts}.</p>
    <div class="btn-grid">
      <button class="btn btn-primary" data-action="export-json">⬇️ Экспорт JSON (всё)</button>
      <button class="btn" data-action="import-json">⬆️ Импорт JSON</button>
    </div>
    <h3 style="margin-top:8px">📊 CSV (для Excel / Google Таблиц)</h3>
    <div class="btn-grid">
      <button class="btn" data-action="export-csv" data-v="all">⬇️ Всё одним CSV</button>
      <button class="btn" data-action="export-csv" data-v="inspections">Осмотры</button>
      <button class="btn" data-action="export-csv" data-v="weights">Вес</button>
      <button class="btn" data-action="export-csv" data-v="transactions">Финансы</button>
      <button class="btn" data-action="export-csv" data-v="tasks">Задачи</button>
      <button class="btn" data-action="export-csv" data-v="hives">Ульи</button>
      <button class="btn" data-action="export-csv" data-v="stock">Склад</button>
      <button class="btn" data-action="export-csv" data-v="notes">Мысли</button>
      <button class="btn" data-action="export-csv" data-v="treatments">Обработки</button>
      <button class="btn" data-action="export-csv" data-v="harvests">Урожай</button>
      <button class="btn" data-action="import-csv">⬆️ Импорт CSV</button>
    </div>
    ${bk ? `<div class="warn-box">Есть автокопия от ${new Date(bk.at).toLocaleString('ru-RU')} (делается перед импортом и очисткой). <button class="link" data-action="restore-backup">↩️ Восстановить</button></div>` : ''}
  </section>

  <section class="card settings-list">
    <h3>🧪 Демо-данные</h3>
    <p class="muted small" style="margin:0">${demoCount ? `Сейчас загружено демо-записей: ${demoCount}.` : 'Демо-данные не загружены.'} Ваши собственные записи при очистке не трогаются.</p>
    <div class="btn-grid">
      <button class="btn" data-action="demo-load">Загрузить демо-данные</button>
      <button class="btn btn-danger" data-action="demo-clear" ${demoCount ? '' : 'disabled'}>Очистить демо-данные</button>
    </div>
  </section>

  <section class="card settings-list">
    <h3>Опасная зона</h3>
    <button class="btn btn-danger" data-action="wipe-all">🗑 Удалить все данные</button>
  </section>
  <p class="muted small" style="text-align:center">Дневник пасечника · работает офлайн · данные не покидают ваше устройство</p>`;
};

/* =====================================================================
   ФОРМЫ (нижняя шторка)
   ===================================================================== */
function openSheet(html) {
  $('#sheet-body').innerHTML = html;
  $('#sheet').hidden = false;
  document.body.style.overflow = 'hidden';
  hydratePhotos($('#sheet-body'));
  $('.sheet').scrollTop = 0;
}
function closeSheet() {
  stopDictation();
  $('#sheet').hidden = true;
  $('#sheet-body').innerHTML = '';
  document.body.style.overflow = '';
}

const chipRadio = (name, value, label, checked, extra = '') =>
  `<label class="chip ${extra}"><input type="radio" name="${name}" value="${esc(value)}" ${checked ? 'checked' : ''} class="deselect"><span>${label}</span></label>`;
const chipCheck = (name, value, label, checked, extra = '') =>
  `<label class="chip ${extra}"><input type="checkbox" name="${name}" value="${esc(value)}" ${checked ? 'checked' : ''}><span>${label}</span></label>`;

function hiveChips(selected, { withAll = true, name = 'hiveId', label = h => esc(h.name) } = {}) {
  const list = workingHives();
  const cur = hiveById(selected);
  if (cur && cur.status === 'removed') list.push(cur);
  return (withAll ? chipRadio(name, 'all', '🏡 Вся пасека', selected === 'all', 'big') : '') +
    list.map(h => chipRadio(name, h.id, label(h), h.id === selected, 'big')).join('');
}

/* ---------- Осмотр ---------- */
function inspForm(i = null, presetHive = '') {
  const isEdit = !!i;
  i = i || {};
  const tags = new Set(i.tags || []);
  let hiveId = i.hiveId || presetHive || '';
  if (!isEdit && !hiveId && workingHives().length === 1) hiveId = workingHives()[0].id;
  // Погоду подставляем из последнего сегодняшнего осмотра — удобно при обходе нескольких ульев
  const todays = !isEdit ? D.inspections.filter(x => x.date === today()).sort(byDateDesc)[0] : null;
  const weather = isEdit ? i.weather : (todays?.weather || '');
  const temp = isEdit ? i.temp : (todays?.temp ?? '');
  const custom = [...new Set([...D.settings.customTags, ...[...tags].filter(t => !ALL_OPTS.includes(t))])];

  const groups = GROUPS.map(g => `<fieldset class="grp"><legend>${g.title}</legend><div class="chips">
    ${g.opts.map(o => g.single
      ? chipRadio('g_' + g.key, o, esc(o), tags.has(o), 'tone-' + (TONE[o] || 'neutral'))
      : chipCheck('tags', o, esc(o), tags.has(o), 'tone-' + (TONE[o] || 'neutral'))).join('')}
  </div></fieldset>`).join('');

  return `<form class="form" data-form="insp" data-id="${i.id || ''}" autocomplete="off">
    <h2>${isEdit ? '✏️ Осмотр' : '📝 Новый осмотр'}</h2>
    <div class="field"><span class="label">Улей</span><div class="chips">${hiveChips(hiveId)}</div></div>
    <div class="row2">
      <label class="field"><span class="label">Дата</span><input type="date" name="date" value="${i.date || today()}" required></label>
      <label class="field"><span class="label">Время</span><input type="time" name="time" value="${i.time ?? nowTime()}"></label>
    </div>
    <div class="field"><span class="label">Погода <button type="button" class="link small" data-action="weather-fetch">📍 Узнать по геолокации</button></span>
      <div class="chips">${WEATHER.map(w => chipRadio('weather', w, w, w === weather)).join('')}</div></div>
    <label class="field"><span class="label">Температура, °C</span><input type="text" inputmode="decimal" name="temp" value="${esc(temp ?? '')}" placeholder="например 22"></label>

    <div class="section-title">👀 Что увидел</div>
    <div class="chips">
      <button type="button" class="chip-btn" data-action="preset-ok">⚡ Всё в норме</button>
      <button type="button" class="chip-btn" data-action="preset-repeat">↻ Как в прошлый раз</button>
      <button type="button" class="chip-btn" data-action="preset-clear">✕ Сбросить</button>
    </div>
    ${groups}
    <fieldset class="grp"><legend>Свои теги</legend>
      <div class="chips" id="custom-tags">${custom.map(t => chipCheck('tags', t, esc(t), tags.has(t))).join('') || '<span class="muted small" id="no-custom">Добавьте свой тег — он сохранится для следующих осмотров.</span>'}</div>
      <div class="add-tag"><input type="text" id="new-tag" placeholder="Например: «Несут пыльцу»" maxlength="40"><button type="button" class="btn" data-action="tag-add">＋ Тег</button></div>
    </fieldset>

    ${frameMapField(i, hiveId)}
    <details ${num(i.strength) != null || num(i.broodFrames) != null || num(i.honeyKg) != null ? 'open' : ''}>
      <summary>🐝 Сила семьи и отбор мёда</summary>
      <div class="row3" style="margin-top:8px">
        <label class="field"><span class="label">Улочек пчёл</span><input type="text" inputmode="decimal" name="strength" value="${esc(i.strength ?? '')}"></label>
        <label class="field"><span class="label">Рамок расплода</span><input type="text" inputmode="decimal" name="broodFrames" value="${esc(i.broodFrames ?? '')}"></label>
        <label class="field"><span class="label">Отобрано мёда, кг</span><input type="text" inputmode="decimal" name="honeyKg" value="${esc(i.honeyKg ?? '')}"></label>
      </div>
    </details>

    <div class="field"><span class="label">📷 Фото <span class="muted small">рамки, маточники, проблемы</span></span>
      <div class="photos" id="photo-box">${(i.photos || []).map(photoThumb).join('')}<button type="button" class="photo-add" data-action="photo-add">📷<span>Добавить</span></button></div>
      <input type="file" id="photo-input" accept="image/*" multiple hidden>
    </div>
    <div class="field"><span class="label">Заметки ${micBtn('notes')}</span>
      <textarea name="notes" rows="4" placeholder="Что пошло так или не так, мысли, наблюдения…">${esc(i.notes || '')}</textarea></div>
    <div class="field"><span class="label">План на следующий осмотр</span>
      <input type="text" name="plan" value="${esc(i.plan || '')}" placeholder="Например: проверить засев, дать рамку вощины">
      <div class="row2">
        <input type="date" name="planDate" value="${i.planDate || addDays(today(), 7)}" aria-label="Когда">
        <label class="check-inline"><input type="checkbox" name="planTask" ${isEdit ? '' : 'checked'}> добавить в задачи</label>
      </div>
    </div>
    <div class="form-actions">
      ${isEdit ? `<button type="button" class="btn btn-danger" data-action="insp-del" data-id="${i.id}" aria-label="Удалить">🗑</button><button type="button" class="btn" data-action="insp-share" data-id="${i.id}" aria-label="Поделиться">📤</button>` : ''}
      <button class="btn btn-primary btn-lg" type="submit">Сохранить осмотр</button>
    </div>
  </form>`;
}

/* ---------- Вес ---------- */
function weightForm(w = null, presetHive = '') {
  const isEdit = !!w; w = w || {};
  let hiveId = w.hiveId || presetHive || '';
  if (!hiveId) hiveId = (workingHives().find(h => h.isControl) || workingHives()[0])?.id || '';
  return `<form class="form" data-form="weight" data-id="${w.id || ''}" autocomplete="off">
    <h2>${isEdit ? '✏️ Замер веса' : '⚖️ Записать вес'}</h2>
    <div class="field"><span class="label">Улей</span><div class="chips">${hiveChips(hiveId, {
      withAll: false,
      label: h => { const lw = lastWeight(h.id); return `${h.isControl ? '⚖️ ' : ''}${esc(h.name)}${lw ? ` <small>${fmtNum(num(lw.kg))} кг</small>` : ''}`; },
    })}</div></div>
    <div class="row2">
      <label class="field"><span class="label">Вес, кг</span><input type="text" inputmode="decimal" name="kg" class="amount-input" value="${esc(w.kg ?? '')}" placeholder="0,0" required></label>
      <label class="field"><span class="label">Дата</span><input type="date" name="date" value="${w.date || today()}" required></label>
    </div>
    <label class="field"><span class="label">Комментарий</span><input type="text" name="note" value="${esc(w.note || '')}" placeholder="например: после отбора, утро, дождь"></label>
    <div class="form-actions">
      ${isEdit ? `<button type="button" class="btn btn-danger" data-action="weight-del" data-id="${w.id}">Удалить</button>` : ''}
      <button class="btn btn-primary btn-lg" type="submit">Сохранить</button>
    </div>
  </form>`;
}

/* ---------- Операция ---------- */
function txCats(type, selected) {
  return CATS[type].map(c => chipRadio('category', c, esc(c), c === selected, 'big')).join('');
}
function txForm(t = null, preset = {}) {
  const isEdit = !!t; t = t || {};
  const type = t.type || preset.type || 'expense';
  const cur = t.currency || D.settings.currency;
  return `<form class="form" data-form="tx" data-id="${t.id || ''}" autocomplete="off">
    <h2>${isEdit ? '✏️ Операция' : '💰 Новая операция'}</h2>
    <div class="chips">
      <label class="chip big"><input type="radio" name="type" value="expense" ${type === 'expense' ? 'checked' : ''}><span>🧾 Расход</span></label>
      <label class="chip big"><input type="radio" name="type" value="income" ${type === 'income' ? 'checked' : ''}><span>💰 Доход</span></label>
    </div>
    <div class="row2" style="grid-template-columns:2fr 1fr">
      <label class="field"><span class="label">Сумма</span><input type="text" inputmode="decimal" name="amount" class="amount-input" value="${esc(t.amount ?? '')}" placeholder="0" required></label>
      <label class="field"><span class="label">Валюта</span><select name="currency" class="amount-input" style="font-size:1rem!important">${CURRENCIES.map(c => `<option ${c === cur ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    </div>
    <div class="field"><span class="label">Категория</span><div class="chips" id="tx-cats">${txCats(type, t.category || CATS[type][0])}</div></div>
    <div class="row2">
      <label class="field"><span class="label">Дата</span><input type="date" name="date" value="${t.date || today()}" required></label>
      <label class="field"><span class="label">Улей (необязательно)</span><select name="hiveId">${hiveOptions(t.hiveId || preset.hiveId || '')}</select></label>
    </div>
    <label class="field"><span class="label">Комментарий</span><input type="text" name="comment" value="${esc(t.comment || '')}" placeholder="например: 12 банок по 1 л, 3 кг вощины"></label>
    <div class="form-actions">
      ${isEdit ? `<button type="button" class="btn btn-danger" data-action="tx-del" data-id="${t.id}">Удалить</button>` : ''}
      <button class="btn btn-primary btn-lg" type="submit">Сохранить</button>
    </div>
  </form>`;
}

/* ---------- Задача ---------- */
function taskForm(t = null, presetHive = '') {
  const isEdit = !!t; t = t || {};
  return `<form class="form" data-form="task" data-id="${t.id || ''}" autocomplete="off">
    <h2>${isEdit ? '✏️ Задача' : '📌 Новая задача'}</h2>
    <label class="field"><span class="label">Что сделать</span><input type="text" name="title" id="task-title" value="${esc(t.title || '')}" required placeholder="Например: Обработать от клеща"></label>
    <div class="chips">${TASK_TEMPLATES.map(x => `<button type="button" class="chip-btn" data-action="task-tpl" data-target="task-title" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>
    <div class="row2">
      <label class="field"><span class="label">Срок</span><input type="date" name="due" value="${t.due ?? today()}"></label>
      <label class="field"><span class="label">Улей</span><select name="hiveId">${hiveOptions(t.hiveId || presetHive || '', { allLabel: 'Вся пасека' })}</select></label>
    </div>
    <label class="field"><span class="label">Заметка</span><textarea name="notes" rows="2">${esc(t.notes || '')}</textarea></label>
    ${isEdit ? `<label class="check-inline"><input type="checkbox" name="done" ${t.done ? 'checked' : ''}> выполнено</label>` : ''}
    <div class="form-actions">
      ${isEdit ? `<button type="button" class="btn btn-danger" data-action="task-del" data-id="${t.id}">Удалить</button>` : ''}
      <button class="btn btn-primary btn-lg" type="submit">Сохранить</button>
    </div>
  </form>`;
}

/* ---------- Улей ---------- */
function hiveForm(h = null) {
  const isEdit = !!h; h = h || {};
  const nextNum = D.hives.length + 1;
  const status = h.status || 'active';
  return `<form class="form" data-form="hive" data-id="${h.id || ''}" autocomplete="off">
    <h2>${isEdit ? '✏️ Улей' : '🐝 Новый улей'}</h2>
    <div class="row2">
      <label class="field"><span class="label">Номер / название</span><input type="text" name="name" value="${esc(h.name || '')}" placeholder="Улей №${nextNum}" required></label>
      <label class="field"><span class="label">Порода / семья</span><input type="text" name="breed" value="${esc(h.breed || '')}" placeholder="Карпатка, Бакфаст…" list="breeds"></label>
    </div>
    <datalist id="breeds">${['Карпатка', 'Украинская степная', 'Бакфаст', 'Карника', 'Среднерусская', 'Итальянка', 'Местная помесь'].map(b => `<option value="${b}">`).join('')}</datalist>
    <div class="field"><span class="label">Статус</span><div class="chips">
      ${Object.entries(STATUS).map(([k, v]) => `<label class="chip big"><input type="radio" name="status" value="${k}" ${k === status ? 'checked' : ''}><span>${v.label}</span></label>`).join('')}
    </div></div>
    <div class="row2">
      <label class="field"><span class="label">Год матки</span><input type="text" inputmode="numeric" name="queenYear" value="${esc(h.queenYear || '')}" placeholder="${new Date().getFullYear()}"></label>
      <label class="field"><span class="label">О матке</span><input type="text" name="queenNote" value="${esc(h.queenNote || '')}" placeholder="мечена, плодная, свищевая…"></label>
    </div>
    <label class="check-inline"><input type="checkbox" name="isControl" ${h.isControl ? 'checked' : ''}> ⚖️ Контрольный улей (на весах)</label>
    <label class="field"><span class="label">Вес пустого улья с сушью (тара), кг — для прогноза кормов</span><input type="text" inputmode="decimal" name="tareKg" value="${esc(h.tareKg ?? '')}" placeholder="например 30"></label>
    <div class="row2">
      <label class="field"><span class="label">Точок / место</span><select name="apiaryId"><option value="">— основной —</option>${D.apiaries.map(a => `<option value="${a.id}" ${a.id === h.apiaryId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
      <label class="field"><span class="label">Рамок в гнезде</span><input type="text" inputmode="numeric" name="frameCount" value="${esc(h.frameCount ?? '')}" placeholder="10"></label>
    </div>
    <div class="row2">
      <label class="field"><span class="label">Тип улья</span><select name="hiveKind"><option value="">— не указан —</option>${(typeof HIVE_KINDS !== 'undefined' ? Object.entries(HIVE_KINDS) : []).map(([k, v]) => `<option value="${k}" ${k === h.hiveKind ? 'selected' : ''}>${v.ico} ${v.name}</option>`).join('')}</select></label>
      <label class="field"><span class="label">Год улья (сделан / куплен)</span><input type="text" inputmode="numeric" name="boxYear" value="${esc(h.boxYear || '')}" placeholder="${new Date().getFullYear()}"></label>
    </div>
    <label class="field"><span class="label">Когда последний раз меняли соты (год)</span><input type="text" inputmode="numeric" name="combYear" value="${esc(h.combYear || '')}" placeholder="${new Date().getFullYear()}"></label>
    <label class="field"><span class="label">Заметки об улье</span><textarea name="notes" rows="2" placeholder="Утеплён, покрашен, расположение…">${esc(h.notes || '')}</textarea></label>
    <div class="form-actions">
      ${isEdit ? `<button type="button" class="btn btn-danger" data-action="hive-del" data-id="${h.id}">Удалить</button>` : ''}
      <button class="btn btn-primary btn-lg" type="submit">Сохранить</button>
    </div>
  </form>`;
}

function quickAddSheet() {
  const { name, arg } = route();
  const hive = name === 'hive' ? arg : '';
  return `<h2 style="padding-right:50px;margin-bottom:14px">Быстрая запись${hive ? ' · ' + esc(hiveName(hive)) : ''}</h2>
  <div class="quick-grid">
    <button class="btn btn-primary" data-action="insp-new" data-hive="${hive}"><span>📝</span>Осмотр</button>
    <button class="btn" data-action="weight-new" data-hive="${hive}"><span>⚖️</span>Вес</button>
    <button class="btn" data-action="tx-new" data-hive="${hive}"><span>💰</span>Доход / расход</button>
    <button class="btn" data-action="task-new" data-hive="${hive}"><span>📌</span>Задача</button>
  </div>`;
}

/* ---------- Обработка форм ---------- */
const FORMS = {
  insp(f, fd) {
    const hiveId = fd.get('hiveId');
    if (!hiveId) return toast('Выберите улей или «Вся пасека»');
    const tags = fd.getAll('tags');
    GROUPS.filter(g => g.single).forEach(g => { const v = fd.get('g_' + g.key); if (v) tags.push(v); });
    const order = t => { const k = ALL_OPTS.indexOf(t); return k < 0 ? 999 : k; };
    const id = f.dataset.id;
    const old = id ? D.inspections.find(x => x.id === id) : null;
    const rec = {
      id: id || uid(), hiveId, date: fd.get('date') || today(), time: fd.get('time') || '',
      weather: fd.get('weather') || '', temp: num(fd.get('temp')) ?? '',
      tags: [...new Set(tags)].sort((a, b) => order(a) - order(b)),
      strength: num(fd.get('strength')), broodFrames: num(fd.get('broodFrames')), honeyKg: num(fd.get('honeyKg')),
      notes: (fd.get('notes') || '').trim(), plan: (fd.get('plan') || '').trim(), planDate: fd.get('planDate') || '',
      photos: fd.getAll('photos'),
      frames: (fd.get('frames') || '').replace(/\.+$/, ''),
      updatedAt: new Date().toISOString(),
    };
    if (!old) rec.createdAt = rec.updatedAt;
    if (rec.broodFrames == null && rec.frames.includes('B')) rec.broodFrames = [...rec.frames].filter(c => c === 'B').length;
    upsert(D.inspections, rec);
    setTimeout(gcPhotos, 500);
    if (fd.get('planTask') && rec.plan) {
      D.tasks.push({ id: uid(), title: rec.plan, due: rec.planDate, hiveId: hiveId === 'all' ? '' : hiveId, done: false, notes: '', createdAt: rec.updatedAt });
    }
    save(); closeSheet(); render();
    if (!old && hiveId !== 'all') {
      const list = workingHives();
      const k = list.findIndex(h => h.id === hiveId);
      const next = list[k + 1];
      toast('✅ Осмотр сохранён', next ? { label: `Далее: ${next.name} →`, fn: () => openSheet(inspForm(null, next.id)) } : null);
    } else toast('✅ Сохранено');
  },
  weight(f, fd) {
    const hiveId = fd.get('hiveId');
    const kg = num(fd.get('kg'));
    if (!hiveId) return toast('Выберите улей');
    if (kg == null || kg <= 0) return toast('Введите вес в кг');
    const id = f.dataset.id;
    upsert(D.weights, { id: id || uid(), hiveId, kg, date: fd.get('date') || today(), note: (fd.get('note') || '').trim() });
    save(); closeSheet(); render(); toast(`✅ ${fmtNum(kg)} кг записано`);
  },
  tx(f, fd) {
    const amount = num(fd.get('amount'));
    if (amount == null || amount <= 0) return toast('Введите сумму');
    const type = fd.get('type') || 'expense';
    const id = f.dataset.id;
    upsert(D.transactions, {
      id: id || uid(), type, amount, currency: fd.get('currency') || D.settings.currency,
      category: fd.get('category') || CATS[type][0], date: fd.get('date') || today(),
      hiveId: fd.get('hiveId') || '', comment: (fd.get('comment') || '').trim(),
    });
    save(); closeSheet(); render(); toast('✅ Операция сохранена');
  },
  task(f, fd) {
    const title = (fd.get('title') || '').trim();
    if (!title) return toast('Напишите, что сделать');
    const id = f.dataset.id;
    const old = id ? D.tasks.find(x => x.id === id) : null;
    const done = old ? !!fd.get('done') : false;
    upsert(D.tasks, {
      id: id || uid(), title, due: fd.get('due') || '', hiveId: fd.get('hiveId') || '', notes: (fd.get('notes') || '').trim(),
      done, doneAt: done ? (old?.doneAt || new Date().toISOString()) : '', createdAt: old?.createdAt || new Date().toISOString(),
    });
    save(); closeSheet(); render(); toast('✅ Задача сохранена');
  },
  'task-quick'(f, fd) {
    const title = (fd.get('title') || '').trim();
    if (!title) return;
    D.tasks.push({ id: uid(), title, due: fd.get('due') || '', hiveId: fd.get('hiveId') || '', done: false, notes: '', createdAt: new Date().toISOString() });
    save(); render(); toast('✅ Задача добавлена');
    setTimeout(() => $('#quick-task-title')?.focus(), 30);
  },
  hive(f, fd) {
    const name = (fd.get('name') || '').trim();
    if (!name) return toast('Введите номер или название улья');
    const id = f.dataset.id;
    const rec = {
      id: id || uid(), name, breed: (fd.get('breed') || '').trim(), status: fd.get('status') || 'active',
      queenYear: (fd.get('queenYear') || '').trim(), queenNote: (fd.get('queenNote') || '').trim(),
      isControl: !!fd.get('isControl'), notes: (fd.get('notes') || '').trim(), tareKg: num(fd.get('tareKg')), apiaryId: fd.get('apiaryId') || '', frameCount: num(fd.get('frameCount')),
      hiveKind: fd.get('hiveKind') || '', boxYear: (fd.get('boxYear') || '').trim(), combYear: (fd.get('combYear') || '').trim(),
    };
    if (!id) rec.createdAt = new Date().toISOString();
    upsert(D.hives, rec);
    D.settings.welcomeDone = true;
    save(); closeSheet(); render(); toast(id ? '✅ Улей обновлён' : `✅ ${name} добавлен`);
  },
};

/* =====================================================================
   ДЕЙСТВИЯ (кнопки с data-action)
   ===================================================================== */
const ACTIONS = {
  'quick-add': () => openSheet(quickAddSheet()),
  'sheet-close': () => closeSheet(),
  'theme-cycle': () => {
    const order = ['auto', 'light', 'dark'];
    D.settings.theme = order[(order.indexOf(D.settings.theme) + 1) % 3];
    applyTheme(); save();
    toast({ auto: '🌓 Тема как в системе', light: '☀️ Светлая тема', dark: '🌙 Тёмная тема' }[D.settings.theme]);
    if (route().name === 'settings') render();
  },
  'welcome-skip': () => { D.settings.welcomeDone = true; save(); render(); },

  'hive-filter': el => { ui.hiveFilter = el.dataset.v; render(); },
  'hive-new': () => openSheet(hiveForm()),
  'hive-edit': el => openSheet(hiveForm(hiveById(el.dataset.id))),
  'hive-del': el => {
    const h = hiveById(el.dataset.id); if (!h) return;
    const n = D.inspections.filter(i => i.hiveId === h.id).length + D.weights.filter(w => w.hiveId === h.id).length;
    if (!confirm(`Удалить «${h.name}» и все его осмотры и замеры (${n} записей)?\n\nСовет: если семья просто снята — лучше поставить статус «Снят», история сохранится.`)) return;
    D.hives = D.hives.filter(x => x.id !== h.id);
    D.inspections = D.inspections.filter(x => x.hiveId !== h.id);
    D.weights = D.weights.filter(x => x.hiveId !== h.id);
    D.tasks = D.tasks.filter(x => x.hiveId !== h.id);
    ['transactions', 'notes', 'treatments', 'harvests'].forEach(c => D[c].forEach(t => { if (t.hiveId === h.id) t.hiveId = ''; }));
    save(); closeSheet(); location.hash = '#hives'; render(); toast('Улей удалён');
  },

  'insp-new': el => {
    if (!D.hives.length && el.dataset.hive !== 'all') { toast('Сначала добавьте улей'); return openSheet(hiveForm()); }
    openSheet(inspForm(null, el.dataset.hive || (route().name === 'hive' ? route().arg : '')));
  },
  'insp-edit': el => { const i = D.inspections.find(x => x.id === el.dataset.id); if (i) openSheet(inspForm(i)); },
  'insp-del': el => {
    if (!confirm('Удалить этот осмотр?')) return;
    D.inspections = D.inspections.filter(x => x.id !== el.dataset.id);
    save(); closeSheet(); render(); toast('Осмотр удалён'); gcPhotos();
  },
  'tag-add': () => {
    const inp = $('#new-tag');
    const t = inp.value.trim().replace(/\s+/g, ' ');
    if (!t) return inp.focus();
    if (!D.settings.customTags.includes(t) && !ALL_OPTS.includes(t)) { D.settings.customTags.push(t); save(); }
    const box = $('#custom-tags');
    $('#no-custom')?.remove();
    const existing = $$('input[name="tags"]', $('.sheet')).find(x => x.value === t);
    if (existing) existing.checked = true;
    else box.insertAdjacentHTML('beforeend', chipCheck('tags', t, esc(t), true));
    inp.value = '';
  },
  'weather-fetch': async () => {
    if (!navigator.geolocation) return toast('Геолокация недоступна');
    toast('📍 Определяю погоду…');
    navigator.geolocation.getCurrentPosition(async pos => {
      try {
        const { latitude: la, longitude: lo } = pos.coords;
        const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${la.toFixed(3)}&longitude=${lo.toFixed(3)}&current=temperature_2m,weather_code,wind_speed_10m,precipitation`);
        const c = (await r.json()).current;
        const code = c.weather_code;
        let w = code <= 1 ? WEATHER[0] : code === 2 ? WEATHER[1] : code === 3 || code === 45 || code === 48 ? WEATHER[2] : WEATHER[3];
        if (code < 50 && c.wind_speed_10m >= 25) w = WEATHER[4];
        const form = $('form[data-form="insp"]'); if (!form) return;
        $$('input[name="weather"]', form).forEach(x => x.checked = x.value === w);
        form.temp.value = Math.round(c.temperature_2m);
        toast(`${w}, ${Math.round(c.temperature_2m)}°C`);
      } catch { toast('Не удалось получить погоду (нужен интернет)'); }
    }, () => toast('Нет доступа к геолокации'), { timeout: 10000, maximumAge: 600000 });
  },

  'weight-new': el => {
    if (!D.hives.length) { toast('Сначала добавьте улей'); return openSheet(hiveForm()); }
    const h = el.dataset.hive && el.dataset.hive !== 'all' ? el.dataset.hive : (route().name === 'hive' ? route().arg : '');
    openSheet(weightForm(null, h));
  },
  'weight-edit': el => { const w = D.weights.find(x => x.id === el.dataset.id); if (w) openSheet(weightForm(w)); },
  'weight-del': el => {
    if (!confirm('Удалить замер?')) return;
    D.weights = D.weights.filter(x => x.id !== el.dataset.id);
    save(); closeSheet(); render();
  },
  'weight-hive': el => {
    const id = el.dataset.id, s = ui.weight.hives;
    ui.weight.hives = s.includes(id) ? (s.length > 1 ? s.filter(x => x !== id) : s) : [...s, id];
    render();
  },
  'weight-range': el => { ui.weight.range = el.dataset.v; render(); },
  'weight-focus': el => { ui.weight.hives = [el.dataset.hive]; },
  'chart-pt': el => toast(el.dataset.label),

  'tx-new': el => openSheet(txForm(null, { type: el.dataset.type, hiveId: el.dataset.hive && el.dataset.hive !== 'all' ? el.dataset.hive : '' })),
  'tx-edit': el => { const t = D.transactions.find(x => x.id === el.dataset.id); if (t) openSheet(txForm(t)); },
  'tx-del': el => {
    if (!confirm('Удалить операцию?')) return;
    D.transactions = D.transactions.filter(x => x.id !== el.dataset.id);
    save(); closeSheet(); render();
  },
  'money-period': el => {
    ui.money.period = el.dataset.v;
    if (el.dataset.v === 'custom' && !ui.money.from) { ui.money.from = addDays(today(), -30); ui.money.to = today(); }
    render();
  },

  'task-new': el => openSheet(taskForm(null, el.dataset.hive && el.dataset.hive !== 'all' ? el.dataset.hive : '')),
  'task-edit': el => { const t = D.tasks.find(x => x.id === el.dataset.id); if (t) openSheet(taskForm(t)); },
  'task-toggle': (el, e) => {
    const t = D.tasks.find(x => x.id === el.dataset.id); if (!t) return;
    e.stopPropagation();
    t.done = el.checked;
    t.doneAt = t.done ? new Date().toISOString() : '';
    save();
    setTimeout(render, 180);
    if (t.done) toast('✔️ Выполнено', { label: 'Отменить', fn: () => { t.done = false; t.doneAt = ''; save(); render(); } });
  },
  'task-del': el => {
    if (!confirm('Удалить задачу?')) return;
    D.tasks = D.tasks.filter(x => x.id !== el.dataset.id);
    save(); closeSheet(); render();
  },
  'task-tpl': el => {
    const inp = el.dataset.target ? $('#' + el.dataset.target) : $('#quick-task-title');
    if (!inp) return;
    inp.value = el.dataset.v + ' ';
    inp.focus();
  },
  'toggle-done': () => { ui.showDone = !ui.showDone; render(); },
  'tasks-clear-done': () => {
    if (!confirm('Удалить все выполненные задачи?')) return;
    D.tasks = D.tasks.filter(t => !t.done); save(); render();
  },

  'journal-tag': el => {
    const t = el.dataset.tag, a = ui.journal.tags;
    ui.journal.tags = a.includes(t) ? a.filter(x => x !== t) : [...a, t];
    if (ui.journal.tags.length) ui.journal.types.insp = true;
    render();
  },
  'journal-type': el => {
    const ty = ui.journal.types; ty[el.dataset.v] = !ty[el.dataset.v];
    if (!Object.values(ty).some(Boolean)) ty.insp = true;
    render();
  },
  'journal-reset': () => { Object.assign(ui.journal, { hive: '', from: '', to: '', q: '', tags: [] }); render(); },

  'customtag-del': el => {
    D.settings.customTags = D.settings.customTags.filter(t => t !== el.dataset.tag);
    save(); render(); toast('Тег убран из списка (в старых осмотрах он остался)');
  },
  'export-json': async () => {
    let photos = {};
    try { photos = await PhotoDB.all(); } catch { /* без фото */ }
    const n = Object.keys(photos).length;
    download(`pasika-${today()}.json`, JSON.stringify({ app: 'beekeeper-diary', exportedAt: new Date().toISOString(), ...D, photos }, null, 1), 'application/json');
    D.settings.lastExport = new Date().toISOString(); save();
    toast(`💾 JSON сохранён${n ? ` (с фото: ${n})` : ''}`);
  },
  'import-json': () => { $('#file-json').value = ''; $('#file-json').click(); },
  'export-csv': el => exportCSV(el.dataset.v),
  'import-csv': () => { $('#file-csv').value = ''; $('#file-csv').click(); },
  'import-apply': el => applyImport(el.dataset.v),
  'restore-backup': () => {
    try {
      const bk = JSON.parse(localStorage.getItem(BACKUP_KEY));
      if (!bk || !confirm(`Восстановить данные из автокопии от ${new Date(bk.at).toLocaleString('ru-RU')}? Текущие данные будут заменены.`)) return;
      const cur = D;
      D = normalize(bk.data);
      localStorage.setItem(BACKUP_KEY, JSON.stringify({ at: new Date().toISOString(), data: cur }));
      save(); applyTheme(); render(); toast('↩️ Данные восстановлены');
    } catch { toast('Не удалось восстановить'); }
  },
  'demo-load': () => {
    const has = COLLECTIONS.some(c => D[c].some(x => x.demo));
    if (has && !confirm('Демо-данные уже загружены. Перезагрузить их?')) return;
    clearDemo();
    const demo = makeDemo();
    COLLECTIONS.forEach(c => D[c].push(...demo[c]));
    D.settings.welcomeDone = true;
    save(); location.hash = '#hives'; render();
    toast('🐝 Демо-данные загружены. Очистить — в ⚙️');
  },
  'demo-clear': () => {
    if (!confirm('Удалить все демо-данные? Ваши собственные записи останутся.')) return;
    backup(); clearDemo(); save(); render(); toast('🧹 Демо-данные удалены');
  },
  'wipe-all': () => {
    if (!confirm('Точно удалить ВСЕ данные пасеки? Перед этим будет сделана автокопия.')) return;
    backup();
    const s = D.settings;
    D = emptyData(); D.settings = { ...D.settings, theme: s.theme, currency: s.currency, location: s.location };
    PhotoDB.clear().catch(() => {}); photoCache.clear();
    save(); render(); toast('Все данные удалены. Автокопия доступна в настройках.');
  },
};

/* =====================================================================
   ИМПОРТ / ЭКСПОРТ
   ===================================================================== */
function download(name, text, mime) {
  const blob = new Blob([text], { type: mime + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

const CSV_COLS = {
  hives: ['id', 'name', 'breed', 'status', 'queenYear', 'queenNote', 'isControl', 'notes', 'hiveKind', 'boxYear', 'combYear', 'frameCount', 'tareKg', 'apiaryId'],
  inspections: ['id', 'date', 'time', 'hiveId', 'hiveName', 'weather', 'temp', 'tags', 'strength', 'broodFrames', 'honeyKg', 'notes', 'plan', 'planDate'],
  weights: ['id', 'date', 'hiveId', 'hiveName', 'kg', 'note'],
  transactions: ['id', 'date', 'type', 'category', 'amount', 'currency', 'hiveId', 'hiveName', 'comment'],
  tasks: ['id', 'title', 'due', 'hiveId', 'hiveName', 'done', 'notes'],
  stock: ['id', 'name', 'qty', 'unit', 'min', 'notes'],
  apiaries: ['id', 'name', 'place', 'lat', 'lon', 'notes'],
  notes: ['id', 'date', 'time', 'kind', 'mood', 'hiveId', 'hiveName', 'pinned', 'text'],
  treatments: ['id', 'kind', 'product', 'dose', 'start', 'end', 'hiveId', 'hiveName', 'notes'],
  harvests: ['id', 'date', 'hiveId', 'hiveName', 'kg', 'sort', 'frames', 'notes'],
};
function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s = Array.isArray(v) ? v.join(' | ') : typeof v === 'boolean' ? (v ? '1' : '0') : String(v);
  if (typeof v === 'number') s = s.replace('.', ','); // удобно для Excel с русской локалью
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function exportCSV(which) {
  const ents = which === 'all' ? COLLECTIONS : [which];
  const cols = ['entity', ...new Set(ents.flatMap(e => CSV_COLS[e]))];
  const lines = [cols.join(';')];
  ents.forEach(e => D[e].forEach(r => {
    const row = { ...r, entity: e, hiveName: r.hiveId ? hiveName(r.hiveId) : (e === 'hives' ? undefined : '') };
    lines.push(cols.map(c => csvCell(row[c])).join(';'));
  }));
  download(`pasika-${which}-${today()}.csv`, '﻿' + lines.join('\r\n'), 'text/csv');
  toast('📊 CSV сохранён');
}
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/)[0];
  const delim = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let k = 0; k < text.length; k++) {
    const c = text[k];
    if (q) {
      if (c === '"') { if (text[k + 1] === '"') { cell += '"'; k++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[k + 1] === '\n') k++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() || []).map(h => h.trim());
  return rows.filter(r => r.some(x => x.trim() !== '')).map(r => Object.fromEntries(head.map((h, k) => [h, (r[k] ?? '').trim()])));
}
function csvToData(objs) {
  const out = normalize({});
  const bool = v => ['1', 'true', 'да', 'yes', '+'].includes(String(v).toLowerCase());
  const guess = o => o.entity || ('qty' in o ? 'stock' : 'kg' in o ? 'weights' : 'amount' in o ? 'transactions' : 'title' in o ? 'tasks' : 'tags' in o ? 'inspections' : 'breed' in o || 'status' in o ? 'hives' : '');
  // сопоставление улья по имени, если id не указан
  const nameToId = {};
  D.hives.forEach(h => nameToId[String(h.name).toLowerCase()] = h.id);
  objs.filter(o => guess(o) === 'hives').forEach(o => { if (o.name) nameToId[o.name.toLowerCase()] = o.id || (o.id = uid()); });
  const hid = o => o.hiveId || (o.hiveName ? (o.hiveName === 'Вся пасека' ? '' : nameToId[o.hiveName.toLowerCase()] || '') : '');
  objs.forEach(o => {
    const e = guess(o);
    const id = o.id || uid();
    if (e === 'hives') out.hives.push({ id, name: o.name || 'Улей', breed: o.breed || '', status: STATUS[o.status] ? o.status : 'active', queenYear: o.queenYear || '', queenNote: o.queenNote || '', isControl: bool(o.isControl), notes: o.notes || '' });
    else if (e === 'inspections') out.inspections.push({ id, date: o.date || today(), time: o.time || '', hiveId: hid(o) || 'all', weather: o.weather || '', temp: num(o.temp) ?? '', tags: (o.tags || '').split('|').map(s => s.trim()).filter(Boolean), strength: num(o.strength), broodFrames: num(o.broodFrames), honeyKg: num(o.honeyKg), notes: o.notes || '', plan: o.plan || '', planDate: o.planDate || '' });
    else if (e === 'weights') { const kg = num(o.kg); if (kg != null) out.weights.push({ id, date: o.date || today(), hiveId: hid(o), kg, note: o.note || '' }); }
    else if (e === 'transactions') { const a = num(o.amount); if (a != null) out.transactions.push({ id, date: o.date || today(), type: o.type === 'income' || /доход/i.test(o.type) ? 'income' : 'expense', category: o.category || 'Прочее', amount: Math.abs(a), currency: (o.currency || D.settings.currency).toUpperCase(), hiveId: hid(o), comment: o.comment || '' }); }
    else if (['apiaries', 'notes', 'treatments', 'harvests'].includes(e)) {
      const r = { id };
      CSV_COLS[e].forEach(k => { if (k !== 'hiveName' && k in o) r[k] = o[k]; });
      if ('hiveName' in o || 'hiveId' in o) r.hiveId = hid(o);
      ['lat', 'lon', 'kg', 'frames'].forEach(k => { if (k in r) r[k] = num(r[k]); });
      if ('pinned' in r) r.pinned = bool(r.pinned);
      out[e].push(r);
    }
    else if (e === 'stock') out.stock.push({ id, name: o.name || 'Позиция', qty: num(o.qty) ?? 0, unit: o.unit || 'шт', min: num(o.min), notes: o.notes || '' });
    else if (e === 'tasks') out.tasks.push({ id, title: o.title || 'Задача', due: o.due || '', hiveId: hid(o), done: bool(o.done), notes: o.notes || '' });
  });
  return out;
}

let pendingImport = null, pendingSource = '', pendingPhotos = null;
function showImportChoice(data, source) {
  pendingImport = data; pendingSource = source;
  const counts = COLLECTIONS.map(c => `${{ hives: 'ульев', inspections: 'осмотров', weights: 'замеров', transactions: 'операций', tasks: 'задач', stock: 'позиций склада' }[c]}: ${data[c].length}`).join(', ');
  openSheet(`<h2 style="padding-right:50px">Импорт ${source}</h2>
    <p>В файле — ${counts}.</p>
    <div class="settings-list">
      <button class="btn btn-primary btn-lg" data-action="import-apply" data-v="merge">Объединить с текущими данными</button>
      <p class="muted small" style="margin:0">Записи с тем же id обновятся, новые добавятся, остальное не тронется.</p>
      <button class="btn btn-danger btn-lg" data-action="import-apply" data-v="replace">Заменить все данные файлом</button>
      <p class="muted small" style="margin:0 0 16px">Перед заменой автоматически сохранится копия текущих данных.</p>
    </div>`);
}
function applyImport(mode) {
  if (!pendingImport) return;
  backup();
  const inc = pendingImport;
  if (mode === 'replace') {
    // из JSON берём и настройки файла, из CSV — оставляем текущие
    D = normalize({ ...inc, settings: pendingSource === 'JSON' ? { ...inc.settings, welcomeDone: true } : D.settings });
  } else {
    COLLECTIONS.forEach(c => inc[c].forEach(r => upsert(D[c], r)));
    D.settings.customTags = [...new Set([...D.settings.customTags, ...(inc.settings?.customTags || [])])];
  }
  D.settings.welcomeDone = true;
  pendingImport = null;
  if (pendingPhotos && pendingSource === 'JSON') {
    const ph = pendingPhotos; pendingPhotos = null;
    (async () => {
      try { if (mode === 'replace') await PhotoDB.clear(); for (const [id, data] of Object.entries(ph)) { await PhotoDB.put(id, data); photoCache.set(id, data); } render(); } catch { toast('Фото импортировать не удалось'); }
    })();
  }
  save(); applyTheme(); closeSheet(); render(); toast('✅ Импорт выполнен');
}
function readFile(input, cb) {
  const file = input.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = () => { try { cb(String(r.result)); } catch (e) { toast('❌ Не удалось прочитать файл: ' + e.message); } };
  r.readAsText(file, 'utf-8');
}

/* =====================================================================
   ДЕМО-ДАННЫЕ
   ===================================================================== */
function clearDemo() {
  const demoHives = new Set(D.hives.filter(h => h.demo).map(h => h.id));
  D.hives = D.hives.filter(h => !h.demo);
  ['inspections', 'weights', 'tasks'].forEach(c => D[c] = D[c].filter(x => !x.demo && !demoHives.has(x.hiveId)));
  ['transactions', 'stock', 'apiaries', 'notes', 'treatments', 'harvests'].forEach(c => D[c] = D[c].filter(x => !x.demo));
  ['transactions', 'notes', 'treatments', 'harvests'].forEach(c => D[c].forEach(t => { if (demoHives.has(t.hiveId)) t.hiveId = ''; }));
  D.hives.forEach(h => { if (h.apiaryId && !D.apiaries.some(a => a.id === h.apiaryId)) h.apiaryId = ''; });
}
function makeDemo() {
  const T = today();
  const d = n => addDays(T, -n);
  const y = new Date().getFullYear();
  const H1 = { id: uid(), demo: true, name: 'Улей №1', breed: 'Карпатка', status: 'active', queenYear: String(y - 1), queenNote: 'мечена, очень плодная', isControl: true, tareKg: 27, notes: 'Лежак на 20 рамок, стоит на весах у сарая' };
  const H2 = { id: uid(), demo: true, name: 'Улей №2', breed: 'Бакфаст', status: 'active', queenYear: String(y - 2), queenNote: 'подсажена в июне', isControl: false, tareKg: 24, notes: 'Дадан, 2 корпуса' };
  const H3 = { id: uid(), demo: true, name: 'Отвод №3', breed: 'Карпатка', status: 'split', queenYear: String(y), queenNote: 'свищевая, вывелась сама', isControl: false, notes: 'Отвод от №1, 6 рамок' };
  const ins = (hive, days, time, weather, temp, tags, extra = {}) => ({ id: uid(), demo: true, hiveId: hive, date: d(days), time, weather, temp, tags, strength: null, broodFrames: null, honeyKg: null, notes: '', plan: '', planDate: '', ...extra });
  const inspections = [
    ins(H1.id, 95, '10:30', WEATHER[0], 26, ['Засев есть', 'Открытый расплод', 'Печатный расплод', 'Матка найдена', 'Роевое настроение', 'Корма: норма', 'Спокойная', 'Сделан отвод'],
      { strength: 12, broodFrames: 8, notes: 'Начали закладывать мисочки — забрал 4 рамки с расплодом и пчелой в отвод №3. Матку оставил в старом гнезде.', plan: 'Проверить, не заложили ли маточники снова', planDate: d(88) }),
    ins(H3.id, 95, '11:05', WEATHER[0], 26, ['Открытый расплод', 'Печатный расплод', 'Спокойная'], { strength: 4, broodFrames: 3, notes: 'Отвод сформирован, леток сокращён до 2 см.' }),
    ins(H2.id, 80, '09:50', WEATHER[1], 22, ['Засев есть', 'Печатный расплод', 'Матка не найдена', 'Корма: полно', 'Нервная', 'Добавлен корпус'],
      { strength: 14, broodFrames: 9, notes: 'Пчёлы злее обычного, матку не нашёл, но засев свежий. Поставил второй корпус.' }),
    ins(H3.id, 74, '12:00', WEATHER[0], 29, ['Свищевые маточники', 'Спокойная'], { notes: 'Заложили 3 свищевых маточника, оставил 2 лучших.' }),
    ins(H1.id, 60, '08:40', WEATHER[0], 24, ['Засев есть', 'Печатный расплод', 'Матка найдена', 'Корма: полно', 'Спокойная', 'Отбор мёда'],
      { strength: 13, honeyKg: 18, notes: 'Отобрал 6 рамок мёда, подсолнечник. Хороший взяток.' }),
    ins(H2.id, 60, '09:30', WEATHER[0], 24, ['Засев есть', 'Открытый расплод', 'Корма: полно', 'Нервная', 'Отбор мёда'],
      { strength: 15, honeyKg: 22, notes: 'Откачал корпус. Семья сильная.' }),
    ins(H3.id, 55, '10:00', WEATHER[1], 25, ['Засев есть', 'Матка найдена', 'Открытый расплод', 'Спокойная'], { strength: 5, broodFrames: 3, notes: 'Молодая матка начала червить! Засев ровный.' }),
    ins('all', 40, '18:00', WEATHER[2], 19, ['Варроатоз', 'Обработка'],
      { notes: 'Осмотр подмора на поддонах — клещ есть почти везде. Обработал все семьи полосками.', plan: 'Снять полоски и посчитать клеща', planDate: d(-2) }),
    ins(H1.id, 25, '13:00', WEATHER[1], 16, ['Засев есть', 'Печатный расплод', 'Корма: норма', 'Спокойная', 'Подкормка', 'Сокращение гнезда'], { strength: 10, broodFrames: 4, notes: 'Сократил гнездо до 10 рамок, дал 5 л сиропа 3:2.' }),
    ins(H2.id, 25, '13:30', WEATHER[1], 16, ['Печатный расплод', 'Корма: мало', 'Варроатоз', 'Агрессивная', 'Подкормка'], { strength: 11, notes: 'Кормов маловато, клещ на трутневом расплоде. Подкормил 7 л.', plan: 'Подкормить ещё раз и проверить вес' }),
    ins(H3.id, 12, '12:20', WEATHER[0], 11, ['Корма: норма', 'Спокойная', 'Без проблем'], { strength: 6, notes: 'Отвод выглядит готовым к зиме, утеплил подушкой.' }),
  ];
  const weights = [];
  for (let n = 120; n >= 0; n -= 3) {
    let v;
    if (n > 90) v = 38 + (120 - n) * 0.45;             // активный взяток
    else if (n > 60) v = 51.5 + (90 - n) * 0.12;       // поддерживающий взяток
    else if (n > 57) v = 55 - 9;                       // отбор мёда — резкий минус
    else if (n > 25) v = 46 - (57 - n) * 0.08;
    else if (n > 22) v = 43.5 + 5;                     // подкормка сиропом
    else v = 48.5 - (22 - n) * 0.06;                   // зимовка — медленный расход
    v += Math.sin(n * 1.7) * 0.25;
    weights.push({ id: uid(), demo: true, hiveId: H1.id, date: d(n), kg: Math.round(v * 10) / 10, note: n === 57 ? 'после отбора мёда' : n === 21 ? 'после подкормки' : '' });
  }
  [[84, 41], [63, 47.5], [56, 33], [35, 31], [21, 36.5], [7, 35.4], [1, 35]].forEach(([n, kg]) =>
    weights.push({ id: uid(), demo: true, hiveId: H2.id, date: d(n), kg, note: '' }));
  const tx = (days, type, category, amount, comment, hiveId = '') => ({ id: uid(), demo: true, date: d(days), type, category, amount, currency: D.settings.currency || 'UAH', hiveId, comment });
  const transactions = [
    tx(110, 'expense', 'Вощина / рамки', 1450, '5 кг вощины + 20 рамок'),
    tx(100, 'expense', 'Инвентарь', 2300, 'Новый корпус и дымарь'),
    tx(58, 'expense', 'Тара', 860, 'Банки 1 л — 40 шт'),
    tx(52, 'income', 'Продажа мёда', 6400, '32 кг подсолнечника по 200'),
    tx(45, 'income', 'Продажа пакетов / отводков', 2500, 'Отводок соседу'),
    tx(41, 'expense', 'Лечение / подкормка', 540, 'Полоски от клеща'),
    tx(26, 'expense', 'Лечение / подкормка', 780, 'Сахар 25 кг', H2.id),
    tx(2, 'income', 'Продажа мёда', 1800, '8 кг, рынок'),
    tx(1, 'income', 'Воск / прополис / перга', 350, 'Прополис 100 г'),
    tx(0, 'expense', 'Перевозка / прочее', 300, 'Бензин'),
  ];
  const task = (title, due, hiveId = '', done = false) => ({ id: uid(), demo: true, title, due, hiveId, done, doneAt: done ? new Date().toISOString() : '', notes: '' });
  const tasks = [
    task('Снять полоски и посчитать клеща', d(2)),
    task('Проверить вес №2 — кормов было мало', T, H2.id),
    task('Подготовить щавелевую кислоту для зимней обработки', addDays(T, 5)),
    task('Утеплить №1 на зиму', addDays(T, 10), H1.id),
    task('Заказать вощину на весну', ''),
    task('Подкормить №2 сиропом', d(25), H2.id, true),
  ];
  const st = (name, qty, unit, min) => ({ id: uid(), demo: true, name, qty, unit, min, notes: '' });
  const stock = [st('Рамки Дадан', 24, 'шт', 10), st('Вощина', 1.5, 'кг', 2), st('Банки 1 л', 18, 'шт', 20), st('Сахар', 25, 'кг', 10), st('Полоски от клеща', 4, 'уп', 2)];
  return { hives: [H1, H2, H3], inspections, weights, transactions, tasks, stock };
}

/* =====================================================================
   ТОСТЫ, ТЕМА, РОУТИНГ, СОБЫТИЯ
   ===================================================================== */
let toastTimer;
function toast(msg, action = null) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  el.hidden = false;
  if (action) el.querySelector('button').onclick = () => { el.hidden = true; action.fn(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.hidden = true, action ? 6000 : 2600);
}

function applyTheme() {
  const t = D.settings.theme;
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = t;
  $('#theme-btn').textContent = { auto: '🌓', light: '☀️', dark: '🌙' }[t] || '🌓';
}
function updateBadge() {
  const n = D.tasks.filter(t => !t.done && t.due && t.due <= today()).length;
  const b = $('#tasks-badge');
  b.hidden = !n; b.textContent = n;
}

function route() {
  const h = location.hash.slice(1) || 'hives';
  const [name, arg] = h.split('/');
  return { name: VIEWS[name] ? name : 'hives', arg: arg ? decodeURIComponent(arg) : '' };
}
function render() {
  const { name, arg } = route();
  $('#view').innerHTML = VIEWS[name](arg);
  hydratePhotos($('#view'));
  const navName = name === 'hive' ? 'hives' : MORE_PAGES.includes(name) ? 'more' : name;
  $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === navName));
  $('#apiary-title').textContent = D.settings.apiaryName || 'Моя пасека';
  updateBadge();
}

// Клики
document.addEventListener('click', e => {
  if (e.target.id === 'sheet') return closeSheet();
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.action];
  if (!fn) return;
  // чекбоксы задач — не мешаем браузеру ставить галочку
  if (el.tagName !== 'INPUT' && el.tagName !== 'A') e.preventDefault();
  fn(el, e);
});

// Радио-чипсы можно снять повторным нажатием
document.addEventListener('pointerdown', e => {
  const lbl = e.target.closest('label.chip');
  const inp = lbl?.querySelector('input.deselect');
  if (inp) inp.dataset.was = inp.checked ? '1' : '';
});
document.addEventListener('click', e => {
  const inp = e.target;
  if (inp.matches?.('input.deselect') && inp.dataset.was === '1') { inp.checked = false; inp.dataset.was = ''; }
});

// Отправка форм
document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  FORMS[f.dataset.form]?.(f, new FormData(f));
});

// Фильтры и настройки
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.filter) {
    const [a, b] = t.dataset.filter.split('.');
    ui[a][b] = t.value; render();
  } else if (t.dataset.setting) {
    D.settings[t.dataset.setting] = t.value.trim();
    save(); applyTheme(); render(); toast('Сохранено');
  } else if (t.name === 'type' && t.form?.dataset.form === 'tx') {
    $('#tx-cats').innerHTML = txCats(t.value, CATS[t.value][0]);
  } else if (t.id === 'file-json') {
    readFile(t, text => {
      const obj = JSON.parse(text);
      if (!obj || !COLLECTIONS.some(c => Array.isArray(obj[c]))) throw new Error('это не файл дневника');
      pendingPhotos = obj.photos && typeof obj.photos === 'object' ? obj.photos : null;
      showImportChoice(normalize(obj), 'JSON');
    });
  } else if (t.id === 'file-csv') {
    readFile(t, text => {
      const data = csvToData(parseCSV(text));
      if (!COLLECTIONS.some(c => data[c].length)) throw new Error('не найдено записей');
      showImportChoice(data, 'CSV');
    });
  }
});
document.addEventListener('input', e => {
  if (e.target.dataset.live === 'journal.q') {
    ui.journal.q = e.target.value;
    $('#journal-list').innerHTML = journalList();
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet();
  if (e.key === 'Enter' && e.target.id === 'new-tag') { e.preventDefault(); ACTIONS['tag-add'](); }
});
window.addEventListener('hashchange', () => { closeSheetSilently(); render(); window.scrollTo(0, 0); });
function closeSheetSilently() { if (!$('#sheet').hidden) closeSheet(); }
// Синхронизация между вкладками
window.addEventListener('storage', e => { if (e.key === KEY) { load(); render(); } });

/* Старт приложения — в конце features.js */
