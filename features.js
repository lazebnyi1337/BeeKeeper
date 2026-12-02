/* =====================================================================
   Дневник пасечника — инструменты и дополнительные функции.
   Подключается после app.js и использует его данные и помощники.
   ===================================================================== */
'use strict';

const MORE_PAGES = ['more', 'settings', 'stats', 'queen', 'syrup', 'honey', 'varroa', 'stock', 'tips', 'notes', 'care', 'harvest', 'apiaries', 'winter', 'guide', 'passport'];
Object.assign(ui, {
  stats: { year: String(new Date().getFullYear()) },
  queen: { hive: '', start: 'capped', date: '' },
  syrup: { ratio: '3:2', mode: 'syrup', amount: '10', price: '' },
  honey: { frames: '10', type: 'dadan', perFrame: '3.5', fill: '100', price: '', jar: '1' },
  varroa: { method: 'wash', mites: '', bees: '300', days: '3', hive: '' },
});

/* =====================================================================
   1. ФОТО ОСМОТРОВ (IndexedDB — не занимает место в localStorage)
   ===================================================================== */
const PhotoDB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('IndexedDB недоступна'));
      const r = indexedDB.open('beeDiaryPhotos', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('photos');
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async run(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction('photos', mode);
      const req = fn(t.objectStore('photos'));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = () => rej(t.error);
    });
  },
  get: id => PhotoDB.run('readonly', st => st.get(id)),
  put: (id, data) => PhotoDB.run('readwrite', st => { st.put(data, id); }),
  del: id => PhotoDB.run('readwrite', st => { st.delete(id); }),
  clear: () => PhotoDB.run('readwrite', st => { st.clear(); }),
  async all() {
    const db = await this.open();
    return new Promise((res, rej) => {
      const out = {};
      const t = db.transaction('photos');
      const c = t.objectStore('photos').openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
    });
  },
};
const photoCache = new Map();

async function hydratePhotos(root) {
  if (!root) return;
  for (const img of root.querySelectorAll('img[data-photo]:not([src])')) {
    const id = img.dataset.photo;
    let src = photoCache.get(id);
    if (!src) {
      try { src = await PhotoDB.get(id); } catch { /* нет фото */ }
      if (src) photoCache.set(id, src);
    }
    if (src) img.src = src; else img.classList.add('missing');
  }
}
function photoThumb(id) {
  return `<div class="thumb"><img data-photo="${id}" alt="Фото" data-action="photo-view">
    <button type="button" class="thumb-x" data-action="photo-del" aria-label="Убрать фото">✕</button>
    <input type="hidden" name="photos" value="${id}"></div>`;
}
function resizeImage(file, max = 1400, quality = 0.78) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('не изображение')); };
    img.src = url;
  });
}
async function addPhotos(files) {
  const box = $('#photo-box');
  if (!box) return;
  for (const f of files) {
    try {
      const data = await resizeImage(f);
      const id = 'ph_' + uid();
      await PhotoDB.put(id, data);
      photoCache.set(id, data);
      box.querySelector('.photo-add').insertAdjacentHTML('beforebegin', photoThumb(id));
    } catch (e) { toast('Не удалось добавить фото: ' + e.message); }
  }
  hydratePhotos(box);
}
// Удаляем из базы фото, которые больше не привязаны ни к одному осмотру
async function gcPhotos() {
  try {
    const used = new Set(D.inspections.flatMap(i => i.photos || []));
    const openForm = $$('#sheet-body input[name="photos"]').map(x => x.value);
    openForm.forEach(id => used.add(id));
    const all = await PhotoDB.all();
    for (const id of Object.keys(all)) if (!used.has(id)) { await PhotoDB.del(id); photoCache.delete(id); }
  } catch { /* IndexedDB недоступна */ }
}
function showLightbox(src) {
  const el = document.createElement('div');
  el.className = 'lightbox';
  el.innerHTML = `<img src="${src}" alt="Фото"><button class="icon-btn" aria-label="Закрыть">✕</button>`;
  el.onclick = () => el.remove();
  document.body.appendChild(el);
}

/* =====================================================================
   2. ГОЛОСОВОЙ ВВОД ЗАМЕТОК (руки в перчатках — диктуем)
   ===================================================================== */
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognizer = null;
function micBtn(target) {
  return SpeechRec ? `<button type="button" class="link small mic" data-action="dictate" data-target="${target}">🎤 Надиктовать</button>` : '';
}
function stopDictation() { if (recognizer) { try { recognizer.stop(); } catch { /* уже остановлен */ } } }

/* =====================================================================
   3. СОСТОЯНИЕ СЕМЬИ И ПРОГНОЗ КОРМОВ
   ===================================================================== */
function hiveHealth(h) {
  if (h.status === 'removed') return null;
  const last = lastInspection(h.id);
  const m = new Date().getMonth();
  const season = m >= 3 && m <= 8; // апрель–сентябрь
  if (!last) return { tone: 'warn', text: 'Ещё нет осмотров' };
  const bad = last.tags.filter(t => TONE[t] === 'bad');
  const warn = last.tags.filter(t => TONE[t] === 'warn');
  const age = daysBetween(last.date, today());
  const st = storesInfo(h.id);
  if (bad.length) return { tone: 'bad', text: 'Внимание: ' + bad.slice(0, 2).join(', ').toLowerCase() };
  if (st && st.stores < 8 && !season) return { tone: 'bad', text: `Мало кормов: ≈ ${fmtNum(st.stores)} кг` };
  if (season && age > 14) return { tone: 'warn', text: `Давно не осматривали (${age} дн.)` };
  if (warn.length) return { tone: 'warn', text: 'Присмотреться: ' + warn.slice(0, 2).join(', ').toLowerCase() };
  return { tone: 'good', text: 'Семья в порядке' };
}
function healthLine(h) {
  const s = hiveHealth(h);
  return s ? `<div class="health tone-${s.tone}"><i></i>${esc(s.text)}</div>` : '';
}
// Наклон линии тренда (кг/сутки) методом наименьших квадратов
function trendSlope(points) {
  const xs = points.map(p => parseD(p.d).getTime() / 864e5), ys = points.map(p => p.v);
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n;
  let num_ = 0, den = 0;
  xs.forEach((x, k) => { num_ += (x - mx) * (ys[k] - my); den += (x - mx) ** 2; });
  return den ? num_ / den : 0;
}
const BEES_KG = 2, MIN_RESERVE = 5;
function storesInfo(hiveId) {
  const h = hiveById(hiveId);
  const tare = num(h?.tareKg);
  if (!h || tare == null) return null;
  const ws = D.weights.filter(w => w.hiveId === hiveId).sort(byDateAsc);
  if (!ws.length) return null;
  const last = ws[ws.length - 1];
  const stores = num(last.kg) - tare - BEES_KG;
  const recent = ws.filter(w => w.date >= addDays(last.date, -30)).map(w => ({ d: w.date, v: num(w.kg) }));
  const rate = recent.length >= 3 ? trendSlope(recent) : null;
  let until = null;
  if (rate != null && rate < -0.01) until = addDays(last.date, Math.max(0, Math.round((stores - MIN_RESERVE) / -rate)));
  return { stores, rate, until, last };
}
function storesInsight(hiveId) {
  const s = storesInfo(hiveId);
  if (!s) return '';
  const left = s.until ? daysBetween(today(), s.until) : null;
  const low = s.stores < 8 || (left != null && left < 60);
  let txt = `🍯 Запас кормов ≈ <b>${fmtNum(s.stores)} кг</b> <span class="muted">(вес − тара − ~${BEES_KG} кг пчёл)</span>`;
  if (s.rate != null) txt += s.rate < -0.01 ? `. Расход ${fmtNum(-s.rate, 2)} кг/сут за последние 30 дней` : '. Вес за 30 дней не падает';
  if (s.until) txt += `. С резервом ${MIN_RESERVE} кг хватит примерно до <b>${fmtDate(s.until, true)}</b>`;
  if (low) txt += '. ⚠️ Стоит подумать о подкормке (канди или сироп по сезону).';
  return `<div class="insight ${low ? 'bad' : 'good'}">${txt}</div>`;
}

/* =====================================================================
   4. ЛЁТНАЯ ПОГОДА НА НЕДЕЛЮ (Open-Meteo, без ключа)
   ===================================================================== */
const FC_KEY = 'beeDiary.forecast';
let fcLoading = false, fcError = '';
const locKey = l => `${l.lat.toFixed(2)},${l.lon.toFixed(2)}`;
const wIcon = c => c <= 1 ? '☀️' : c === 2 ? '🌤' : c === 3 ? '☁️' : c <= 48 ? '🌫' : c <= 67 ? '🌧' : c <= 77 ? '❄️' : c <= 82 ? '🌦' : '⛈';
function getFc() { try { return JSON.parse(localStorage.getItem(FC_KEY) || 'null'); } catch { return null; } }
async function loadForecast(force) {
  const loc = D.settings.location;
  if (!loc || fcLoading) return;
  const fc = getFc();
  if (!force && fc && fc.key === locKey(loc) && Date.now() - fc.at < 3 * 3600e3) return;
  fcLoading = true;
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=auto&forecast_days=7`);
    if (!r.ok) throw new Error(r.status);
    const j = (await r.json()).daily;
    const days = j.time.map((d, k) => ({ d, code: j.weather_code[k], tmax: j.temperature_2m_max[k], tmin: j.temperature_2m_min[k], pop: j.precipitation_probability_max[k] ?? 0, wind: j.wind_speed_10m_max[k] }));
    localStorage.setItem(FC_KEY, JSON.stringify({ key: locKey(loc), at: Date.now(), days }));
    fcError = '';
  } catch { fcError = 'Нет связи — прогноз обновится, когда появится интернет'; }
  fcLoading = false;
  if (route().name === 'hives') render();
}
function rateDay(d) {
  if (d.tmax >= 16 && d.pop < 40 && d.wind < 25) return ['good', '✅', 'можно осматривать'];
  if (d.tmax >= 12 && d.pop < 70 && d.wind < 35) return ['warn', '⚠️', 'только коротко'];
  return ['bad', '⛔', 'не открывать'];
}
function forecastCard() {
  const loc = D.settings.location;
  if (!loc) {
    return `<section class="card"><div class="card-head"><h3>🌤 Лётная погода</h3></div>
      <p class="muted small" style="margin:0 0 10px">Укажите, где пасека — покажу на 7 дней, в какие дни можно открывать ульи.</p>
      <form class="line-form" data-form="loc-search" autocomplete="off">
        <input type="search" name="q" placeholder="Город или село" aria-label="Населённый пункт">
        <button class="btn" type="submit">Найти</button>
        <button class="btn" type="button" data-action="loc-geo" title="По геолокации">📍</button>
      </form></section>`;
  }
  const fc = getFc();
  const days = fc && fc.key === locKey(loc) ? fc.days.filter(d => d.d >= today()) : null;
  if (!days || Date.now() - (fc?.at || 0) > 3 * 3600e3) setTimeout(() => loadForecast(), 0);
  return `<section class="card"><div class="card-head"><h3>🌤 Лётная погода</h3>
      <span class="muted small">${esc(loc.name || '')} · <button class="link" data-action="loc-reset">сменить</button></span></div>
    ${days?.length ? `<div class="forecast">${days.map(d => {
      const [tone, ico, txt] = rateDay(d);
      const wd = parseD(d.d).toLocaleDateString('ru-RU', { weekday: 'short' });
      return `<div class="fday tone-${tone}" title="${txt}"><b>${d.d === today() ? 'Сег.' : wd}</b><span class="fico">${wIcon(d.code)}</span>
        <span>${Math.round(d.tmax)}°<small>/${Math.round(d.tmin)}°</small></span><small>💧${d.pop}%</small><small>💨${Math.round(d.wind)}</small><span>${ico}</span></div>`;
    }).join('')}</div>
    <div class="muted small" style="margin-top:8px">✅ можно открывать улей · ⚠️ коротко, без разборки гнезда · ⛔ лучше не открывать</div>`
    : `<p class="muted small">${fcError || 'Загружаю прогноз…'}</p>`}
  </section>`;
}

/* =====================================================================
   5. СОВЕТЫ ПО МЕСЯЦАМ
   ===================================================================== */
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const TIPS = [
  ['Раз в 2–3 недели слушать клубы: ровный тихий гул — норма', 'Очищать летки от снега и подмора, не тревожить семьи', 'Следить за весом контрольного улья', 'Ремонт и подготовка рамок и инвентаря'],
  ['Расход кормов к концу зимы растёт — проверить вес', 'При нехватке — канди сверху на рамки', 'Заказать пакеты, маток и вощину на сезон', 'Подготовить чистые поддоны и утеплители'],
  ['Очистительный облёт в первый тёплый день (+12…+14°)', 'Быстрая весенняя ревизия: матка, корма, расплод', 'Поменять поддоны, убрать подмор', 'Сократить и утеплить гнёзда слабых семей'],
  ['Полная весенняя ревизия при +15° и выше', 'Пересадка в чистые продезинфицированные ульи', 'Расширять гнёзда по мере роста семей', 'Мониторинг клеща (проба или естественный подмор)'],
  ['Противороевые меры: расширение, отстройка вощины', 'Осмотр на маточники каждые 7–9 дней', 'Формирование отводков', 'Поставить магазины перед главным взятком'],
  ['Главный взяток — вовремя добавлять магазины', 'Контроль роения, вывод маток', 'Откачивать только зрелый (запечатанный) мёд', 'Поилки для пчёл в жару'],
  ['Откачка мёда', 'Проба на клеща после откачки', 'Оценить силу семей перед подготовкой к зиме', 'Сократить летки — защита от воровства'],
  ['Противоклещевая обработка после откачки', 'Осенняя подкормка сиропом 3:2', 'Объединить слабые семьи', 'Сократить гнёзда, ловушки от ос'],
  ['Завершить подкормку до середины месяца', 'Сформировать зимние гнёзда', 'Поставить мышезаградители', 'Взвесить ульи: запас кормов на зиму'],
  ['Обработка от клеща в безрасплодный период (по необходимости)', 'Утепление ульев', 'Сортировка и хранение сотов, защита от моли', 'Контрольный улей — на весы'],
  ['Пасека в покое — не тревожить семьи', 'Перетопка вытопки и воска', 'Подвести итоги сезона в статистике', 'Проверить склад: рамки, банки, препараты'],
  ['Зимняя обработка от клеща при плюсовой температуре — строго по инструкции препарата', 'Прослушивание клубов, очистка летков', 'План на сезон и учёт затрат', 'Заготовка рамок и вощины'],
];
function tipsCard() {
  const m = new Date().getMonth();
  const key = `${new Date().getFullYear()}-${m}`;
  if (D.settings.tipsHidden === key) return '';
  return `<section class="card tips"><div class="card-head"><h3>📅 ${MONTHS[m]} на пасеке</h3>
      <span><a class="link small" href="#tips">все месяцы</a> · <button class="link small" data-action="tips-hide">скрыть</button></span></div>
    ${tipList(m)}</section>`;
}
function tipList(m) {
  return `<ul class="tip-list">${TIPS[m].map(t => `<li><span>${esc(t)}</span><button class="link small" data-action="tip-task" data-v="${esc(t)}" title="Добавить в задачи">＋ задача</button></li>`).join('')}</ul>`;
}
function homeExtras() { return forecastCard() + tipsCard(); }
VIEWS.tips = () => {
  const cur = new Date().getMonth();
  return `<a href="#more" class="back">← Инструменты</a><h2>📅 Календарь пасечника</h2>
    <p class="muted small" style="margin:0">Ориентир для средней полосы и Украины. Сроки сдвигаются в зависимости от погоды и региона.</p>
    ${[...Array(12)].map((_, k) => (cur + k) % 12).map(m => `<section class="card ${m === cur ? 'tips' : ''}"><h3>${MONTHS[m]}${m === cur ? ' · сейчас' : ''}</h3>${tipList(m)}</section>`).join('')}`;
};

/* =====================================================================
   6. ИНСТРУМЕНТЫ (меню)
   ===================================================================== */
VIEWS.more = () => {
  const lowStock = D.stock.filter(x => num(x.min) != null && num(x.qty) <= num(x.min)).length;
  const tiles = [
    ['#stats', '📊', 'Статистика сезона', 'рейтинг семей, мёд, себестоимость'],
    ['#queen', '👑', 'Календарь матки', 'от яйца до засева, с задачами'],
    ['#varroa', '🕷', 'Проба на клеща', 'спиртовая/сахарная проба, подмор'],
    ['#syrup', '🧪', 'Калькулятор сиропа', 'сахар и вода для 1:1, 3:2, 2:1'],
    ['#honey', '🍯', 'Мёд: рамки и фасовка', 'сколько мёда, банок и денег'],
    ['#stock', '📦', 'Склад', lowStock ? `⚠️ заканчивается: ${lowStock}` : 'рамки, вощина, банки, сахар'],
    ['#tips', '📅', 'Календарь работ', 'что делать по месяцам'],
    ['#settings', '⚙️', 'Данные и настройки', 'экспорт, импорт, демо, тема'],
  ];
  return `<h2>🧰 Инструменты</h2><div class="tiles">${tiles.map(([href, ico, t, d]) =>
    `<a class="tile" href="${href}"><span class="tile-ico">${ico}</span><b>${t}</b><small>${d}</small></a>`).join('')}</div>`;
};
const backLink = () => '<a href="#more" class="back">← Инструменты</a>';

/* ---------- Статистика сезона ---------- */
VIEWS.stats = () => {
  const years = [...new Set([String(new Date().getFullYear()), ...D.inspections.map(i => i.date.slice(0, 4)), ...D.transactions.map(t => t.date.slice(0, 4))])].sort().reverse();
  const y = ui.stats.year;
  const inY = r => r.date.startsWith(y);
  const insp = D.inspections.filter(inY);
  const cur = D.settings.currency;
  const tx = D.transactions.filter(t => inY(t) && (t.currency || cur) === cur);
  const inc = tx.filter(t => t.type === 'income').reduce((a, t) => a + num(t.amount), 0);
  const exp = tx.filter(t => t.type === 'expense').reduce((a, t) => a + num(t.amount), 0);
  const honey = honeyKg(r => r.date.startsWith(y));
  const families = D.hives.filter(h => h.status !== 'removed').length || 1;

  const rows = sortedHives().map(h => {
    const L = insp.filter(i => i.hiveId === h.id);
    const tempers = L.flatMap(i => i.tags.filter(t => ['Спокойная', 'Нервная', 'Агрессивная'].includes(t)));
    const topTemper = tempers.sort((a, b) => tempers.filter(x => x === b).length - tempers.filter(x => x === a).length)[0];
    return {
      h, n: L.length, honey: honeyKg(r => r.hiveId === h.id && r.date.startsWith(y)),
      strength: Math.max(0, ...L.map(i => num(i.strength) || 0)),
      alerts: L.reduce((a, i) => a + i.tags.filter(t => TONE[t] === 'bad').length, 0),
      temper: topTemper || '—',
      inc: tx.filter(t => t.hiveId === h.id && t.type === 'income').reduce((a, t) => a + num(t.amount), 0),
    };
  }).filter(r => r.n || r.h.status !== 'removed').sort((a, b) => b.honey - a.honey || b.strength - a.strength);
  const medal = k => ['🥇', '🥈', '🥉'][k] || '';

  const freq = {};
  insp.forEach(i => i.tags.forEach(t => freq[t] = (freq[t] || 0) + 1));
  const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const maxF = top[0]?.[1] || 1;

  return `${backLink()}<div class="page-head"><h2>📊 Статистика сезона</h2></div>
  <div class="seg">${years.map(v => `<button class="seg-btn ${v === y ? 'on' : ''}" data-action="stats-year" data-v="${v}">${v}</button>`).join('')}</div>
  <section class="stats">
    <div class="stat good"><div class="v">${fmtNum(honey)} кг</div><div class="l">Мёда отобрано</div><div class="s">≈ ${fmtNum(honey / families)} кг на семью</div></div>
    <div class="stat"><div class="v">${insp.length}</div><div class="l">Осмотров</div><div class="s">${D.weights.filter(inY).length} взвешиваний</div></div>
    <div class="stat ${inc - exp >= 0 ? 'good' : 'bad'}"><div class="v">${inc - exp >= 0 ? '+' : '−'}${money(Math.abs(inc - exp))}</div><div class="l">Чистый итог</div><div class="s">доход ${money(inc)}</div></div>
    <div class="stat"><div class="v">${honey ? money(exp / honey) : '—'}</div><div class="l">Затраты на 1 кг мёда</div><div class="s">расходы ${money(exp)}</div></div>
  </section>
  <section class="card"><h3 style="margin-bottom:6px">Рейтинг семей</h3>
    ${rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Семья</th><th class="num">Мёд, кг</th><th class="num">Улочек</th><th class="num">Тревог</th><th class="hide-sm">Характер</th></tr></thead><tbody>
    ${rows.map((r, k) => `<tr data-action="go" data-href="#hive/${r.h.id}"><td>${r.honey ? medal(k) : ''} <b>${esc(r.h.name)}</b><div class="muted small">${r.n} осмотров${r.inc ? ' · доход ' + money(r.inc) : ''}</div></td>
      <td class="num"><b>${fmtNum(r.honey)}</b></td><td class="num">${r.strength || '—'}</td>
      <td class="num ${r.alerts ? 'down' : ''}">${r.alerts}</td><td class="hide-sm">${esc(r.temper)}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="muted">Нет данных за этот год.</p>'}
    <p class="muted small" style="margin:8px 0 0">«Тревоги» — сколько раз в осмотрах отмечались проблемы: роение, клещ, бесматочность, мало кормов и т.п. Хорошие семьи — кандидаты для вывода маток.</p>
  </section>
  ${top.length ? `<section class="card"><h3 style="margin-bottom:10px">Что чаще всего отмечали</h3><div class="bars">
    ${top.map(([t, n]) => `<div class="bar-row"><span>${tagChip(t)}</span><div class="bar ${TONE[t] === 'bad' ? 'exp' : ''}"><i style="width:${n / maxF * 100}%"></i></div><b>${n}</b></div>`).join('')}
  </div></section>` : ''}
  <button class="btn btn-block" data-action="share-season">📤 Поделиться итогами сезона</button>`;
};

/* ---------- Календарь матки ---------- */
const QUEEN_STARTS = [
  ['egg', 'Засев в мисочках (яйцо)', 0],
  ['graft', 'Прививка / маточники на свежих личинках', 3],
  ['capped', 'Маточники запечатаны', 8],
  ['emerged', 'Матка вышла', 16],
];
const QUEEN_STEPS = [
  { d: 0, t: 'Яйцо в мисочке' },
  { d: 3, t: 'Вылупилась личинка — лучший момент для прививки (возраст до 1 суток)' },
  { d: 8, t: 'Маточник запечатан. Если это роевые маточники — рой может выйти в эти дни', task: 'Маточники запечатаны — принять противороевые меры / сделать отвод' },
  { d: 14, t: 'Зрелые маточники: последний момент раздать по отводкам и нуклеусам', task: 'Раздать зрелые маточники по отводкам' },
  { d: 16, t: 'Выход матки. Лишние маточники — удалить (если не нужен рой)', task: 'Проверить выход матки, удалить лишние маточники' },
  { d: 21, t: 'Облёт и спаривание (≈ 5–10 дней после выхода) — улей без нужды не открывать' },
  { d: 28, t: 'Начало яйцекладки (≈ 10–14 дней после выхода)' },
  { d: 31, t: 'Проверить засев молодой матки', task: 'Проверить засев молодой матки' },
  { d: 37, t: 'Если засева нет — семья бесматочная: дать рамку с яйцами или плодную матку', task: 'Контроль: есть ли засев? Если нет — дать рамку с яйцами' },
];
function queenTimeline() {
  const q = ui.queen;
  const off = QUEEN_STARTS.find(s => s[0] === q.start)[2];
  const base = addDays(q.date || today(), -off);
  return QUEEN_STEPS.map(s => ({ ...s, date: addDays(base, s.d) }));
}
VIEWS.queen = () => {
  const q = ui.queen;
  if (!q.date) q.date = today();
  const tl = queenTimeline();
  const t = today();
  const y = new Date().getFullYear();
  return `${backLink()}<h2>👑 Календарь матки</h2>
  <section class="card form">
    <div class="field"><span class="label">Что произошло</span><div class="chips">
      ${QUEEN_STARTS.map(([k, l]) => `<label class="chip"><input type="radio" name="qstart" value="${k}" data-calc="queen" ${q.start === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}
    </div></div>
    <div class="row2">
      <label class="field"><span class="label">Когда</span><input type="date" name="qdate" data-calc="queen" value="${q.date}"></label>
      <label class="field"><span class="label">Семья</span><select name="qhive" data-calc="queen">${hiveOptions(q.hive, { allLabel: '— не выбрана —' })}</select></label>
    </div>
  </section>
  <section class="card"><ol class="timeline">${tl.map(s => `<li class="${s.date < t ? 'past' : s.date === t ? 'now' : ''}">
      <span class="tl-date">${fmtDate(s.date)}<small>день ${s.d}</small></span><span>${esc(s.t)}</span></li>`).join('')}</ol>
    <button class="btn btn-primary btn-block" data-action="queen-tasks">📌 Создать задачи (${tl.filter(s => s.task && s.date >= t).length})</button>
  </section>
  <section class="card"><h3 style="margin-bottom:8px">Цвет метки по году</h3><div class="chips">
    ${[0, 1, 2, 3, 4].map(k => { const yr = y - 2 + k; const c = QUEEN_COLORS[yr % 5]; return `<span class="tag"><span class="queen-dot" style="display:inline-block;vertical-align:-2px;background:${c[0]}"></span> ${yr} — ${c[1]}</span>`; }).join('')}
  </div><p class="muted small" style="margin:8px 0 0">Окончания года: 1/6 — белый, 2/7 — жёлтый, 3/8 — красный, 4/9 — зелёный, 5/0 — синий.</p></section>`;
};

/* ---------- Проба на клеща ---------- */
function varroaResult() {
  const v = ui.varroa;
  const mites = num(v.mites);
  if (mites == null) return '<p class="muted">Введите количество клещей — оценка появится сразу.</p>';
  let val, unit, level;
  if (v.method === 'drop') {
    const days = Math.max(1, num(v.days) || 1);
    val = mites / days; unit = 'клещей в сутки';
    level = val < 5 ? 0 : val <= 10 ? 1 : 2;
  } else {
    const bees = Math.max(1, num(v.bees) || 300);
    val = mites / bees * 100; unit = '% заклещённости';
    level = val < 1 ? 0 : val <= 3 ? 1 : 2;
  }
  const L = [
    ['good', '✅ Низкий уровень', 'Обработка пока не нужна. Повторите пробу через 3–4 недели.'],
    ['warn', '⚠️ Умеренный уровень', 'Планируйте обработку после откачки мёда, повторите пробу через 1–2 недели.'],
    ['bad', '⛔ Высокий уровень', 'Семье нужна обработка. Соблюдайте инструкцию препарата и сроки до откачки мёда.'],
  ][level];
  return `<div class="insight ${L[0]}"><div class="big-num">${fmtNum(val, 1)} <small>${unit}</small></div><b>${L[1]}</b><br>${L[2]}</div>
    <p class="muted small">Пороги ориентировочные: проба — до 1 % низкий, 1–3 % умеренный, выше 3 % высокий; подмор — до 5 / 5–10 / больше 10 клещей в сутки. Весной пороги ниже, осенью выше.</p>`;
}
VIEWS.varroa = () => {
  const v = ui.varroa;
  return `${backLink()}<h2>🕷 Проба на клеща</h2>
  <section class="card form">
    <div class="chips">
      <label class="chip big"><input type="radio" name="vmethod" value="wash" data-calc="varroa" ${v.method === 'wash' ? 'checked' : ''}><span>🧂 Сахарная / спиртовая проба</span></label>
      <label class="chip big"><input type="radio" name="vmethod" value="drop" data-calc="varroa" ${v.method === 'drop' ? 'checked' : ''}><span>📋 Подмор на вкладыше</span></label>
    </div>
    <div class="row2">
      <label class="field"><span class="label">Клещей насчитано</span><input type="text" inputmode="numeric" name="vmites" data-calc="varroa" value="${esc(v.mites)}" class="amount-input" placeholder="0"></label>
      ${v.method === 'drop'
        ? `<label class="field"><span class="label">За сколько суток</span><input type="text" inputmode="numeric" name="vdays" data-calc="varroa" value="${esc(v.days)}"></label>`
        : `<label class="field"><span class="label">Пчёл в пробе</span><input type="text" inputmode="numeric" name="vbees" data-calc="varroa" value="${esc(v.bees)}"><small class="muted">≈ 300 пчёл = полстакана (½ чашки)</small></label>`}
    </div>
    <label class="field"><span class="label">Семья (для записи в журнал)</span><select name="vhive" data-calc="varroa">${hiveOptions(v.hive, { allLabel: '— не выбрана —' })}</select></label>
    <div id="calc-out">${varroaResult()}</div>
    <button class="btn btn-primary btn-block" data-action="varroa-save">📝 Записать результат в журнал</button>
  </section>`;
};

/* ---------- Калькулятор сиропа ---------- */
const SYRUP = { '1:1': [1, 1, 'весенняя стимулирующая подкормка'], '3:2': [3, 2, 'осенняя подкормка на зиму'], '2:1': [2, 1, 'густой, для быстрого пополнения запасов'] };
const SUGAR_VOL = 0.63; // литров объёма даёт 1 кг растворённого сахара
function syrupCalc() {
  const s = ui.syrup;
  const [a, b] = SYRUP[s.ratio];
  const amount = num(s.amount);
  if (!amount || amount <= 0) return null;
  const waterPerSugar = b / a;
  let sugar, water, volume;
  if (s.mode === 'syrup') { volume = amount; sugar = volume / (waterPerSugar + SUGAR_VOL); water = sugar * waterPerSugar; }
  else { sugar = amount; water = sugar * waterPerSugar; volume = water + sugar * SUGAR_VOL; }
  const price = num(s.price);
  return { sugar, water, volume, cost: price ? sugar * price : null };
}
function syrupResult() {
  const r = syrupCalc();
  if (!r) return '<p class="muted">Введите количество.</p>';
  return `<div class="calc-res">
    <div class="stat"><div class="l">Сахар</div><div class="v">${fmtNum(r.sugar, 1)} кг</div></div>
    <div class="stat"><div class="l">Вода</div><div class="v">${fmtNum(r.water, 1)} л</div></div>
    <div class="stat good"><div class="l">Получится сиропа</div><div class="v">≈ ${fmtNum(r.volume, 1)} л</div></div>
    ${r.cost ? `<div class="stat"><div class="l">Стоимость сахара</div><div class="v">${money(r.cost)}</div></div>` : ''}
  </div>`;
}
VIEWS.syrup = () => {
  const s = ui.syrup;
  return `${backLink()}<h2>🧪 Калькулятор сиропа</h2>
  <section class="card form">
    <div class="field"><span class="label">Пропорция (сахар : вода по весу)</span><div class="chips">
      ${Object.entries(SYRUP).map(([k, v]) => `<label class="chip big"><input type="radio" name="sratio" value="${k}" data-calc="syrup" ${s.ratio === k ? 'checked' : ''}><span>${k} <small>${v[2]}</small></span></label>`).join('')}
    </div></div>
    <div class="chips">
      <label class="chip"><input type="radio" name="smode" value="syrup" data-calc="syrup" ${s.mode === 'syrup' ? 'checked' : ''}><span>Нужно сиропа, л</span></label>
      <label class="chip"><input type="radio" name="smode" value="sugar" data-calc="syrup" ${s.mode === 'sugar' ? 'checked' : ''}><span>Есть сахара, кг</span></label>
    </div>
    <div class="row2">
      <label class="field"><span class="label">${s.mode === 'syrup' ? 'Литров сиропа' : 'Килограммов сахара'}</span><input type="text" inputmode="decimal" name="samount" data-calc="syrup" value="${esc(s.amount)}" class="amount-input"></label>
      <label class="field"><span class="label">Цена сахара за кг (необязательно)</span><input type="text" inputmode="decimal" name="sprice" data-calc="syrup" value="${esc(s.price)}"></label>
    </div>
    <div id="calc-out">${syrupResult()}</div>
    <button class="btn btn-block" data-action="syrup-expense">💰 Записать расход на сахар</button>
    <p class="muted small" style="margin:0">Сахар растворять в горячей (не кипящей) воде, давать тёплым (+30…+35°). Осеннюю подкормку закончить до середины сентября, чтобы пчёлы успели переработать и запечатать сироп. Цифры приблизительные: 1 кг сахара в растворе даёт ≈ 0,63 л объёма.</p>
  </section>`;
};

/* ---------- Мёд: рамки и фасовка ---------- */
const FRAME_TYPES = { dadan: ['Дадан 435×300', 3.5], ruta: ['Рута / Лангстрот 435×230', 2.6], half: ['Магазинная 435×145', 1.6], custom: ['Своё значение', null] };
const JARS = [['0.25', 'банка 250 мл', 0.35], ['0.5', 'банка 0,5 л', 0.7], ['0.72', 'банка 720 мл', 1], ['1', 'банка 1 л', 1.4], ['3', 'банка 3 л', 4.2]];
function honeyResult() {
  const h = ui.honey;
  const frames = num(h.frames) || 0;
  const per = h.type === 'custom' ? num(h.perFrame) || 0 : FRAME_TYPES[h.type][1];
  const fill = Math.min(100, Math.max(0, num(h.fill) ?? 100)) / 100;
  const kg = frames * per * fill;
  const price = num(h.price);
  if (!kg) return '<p class="muted">Введите количество рамок.</p>';
  return `<div class="calc-res">
    <div class="stat good"><div class="l">Мёда примерно</div><div class="v">≈ ${fmtNum(kg, 1)} кг</div></div>
    <div class="stat"><div class="l">Воск с распечатки</div><div class="v">${fmtNum(kg * 0.01, 1)}–${fmtNum(kg * 0.02, 1)} кг</div></div>
    ${price ? `<div class="stat good"><div class="l">Выручка при ${money(price)}/кг</div><div class="v">${money(kg * price)}</div></div>` : ''}
  </div>
  <h3 style="margin:14px 0 8px">Фасовка</h3>
  <table class="tbl"><tbody>${JARS.map(([, l, w]) => `<tr><td>${l} <span class="muted small">(≈ ${fmtNum(w, 2)} кг)</span></td><td class="num"><b>${Math.floor(kg / w)} шт</b></td>${price ? `<td class="num muted">${money(w * price)}/шт</td>` : ''}</tr>`).join('')}</tbody></table>`;
}
VIEWS.honey = () => {
  const h = ui.honey;
  return `${backLink()}<h2>🍯 Мёд: рамки и фасовка</h2>
  <section class="card form">
    <div class="field"><span class="label">Тип рамки</span><div class="chips">
      ${Object.entries(FRAME_TYPES).map(([k, v]) => `<label class="chip"><input type="radio" name="htype" value="${k}" data-calc="honey" ${h.type === k ? 'checked' : ''}><span>${v[0]}${v[1] ? ` <small>~${String(v[1]).replace('.', ',')} кг</small>` : ''}</span></label>`).join('')}
    </div></div>
    <div class="row3">
      <label class="field"><span class="label">Рамок с мёдом</span><input type="text" inputmode="decimal" name="hframes" data-calc="honey" value="${esc(h.frames)}" class="amount-input"></label>
      ${h.type === 'custom' ? `<label class="field"><span class="label">Кг в рамке</span><input type="text" inputmode="decimal" name="hper" data-calc="honey" value="${esc(h.perFrame)}"></label>` : ''}
      <label class="field"><span class="label">Заполнение, %</span><input type="text" inputmode="numeric" name="hfill" data-calc="honey" value="${esc(h.fill)}"></label>
      <label class="field"><span class="label">Цена за кг</span><input type="text" inputmode="decimal" name="hprice" data-calc="honey" value="${esc(h.price)}" placeholder="${D.settings.currency}"></label>
    </div>
    <div id="calc-out">${honeyResult()}</div>
    <p class="muted small" style="margin:0">Плотность мёда ≈ 1,4 кг/л. Вес мёда в рамке зависит от отстройки и запечатки, поэтому расчёт ориентировочный. Отбирайте зрелый мёд: запечатано не меньше ⅔ рамки.</p>
  </section>`;
};

/* ---------- Склад ---------- */
const STOCK_TEMPLATES = [['Рамки', 'шт'], ['Вощина', 'кг'], ['Банки 0,5 л', 'шт'], ['Банки 1 л', 'шт'], ['Крышки', 'шт'], ['Сахар', 'кг'], ['Канди', 'кг'], ['Полоски от клеща', 'уп'], ['Корпуса', 'шт'], ['Магазины', 'шт']];
VIEWS.stock = () => {
  const items = [...D.stock].sort((a, b) => {
    const la = num(a.min) != null && num(a.qty) <= num(a.min), lb = num(b.min) != null && num(b.qty) <= num(b.min);
    return (lb - la) || String(a.name).localeCompare(String(b.name), 'ru');
  });
  return `${backLink()}<h2>📦 Склад</h2>
  <section class="card">
    <form class="quick-task" data-form="stock-quick" autocomplete="off">
      <div class="line"><input type="text" name="name" id="stock-name" placeholder="Что добавить: рамки, вощина, банки…" required></div>
      <div class="row3">
        <input type="text" inputmode="decimal" name="qty" placeholder="Кол-во" aria-label="Количество">
        <select name="unit" id="stock-unit" aria-label="Единица">${['шт', 'кг', 'л', 'уп', 'м'].map(u => `<option>${u}</option>`).join('')}</select>
        <input type="text" inputmode="decimal" name="min" placeholder="Мин. остаток" aria-label="Минимальный остаток">
      </div>
      <button class="btn btn-primary" type="submit">＋ Добавить на склад</button>
      <div class="chips">${STOCK_TEMPLATES.map(([n, u]) => `<button type="button" class="chip-btn" data-action="stock-tpl" data-v="${esc(n)}" data-u="${u}">${esc(n)}</button>`).join('')}</div>
    </form>
  </section>
  ${items.length ? `<section class="card">${items.map(stockRow).join('')}</section>` : emptyBox('📦', 'Склад пуст', '<div>Добавьте рамки, вощину, банки, сахар — и задайте минимальный остаток, чтобы видеть, что пора докупить.</div>')}`;
};
function stockRow(x) {
  const low = num(x.min) != null && num(x.qty) <= num(x.min);
  const step = ['кг', 'л'].includes(x.unit) ? 0.5 : 1;
  return `<div class="stock-row ${low ? 'low' : ''}">
    <div class="task-body" data-action="stock-edit" data-id="${x.id}"><b>${esc(x.name)}</b>
      <div class="muted small">${low ? '⚠️ пора докупить · ' : ''}${num(x.min) != null ? `мин. ${fmtNum(num(x.min))} ${esc(x.unit)}` : 'без минимума'}</div></div>
    <button class="icon-btn" data-action="stock-step" data-id="${x.id}" data-v="${-step}" aria-label="Меньше">−</button>
    <span class="stock-qty">${fmtNum(num(x.qty), 1)} <small>${esc(x.unit)}</small></span>
    <button class="icon-btn" data-action="stock-step" data-id="${x.id}" data-v="${step}" aria-label="Больше">＋</button>
  </div>`;
}
function stockForm(x) {
  return `<form class="form" data-form="stock" data-id="${x.id}" autocomplete="off"><h2>📦 ${esc(x.name)}</h2>
    <label class="field"><span class="label">Название</span><input type="text" name="name" value="${esc(x.name)}" required></label>
    <div class="row3">
      <label class="field"><span class="label">Остаток</span><input type="text" inputmode="decimal" name="qty" value="${esc(x.qty ?? '')}"></label>
      <label class="field"><span class="label">Ед.</span><input type="text" name="unit" value="${esc(x.unit || 'шт')}"></label>
      <label class="field"><span class="label">Минимум</span><input type="text" inputmode="decimal" name="min" value="${esc(x.min ?? '')}"></label>
    </div>
    <label class="field"><span class="label">Заметка</span><input type="text" name="notes" value="${esc(x.notes || '')}" placeholder="где лежит, где покупать"></label>
    <div class="form-actions"><button type="button" class="btn btn-danger" data-action="stock-del" data-id="${x.id}">🗑</button>
      <button type="button" class="btn" data-action="stock-buy" data-id="${x.id}">🛒 В задачи</button>
      <button class="btn btn-primary btn-lg" type="submit">Сохранить</button></div>
  </form>`;
}

/* =====================================================================
   ОБРАБОТЧИКИ ФОРМ И ДЕЙСТВИЙ
   ===================================================================== */
Object.assign(FORMS, {
  async 'loc-search'(f, fd) {
    const q = (fd.get('q') || '').trim();
    if (!q) return;
    toast('🔎 Ищу…');
    try {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=ru&format=json`);
      const p = (await r.json()).results?.[0];
      if (!p) return toast('Не нашёл такое место, попробуйте иначе');
      D.settings.location = { lat: p.latitude, lon: p.longitude, name: [p.name, p.admin1].filter(Boolean).join(', ') };
      save(); render(); loadForecast(true);
    } catch { toast('Нет связи с интернетом'); }
  },
  'stock-quick'(f, fd) {
    const name = (fd.get('name') || '').trim();
    if (!name) return;
    D.stock.push({ id: uid(), name, qty: num(fd.get('qty')) ?? 0, unit: fd.get('unit') || 'шт', min: num(fd.get('min')), notes: '' });
    save(); render(); toast(`📦 ${name} добавлено`);
  },
  stock(f, fd) {
    upsert(D.stock, { id: f.dataset.id, name: (fd.get('name') || '').trim() || 'Позиция', qty: num(fd.get('qty')) ?? 0, unit: (fd.get('unit') || 'шт').trim(), min: num(fd.get('min')), notes: (fd.get('notes') || '').trim() });
    save(); closeSheet(); render();
  },
});

const OK_TAGS = ['Засев есть', 'Открытый расплод', 'Печатный расплод', 'Корма: норма', 'Без проблем', 'Спокойная'];
function setTags(form, wanted) {
  $$('input[name="tags"], input[name^="g_"]', form).forEach(x => { x.checked = wanted.has(x.value); });
}
function inspText(i) {
  const lines = [`🐝 ${hiveName(i.hiveId)} — ${fmtDateLong(i.date)}${i.time ? ', ' + i.time : ''}`];
  const w = [i.weather, i.temp !== '' && i.temp != null ? i.temp + '°C' : ''].filter(Boolean).join(', ');
  if (w) lines.push(w);
  if (i.tags?.length) lines.push('Отмечено: ' + i.tags.join(', '));
  const n = [];
  if (num(i.strength) != null) n.push(`${i.strength} улочек`);
  if (num(i.broodFrames) != null) n.push(`${i.broodFrames} рамок расплода`);
  if (num(i.honeyKg)) n.push(`отобрано ${i.honeyKg} кг мёда`);
  if (n.length) lines.push(n.join(', '));
  if (i.notes) lines.push('', i.notes);
  if (i.plan) lines.push('', '➡️ ' + i.plan);
  return lines.join('\n');
}
async function shareText(text, title) {
  try {
    if (navigator.share) { await navigator.share({ title, text }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('📋 Скопировано — вставьте в мессенджер'); }
  catch { prompt('Скопируйте текст:', text); }
}

Object.assign(ACTIONS, {
  go: el => { location.hash = el.dataset.href; },
  // Фото
  'photo-add': () => $('#photo-input')?.click(),
  'photo-del': el => el.closest('.thumb')?.remove(),
  'photo-view': el => { if (el.src) showLightbox(el.src); },
  // Голос
  dictate: el => {
    if (recognizer) return stopDictation();
    const ta = el.closest('form')?.querySelector(`[name="${el.dataset.target}"]`);
    if (!ta || !SpeechRec) return;
    recognizer = new SpeechRec();
    recognizer.lang = D.settings.dictLang || 'ru-RU';
    recognizer.continuous = true;
    recognizer.interimResults = false;
    recognizer.onresult = ev => {
      for (let k = ev.resultIndex; k < ev.results.length; k++) {
        if (!ev.results[k].isFinal) continue;
        let t = ev.results[k][0].transcript.trim();
        if (!t) continue;
        t = t.charAt(0).toUpperCase() + t.slice(1);
        ta.value = (ta.value.trim() ? ta.value.trim() + ' ' : '') + t + (/[.!?]$/.test(t) ? '' : '.');
      }
    };
    recognizer.onerror = e => toast(e.error === 'not-allowed' ? 'Нет доступа к микрофону' : 'Микрофон: ' + e.error);
    recognizer.onend = () => { recognizer = null; el.textContent = '🎤 Надиктовать'; el.classList.remove('rec'); };
    recognizer.start();
    el.textContent = '⏹ Стоп'; el.classList.add('rec');
    toast('🎤 Говорите — текст появится в заметках');
  },
  // Быстрые шаблоны осмотра
  'preset-ok': el => { setTags(el.closest('form'), new Set(OK_TAGS)); toast('⚡ Отмечено «всё в норме» — поправьте, если что-то не так'); },
  'preset-clear': el => setTags(el.closest('form'), new Set()),
  'preset-repeat': el => {
    const form = el.closest('form');
    const hid = form.querySelector('input[name="hiveId"]:checked')?.value;
    if (!hid) return toast('Сначала выберите улей');
    const last = D.inspections.filter(i => i.hiveId === hid && i.id !== form.dataset.id).sort(byDateDesc)[0];
    if (!last) return toast('Для этого улья ещё нет осмотров');
    const actions = GROUPS.find(g => g.key === 'actions').opts;
    setTags(form, new Set(last.tags.filter(t => !actions.includes(t))));
    toast(`↻ Скопировано из осмотра ${fmtDate(last.date)}`);
  },
  'insp-share': el => { const i = D.inspections.find(x => x.id === el.dataset.id); if (i) shareText(inspText(i), 'Осмотр улья'); },
  // Погода и советы
  'loc-geo': () => {
    if (!navigator.geolocation) return toast('Геолокация недоступна');
    toast('📍 Определяю место…');
    navigator.geolocation.getCurrentPosition(p => {
      D.settings.location = { lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3), name: 'Моя пасека 📍' };
      save(); render(); loadForecast(true);
    }, () => toast('Нет доступа к геолокации — введите город'), { timeout: 10000 });
  },
  'loc-reset': () => { D.settings.location = null; save(); render(); },
  'tips-hide': () => { D.settings.tipsHidden = `${new Date().getFullYear()}-${new Date().getMonth()}`; save(); render(); },
  'tip-task': el => {
    D.tasks.push({ id: uid(), title: el.dataset.v, due: addDays(today(), 3), hiveId: '', done: false, notes: '', createdAt: new Date().toISOString() });
    save(); updateBadge(); toast('📌 Добавлено в задачи (срок — через 3 дня)');
  },
  // Статистика
  'stats-year': el => { ui.stats.year = el.dataset.v; render(); },
  'share-season': () => {
    const y = ui.stats.year;
    const insp = D.inspections.filter(i => i.date.startsWith(y));
    const honey = honeyKg(r => r.date.startsWith(y));
    const by = sortedHives().map(h => [h.name, honeyKg(r => r.hiveId === h.id && r.date.startsWith(y))]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
    const text = [`🐝 ${D.settings.apiaryName} — итоги сезона ${y}`, `Семей: ${D.hives.filter(h => h.status !== 'removed').length}`, `Осмотров: ${insp.length}`, `Мёда: ${fmtNum(honey)} кг`, ...by.map(([n, kg]) => `  • ${n}: ${fmtNum(kg)} кг`)].join('\n');
    shareText(text, 'Итоги сезона');
  },
  // Календарь матки
  'queen-tasks': () => {
    const q = ui.queen;
    const t = today();
    const steps = queenTimeline().filter(s => s.task && s.date >= t);
    if (!steps.length) return toast('Все этапы уже в прошлом');
    const suffix = q.hive ? ` (${hiveName(q.hive)})` : '';
    steps.forEach(s => D.tasks.push({ id: uid(), title: s.task + suffix, due: s.date, hiveId: q.hive || '', done: false, notes: '👑 Календарь матки', createdAt: new Date().toISOString() }));
    save(); updateBadge(); toast(`📌 Создано задач: ${steps.length}`, { label: 'Открыть', fn: () => { location.hash = '#tasks'; } });
  },
  // Клещ
  'varroa-save': () => {
    const v = ui.varroa;
    const mites = num(v.mites);
    if (mites == null) return toast('Сначала введите количество клещей');
    if (!v.hive) return toast('Выберите семью для записи');
    const val = v.method === 'drop' ? mites / Math.max(1, num(v.days) || 1) : mites / Math.max(1, num(v.bees) || 300) * 100;
    const high = v.method === 'drop' ? val > 10 : val > 3;
    const mid = v.method === 'drop' ? val >= 5 : val >= 1;
    const note = v.method === 'drop'
      ? `Подмор клеща: ${mites} шт. за ${v.days} сут. = ${fmtNum(val, 1)} в сутки.`
      : `Проба на клеща: ${mites} клещей на ${v.bees} пчёл = ${fmtNum(val, 1)} %.`;
    D.inspections.push({ id: uid(), hiveId: v.hive, date: today(), time: nowTime(), weather: '', temp: '', tags: high || mid ? ['Варроатоз'] : ['Без проблем'], strength: null, broodFrames: null, honeyKg: null, notes: note + (high ? ' Высокий уровень — нужна обработка.' : mid ? ' Умеренный уровень.' : ' Низкий уровень.'), plan: '', planDate: '', photos: [], createdAt: new Date().toISOString() });
    save(); toast('📝 Записано в журнал', { label: 'Открыть', fn: () => { location.hash = '#hive/' + v.hive; } });
  },
  // Сироп
  'syrup-expense': () => {
    const r = syrupCalc();
    if (!r) return toast('Сначала посчитайте');
    openSheet(txForm(null, { type: 'expense' }));
    const f = $('form[data-form="tx"]');
    if (r.cost) f.amount.value = String(Math.round(r.cost * 100) / 100).replace('.', ',');
    const cat = $$('input[name="category"]', f).find(x => x.value === 'Лечение / подкормка'); if (cat) cat.checked = true;
    f.comment.value = `Сахар ${fmtNum(r.sugar, 1)} кг на сироп ${ui.syrup.ratio} (≈ ${fmtNum(r.volume, 1)} л)`;
  },
  // Склад
  'stock-tpl': el => { $('#stock-name').value = el.dataset.v; $('#stock-unit').value = el.dataset.u; $('input[name="qty"]', $('form[data-form="stock-quick"]')).focus(); },
  'stock-step': el => {
    const x = D.stock.find(s => s.id === el.dataset.id); if (!x) return;
    x.qty = Math.max(0, Math.round(((num(x.qty) || 0) + parseFloat(el.dataset.v)) * 100) / 100);
    save(); render();
  },
  'stock-edit': el => { const x = D.stock.find(s => s.id === el.dataset.id); if (x) openSheet(stockForm(x)); },
  'stock-del': el => { if (!confirm('Убрать позицию со склада?')) return; D.stock = D.stock.filter(s => s.id !== el.dataset.id); save(); closeSheet(); render(); },
  'stock-buy': el => {
    const x = D.stock.find(s => s.id === el.dataset.id); if (!x) return;
    D.tasks.push({ id: uid(), title: `Купить: ${x.name}`, due: addDays(today(), 3), hiveId: '', done: false, notes: '📦 Склад', createdAt: new Date().toISOString() });
    save(); closeSheet(); render(); toast('🛒 Добавлено в задачи');
  },
});

/* ---------- Живые калькуляторы ---------- */
const CALC_FIELDS = {
  queen: { qstart: 'start', qdate: 'date', qhive: 'hive' },
  varroa: { vmethod: 'method', vmites: 'mites', vbees: 'bees', vdays: 'days', vhive: 'hive' },
  syrup: { sratio: 'ratio', smode: 'mode', samount: 'amount', sprice: 'price' },
  honey: { htype: 'type', hframes: 'frames', hper: 'perFrame', hfill: 'fill', hprice: 'price' },
};
const CALC_OUT = { varroa: varroaResult, syrup: syrupResult, honey: honeyResult };
// Поля, после изменения которых нужно перерисовать всю форму (меняется её состав)
const CALC_REBUILD = ['qstart', 'qdate', 'vmethod', 'smode', 'htype'];
function onCalc(e) {
  const t = e.target, calc = t.dataset.calc;
  if (!calc) return;
  const key = CALC_FIELDS[calc][t.name];
  if (!key) return;
  if (t.type === 'radio' && !t.checked) return;
  ui[calc][key] = t.value;
  if (CALC_REBUILD.includes(t.name) || calc === 'queen') { if (e.type === 'change') render(); return; }
  if (CALC_OUT[calc]) $('#calc-out').innerHTML = CALC_OUT[calc]();
}
window.addEventListener('hashchange', () => { $('#toast').hidden = true; });
document.addEventListener('input', onCalc);
document.addEventListener('change', onCalc);
document.addEventListener('change', e => { if (e.target.id === 'photo-input') { addPhotos([...e.target.files]); e.target.value = ''; } });

/* Старт приложения — в конце extra.js */
