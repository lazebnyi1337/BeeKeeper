/* =====================================================================
   Дневник пасечника — новая главная, мысли, обработки, урожай, точки,
   подготовка к зиме, схема гнезда, справочник, паспорт улья.
   ===================================================================== */
'use strict';

Object.assign(ui, {
  apiary: '',
  notes: { q: '', kind: '' },
  care: { kind: '' },
  harvest: { year: String(new Date().getFullYear()) },
  guide: 'plants',
});

/* ---------------------------- Общие помощники ---------------------------- */
const apiaryById = id => D.apiaries.find(a => a.id === id);
// Мёд = отметки в осмотрах + записи урожая
function honeyKg(pred = () => true) {
  return D.inspections.filter(pred).reduce((a, i) => a + (num(i.honeyKg) || 0), 0) +
    D.harvests.filter(pred).reduce((a, h) => a + (num(h.kg) || 0), 0);
}
const SEASONS = [
  ['❄️', 'Зимовка'], ['❄️', 'Зимовка'], ['🌱', 'Весенний облёт'], ['🌸', 'Весеннее развитие'], ['🐝', 'Роевая пора'], ['🍯', 'Главный взяток'],
  ['🍯', 'Главный взяток'], ['🧪', 'Обработки и подкормка'], ['🍂', 'Подготовка к зиме'], ['🍂', 'Уход в зиму'], ['❄️', 'Зимний покой'], ['❄️', 'Зимовка'],
];
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
}
function hiveNum(h) {
  const m = String(h.name).match(/\d+/);
  return m ? m[0] : String(h.name).trim().charAt(0).toUpperCase() || '?';
}
function hexAvatar(h, tone = 'good', size = '') {
  return `<span class="hex ${size} tone-${tone}"><span class="hex-in">${esc(hiveNum(h))}</span></span>`;
}
function sparkline(hiveId) {
  const ws = D.weights.filter(w => w.hiveId === hiveId).sort(byDateAsc).slice(-24).map(w => num(w.kg));
  if (ws.length < 2) return '';
  const W = 110, H = 30, mn = Math.min(...ws), mx = Math.max(...ws), r = mx - mn || 1;
  const pts = ws.map((v, k) => `${(k / (ws.length - 1) * W).toFixed(1)},${(H - 3 - (v - mn) / r * (H - 6)).toFixed(1)}`).join(' ');
  const up = ws[ws.length - 1] >= ws[ws.length - 2];
  return `<svg class="spark ${up ? 'up' : 'down'}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline points="${pts}"/></svg>`;
}

/* =====================================================================
   СХЕМА ГНЕЗДА ПО РАМКАМ
   ===================================================================== */
const FRAME_KINDS = [['B', 'Расплод'], ['H', 'Мёд'], ['P', 'Перга'], ['F', 'Вощина'], ['S', 'Сушь'], ['.', 'Пусто']];
const fcls = c => 'f-' + (c === '.' ? 'E' : c);
function frameBar(str) {
  const cnt = {};
  [...str].forEach(c => cnt[c] = (cnt[c] || 0) + 1);
  const title = FRAME_KINDS.filter(([c]) => cnt[c]).map(([c, l]) => `${l}: ${cnt[c]}`).join(', ');
  return `<div class="fbar" title="${title}" aria-label="Схема гнезда: ${title}">${[...str].map(c => `<i class="${fcls(c)}"></i>`).join('')}</div>`;
}
function frameSummary(str) {
  const cnt = {};
  [...str].forEach(c => cnt[c] = (cnt[c] || 0) + 1);
  const parts = FRAME_KINDS.filter(([c]) => c !== '.' && cnt[c]).map(([c, l]) => `<span><i class="fdot ${fcls(c)}"></i>${l} ${cnt[c]}</span>`);
  return parts.length ? parts.join('') : '<span class="muted">Выберите, что рисуете, и нажимайте на рамки</span>';
}
function frameMapField(i, hiveId) {
  const h = hiveById(hiveId);
  const n = i.frames?.length || num(h?.frameCount) || 10;
  const str = (i.frames || '').padEnd(n, '.');
  return `<details class="fm" ${i.frames ? 'open' : ''}>
    <summary>🧱 Схема гнезда по рамкам</summary>
    <div class="chips fm-brush">${FRAME_KINDS.map(([c, l]) => `<label class="chip"><input type="radio" name="fbrush" value="${c}" ${c === 'B' ? 'checked' : ''}><span><i class="fdot ${fcls(c)}"></i>${l}</span></label>`).join('')}</div>
    <div class="framemap" id="framemap">${[...str].map((c, k) => `<button type="button" class="fslot ${fcls(c)}" data-action="frame-paint" data-k="${k}" data-c="${c}"><span>${k + 1}</span></button>`).join('')}</div>
    <div class="fm-tools">
      <button type="button" class="chip-btn" data-action="frames-n" data-v="-1">− рамка</button>
      <button type="button" class="chip-btn" data-action="frames-n" data-v="1">＋ рамка</button>
      <button type="button" class="chip-btn" data-action="frames-copy">↻ как в прошлый раз</button>
      <button type="button" class="chip-btn" data-action="frames-clear">очистить</button>
    </div>
    <div class="fm-sum" id="fm-sum">${frameSummary(i.frames || '')}</div>
    <input type="hidden" name="frames" value="${esc(i.frames || '')}">
  </details>`;
}
function fmSync(form) {
  const str = $$('.fslot', form).map(b => b.dataset.c).join('');
  form.frames.value = /[^.]/.test(str) ? str : '';
  $('#fm-sum', form).innerHTML = frameSummary(form.frames.value);
}
function fmBuild(form, str) {
  $('#framemap', form).innerHTML = [...str].map((c, k) => `<button type="button" class="fslot ${fcls(c)}" data-action="frame-paint" data-k="${k}" data-c="${c}"><span>${k + 1}</span></button>`).join('');
  fmSync(form);
}

/* =====================================================================
   НОВАЯ ГЛАВНАЯ
   ===================================================================== */
function heroCard() {
  const now = new Date();
  const [sIco, sName] = SEASONS[now.getMonth()];
  const t = today();
  const y = String(now.getFullYear());
  const active = D.hives.filter(h => h.status === 'active').length;
  const due = D.tasks.filter(x => !x.done && x.due && x.due <= t).length;
  const honey = honeyKg(r => r.date.startsWith(y));
  const cur = D.settings.currency;
  const bal = D.transactions.filter(x => x.date.startsWith(y) && (x.currency || cur) === cur)
    .reduce((a, x) => a + (x.type === 'income' ? 1 : -1) * (num(x.amount) || 0), 0);
  const fc = D.settings.location ? getFc() : null;
  const td = fc?.days?.find(d => d.d === t);
  const dateStr = now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  const dateCap = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
  return `<section class="hero">
    <div class="hero-top">
      <div>
        <div class="hero-date">${dateCap}</div>
        <h1>${greeting()}!</h1>
        <div class="hero-pills"><span class="hero-pill">${sIco} ${sName}</span>${D.apiaries.length ? `<span class="hero-pill">📍 точков: ${D.apiaries.length}</span>` : ''}</div>
      </div>
      ${td ? `<div class="hero-weather"><span class="hw-ico">${wIcon(td.code)}</span><b>${Math.round(td.tmax)}°</b><small>${rateDay(td)[2]}</small></div>` : ''}
    </div>
    <div class="hero-stats">
      <a href="#hives" class="hs"><b>${active}</b><small>семей</small></a>
      <a href="#tasks" class="hs ${due ? 'hot' : ''}"><b>${due}</b><small>задач сегодня</small></a>
      <a href="#harvest" class="hs"><b>${fmtNum(honey)}</b><small>кг мёда за год</small></a>
      <a href="#money" class="hs"><b>${bal >= 0 ? '+' : '−'}${fmtNum(Math.abs(bal), 0)}</b><small>баланс, ${cur}</small></a>
    </div>
  </section>`;
}
function attentionStrip() {
  const t = today();
  const items = [];
  const overdue = D.tasks.filter(x => !x.done && x.due && x.due < t).length;
  if (overdue) items.push(['bad', '#tasks', `⏰ Просрочено задач: ${overdue}`]);
  workingHives().forEach(h => { const s = hiveHealth(h); if (s?.tone === 'bad') items.push(['bad', '#hive/' + h.id, `${esc(h.name)}: ${esc(s.text.replace('Внимание: ', ''))}`]); });
  D.treatments.filter(c => c.end && c.start <= t && c.end >= t && daysBetween(t, c.end) <= 2)
    .forEach(c => items.push(['warn', '#care', `💊 ${esc(c.product)}: завершить ${c.end === t ? 'сегодня' : ago(c.end)}`]));
  const low = D.stock.filter(x => num(x.min) != null && num(x.qty) <= num(x.min)).length;
  if (low) items.push(['warn', '#stock', `📦 Заканчивается на складе: ${low}`]);
  const m = new Date().getMonth();
  if (m >= 7 && m <= 10) {
    const w = winterProgress();
    if (w.total && w.pct < 100) items.push(['warn', '#winter', `❄️ Готовность к зиме: ${w.pct}%`]);
  }
  if (!items.length) return '';
  return `<div class="alerts">${items.map(([tone, href, txt]) => `<a class="alert tone-${tone}" href="${href}">${txt}</a>`).join('')}</div>`;
}
function quickActions() {
  const acts = [
    ['insp-new', '📝', 'Осмотр'], ['note-new', '💭', 'Мысль'], ['weight-new', '⚖️', 'Вес'], ['care-new', '💊', 'Обработка'],
    ['harvest-new', '🍯', 'Урожай'], ['task-new', '📌', 'Задача'], ['tx-new', '💰', 'Деньги'],
  ];
  return `<div class="qa">${acts.map(([a, i, l]) => `<button class="qa-btn" data-action="${a}"><span>${i}</span>${l}</button>`).join('')}
    <a class="qa-btn" href="#varroa"><span>🕷</span>Клещ</a></div>`;
}
function notesHomeCard() {
  const list = [...D.notes].sort((a, b) => (b.pinned - a.pinned) || byDateDesc(a, b)).slice(0, 2);
  return `<section class="card notes-home">
    <div class="card-head"><h3>💭 Мысли и заметки</h3><a href="#notes" class="link small">все${D.notes.length ? ` (${D.notes.length})` : ''} →</a></div>
    <form data-form="note-quick" class="note-quick" autocomplete="off">
      <textarea name="text" rows="2" placeholder="Что на уме? Идея, наблюдение, вывод после осмотра…" required></textarea>
      <div class="nq-bar">${micBtn('text')}<span class="grow"></span><button class="btn btn-primary btn-sm" type="submit">Сохранить</button></div>
    </form>
    ${list.length ? `<div class="list" style="margin-top:10px">${list.map(noteCard).join('')}</div>` : ''}
  </section>`;
}
function activeCareCard() {
  const t = today();
  const act = D.treatments.filter(c => c.start <= t && (c.end || c.start) >= t);
  if (!act.length) return '';
  return `<section class="card"><div class="card-head"><h3>💊 Сейчас идёт</h3><a class="link small" href="#care">все →</a></div>${act.map(careRow).join('')}</section>`;
}

VIEWS.hives = () => {
  let html = '';
  if (!D.settings.welcomeDone && !D.hives.length) {
    html += `<section class="card welcome">
      <h2>Добро пожаловать на пасеку 🐝</h2>
      <p>Можно сразу загрузить демо-данные (ульи, осмотры, вес, урожай, обработки, мысли), чтобы всё потрогать, а потом удалить их одной кнопкой.</p>
      <div class="row">
        <button class="btn btn-primary btn-lg" data-action="demo-load">Загрузить демо-данные</button>
        <button class="btn btn-lg" data-action="welcome-skip">Начать с чистого листа</button>
      </div>
    </section>`;
  }
  html += heroCard() + attentionStrip() + quickActions() + notesHomeCard() + activeCareCard() + homeExtras();
  const upcoming = D.tasks.filter(x => !x.done).sort(taskSort).slice(0, 3);
  if (upcoming.length) html += `<section class="card"><div class="card-head"><h3>📌 Ближайшие задачи</h3><a href="#tasks" class="link small">все →</a></div>${upcoming.map(taskRow).join('')}</section>`;

  const f = ui.hiveFilter;
  const filters = [['working', 'В работе'], ['active', 'Активные'], ['split', 'Отводки'], ['reserve', 'Резерв'], ['removed', 'Сняты'], ['all', 'Все']];
  html += `<div class="section-head"><h2>🐝 Ульи</h2><button class="btn btn-soft" data-action="hive-new">＋ Улей</button></div>`;
  if (D.apiaries.length) {
    html += `<div class="seg">${[['', 'Все точки'], ...D.apiaries.map(a => [a.id, '📍 ' + a.name]), ['none', 'Без точка']]
      .map(([k, l]) => `<button class="seg-btn ${ui.apiary === k ? 'on' : ''}" data-action="apiary-filter" data-v="${k}">${esc(l)}</button>`).join('')}</div>`;
  }
  html += `<div class="seg">${filters.map(([k, l]) => `<button class="seg-btn ${f === k ? 'on' : ''}" data-action="hive-filter" data-v="${k}">${l}</button>`).join('')}</div>`;
  const list = sortedHives().filter(h => (f === 'all' || (f === 'working' ? h.status !== 'removed' : h.status === f)) &&
    (!ui.apiary || (ui.apiary === 'none' ? !h.apiaryId : h.apiaryId === ui.apiary)));
  html += list.length ? `<div class="grid">${list.map(hiveCard).join('')}</div>`
    : emptyBox('🏡', D.hives.length ? 'В этом фильтре ульев нет' : 'Ульев пока нет', D.hives.length ? '' : '<div>Нажмите «＋ Улей», чтобы добавить первую семью.</div>');
  html += `<button class="btn btn-block btn-lg" data-action="insp-new" data-hive="all">📝 Запись «По всей пасеке»</button>`;
  return html;
};

// Новая карточка улья (заменяет версию из app.js)
hiveCard = function (h) {
  const last = lastInspection(h.id);
  const hl = hiveHealth(h);
  const w = lastWeight(h.id);
  const open = D.tasks.filter(t => !t.done && t.hiveId === h.id).length;
  const fr = D.inspections.filter(i => i.hiveId === h.id && i.frames).sort(byDateDesc)[0];
  const ap = h.apiaryId ? apiaryById(h.apiaryId)?.name : '';
  const tags = last ? [...last.tags].filter(t => TONE[t] !== 'act').sort((a, b) => (TONE[a] === 'bad' ? -1 : 0) - (TONE[b] === 'bad' ? -1 : 0)) : [];
  return `<article class="hcard status-${h.status} tone-${hl?.tone || 'muted'}">
    <a class="hc-main" href="#hive/${h.id}">
      <div class="hc-head">${hexAvatar(h, hl?.tone || 'muted')}
        <div class="hc-title"><div class="hive-name">${esc(h.name)}${h.isControl ? ' <span title="Контрольный улей">⚖️</span>' : ''}</div>
          <div class="muted small">${esc([h.breed, ap && '📍 ' + ap].filter(Boolean).join(' · ') || 'порода не указана')}</div></div>
        ${statusBadge(h.status)}</div>
      ${hl ? `<div class="health tone-${hl.tone}"><i></i>${esc(hl.text)}</div>` : ''}
      <div class="hc-grid">
        <div class="hc-cell"><small>🔍 Осмотр</small><b>${last ? ago(last.date) : '—'}</b></div>
        <div class="hc-cell"><small>⚖️ Вес</small><b>${w ? fmtNum(num(w.kg)) + ' кг' : '—'}</b>${sparkline(h.id)}</div>
      </div>
      ${fr ? frameBar(fr.frames) : ''}
      ${tags.length ? `<div class="tags">${tags.slice(0, 3).map(tagChip).join('')}${tags.length > 3 ? `<span class="tag">+${tags.length - 3}</span>` : ''}${open ? `<span class="tag">📌 ${open}</span>` : ''}</div>` : ''}
    </a>
    <div class="hive-actions">
      <button class="btn btn-primary" data-action="insp-new" data-hive="${h.id}">📝 Осмотр</button>
      <button class="btn" data-action="weight-new" data-hive="${h.id}">⚖️ Вес</button>
    </div>
  </article>`;
};

// Быстрое меню «＋»
quickAddSheet = function () {
  const { name, arg } = route();
  const hive = name === 'hive' ? arg : '';
  const acts = [
    ['insp-new', '📝', 'Осмотр', 'primary'], ['note-new', '💭', 'Мысль / заметка'], ['weight-new', '⚖️', 'Вес'], ['care-new', '💊', 'Обработка / подкормка'],
    ['harvest-new', '🍯', 'Урожай'], ['task-new', '📌', 'Задача'], ['tx-new', '💰', 'Доход / расход'], ['go', '🕷', 'Проба на клеща', '', '#varroa'],
  ];
  return `<h2 style="padding-right:50px;margin-bottom:14px">Быстрая запись${hive ? ' · ' + esc(hiveName(hive)) : ''}</h2>
  <div class="quick-grid">${acts.map(([a, i, l, cls, href]) => `<button class="btn ${cls === 'primary' ? 'btn-primary' : ''}" data-action="${a}" data-hive="${hive}" ${href ? `data-href="${href}"` : ''}><span>${i}</span>${l}</button>`).join('')}</div>`;
};

/* =====================================================================
   ИНСТРУМЕНТЫ — новое меню
   ===================================================================== */
VIEWS.more = () => {
  const lowStock = D.stock.filter(x => num(x.min) != null && num(x.qty) <= num(x.min)).length;
  const w = winterProgress();
  const t = today();
  const activeCare = D.treatments.filter(c => c.start <= t && (c.end || c.start) >= t).length;
  const groups = [
    ['Записи', [
      ['#notes', '💭', 'Мысли и заметки', `${D.notes.length} записей · идеи, выводы, планы`],
      ['#care', '💊', 'Обработки и подкормки', activeCare ? `сейчас идёт: ${activeCare}` : 'клещ, сироп, канди, сроки'],
      ['#harvest', '🍯', 'Урожай', `${fmtNum(honeyKg(r => r.date.startsWith(t.slice(0, 4))))} кг в этом году`],
      ['#apiaries', '📍', 'Точки и кочёвка', D.apiaries.length ? `${D.apiaries.length} точков` : 'несколько пасек, координаты'],
    ]],
    ['Сезон', [
      ['#winter', '❄️', 'Подготовка к зиме', w.total ? `готовность ${w.pct}%` : 'чек-лист по каждой семье'],
      ['#queen', '👑', 'Календарь матки', 'от яйца до засева, с задачами'],
      ['#varroa', '🕷', 'Проба на клеща', 'спиртовая/сахарная проба, подмор'],
      ['#tips', '📅', 'Календарь работ', 'что делать по месяцам'],
    ]],
    ['Расчёты и учёт', [
      ['#stats', '📊', 'Статистика сезона', 'рейтинг семей, себестоимость'],
      ['#syrup', '🧪', 'Калькулятор сиропа', 'сахар и вода для 1:1, 3:2, 2:1'],
      ['#honey', '🫙', 'Мёд: рамки и фасовка', 'сколько мёда, банок и денег'],
      ['#stock', '📦', 'Склад', lowStock ? `⚠️ заканчивается: ${lowStock}` : 'рамки, вощина, банки, сахар'],
    ]],
    ['Справка и данные', [
      ['#guide', '📚', 'Справочник', 'медоносы и болезни пчёл'],
      ['#settings', '⚙️', 'Данные и настройки', 'экспорт, импорт, демо, тема'],
    ]],
  ];
  return `<h2>🧰 Инструменты пасечника</h2>${groups.map(([g, tiles]) => `<h4 class="day">${g}</h4><div class="tiles">${tiles.map(([href, ico, t2, d]) =>
    `<a class="tile" href="${href}"><span class="tile-ico">${ico}</span><b>${t2}</b><small>${d}</small></a>`).join('')}</div>`).join('')}`;
};

/* =====================================================================
   МЫСЛИ И ЗАМЕТКИ
   ===================================================================== */
const NOTE_KINDS = [['thought', '💭', 'Мысль'], ['idea', '💡', 'Идея'], ['obs', '👀', 'Наблюдение'], ['lesson', '📘', 'Вывод / урок'], ['plan', '🗺', 'План']];
const MOODS = ['😊', '🙂', '😐', '😟', '😤'];
const noteKind = k => NOTE_KINDS.find(x => x[0] === k) || NOTE_KINDS[0];
function noteCard(n) {
  const [, ico, label] = noteKind(n.kind);
  return `<article class="note-card ${n.pinned ? 'pinned' : ''} nk-${n.kind || 'thought'}">
    <div class="note-head"><span class="note-kind">${ico} ${label}</span>${n.mood ? `<span>${n.mood}</span>` : ''}
      <span class="muted small grow">${fmtDate(n.date)}${n.time ? ' · ' + n.time : ''}${n.hiveId ? ' · ' + esc(hiveName(n.hiveId)) : ''}</span>
      ${n.pinned ? '<span title="Закреплено">📌</span>' : ''}</div>
    <p class="note-text" data-action="note-edit" data-id="${n.id}">${esc(n.text)}</p>
    <div class="note-actions">
      <button class="link small" data-action="note-pin" data-id="${n.id}">${n.pinned ? 'Открепить' : '📌 Закрепить'}</button>
      <button class="link small" data-action="note-share" data-id="${n.id}">📤 Поделиться</button>
      <button class="link small" data-action="note-edit" data-id="${n.id}">✏️ Изменить</button>
    </div>
  </article>`;
}
function noteForm(n = null, presetHive = '') {
  const isEdit = !!n; n = n || {};
  const kind = n.kind || 'thought';
  return `<form class="form" data-form="note" data-id="${n.id || ''}" autocomplete="off">
    <h2>${isEdit ? '✏️ Заметка' : '💭 Новая мысль'}</h2>
    <div class="chips">${NOTE_KINDS.map(([k, i, l]) => `<label class="chip"><input type="radio" name="kind" value="${k}" ${k === kind ? 'checked' : ''}><span>${i} ${l}</span></label>`).join('')}</div>
    <div class="field"><span class="label">Текст ${micBtn('text')}</span>
      <textarea name="text" rows="6" required placeholder="Что заметил, что понял, что хочу попробовать…">${esc(n.text || '')}</textarea></div>
    <div class="field"><span class="label">Настроение</span><div class="chips">${MOODS.map(m => chipRadio('mood', m, m, n.mood === m)).join('')}</div></div>
    <div class="row2">
      <label class="field"><span class="label">Дата</span><input type="date" name="date" value="${n.date || today()}"></label>
      <label class="field"><span class="label">Про улей</span><select name="hiveId">${hiveOptions(n.hiveId || presetHive || '', { allLabel: 'Вся пасека / общее' })}</select></label>
    </div>
    <label class="check-inline"><input type="checkbox" name="pinned" ${n.pinned ? 'checked' : ''}> 📌 Закрепить наверху</label>
    <div class="form-actions">
      ${isEdit ? `<button type="button" class="btn btn-danger" data-action="note-del" data-id="${n.id}">🗑</button><button type="button" class="btn" data-action="note-share" data-id="${n.id}">📤</button>` : ''}
      <button class="btn btn-primary btn-lg" type="submit">Сохранить</button>
    </div>
  </form>`;
}
function notesList() {
  const q = ui.notes.q.trim().toLowerCase();
  const list = D.notes.filter(n => (!ui.notes.kind || (n.kind || 'thought') === ui.notes.kind) &&
    (!q || `${n.text} ${hiveName(n.hiveId)}`.toLowerCase().includes(q)))
    .sort((a, b) => (b.pinned - a.pinned) || byDateDesc(a, b));
  return list.length ? `<div class="notes-grid">${list.map(noteCard).join('')}</div>`
    : emptyBox('💭', D.notes.length ? 'Ничего не найдено' : 'Пока нет заметок', D.notes.length ? '' : '<div>Записывайте мысли после осмотров, идеи на следующий сезон, удачные и неудачные решения — через год это золото.</div>');
}
VIEWS.notes = () => `${backLink()}<div class="page-head"><h2>💭 Мысли и заметки</h2><button class="btn btn-primary" data-action="note-new">＋ Заметка</button></div>
  <section class="card filters">
    <input type="search" placeholder="🔍 Поиск по заметкам" data-live="notes.q" value="${esc(ui.notes.q)}">
    <div class="seg">${[['', 'Все'], ...NOTE_KINDS.map(([k, i, l]) => [k, i + ' ' + l])].map(([k, l]) => `<button class="seg-btn ${ui.notes.kind === k ? 'on' : ''}" data-action="notes-kind" data-v="${k}">${l}</button>`).join('')}</div>
  </section>
  <div id="notes-list">${notesList()}</div>`;

/* =====================================================================
   ОБРАБОТКИ И ПОДКОРМКИ
   ===================================================================== */
const CARE_PRODUCTS = {
  treat: ['Полоски от клеща', 'Щавелевая кислота (возгонка)', 'Щавелевая кислота (полив)', 'Муравьиная кислота', 'Тимол', 'Дымовые полоски', 'Вырезка трутневого расплода'],
  feed: ['Сироп 1:1', 'Сироп 3:2', 'Канди', 'Белковая подкормка', 'Медовая рамка'],
};
function careState(c) {
  const t = today(), end = c.end || c.start;
  if (c.start > t) return ['plan', `через ${daysBetween(t, c.start)} дн.`];
  if (end >= t) return ['active', end === t ? 'завершить сегодня' : `осталось ${daysBetween(t, end)} дн.`];
  return ['done', 'завершено'];
}
function careRow(c) {
  const [st, txt] = careState(c);
  const total = Math.max(1, daysBetween(c.start, c.end || c.start));
  const pct = st === 'active' ? Math.min(100, Math.round(daysBetween(c.start, today()) / total * 100)) : st === 'done' ? 100 : 0;
  return `<article class="entry compact care-${st}" data-action="care-edit" data-id="${c.id}">
    <span class="ico">${c.kind === 'feed' ? '🥣' : '💊'}</span>
    <div class="grow"><b>${esc(c.product)}</b>${c.dose ? ` <span class="muted small">· ${esc(c.dose)}</span>` : ''}
      <div class="muted small">${esc(hiveName(c.hiveId))} · ${fmtDate(c.start)}${c.end && c.end !== c.start ? ' — ' + fmtDate(c.end) : ''}</div>
      ${st === 'active' && c.end && c.end !== c.start ? `<div class="bar" style="margin-top:6px"><i style="width:${pct}%"></i></div>` : ''}</div>
    <span class="badge ${st === 'active' ? 'warn' : st === 'plan' ? 'neutral' : 'muted'}">${txt}</span>
  </article>`;
}
function careProducts(kind, selected) {
  return CARE_PRODUCTS[kind].map(p => `<button type="button" class="chip-btn ${p === selected ? 'on' : ''}" data-action="fill" data-target="care-product" data-v="${esc(p)}">${esc(p)}</button>`).join('');
}
function careForm(c = null, preset = {}) {
  const isEdit = !!c; c = c || {};
  const kind = c.kind || preset.kind || 'treat';
  return `<form class="form" data-form="care" data-id="${c.id || ''}" autocomplete="off">
    <h2>${isEdit ? '✏️ ' : ''}${kind === 'feed' ? '🥣 Подкормка' : '💊 Обработка'}</h2>
    <div class="chips">
      <label class="chip big"><input type="radio" name="kind" value="treat" ${kind === 'treat' ? 'checked' : ''}><span>💊 Обработка</span></label>
      <label class="chip big"><input type="radio" name="kind" value="feed" ${kind === 'feed' ? 'checked' : ''}><span>🥣 Подкормка</span></label>
    </div>
    <div class="field"><span class="label">Улей</span><div class="chips">${hiveChips(c.hiveId === '' ? 'all' : (c.hiveId || preset.hiveId || 'all'))}</div></div>
    <label class="field"><span class="label">Препарат / корм</span><input type="text" name="product" id="care-product" value="${esc(c.product || '')}" required placeholder="Название"></label>
    <div class="chips" id="care-products">${careProducts(kind, c.product)}</div>
    <label class="field"><span class="label">Доза / количество</span><input type="text" name="dose" value="${esc(c.dose || '')}" placeholder="${kind === 'feed' ? 'например 5 л или 2 кг' : 'например 2 полоски на семью'}"></label>
    <div class="row2">
      <label class="field"><span class="label">Начало</span><input type="date" name="start" value="${c.start || today()}" required></label>
      <label class="field"><span class="label">Окончание</span><input type="date" name="end" id="care-end" value="${c.end || ''}"></label>
    </div>
    <div class="chips">${[[0, 'один день'], [7, '7 дн.'], [14, '14 дн.'], [21, '21 день'], [42, '6 недель']].map(([d, l]) => `<button type="button" class="chip-btn" data-action="care-days" data-v="${d}">${l}</button>`).join('')}</div>
    <label class="field"><span class="label">Заметка</span><input type="text" name="notes" value="${esc(c.notes || '')}" placeholder="партия, результат, реакция пчёл"></label>
    ${isEdit ? '' : '<label class="check-inline"><input type="checkbox" name="mkTask" checked> 📌 Напомнить в день окончания</label>'}
    <p class="muted small" style="margin:0">⚠️ Во время обработки магазины не ставят. Дозировки и сроки — строго по инструкции препарата.</p>
    <div class="form-actions">
      ${isEdit ? `<button type="button" class="btn btn-danger" data-action="care-del" data-id="${c.id}">🗑</button>` : ''}
      <button class="btn btn-primary btn-lg" type="submit">Сохранить</button>
    </div>
  </form>`;
}
VIEWS.care = () => {
  const k = ui.care.kind;
  const list = D.treatments.filter(c => !k || c.kind === k).sort((a, b) => b.start.localeCompare(a.start));
  const groups = { active: [], plan: [], done: [] };
  list.forEach(c => groups[careState(c)[0]].push(c));
  const y = today().slice(0, 4);
  const yearList = D.treatments.filter(c => c.start.startsWith(y));
  return `${backLink()}<div class="page-head"><h2>💊 Обработки и подкормки</h2>
    <div class="head-actions"><button class="btn" data-action="care-new" data-kind="feed">🥣 Подкормка</button><button class="btn btn-primary" data-action="care-new" data-kind="treat">💊 Обработка</button></div></div>
  <section class="stats">
    <div class="stat"><div class="v">${yearList.filter(c => c.kind !== 'feed').length}</div><div class="l">обработок в ${y}</div></div>
    <div class="stat"><div class="v">${yearList.filter(c => c.kind === 'feed').length}</div><div class="l">подкормок в ${y}</div></div>
  </section>
  <div class="seg">${[['', 'Все'], ['treat', '💊 Обработки'], ['feed', '🥣 Подкормки']].map(([v, l]) => `<button class="seg-btn ${k === v ? 'on' : ''}" data-action="care-kind" data-v="${v}">${l}</button>`).join('')}</div>
  ${!list.length ? emptyBox('💊', 'Записей пока нет', '<div>Записывайте каждую обработку и подкормку: что, кому, когда и до какого числа. Приложение напомнит снять полоски.</div>') : ''}
  ${groups.active.length ? `<section class="card"><h3>⏳ Идут сейчас</h3><div class="list" style="margin-top:8px">${groups.active.map(careRow).join('')}</div></section>` : ''}
  ${groups.plan.length ? `<section class="card"><h3>🗓 Запланировано</h3><div class="list" style="margin-top:8px">${groups.plan.map(careRow).join('')}</div></section>` : ''}
  ${groups.done.length ? `<section class="card"><h3>✔️ История</h3><div class="list" style="margin-top:8px">${groups.done.map(careRow).join('')}</div></section>` : ''}`;
};

/* =====================================================================
   УРОЖАЙ
   ===================================================================== */
const HONEY_SORTS = ['Майский', 'Акация', 'Рапс', 'Садовый', 'Липа', 'Подсолнечник', 'Гречиха', 'Разнотравье', 'Донник', 'Фацелия', 'Каштан'];
function harvestRow(r) {
  return `<article class="entry compact" data-action="harvest-edit" data-id="${r.id}">
    <span class="ico">🍯</span>
    <div class="grow"><b>${esc(r.sort || 'Мёд')}</b><div class="muted small">${fmtDate(r.date)} · ${esc(hiveName(r.hiveId))}${num(r.frames) ? ` · ${r.frames} рамок` : ''}${r.notes ? ' · ' + esc(r.notes) : ''}</div></div>
    <b class="amount-in">${fmtNum(num(r.kg))} кг</b>
  </article>`;
}
function harvestForm(r = null, presetHive = '') {
  const isEdit = !!r; r = r || {};
  const custom = r.sort && !HONEY_SORTS.includes(r.sort) ? r.sort : '';
  return `<form class="form" data-form="harvest" data-id="${r.id || ''}" autocomplete="off">
    <h2>${isEdit ? '✏️ Урожай' : '🍯 Отбор мёда'}</h2>
    <div class="field"><span class="label">С какого улья</span><div class="chips">${hiveChips(r.hiveId === '' ? 'all' : (r.hiveId || presetHive || 'all'))}</div></div>
    <div class="row2">
      <label class="field"><span class="label">Мёда, кг</span><input type="text" inputmode="decimal" name="kg" class="amount-input" value="${esc(r.kg ?? '')}" required placeholder="0"></label>
      <label class="field"><span class="label">Рамок</span><input type="text" inputmode="numeric" name="frames" value="${esc(r.frames ?? '')}" placeholder="необязательно"></label>
    </div>
    <div class="field"><span class="label">Сорт</span><div class="chips">${HONEY_SORTS.map(s => chipRadio('sort', s, s, r.sort === s)).join('')}</div>
      <input type="text" name="sortCustom" value="${esc(custom)}" placeholder="или свой: например «Кориандр»"></div>
    <div class="row2">
      <label class="field"><span class="label">Дата</span><input type="date" name="date" value="${r.date || today()}"></label>
      <label class="field"><span class="label">Заметка</span><input type="text" name="notes" value="${esc(r.notes || '')}" placeholder="влажность, цвет, вкус"></label>
    </div>
    <div class="form-actions">
      ${isEdit ? `<button type="button" class="btn btn-danger" data-action="harvest-del" data-id="${r.id}">🗑</button>` : ''}
      <button class="btn btn-primary btn-lg" type="submit">Сохранить</button>
    </div>
  </form>`;
}
VIEWS.harvest = () => {
  const years = [...new Set([today().slice(0, 4), ...D.harvests.map(r => r.date.slice(0, 4)), ...D.inspections.filter(i => num(i.honeyKg)).map(i => i.date.slice(0, 4))])].sort().reverse();
  const y = ui.harvest.year;
  const list = D.harvests.filter(r => r.date.startsWith(y)).sort(byDateDesc);
  const fromInsp = D.inspections.filter(i => i.date.startsWith(y) && num(i.honeyKg));
  const total = honeyKg(r => r.date.startsWith(y));
  const bySort = {}, byHive = {};
  list.forEach(r => { bySort[r.sort || 'Без сорта'] = (bySort[r.sort || 'Без сорта'] || 0) + num(r.kg); byHive[r.hiveId || ''] = (byHive[r.hiveId || ''] || 0) + num(r.kg); });
  fromInsp.forEach(i => { bySort['Из осмотров'] = (bySort['Из осмотров'] || 0) + num(i.honeyKg); byHive[i.hiveId === 'all' ? '' : i.hiveId] = (byHive[i.hiveId === 'all' ? '' : i.hiveId] || 0) + num(i.honeyKg); });
  const bars = (obj, label) => {
    const e = Object.entries(obj).sort((a, b) => b[1] - a[1]); const mx = e[0]?.[1] || 1;
    return e.map(([k, v]) => `<div class="bar-row"><span>${esc(label(k))}</span><div class="bar honey"><i style="width:${Math.max(3, v / mx * 100)}%"></i></div><b>${fmtNum(v)} кг</b></div>`).join('');
  };
  const families = D.hives.filter(h => h.status !== 'removed').length || 1;
  return `${backLink()}<div class="page-head"><h2>🍯 Урожай</h2><button class="btn btn-primary" data-action="harvest-new">＋ Отбор мёда</button></div>
  <div class="seg">${years.map(v => `<button class="seg-btn ${v === y ? 'on' : ''}" data-action="harvest-year" data-v="${v}">${v}</button>`).join('')}</div>
  <section class="honey-hero"><div><small>Собрано за ${y}</small><b>${fmtNum(total)} кг</b><small>≈ ${fmtNum(total / families)} кг на семью · ≈ ${Math.floor(total / 1.4)} банок по 1 л</small></div><span>🍯</span></section>
  ${total ? `<section class="card"><h3 style="margin-bottom:10px">По сортам</h3><div class="bars">${bars(bySort, k => k)}</div>
    <h3 style="margin:18px 0 10px">По семьям</h3><div class="bars">${bars(byHive, k => k ? hiveName(k) : 'Вся пасека')}</div></section>` : ''}
  ${list.length ? `<div class="list">${list.map(harvestRow).join('')}</div>` : emptyBox('🍯', 'Записей урожая нет', '<div>Отмечайте каждый отбор: сколько, с какого улья, какой сорт.</div>')}
  <a class="btn btn-block" href="#honey">🫙 Посчитать фасовку по банкам</a>`;
};

/* =====================================================================
   ТОЧКИ (несколько пасек / кочёвка)
   ===================================================================== */
const mapUrl = a => `https://www.google.com/maps?q=${a.lat},${a.lon}`;
function apiaryForm(a = null) {
  const isEdit = !!a; a = a || {};
  return `<form class="form" data-form="apiary" data-id="${a.id || ''}" autocomplete="off">
    <h2>${isEdit ? '✏️ Точок' : '📍 Новый точок'}</h2>
    <label class="field"><span class="label">Название</span><input type="text" name="name" value="${esc(a.name || '')}" required placeholder="Домашний, Кочёвка на гречиху…"></label>
    <label class="field"><span class="label">Где это</span><input type="text" name="place" value="${esc(a.place || '')}" placeholder="у леса, 12 км от села"></label>
    <div class="row2">
      <label class="field"><span class="label">Широта</span><input type="text" inputmode="decimal" name="lat" value="${esc(a.lat ?? '')}"></label>
      <label class="field"><span class="label">Долгота</span><input type="text" inputmode="decimal" name="lon" value="${esc(a.lon ?? '')}"></label>
    </div>
    <button type="button" class="btn" data-action="apiary-geo">📍 Я сейчас здесь — взять координаты</button>
    <div class="field"><span class="label">Какие ульи стоят здесь</span><div class="chips">
      ${workingHives().map(h => chipCheck('hives', h.id, esc(h.name), a.id && h.apiaryId === a.id)).join('') || '<span class="muted small">Ульев пока нет</span>'}</div></div>
    <label class="field"><span class="label">Заметки</span><textarea name="notes" rows="2" placeholder="медоносы рядом, хозяин поля, телефон…">${esc(a.notes || '')}</textarea></label>
    <div class="form-actions">
      ${isEdit ? `<button type="button" class="btn btn-danger" data-action="apiary-del" data-id="${a.id}">🗑</button>` : ''}
      <button class="btn btn-primary btn-lg" type="submit">Сохранить</button>
    </div>
  </form>`;
}
VIEWS.apiaries = () => {
  const loose = workingHives().filter(h => !h.apiaryId);
  return `${backLink()}<div class="page-head"><h2>📍 Точки и кочёвка</h2><button class="btn btn-primary" data-action="apiary-new">＋ Точок</button></div>
  <p class="muted small" style="margin:0">Если ульи стоят в разных местах или вы кочуете на медоносы — заведите точки. На главной появится фильтр по точкам.</p>
  ${D.apiaries.length ? D.apiaries.map(a => {
    const hs = sortedHives().filter(h => h.apiaryId === a.id && h.status !== 'removed');
    return `<section class="card apiary-card"><div class="card-head"><div><h3>📍 ${esc(a.name)}</h3><div class="muted small">${esc(a.place || '')}</div></div>
      <button class="icon-btn" data-action="apiary-edit" data-id="${a.id}" aria-label="Изменить">✏️</button></div>
      <div class="chips">${hs.map(h => `<a class="tag" href="#hive/${h.id}">🐝 ${esc(h.name)}</a>`).join('') || '<span class="muted small">Ульев нет</span>'}</div>
      ${a.notes ? `<p class="notes muted">${esc(a.notes)}</p>` : ''}
      <div class="row" style="margin-top:10px">
        ${a.lat != null && a.lon != null && a.lat !== '' ? `<a class="btn btn-sm" href="${mapUrl(a)}" target="_blank" rel="noopener">🗺 На карте</a>` : ''}
        <button class="btn btn-sm" data-action="apiary-weather" data-id="${a.id}" ${a.lat == null || a.lat === '' ? 'disabled' : ''}>🌤 Погода отсюда</button>
        <button class="btn btn-sm" data-action="apiary-show" data-id="${a.id}">Показать ульи</button>
      </div></section>`;
  }).join('') : emptyBox('📍', 'Точков пока нет', '<div>Например: «Домашний», «Кочёвка — акация», «У тестя».</div>')}
  ${D.apiaries.length && loose.length ? `<section class="card"><h3>Без точка</h3><div class="chips" style="margin-top:8px">${loose.map(h => `<a class="tag" href="#hive/${h.id}">🐝 ${esc(h.name)}</a>`).join('')}</div></section>` : ''}`;
};

/* =====================================================================
   ПОДГОТОВКА К ЗИМЕ
   ===================================================================== */
const WINTER_ITEMS = [
  ['treat', '🕷 Обработка от клеща'], ['stores', '🍯 Кормов не меньше 15–20 кг'], ['queen', '👑 Молодая или проверенная матка'],
  ['strength', '🐝 Сила 6+ улочек'], ['nest', '🧱 Гнездо сокращено и собрано'], ['insul', '🧣 Утепление'],
  ['mice', '🐭 Мышезаградитель, сокращён леток'], ['vent', '💨 Вентиляция, чистый поддон'],
];
const winterKey = () => { const d = new Date(); return String(d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1); };
const winterDone = h => (h.winter && h.winter[winterKey()]) || [];
function winterProgress() {
  const hs = D.hives.filter(h => h.status === 'active' || h.status === 'split');
  const total = hs.length * WINTER_ITEMS.length;
  const done = hs.reduce((a, h) => a + winterDone(h).length, 0);
  return { total, done, pct: total ? Math.round(done / total * 100) : 0 };
}
function winterHint(h, k) {
  const ys = winterKey();
  if (k === 'stores') { const s = storesInfo(h.id); return s ? `по весу ≈ ${fmtNum(s.stores)} кг` : 'укажите тару улья и взвесьте'; }
  if (k === 'treat') {
    const c = D.treatments.filter(c => c.kind === 'treat' && c.start >= `${ys}-07-01` && (!c.hiveId || c.hiveId === h.id)).sort((a, b) => b.start.localeCompare(a.start))[0];
    return c ? `${c.product}, ${fmtDate(c.start)}` : 'в журнале обработок нет записи';
  }
  if (k === 'strength') { const i = D.inspections.filter(i => i.hiveId === h.id && num(i.strength) != null).sort(byDateDesc)[0]; return i ? `${i.strength} улочек (${fmtDate(i.date)})` : ''; }
  if (k === 'queen') return h.queenYear ? `матка ${h.queenYear} г.` : '';
  return '';
}
VIEWS.winter = () => {
  const hs = sortedHives().filter(h => h.status === 'active' || h.status === 'split');
  const p = winterProgress();
  return `${backLink()}<h2>❄️ Подготовка к зиме ${winterKey()}/${+winterKey() + 1}</h2>
  <section class="card"><div class="card-head"><h3>Общая готовность</h3><b>${p.pct}%</b></div><div class="bar big"><i style="width:${p.pct}%"></i></div>
    <p class="muted small" style="margin:8px 0 0">Отмечайте, что сделано по каждой семье. Подсказки берутся из взвешиваний, осмотров и журнала обработок.</p></section>
  ${hs.length ? hs.map(h => {
    const done = winterDone(h);
    const pct = Math.round(done.length / WINTER_ITEMS.length * 100);
    return `<section class="card"><div class="card-head"><div class="hc-head">${hexAvatar(h, pct === 100 ? 'good' : pct >= 50 ? 'warn' : 'bad', 'sm')}<a href="#hive/${h.id}"><h3>${esc(h.name)}</h3></a></div><b>${pct}%</b></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="wlist">${WINTER_ITEMS.map(([k, l]) => { const hint = winterHint(h, k); return `<label class="witem ${done.includes(k) ? 'on' : ''}">
        <input type="checkbox" data-action="winter-toggle" data-hive="${h.id}" data-k="${k}" ${done.includes(k) ? 'checked' : ''}><span>${l}${hint ? `<small>${esc(hint)}</small>` : ''}</span></label>`; }).join('')}</div>
    </section>`;
  }).join('') : emptyBox('❄️', 'Нет активных семей')}`;
};

/* =====================================================================
   СПРАВОЧНИК: медоносы и болезни
   ===================================================================== */
const PLANTS = [
  ['Ива', [3, 4], 'Первый весенний взяток: пыльца и нектар для развития'],
  ['Садовые (вишня, яблоня, груша)', [4, 5], 'Поддерживающий взяток, отличная пыльца'],
  ['Рапс озимый', [4, 5], 'Сильный взяток, мёд быстро кристаллизуется — откачивать сразу'],
  ['Одуванчик', [4, 5], 'Много пыльцы и нектара, жёлтый мёд'],
  ['Акация белая', [5, 6], 'Главный ранний взяток, светлый мёд долго не садится'],
  ['Каштан', [5, 6], 'Тёмный горьковатый мёд'],
  ['Эспарцет', [5, 6], 'Отличный медонос, светлый ароматный мёд'],
  ['Кориандр', [6, 7], 'Хороший взяток, мёд с пряным ароматом'],
  ['Липа', [6, 7], 'Короткий, но очень мощный взяток'],
  ['Донник', [6, 8], 'Долгое цветение, стабильный взяток'],
  ['Фацелия', [6, 8], 'Часто сеют специально для пчёл'],
  ['Подсолнечник', [7, 8], 'Массовый взяток в степи, мёд быстро садится'],
  ['Гречиха', [7, 8], 'Тёмный ароматный мёд, взяток по утрам'],
  ['Вереск', [8, 9], 'Поздний взяток, желеобразный мёд'],
  ['Золотарник', [8, 9], 'Осенний поддерживающий взяток'],
];
const DISEASES = [
  ['Варроатоз', '🕷', 'Клещ на пчёлах и в трутневом расплоде, пчёлы с деформированными крыльями, пёстрый расплод, ослабление семьи к осени.', 'Регулярные пробы, обработки после откачки и в безрасплодный период, вырезка трутневого расплода.'],
  ['Нозематоз', '💩', 'Понос: коричневые пятна на рамках и стенках улья весной, ползающие пчёлы с вздутым брюшком, быстрое ослабление.', 'Тёплое сухое гнездо, качественные корма, замена загрязнённых сотов. Диагноз подтверждает ветлаборатория.'],
  ['Американский гнилец', '⚠️', 'Запечатанный расплод с впалыми продырявленными крышечками, тягучая коричневая масса (тянется ниткой на спичке), гнилостный запах.', 'Карантинная болезнь! Сразу сообщить в ветслужбу, не переставлять соты и инвентарь между семьями.'],
  ['Европейский гнилец', '⚠️', 'Поражает открытый расплод: личинки желтеют, теряют форму, кислый запах.', 'Сильные семьи, смена матки, обращение в ветслужбу.'],
  ['Аскосфероз (известковый расплод)', '🍚', 'Белые или серые «мумии» личинок в ячейках, на дне улья и у летка.', 'Убрать сырость, улучшить вентиляцию, заменить поражённые соты, держать семьи сильными.'],
  ['Мешотчатый расплод', '🫧', 'Личинка превращается в мешочек с жидкостью, головной конец темнеет и приподнят.', 'Сменить матку, усилить семью, удалить поражённые соты.'],
  ['Вирус деформации крыла', '🪽', 'Молодые пчёлы с укороченными, смятыми крыльями, не могут летать.', 'Связан с клещом: главное — держать варроа под контролем.'],
  ['Восковая моль', '🦋', 'Ходы и паутина в сотах, особенно в хранилище и у слабых семей.', 'Хранить соты в холоде и проветриваемом месте, держать семьи сильными, лишние соты убирать.'],
];
VIEWS.guide = () => {
  const tab = ui.guide;
  const m = new Date().getMonth() + 1;
  const tabs = `<div class="seg"><button class="seg-btn ${tab === 'plants' ? 'on' : ''}" data-action="guide-tab" data-v="plants">🌼 Медоносы</button><button class="seg-btn ${tab === 'diseases' ? 'on' : ''}" data-action="guide-tab" data-v="diseases">🩺 Болезни</button></div>`;
  if (tab === 'diseases') {
    return `${backLink()}<h2>📚 Справочник</h2>${tabs}
    <p class="warn-box">Это краткая памятка для наблюдений, а не диагноз. При подозрении на болезнь — обращайтесь в ветеринарную службу.</p>
    ${DISEASES.map(([n, i, sign, act]) => `<details class="card disease"><summary><span class="d-ico">${i}</span><b>${n}</b></summary>
      <p><b>Признаки.</b> ${sign}</p><p><b>Что делать.</b> ${act}</p></details>`).join('')}`;
  }
  const now = PLANTS.filter(p => m >= p[1][0] && m <= p[1][1]);
  return `${backLink()}<h2>📚 Справочник</h2>${tabs}
  <section class="card"><h3>🌼 Сейчас цветёт</h3><p class="muted small" style="margin:4px 0 0">${now.length ? now.map(p => p[0]).join(', ') : 'Сейчас медоносы не цветут — время покоя.'}</p></section>
  <section class="card"><div class="plant-head"><span></span><div class="months">${'ЯФМАМИИАСОНД'.split('').map((c, k) => `<i class="${k + 1 === m ? 'cur' : ''}">${c}</i>`).join('')}</div></div>
    ${PLANTS.map(([n, [a, b], note]) => `<div class="plant"><div><b>${n}</b><small>${note}</small></div><div class="months">${[...Array(12)].map((_, k) => `<i class="${k + 1 >= a && k + 1 <= b ? 'on' : ''} ${k + 1 === m ? 'cur' : ''}"></i>`).join('')}</div></div>`).join('')}
    <p class="muted small" style="margin:10px 0 0">Сроки ориентировочные для Украины и средней полосы, сдвигаются с погодой и регионом.</p>
  </section>`;
};

/* =====================================================================
   ПАСПОРТ УЛЬЯ (печать / PDF)
   ===================================================================== */
VIEWS.passport = id => {
  const h = hiveById(id);
  if (!h) return emptyBox('🤷', 'Улей не найден');
  const insps = D.inspections.filter(i => i.hiveId === id).sort(byDateDesc);
  const care = D.treatments.filter(c => c.hiveId === id || !c.hiveId).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 10);
  const harv = D.harvests.filter(r => r.hiveId === id).sort(byDateDesc);
  const ws = D.weights.filter(w => w.hiveId === id).sort(byDateAsc);
  const ap = apiaryById(h.apiaryId);
  const qc = h.queenYear ? QUEEN_COLORS[parseInt(h.queenYear, 10) % 5] : null;
  return `<div class="no-print row" style="justify-content:space-between"><a href="#hive/${h.id}" class="back">← ${esc(h.name)}</a><button class="btn btn-primary" data-action="print">🖨 Печать / сохранить PDF</button></div>
  <article class="passport card">
    <header class="pp-head">${hexAvatar(h, 'good', 'lg')}<div><h1>Паспорт улья «${esc(h.name)}»</h1>
      <div class="muted">${esc(D.settings.apiaryName)}${ap ? ' · 📍 ' + esc(ap.name) : ''} · ${new Date().toLocaleDateString('ru-RU')}</div></div></header>
    <table class="tbl pp-info"><tbody>
      <tr><th>Порода / семья</th><td>${esc(h.breed || '—')}</td><th>Статус</th><td>${STATUS[h.status]?.label || ''}</td></tr>
      <tr><th>Матка</th><td>${h.queenYear ? esc(h.queenYear) + ' г.' : '—'}${qc ? ` (метка: ${qc[1]})` : ''}${h.queenNote ? ', ' + esc(h.queenNote) : ''}</td><th>Рамок</th><td>${esc(h.frameCount || '—')}</td></tr>
      <tr><th>Мёда всего</th><td>${fmtNum(honeyKg(r => r.hiveId === id))} кг</td><th>Последний вес</th><td>${ws.length ? fmtNum(num(ws[ws.length - 1].kg)) + ' кг' : '—'}</td></tr>
    </tbody></table>
    ${h.notes ? `<p>${esc(h.notes)}</p>` : ''}
    ${ws.length > 1 ? `<h3>Вес</h3>${lineChart([{ name: h.name, color: '#c98a1b', points: ws.map(w => ({ d: w.date, v: num(w.kg) })) }])}` : ''}
    <h3>Осмотры (${insps.length})</h3>
    <table class="tbl"><thead><tr><th>Дата</th><th>Отмечено</th><th>Заметки</th></tr></thead><tbody>
      ${insps.slice(0, 15).map(i => `<tr><td>${fmtDate(i.date, true)}</td><td>${i.frames ? frameBar(i.frames) : ''}${esc(i.tags.join(', '))}</td><td>${esc(i.notes)}${i.plan ? '<br>➡️ ' + esc(i.plan) : ''}</td></tr>`).join('') || '<tr><td colspan="3">—</td></tr>'}
    </tbody></table>
    ${care.length ? `<h3>Обработки и подкормки</h3><table class="tbl"><tbody>${care.map(c => `<tr><td>${fmtDate(c.start, true)}</td><td>${c.kind === 'feed' ? '🥣' : '💊'} ${esc(c.product)} ${esc(c.dose || '')}</td><td>${c.hiveId ? '' : 'вся пасека'}</td></tr>`).join('')}</tbody></table>` : ''}
    ${harv.length ? `<h3>Урожай</h3><table class="tbl"><tbody>${harv.map(r => `<tr><td>${fmtDate(r.date, true)}</td><td>${esc(r.sort || '')}</td><td class="num">${fmtNum(num(r.kg))} кг</td></tr>`).join('')}</tbody></table>` : ''}
  </article>`;
};

/* =====================================================================
   ВСТАВКИ В КАРТОЧКУ УЛЬЯ И ЖУРНАЛ
   ===================================================================== */
function hiveExtraButtons(h) {
  return `<div class="quick-row">
    <button class="btn" data-action="care-new" data-hive="${h.id}">💊 Обработка</button>
    <button class="btn" data-action="harvest-new" data-hive="${h.id}">🍯 Урожай</button>
    <button class="btn" data-action="note-new" data-hive="${h.id}">💭 Мысль</button>
    <a class="btn" href="#passport/${h.id}">🪪 Паспорт</a>
  </div>`;
}
function hiveExtraSections(h) {
  let html = '';
  const fr = D.inspections.filter(i => i.hiveId === h.id && i.frames).sort(byDateDesc)[0];
  if (fr) html += `<section class="card"><div class="card-head"><h3>🧱 Гнездо</h3><span class="muted small">по осмотру ${fmtDate(fr.date)}</span></div>
    ${frameBar(fr.frames)}<div class="fm-sum">${frameSummary(fr.frames)}</div></section>`;
  const care = D.treatments.filter(c => c.hiveId === h.id || !c.hiveId).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 4);
  if (care.length) html += `<section class="card"><div class="card-head"><h3>💊 Обработки и подкормки</h3><a class="link small" href="#care">все →</a></div><div class="list">${care.map(careRow).join('')}</div></section>`;
  const harv = D.harvests.filter(r => r.hiveId === h.id).sort(byDateDesc);
  if (harv.length) html += `<section class="card"><h3 style="margin-bottom:8px">🍯 Урожай</h3><div class="list">${harv.map(harvestRow).join('')}</div></section>`;
  const notes = D.notes.filter(n => n.hiveId === h.id).sort(byDateDesc);
  if (notes.length) html += `<section class="card"><h3 style="margin-bottom:8px">💭 Мысли об этой семье</h3><div class="list">${notes.map(noteCard).join('')}</div></section>`;
  return html;
}
function extraFeed(j, inRange, hiveOk, qOk) {
  const out = [];
  if (j.types.notes) D.notes.filter(n => inRange(n) && hiveOk(n) && qOk(n.text, hiveName(n.hiveId)))
    .forEach(n => out.push({ kind: 'note', date: n.date, time: n.time || '', html: noteCard(n) }));
  if (j.types.care) D.treatments.filter(c => inRange({ date: c.start }) && hiveOk(c) && qOk(c.product, c.notes, hiveName(c.hiveId)))
    .forEach(c => out.push({ kind: 'care', date: c.start, time: '', html: careRow(c) }));
  if (j.types.harvest) D.harvests.filter(r => inRange(r) && hiveOk(r) && qOk(r.sort, r.notes, hiveName(r.hiveId)))
    .forEach(r => out.push({ kind: 'harvest', date: r.date, time: '', html: harvestRow(r) }));
  return out;
}

/* =====================================================================
   ФОРМЫ И ДЕЙСТВИЯ
   ===================================================================== */
const hiveFromChips = v => (!v || v === 'all') ? '' : v;
Object.assign(FORMS, {
  note(f, fd) {
    const text = (fd.get('text') || '').trim();
    if (!text) return toast('Напишите хоть пару слов 🙂');
    const id = f.dataset.id;
    const old = id ? D.notes.find(n => n.id === id) : null;
    upsert(D.notes, { id: id || uid(), text, kind: fd.get('kind') || 'thought', mood: fd.get('mood') || '', date: fd.get('date') || today(), time: old?.time || nowTime(), hiveId: fd.get('hiveId') || '', pinned: !!fd.get('pinned') });
    save(); closeSheet(); render(); toast('💭 Заметка сохранена');
  },
  'note-quick'(f, fd) {
    const text = (fd.get('text') || '').trim();
    if (!text) return;
    D.notes.push({ id: uid(), text, kind: 'thought', mood: '', date: today(), time: nowTime(), hiveId: '', pinned: false });
    save(); render(); toast('💭 Мысль записана');
  },
  care(f, fd) {
    const product = (fd.get('product') || '').trim();
    if (!product) return toast('Укажите препарат или корм');
    const id = f.dataset.id;
    const start = fd.get('start') || today();
    let end = fd.get('end') || '';
    if (end && end < start) end = start;
    const rec = { id: id || uid(), kind: fd.get('kind') || 'treat', hiveId: hiveFromChips(fd.get('hiveId')), product, dose: (fd.get('dose') || '').trim(), start, end, notes: (fd.get('notes') || '').trim() };
    upsert(D.treatments, rec);
    if (!id && fd.get('mkTask')) {
      D.tasks.push({ id: uid(), title: `${rec.kind === 'feed' ? 'Проверить подкормку' : 'Завершить обработку'}: ${product}${rec.hiveId ? ' (' + hiveName(rec.hiveId) + ')' : ''}`, due: end || start, hiveId: rec.hiveId, done: false, notes: '💊 Обработки', createdAt: new Date().toISOString() });
    }
    save(); closeSheet(); render(); toast('💊 Записано');
  },
  harvest(f, fd) {
    const kg = num(fd.get('kg'));
    if (!kg || kg <= 0) return toast('Сколько килограммов?');
    const id = f.dataset.id;
    upsert(D.harvests, { id: id || uid(), hiveId: hiveFromChips(fd.get('hiveId')), kg, frames: num(fd.get('frames')), sort: (fd.get('sortCustom') || '').trim() || fd.get('sort') || '', date: fd.get('date') || today(), notes: (fd.get('notes') || '').trim() });
    save(); closeSheet(); render(); toast(`🍯 +${fmtNum(kg)} кг мёда!`);
  },
  apiary(f, fd) {
    const name = (fd.get('name') || '').trim();
    if (!name) return toast('Назовите точок');
    const id = f.dataset.id || uid();
    upsert(D.apiaries, { id, name, place: (fd.get('place') || '').trim(), lat: num(fd.get('lat')), lon: num(fd.get('lon')), notes: (fd.get('notes') || '').trim() });
    const chosen = new Set(fd.getAll('hives'));
    D.hives.forEach(h => { if (chosen.has(h.id)) h.apiaryId = id; else if (h.apiaryId === id) h.apiaryId = ''; });
    save(); closeSheet(); render(); toast('📍 Точок сохранён');
  },
});

Object.assign(ACTIONS, {
  go: el => { closeSheetSilently(); location.hash = el.dataset.href; },
  print: () => window.print(),
  fill: el => { const inp = $('#' + el.dataset.target); if (inp) { inp.value = el.dataset.v; $$('.chip-btn', el.parentElement).forEach(b => b.classList.toggle('on', b === el)); } },
  // схема гнезда
  'frame-paint': el => {
    const form = el.closest('form');
    const brush = form.querySelector('input[name="fbrush"]:checked')?.value || 'B';
    const c = el.dataset.c === brush ? '.' : brush;
    el.dataset.c = c; el.className = 'fslot ' + fcls(c);
    fmSync(form);
  },
  'frames-n': el => {
    const form = el.closest('form');
    let str = $$('.fslot', form).map(b => b.dataset.c).join('');
    const d = parseInt(el.dataset.v, 10);
    str = d > 0 ? (str.length < 30 ? str + '.' : str) : (str.length > 1 ? str.slice(0, -1) : str);
    fmBuild(form, str);
  },
  'frames-clear': el => { const form = el.closest('form'); fmBuild(form, '.'.repeat($$('.fslot', form).length)); },
  'frames-copy': el => {
    const form = el.closest('form');
    const hid = form.querySelector('input[name="hiveId"]:checked')?.value;
    const last = D.inspections.filter(i => i.hiveId === hid && i.frames && i.id !== form.dataset.id).sort(byDateDesc)[0];
    if (!last) return toast('Для этого улья ещё нет схемы гнезда');
    fmBuild(form, last.frames); toast(`↻ Схема с осмотра ${fmtDate(last.date)}`);
  },
  // главная
  'apiary-filter': el => { ui.apiary = el.dataset.v; render(); },
  // мысли
  'note-new': el => openSheet(noteForm(null, hiveFromChips(el.dataset.hive || (route().name === 'hive' ? route().arg : '')))),
  'note-edit': el => { const n = D.notes.find(x => x.id === el.dataset.id); if (n) openSheet(noteForm(n)); },
  'note-del': el => { if (!confirm('Удалить заметку?')) return; D.notes = D.notes.filter(x => x.id !== el.dataset.id); save(); closeSheet(); render(); },
  'note-pin': el => { const n = D.notes.find(x => x.id === el.dataset.id); if (n) { n.pinned = !n.pinned; save(); render(); } },
  'note-share': el => { const n = D.notes.find(x => x.id === el.dataset.id); if (n) shareText(`${noteKind(n.kind)[1]} ${n.text}\n\n— ${D.settings.apiaryName}, ${fmtDate(n.date, true)}`, 'Заметка пасечника'); },
  'notes-kind': el => { ui.notes.kind = el.dataset.v; render(); },
  // обработки
  'care-new': el => openSheet(careForm(null, { kind: el.dataset.kind, hiveId: hiveFromChips(el.dataset.hive || (route().name === 'hive' ? route().arg : '')) })),
  'care-edit': el => { const c = D.treatments.find(x => x.id === el.dataset.id); if (c) openSheet(careForm(c)); },
  'care-del': el => { if (!confirm('Удалить запись?')) return; D.treatments = D.treatments.filter(x => x.id !== el.dataset.id); save(); closeSheet(); render(); },
  'care-kind': el => { ui.care.kind = el.dataset.v; render(); },
  'care-days': el => { const f = el.closest('form'); f.end.value = addDays(f.start.value || today(), parseInt(el.dataset.v, 10)); },
  // урожай
  'harvest-new': el => openSheet(harvestForm(null, hiveFromChips(el.dataset.hive || (route().name === 'hive' ? route().arg : '')))),
  'harvest-edit': el => { const r = D.harvests.find(x => x.id === el.dataset.id); if (r) openSheet(harvestForm(r)); },
  'harvest-del': el => { if (!confirm('Удалить запись урожая?')) return; D.harvests = D.harvests.filter(x => x.id !== el.dataset.id); save(); closeSheet(); render(); },
  'harvest-year': el => { ui.harvest.year = el.dataset.v; render(); },
  // точки
  'apiary-new': () => openSheet(apiaryForm()),
  'apiary-edit': el => { const a = apiaryById(el.dataset.id); if (a) openSheet(apiaryForm(a)); },
  'apiary-del': el => {
    if (!confirm('Удалить точок? Ульи останутся, просто без точка.')) return;
    D.apiaries = D.apiaries.filter(a => a.id !== el.dataset.id);
    D.hives.forEach(h => { if (h.apiaryId === el.dataset.id) h.apiaryId = ''; });
    if (ui.apiary === el.dataset.id) ui.apiary = '';
    save(); closeSheet(); render();
  },
  'apiary-geo': el => {
    const f = el.closest('form');
    if (!navigator.geolocation) return toast('Геолокация недоступна');
    toast('📍 Определяю координаты…');
    navigator.geolocation.getCurrentPosition(p => { f.lat.value = p.coords.latitude.toFixed(5); f.lon.value = p.coords.longitude.toFixed(5); toast('📍 Готово'); },
      () => toast('Нет доступа к геолокации'), { timeout: 10000 });
  },
  'apiary-weather': el => {
    const a = apiaryById(el.dataset.id); if (!a) return;
    D.settings.location = { lat: a.lat, lon: a.lon, name: a.name };
    save(); location.hash = '#hives'; loadForecast(true);
  },
  'apiary-show': el => { ui.apiary = el.dataset.id; location.hash = '#hives'; },
  // зима
  'winter-toggle': el => {
    const h = hiveById(el.dataset.hive); if (!h) return;
    const key = winterKey();
    h.winter = h.winter || {};
    const set = new Set(h.winter[key] || []);
    if (el.checked) set.add(el.dataset.k); else set.delete(el.dataset.k);
    h.winter[key] = [...set];
    save(); setTimeout(render, 120);
  },
  'guide-tab': el => { ui.guide = el.dataset.v; render(); },
});

// Живой поиск по заметкам и смена типа в форме обработки
document.addEventListener('input', e => {
  if (e.target.dataset.live === 'notes.q') { ui.notes.q = e.target.value; $('#notes-list').innerHTML = notesList(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.name === 'kind' && t.form?.dataset.form === 'care') {
    $('#care-products').innerHTML = careProducts(t.value, '');
    t.form.querySelector('h2').textContent = t.value === 'feed' ? '🥣 Подкормка' : '💊 Обработка';
  }
});

/* =====================================================================
   ДЕМО-ДАННЫЕ — дополняем
   ===================================================================== */
const baseMakeDemo = makeDemo;
makeDemo = function () {
  const d = baseMakeDemo();
  const [H1, H2, H3] = d.hives;
  const T = today(), dd = n => addDays(T, -n), x = o => ({ id: uid(), demo: true, ...o });
  const A1 = x({ name: 'Домашний', place: 'в саду за домом', lat: 50.45, lon: 30.52, notes: 'Рядом сады и акация вдоль дороги' });
  const A2 = x({ name: 'Кочёвка — гречиха', place: 'поле у леса, 12 км', lat: 50.52, lon: 30.81, notes: 'Фермер Иван, договорились на 2 банки мёда' });
  H1.apiaryId = A1.id; H2.apiaryId = A1.id; H3.apiaryId = A2.id;
  H1.frameCount = 12; H2.frameCount = 10; H3.frameCount = 6;
  const yy = new Date().getFullYear();
  Object.assign(H1, { hiveKind: 'dadan', boxYear: String(yy - 9), combYear: String(yy - 1) }); Object.assign(H2, { hiveKind: 'lang', combYear: String(yy - 4) }); H3.hiveKind = 'nuc';
  H1.winter = { [winterKey()]: ['treat', 'stores', 'queen', 'nest', 'insul', 'mice'] };
  H2.winter = { [winterKey()]: ['treat', 'nest'] };
  H3.winter = { [winterKey()]: ['treat', 'queen', 'stores', 'strength', 'nest', 'insul', 'mice', 'vent'] };
  // мёд переносим в записи урожая, чтобы не было двойного учёта
  d.inspections.forEach(i => { i.honeyKg = null; });
  const lastOf = hid => d.inspections.filter(i => i.hiveId === hid).sort(byDateDesc);
  const [i1a, i1b] = lastOf(H1.id), [i2a, i2b] = lastOf(H2.id), [i3a] = lastOf(H3.id);
  if (i1a) i1a.frames = 'FSHHBBBBHHHS';
  if (i1b) i1b.frames = 'SHHBBBBBBHHH';
  if (i2a) i2a.frames = 'SHBBBHHS..';
  if (i2b) i2b.frames = 'HHBBBBBHHH';
  if (i3a) i3a.frames = 'HBBBHP';
  const notes = [
    x({ kind: 'lesson', text: 'В этом году поздно поставил магазины на акацию — №2 начал роиться. На следующий год: магазины за неделю до цветения!', date: dd(85), time: '20:15', hiveId: H2.id, mood: '😟', pinned: true }),
    x({ kind: 'idea', text: 'Попробовать вывести своих маток от №1 — самая спокойная и медовая семья. Купить мисочки и прививочный шпатель.', date: dd(30), time: '21:40', hiveId: H1.id, mood: '😊', pinned: false }),
    x({ kind: 'obs', text: 'Пчёлы активно носят пыльцу с золотарника у дороги, хотя уже прохладно.', date: dd(70), time: '13:05', hiveId: '', mood: '🙂', pinned: false }),
    x({ kind: 'thought', text: 'Сезон удался: 40 кг с трёх семей и отвод перезимует. Главное — не затянуть с весенней ревизией.', date: dd(3), time: '19:30', hiveId: '', mood: '😊', pinned: false }),
  ];
  const treatments = [
    x({ kind: 'treat', product: 'Полоски от клеща', dose: '2 полоски на семью', start: dd(40), end: addDays(T, 2), hiveId: '', notes: 'Осенняя обработка всей пасеки' }),
    x({ kind: 'feed', product: 'Сироп 3:2', dose: '7 л', start: dd(25), end: dd(25), hiveId: H2.id, notes: 'Кормов было мало' }),
    x({ kind: 'feed', product: 'Сироп 3:2', dose: '5 л', start: dd(25), end: dd(25), hiveId: H1.id, notes: '' }),
    x({ kind: 'treat', product: 'Щавелевая кислота (возгонка)', dose: 'по инструкции', start: addDays(T, 6), end: addDays(T, 6), hiveId: '', notes: 'Зимняя обработка в безрасплодный период' }),
  ];
  const harvests = [
    x({ hiveId: H1.id, kg: 12, frames: 4, sort: 'Акация', date: dd(190), notes: 'Светлый, жидкий' }),
    x({ hiveId: H2.id, kg: 8, frames: 3, sort: 'Акация', date: dd(190), notes: '' }),
    x({ hiveId: H1.id, kg: 18, frames: 6, sort: 'Подсолнечник', date: dd(60), notes: 'Быстро садится' }),
    x({ hiveId: H2.id, kg: 22, frames: 7, sort: 'Подсолнечник', date: dd(60), notes: '' }),
  ];
  return { ...d, apiaries: [A1, A2], notes, treatments, harvests };
};

/* Старт приложения — в конце advisor.js */
