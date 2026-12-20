import { RECIPES, PROGRAMS, CATS, PANTRY_DEFAULT, PANTRY_OPTIONAL, prog, buildPlan, planText, ingredientsOf, isHome, catLabel, plural, fmtDelay, programMinutes, fmtClock, weightLabel } from './recipes.js';
import * as S from './store.js';
import { initPanel, setTarget, play, startTimer, chime, clickSound, syncThemeSelect, setProgram, setWeight, setCrust } from './panel.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;' }[c]));
const icon = id => `<svg><use href="#${id}"/></svg>`;
const clone = o => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

const THEMES = [
  { id:'bread', name:'Хлебная', color:'#C2410C', meta:'#F4E9D8' },
  { id:'bun',   name:'Булочная', color:'#D6336C', meta:'#FFF0EA' },
  { id:'light', name:'Светлая',  color:'#1C7ED6', meta:'#EFF3F9' },
  { id:'dark',  name:'Тёмная',   color:'#FF8A3D', meta:'#0D0A08' }
];
const MACRO_COLORS = { p:'var(--info)', f:'var(--accent-2)', c:'var(--accent)' };
const KEY_LABEL = { menu:'МЕНЮ', crust:'КОРОЧКА', size:'РАЗМЕР', time:'ВРЕМЯ', start:'СТАРТ/СТОП' };

let selection = new Set();
let drawerId = null, drawerWeight = null, drawerCrust = 'medium', drawerDelay = 0;
let editId = null, lastFocus = null, activeView = null, dragId = null;

/* ================= тема / шрифт / звук ================= */
function applyTheme(id) {
  const t = THEMES.find(x => x.id === id) || THEMES[0];
  document.body.dataset.theme = t.id;
  document.documentElement.dataset.theme = t.id;
  $('#themeName').textContent = t.name;
  $('#themeBtn').querySelector('.theme-dot').style.background = `linear-gradient(140deg,${t.color},var(--accent-3))`;
  $('meta[name="theme-color"]').setAttribute('content', t.meta);
  syncThemeSelect(t.id);
  S.setting('theme', t.id);
}
function applyFont() {
  const f = S.get().settings.font;
  document.documentElement.style.setProperty('--font', f);
  $('#fontDown').disabled = f <= .8;
  $('#fontUp').disabled = f >= 1.6;
}
function applySound() {
  const on = S.get().settings.sound;
  const b = $('#soundBtn');
  b.setAttribute('aria-pressed', String(on));
  b.innerHTML = icon(on ? 'i-bell' : 'i-bell-off');
}

/* ================= тосты ================= */
function toast(text, kind = '', action) {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.innerHTML = `${icon(kind === 'danger' ? 'i-warn' : kind === 'ok' ? 'i-check' : 'i-info')}<span>${esc(text)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = action.label;
    b.onclick = () => { action.fn(); t.remove(); };
    t.appendChild(b);
  }
  $('#toasts').appendChild(t);
  setTimeout(() => { t.style.transition = 'opacity .25s, transform .25s'; t.style.opacity = '0'; t.style.transform = 'translateY(8px)'; setTimeout(() => t.remove(), 260); }, action ? 7000 : 3600);
}
window.addEventListener('mbm:toast', e => toast(e.detail.text, e.detail.kind || ''));
const undoToast = text => toast(text, 'warn', { label:'Отменить', fn:() => { S.undo(); render(); } });

/* ================= выборка ================= */
const pressCount = r => r.cat === 'guide' ? 0 : buildPlan(r, r.defaultWeight).pressCount;
const catColor = c => ({ instruction:'var(--accent)', home:'var(--accent-3)', expert:'var(--ok)', guide:'var(--info)', mine:'var(--accent-2)' }[c] || 'var(--cat)');

function visible() {
  const st = S.get(), ui = st.ui;
  const q = ui.q.trim().toLowerCase();
  const list = S.allRecipes().filter(r => {
    const cat = r.cat || 'instruction';
    if (ui.program) {
      if (cat === 'guide') return false;
      if ((r.program || 0) !== ui.program) return false;
    }
    if (ui.cat === 'favorite') return cat !== 'guide' && st.favorites.includes(r.id);
    if (ui.cat !== 'all' && cat !== ui.cat) return false;
    if (!q) return true;
    const hay = [
      r.title, prog(r.program).name, String(r.program), ...(r.tags || []), r.tip || '', r.lead || '',
      ...Object.values(r.ingredients || {}).flat().map(x => x.join(' ')),
      ...(r.blocks || []).map(b => JSON.stringify(b))
    ].join(' ').toLowerCase();
    return hay.includes(q);
  });
  const order = S.orderedIds();
  const cmp = {
    custom:(a, b) => order.indexOf(a.id) - order.indexOf(b.id),
    title:(a, b) => a.title.localeCompare(b.title, 'ru'),
    program:(a, b) => (a.program || 99) - (b.program || 99) || a.title.localeCompare(b.title, 'ru'),
    presses:(a, b) => pressCount(a) - pressCount(b) || a.title.localeCompare(b.title, 'ru'),
    cat:(a, b) => (a.cat || '').localeCompare(b.cat || '') || a.title.localeCompare(b.title, 'ru')
  }[ui.sort] || (() => 0);
  return list.sort(cmp);
}

/* ================= рендер ================= */
function renderProgs() {
  const st = S.get();
  const counts = {};
  S.allRecipes().forEach(r => { if (r.cat !== 'guide') counts[r.program] = (counts[r.program] || 0) + 1; });
  $('#progs').innerHTML =
    `<button class="prog-btn ${st.ui.program === 0 ? 'on' : ''}" type="button" data-prog="0"><b>∗</b>Все программы</button>` +
    PROGRAMS.map(p => `<button class="prog-btn ${st.ui.program === p.n ? 'on' : ''}" type="button" data-prog="${p.n}"><b>${p.n}</b>${esc(p.name)}${counts[p.n] ? `<i>${counts[p.n]}</i>` : ''}</button>`).join('');
}

function renderPassport() {
  const n = S.get().ui.program;
  const box = $('#passport');
  if (!n) { box.hidden = true; return; }
  const p = prog(n);
  const st = S.get();
  const recs = S.allRecipes().filter(r => r.program === n && r.cat !== 'guide');
  const dur = p.size
    ? [700, 900].map(w => `${w} г → ${fmtClock(programMinutes(n, w, st.settings.times))}`).join(' · ')
    : fmtClock(programMinutes(n, null, st.settings.times));
  const base = programMinutes(n, p.size ? 900 : null, st.settings.times);
  box.hidden = false;
  box.innerHTML = `
    <div class="pp-head"><b>${p.n}. ${esc(p.name)}</b><span>${recs.length} ${plural(recs.length,'рецепт','рецепта','рецептов')}</span></div>
    <div class="pp-row">
      <span class="pp ${p.size ? 'yes' : 'no'}">Размер: ${p.size ? '700 / 900 г' : 'не выбирается'}</span>
      <span class="pp ${p.crust ? 'yes' : 'no'}">Корочка: ${p.crust ? 'выбирается' : 'не выбирается'}</span>
      <span class="pp ${p.delayOk ? 'yes' : 'no'}">Отложенный старт: ${p.delayOk ? 'до 13 ч' : 'нет'}</span>
    </div>
    <p class="pp-rec">⏱ Длительность: ${dur}${base && fmtClock(base) !== '—:—' ? ` · начнёшь сейчас — готово к ${finishLocal(base)}` : ''}</p>
    <p class="pp-rec">${esc(p.rec)}</p>`;
}
function finishLocal(min) {
  const d = new Date(Date.now() + min * 60000);
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

function renderChips() {
  const st = S.get(), all = S.allRecipes();
  const counts = { all:all.length, favorite:st.favorites.filter(id => all.some(r => r.id === id && r.cat !== 'guide')).length };
  Object.keys(CATS).forEach(c => counts[c] = all.filter(r => (r.cat || 'instruction') === c).length);
  const items = [
    { id:'all', label:'Все', icon:'i-loaf' },
    { id:'favorite', label:'Мои избранные', icon:'i-star' },
    ...Object.entries(CATS).map(([id, v]) => ({ id, label:v.label, icon:v.icon }))
  ];
  $('#chips').innerHTML = items.map(i => `
    <button class="chip" type="button" data-cat="${i.id}" aria-pressed="${st.ui.cat === i.id}">
      ${icon(i.icon)}${esc(i.label)}<span class="n">${counts[i.id] || 0}</span>
    </button>`).join('');
  document.body.dataset.cat = st.ui.cat;
}

function renderViews() {
  $('#views').innerHTML = S.get().views.map(v => `
    <span class="view ${activeView === v.id ? 'active' : ''}">
      <button type="button" data-view="${v.id}" title="Применить вид">${esc(v.name)}</button>
      <button type="button" data-drop="${v.id}" aria-label="Удалить вид ${esc(v.name)}">${icon('i-close')}</button>
    </span>`).join('');
}

function macroBar(m) {
  const total = (m.p + m.f + m.c) || 1;
  const seg = (k, v) => `<i style="width:${v / total * 100}%;background:${MACRO_COLORS[k]}"></i>`;
  return `<div class="macro">
    <div class="macro-bar">${seg('p', m.p)}${seg('f', m.f)}${seg('c', m.c)}</div>
    <div class="macro-lab">
      <span><i style="background:${MACRO_COLORS.p}"></i>Б ${m.p} г</span>
      <span><i style="background:${MACRO_COLORS.f}"></i>Ж ${m.f} г</span>
      <span><i style="background:${MACRO_COLORS.c}"></i>У ${m.c} г</span>
      <span>${m.k} ккал / 100 г</span>
    </div></div>`;
}

function renderStats() {
  const st = S.get(), all = S.allRecipes();
  const rows = [
    ['Рецептов', all.filter(r => r.cat !== 'guide').length, 'i-loaf'],
    ['Избранных', st.favorites.filter(id => all.some(r => r.id === id)).length, 'i-star'],
    ['В списке', st.list.filter(i => !i.bought).length, 'i-cart'],
    ['Своих', st.custom.length, 'i-edit']
  ];
  $('#stats').innerHTML = rows.map(([t, v, i]) => `<div class="stat"><i>${icon(i)}</i><dt>${t}</dt><dd>${v}</dd></div>`).join('');
}

function renderBulk() {
  $('#bulkbar').hidden = selection.size === 0;
  $('#bulkCount').textContent = `${selection.size} ${plural(selection.size,'выбран','выбрано','выбрано')}`;
}

function card(r) {
  const st = S.get();
  const cat = r.cat || 'instruction';
  const isGuide = cat === 'guide';
  const p = prog(r.program);
  const fav = st.favorites.includes(r.id);
  const inList = st.added.includes(r.id);
  const ing = ingredientsOf(r, r.defaultWeight);
  const plan = isGuide ? null : buildPlan(r, r.defaultWeight);
  const lead = r.lead || (r.blocks && r.blocks[0] ? (r.blocks[0].items ? r.blocks[0].items[0][1] : r.blocks[0].text || '') : '');

  const el = document.createElement('article');
  el.className = 'card' + (selection.has(r.id) ? ' sel' : '');
  el.style.setProperty('--cc', catColor(cat));
  el.dataset.id = r.id;
  el.innerHTML = `
    <div class="card-top">
      <span class="card-cat">${esc(catLabel(cat))}</span>
      <div class="card-pick">
        ${st.ui.sort === 'custom' ? `<button class="handle" type="button" data-handle="${r.id}" aria-label="Переместить ${esc(r.title)} стрелками">${icon('i-drag')}</button>` : ''}
        <input type="checkbox" data-pick="${r.id}" ${selection.has(r.id) ? 'checked' : ''} aria-label="Выбрать ${esc(r.title)}">
      </div>
    </div>
    <h3>${esc(r.title)}</h3>
    ${isGuide ? `<p class="card-ing">${esc(lead)}</p>` : `<div class="card-prog"><b>${p.n}</b><span>${esc(p.name)}</span></div>`}
    <div class="card-meta">
      ${isGuide ? `<span class="tag">справка</span>` : `<span class="tag press">${plan.pressCount} ${plural(plan.pressCount,'нажатие','нажатия','нажатий')}</span>`}
      ${isGuide ? '' : (r.weights && r.weights.length ? `<span class="tag">${r.weights.join(' / ')} г</span>` : `<span class="tag">вес не выбирается</span>`)}
      ${(r.tags || []).slice(0, 2).map(t => `<span class="tag">${esc(t)}</span>`).join('')}
    </div>
    ${isGuide ? '' : `<p class="card-ing">${ing.length ? esc(ing.map(x => x[0]).join(' · ')) : 'Режим хлебопечки — без ингредиентов'}</p>`}
    ${r.macros ? macroBar(r.macros) : ''}
    ${r.glutenWarning ? `<p class="card-note">Ржаная мука содержит глютен</p>` : ''}
    <div class="card-actions">
      <button class="btn btn-line" type="button" data-open="${r.id}">${isGuide ? 'Читать' : 'Открыть'}${icon('i-chevron')}</button>
      ${isGuide ? '' : `<button class="btn btn-line icon-btn ${fav ? 'on' : ''}" type="button" data-fav="${r.id}" aria-pressed="${fav}" title="В избранное">${icon('i-star')}</button>`}
      ${isGuide || !ing.length ? '' : `<button class="btn btn-line icon-btn ${inList ? 'in' : ''}" type="button" data-cart="${r.id}" title="В список покупок">${icon(inList ? 'i-check' : 'i-cart')}</button>`}
    </div>`;

  if (st.ui.sort === 'custom') {
    el.draggable = true;
    el.addEventListener('dragstart', e => { dragId = r.id; el.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.id); });
    el.addEventListener('dragend', () => { dragId = null; el.classList.remove('drag'); $$('.card.over').forEach(c => c.classList.remove('over')); });
    el.addEventListener('dragover', e => { if (!dragId || dragId === r.id) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; el.classList.add('over'); });
    el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('over'); if (dragId && dragId !== r.id) { S.moveItem(dragId, r.id); render(); } });
  }
  return el;
}

function render() {
  const st = S.get();
  if ($('#q').value !== st.ui.q) $('#q').value = st.ui.q;
  $('#qClear').hidden = !st.ui.q;
  $('#sort').value = st.ui.sort;
  renderProgs(); renderPassport(); renderChips(); renderViews(); renderStats(); renderBulk();

  const list = visible();
  const grid = $('#grid');
  grid.innerHTML = '';
  const frag = document.createDocumentFragment();
  list.forEach((r, i) => { const c = card(r); c.style.animationDelay = Math.min(i, 12) * 22 + 'ms'; frag.appendChild(c); });
  grid.appendChild(frag);

  const empty = $('#empty');
  empty.hidden = list.length > 0;
  if (!list.length) {
    empty.textContent = st.ui.cat === 'favorite'
      ? 'В избранном пока пусто. Нажмите звёздочку на рецепте — он появится здесь.'
      : st.ui.program
        ? `Для программы ${st.ui.program} «${prog(st.ui.program).name}» рецептов в этом разделе нет. Нажми «Все программы» или выбери другой раздел.`
        : 'Ничего не найдено. Измените запрос или выберите раздел «Все».';
  }

  $('#cartCount').textContent = st.list.filter(i => !i.bought).length;
  const rb = $('#restoreBtn');
  rb.hidden = st.hidden.length === 0;
  rb.textContent = `Вернуть встроенные (${st.hidden.length})`;
  applyFont(); applySound();
  if (drawerId && !$('#drawer').hidden) renderDrawer();
  if (!$('#cart').hidden) renderCart();
}

/* ================= панели ================= */
function hidePanels() { ['#drawer','#editor','#cart'].forEach(s => { $(s).hidden = true; }); }
function closePanels() {
  hidePanels();
  $('#scrim').hidden = true;
  document.body.style.overflow = '';
  drawerId = null; editId = null;
  setTarget(null);
  if (lastFocus && lastFocus.focus) lastFocus.focus();
  lastFocus = null;
}

function openDrawer(id) {
  const r = S.byId(id);
  if (!r) return;
  lastFocus = document.activeElement;
  hidePanels();
  editId = null;
  drawerId = id;
  drawerWeight = r.defaultWeight || (r.weights && r.weights[0]) || null;
  drawerCrust = 'medium';
  drawerDelay = 0;
  $('#drawer').hidden = false;
  $('#scrim').hidden = false;
  document.body.style.overflow = 'hidden';
  renderDrawer();
  setTarget(r, drawerWeight);
  $('#dBody').scrollTop = 0;
  $('#dClose').focus();
}

function pressHTML(plan) {
  return `<ol class="press">${plan.steps.map(s => {
    const k = s.key ? `<kbd class="${s.off ? 'k-off' : 'k-' + s.key}">${KEY_LABEL[s.key]}${s.count > 1 ? ' ×' + s.count : ''}</kbd>` : '';
    return `<li class="${s.off ? 'off' : ''}"><span>${k} ${esc(s.text)}</span></li>`;
  }).join('')}</ol>`;
}

function renderDrawer() {
  const r = S.byId(drawerId);
  if (!r) { closePanels(); return; }
  const cat = r.cat || 'instruction';
  const isGuide = cat === 'guide';
  const badge = $('#dCat');
  badge.textContent = catLabel(cat);
  badge.style.background = catColor(cat);
  badge.style.color = cat === 'mine' ? '#2A1A10' : 'var(--on-cat)';

  const body = $('#dBody'), foot = $('#dFoot');

  if (isGuide) {
    body.innerHTML = `
      <h3 class="d-h1" id="dTitle">${esc(r.title)}</h3>
      ${r.lead ? `<p class="d-sub">${esc(r.lead)}</p>` : ''}
      <div class="guide">${r.blocks.map(b => {
        if (b.t === 'p') return `<p>${esc(b.text)}</p>`;
        if (b.t === 'h') return `<h5>${esc(b.text)}</h5>`;
        if (b.t === 'list') return b.ordered ? `<ol>${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</ol>` : `<ul>${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`;
        if (b.t === 'kv') return `<dl class="kv">${b.items.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
        if (b.t === 'timeline') return `<ul class="timeline">${b.items.map(([k, v]) => `<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join('')}</ul>`;
        if (b.t === 'note') return `<div class="note note-${b.kind}">${icon(b.kind === 'danger' ? 'i-warn' : b.kind === 'ok' ? 'i-check' : 'i-info')}<span>${esc(b.text)}</span></div>`;
        return '';
      }).join('')}</div>`;
    foot.innerHTML = `
      <button class="btn btn-line" type="button" data-timer="cool">${icon('i-timer')}Остывание</button>
      <button class="btn btn-solid" type="button" data-close="1">${icon('i-check')}Понятно</button>`;
    return;
  }

  const p = prog(r.program);
  const plan = buildPlan(r, drawerWeight, { delayMin:drawerDelay });
  const ing = ingredientsOf(r, drawerWeight);
  const pantry = S.get().pantry;
  const fav = S.get().favorites.includes(r.id);
  const inList = S.get().added.includes(r.id);

  body.innerHTML = `
    <h3 class="d-h1" id="dTitle">${esc(r.title)}</h3>
    <p class="d-sub">${p.n}. ${esc(p.name)} · ${plan.pressCount} ${plural(plan.pressCount,'нажатие','нажатия','нажатий')} до запуска</p>

    <div class="block">
      <h4>${icon('i-reset')}Твои настройки на пульте</h4>
      <div class="seg" id="dWeight" role="group" aria-label="Вес хлеба">
        ${(r.weights && r.weights.length ? r.weights : [null]).map(w => w
          ? `<button type="button" data-w="${w}" aria-pressed="${w === drawerWeight}">${weightLabel(p.n, w, S.get().settings.times)}</button>`).join('')}
          : `<button type="button" disabled>вес не выбирается</button>`).join('')}
      </div>
      <div class="seg" id="dCrust" role="group" aria-label="Корочка" style="margin-top:6px">
        ${p.crust
          ? ['light','medium','dark'].map(c => `<button type="button" data-c="${c}" aria-pressed="${c === drawerCrust}">${c === 'light' ? 'Светлая' : c === 'medium' ? 'Средняя' : 'Тёмная'}</button>`).join('')
          : `<button type="button" disabled>корочка не выбирается</button>`}
      </div>
      <button class="btn btn-mini btn-line" type="button" id="dDelay" style="margin-top:8px" ${p.delayOk ? '' : 'disabled'}>
        ${icon('i-timer')}Отложенный старт: ${p.delayOk ? fmtDelay(drawerDelay) : 'недоступен'}
      </button>
      <p class="pp-rec" style="margin-top:8px">${esc(p.rec)}</p>
    </div>

    ${ing.length ? `<div class="block">
      <h4>${icon('i-wheat')}Порядок закладки в форму${drawerWeight ? ' · ' + drawerWeight + ' г' : ''}</h4>
      <ol class="load-ol">${ing.map(([n, a]) => `<li class="${isHome(n, pantry) ? 'home' : ''}"><span class="lo-n">${esc(n)}</span><span class="lo-a">${esc(a)}</span></li>`).join('')}</ol>
      <p class="pp-rec" style="margin-top:7px">Дрожжи — последними, в ямку в сухой муке. Не смешивай их с солью и водой.</p>
    </div>` : `<div class="note note-info">${icon('i-info')}<span>Это режим хлебопечки: ингредиенты не задаются, программа управляет этапами.</span></div>`}

    ${r.tip ? `<div class="note note-ok">${icon('i-chef')}<span>${esc(r.tip)}</span></div>` : ''}
    ${r.macros ? `<div class="block"><h4>${icon('i-chef')}БЖУ на 100 г</h4>${macroBar(r.macros)}</div>` : ''}

    <div class="block">
      <h4>${icon('i-play')}Что нажимать</h4>
      ${pressHTML(plan)}
    </div>

    <div class="block">
      <h4>${icon('i-timer')}После сигнала</h4>
      <ol class="press">${plan.finish.map(t => `<li><span>${esc(t)}</span></li>`).join('')}</ol>
    </div>

    ${plan.notes.map(n => `<div class="note note-${n.kind}">${icon(n.kind === 'danger' ? 'i-warn' : n.kind === 'ok' ? 'i-check' : 'i-info')}<span>${esc(n.text)}</span></div>`).join('')}
  `;

  foot.innerHTML = `
    <button class="btn btn-line icon-btn ${fav ? 'on' : ''}" type="button" data-fav="${r.id}" title="В избранное">${icon('i-star')}</button>
    <button class="btn btn-line icon-btn" type="button" data-copy="${r.id}" title="Скопировать инструкцию">${icon('i-copy')}</button>
    <button class="btn btn-line" type="button" data-play="${r.id}">${icon('i-play')}Кнопки</button>
    <button class="btn btn-line" type="button" data-timer="cool">${icon('i-timer')}Остывание</button>
    ${ing.length ? `<button class="btn btn-solid" type="button" data-cart="${r.id}">${icon(inList ? 'i-check' : 'i-cart')}${inList ? 'В списке' : 'Купить'}</button>` : ''}
  `;

  const segW = $('#dWeight');
  if (segW) segW.addEventListener('click', e => {
    const b = e.target.closest('[data-w]');
    if (!b) return;
    drawerWeight = +b.dataset.w;
    setWeight(drawerWeight);
    renderDrawer();
    clickSound();
  });
  const segC = $('#dCrust');
  if (segC) segC.addEventListener('click', e => {
    const b = e.target.closest('[data-c]');
    if (!b) return;
    drawerCrust = b.dataset.c;
    setCrust(drawerCrust);
    renderDrawer();
    clickSound();
  });
  const dBtn = $('#dDelay');
  if (dBtn) dBtn.addEventListener('click', () => {
    drawerDelay = drawerDelay >= 780 ? 0 : drawerDelay + 30;
    renderDrawer();
    clickSound();
  });
}

/* ================= список покупок ================= */
function renderCart() {
  const st = S.get();
  $('#pantryChips').innerHTML = [...PANTRY_DEFAULT, ...PANTRY_OPTIONAL].map(w =>
    `<button class="pchip" type="button" data-pantry="${w}" aria-pressed="${st.pantry.includes(w)}">${esc(w)}</button>`).join('');
  const items = [...st.list].sort((a, b) => (a.bought - b.bought) || a.name.localeCompare(b.name, 'ru'));
  $('#cartList').innerHTML = items.length ? items.map(i => `
    <div class="citem ${i.bought ? 'bought' : ''}">
      <input type="checkbox" data-bought="${i.key}" ${i.bought ? 'checked' : ''} aria-label="Куплено: ${esc(i.name)}">
      <div>
        <b>${esc(i.name)}</b>
        ${i.amounts.length ? `<small>${esc(i.amounts.join(' + '))}</small>` : ''}
        <small>${esc(i.recipes.join(', '))}</small>
      </div>
      <button class="ib tiny" type="button" data-rm="${i.key}" aria-label="Убрать ${esc(i.name)}">${icon('i-close')}</button>
    </div>`).join('')
    : `<p class="empty">Список пуст. Открой рецепт и нажми «Купить» — вода, соль, сахар, дрожжи и масло в список не попадут.</p>`;
  $('#cartCount').textContent = st.list.filter(i => !i.bought).length;
}
function openCart() {
  lastFocus = document.activeElement;
  hidePanels();
  drawerId = null; editId = null;
  $('#cart').hidden = false;
  $('#scrim').hidden = false;
  document.body.style.overflow = 'hidden';
  renderCart();
  $('#cClose').focus();
}
function bumpCart() { const b = $('#cartBtn'); b.classList.add('pop'); setTimeout(() => b.classList.remove('pop'), 360); }
function addOne(id) {
  const r = S.byId(id);
  if (!r) return;
  if (S.get().added.includes(id)) { openCart(); return; }
  const { added, skipped } = S.addToList([r], () => drawerId === id ? drawerWeight : null);
  toast(`${added} ${plural(added,'позиция','позиции','позиций')} в списке${skipped ? `, домашних пропущено: ${skipped}` : ''}`, 'ok');
  render();
  bumpCart();
}

/* ================= редактор ================= */
function parseIng(text) {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const i = l.indexOf(':');
    return i < 0 ? [l, ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()];
  });
}
function openEditor(id) {
  const r = id ? S.byId(id) : null;
  lastFocus = document.activeElement;
  hidePanels();
  drawerId = null;
  editId = r ? r.id : null;
  $('#eTitle').textContent = r ? 'Изменить рецепт' : 'Свой рецепт';
  $('#fProgram').innerHTML = PROGRAMS.map(p => `<option value="${p.n}">${p.n}. ${p.name}</option>`).join('');
  $('#fTitle').value = r ? r.title : '';
  $('#fCat').value = r && r.cat === 'expert' ? 'expert' : 'home';
  $('#fProgram').value = String(r ? r.program : 1);
  $('#fWeight').value = r && r.weights && r.weights.length ? String(r.weights[0]) : '';
  $('#fDelay').value = r && r.perishing ? 'no' : 'ok';
  $('#fIng').value = r ? ingredientsOf(r, r.defaultWeight).map(([n, a]) => `${n}: ${a}`).join('\n') : '';
  $('#fNote').value = r ? (r.tip || '') : '';
  const m = (r && r.macros) || {};
  $('#fK').value = m.k ?? ''; $('#fP').value = m.p ?? ''; $('#fF').value = m.f ?? ''; $('#fC').value = m.c ?? '';
  $('#editor').hidden = false;
  $('#scrim').hidden = false;
  document.body.style.overflow = 'hidden';
  previewEditor();
  $('#fTitle').focus();
}
function previewEditor() {
  const ing = parseIng($('#fIng').value);
  const toBuy = ing.filter(([n]) => !isHome(n, S.get().pantry)).length;
  $('#fParsed').textContent = `${ing.length} ${plural(ing.length,'ингредиент','ингредиента','ингредиентов')} · в список покупок попадёт ${toBuy}`;
  const w = $('#fWeight').value;
  const draft = {
    title:$('#fTitle').value.trim() || 'Новый рецепт',
    program:+$('#fProgram').value, kind:'bread',
    weights:w ? [+w] : [], defaultWeight:w ? +w : null,
    ingredients:{ base:ing }, perishing:$('#fDelay').value === 'no'
  };
  const plan = buildPlan(draft, draft.defaultWeight);
  $('#fPreview').innerHTML = `<b>Что нажимать:</b> ${plan.pressCount} ${plural(plan.pressCount,'нажатие','нажатия','нажатий')}${pressHTML(plan)}`;
}
function saveEditor(e) {
  e.preventDefault();
  const title = $('#fTitle').value.trim();
  const ing = parseIng($('#fIng').value);
  if (!title) { toast('Дайте рецепту название', 'danger'); $('#fTitle').focus(); return; }
  if (!ing.length) { toast('Добавьте хотя бы один ингредиент', 'danger'); $('#fIng').focus(); return; }
  const w = $('#fWeight').value;
  const nums = [$('#fK').value, $('#fP').value, $('#fF').value, $('#fC').value].map(v => v === '' ? null : +v);
  const macros = nums.every(v => v !== null && !Number.isNaN(v)) ? { k:nums[0], p:nums[1], f:nums[2], c:nums[3] } : null;
  const prev = editId ? S.byId(editId) : null;
  const cat = prev && prev.cat === 'mine' ? 'mine' : $('#fCat').value;
  const rec = {
    id:editId || 'c' + Date.now(), custom:true, cat, kind:'bread', title,
    program:+$('#fProgram').value,
    weights:w ? [+w] : [], defaultWeight:w ? +w : null,
    tags:['мой рецепт'], tip:$('#fNote').value.trim(),
    perishing:$('#fDelay').value === 'no',
    ingredients:{ [w || 'base']:ing },
    ...(macros ? { macros } : {})
  };
  S.saveRecipe(rec);
  closePanels();
  render();
  toast(`Рецепт «${title}» сохранён`, 'ok', { label:'Отменить', fn:() => { S.undo(); render(); } });
}

/* ================= копирование и файлы ================= */
async function copy(text, ok = 'Скопировано') {
  try { await navigator.clipboard.writeText(text); toast(ok, 'ok'); }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast(ok, 'ok'); }
    catch { toast('Не удалось скопировать — скопируйте вручную', 'danger'); }
    ta.remove();
  }
}
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type:'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/* ================= действия в рецепте ================= */
function drawerAction(e) {
  const t = e.target.closest('[data-play],[data-timer],[data-copy],[data-edit],[data-clone],[data-del],[data-fav],[data-cart],[data-close]');
  if (!t) return;
  if (t.dataset.close) return closePanels();
  if (t.dataset.timer) {
    startTimer(t.dataset.timer);
    toast(t.dataset.timer === 'warm' ? 'Таймер подогрева запущен' : t.dataset.timer === 'cool' ? 'Таймер остывания запущен' : 'Ржаной хлеб дозревает 2 часа', 'ok');
    if (window.innerWidth <= 1080) { closePanels(); $('#rail').scrollIntoView({ block:'start' }); }
    return;
  }
  if (t.dataset.play) {
    const rec = S.byId(t.dataset.play);
    const w = drawerWeight;
    if (window.innerWidth <= 1080) { closePanels(); $('#rail').scrollIntoView({ block:'start' }); }
    setTarget(rec, w);
    play(rec, w);
    return;
  }
  if (t.dataset.copy) {
    const rec = S.byId(t.dataset.copy);
    copy(planText(rec, buildPlan(rec, drawerWeight, { delayMin:drawerDelay })), 'Инструкция скопирована');
    return;
  }
  if (t.dataset.edit) return openEditor(t.dataset.edit);
  if (t.dataset.clone) {
    const src = S.byId(t.dataset.clone);
    const w = drawerWeight || null;
    const rec = {
      ...clone(src), id:'c' + Date.now(), custom:true, cat:'mine',
      title:src.title + ' (моя версия)',
      weights:w ? [w] : [], defaultWeight:w,
      ingredients:{ [w || 'base']:clone(ingredientsOf(src, w)) }
    };
    S.saveRecipe(rec);
    closePanels();
    render();
    toast('Копия создана — можно править', 'ok', { label:'Отменить', fn:() => { S.undo(); render(); } });
    return;
  }
  if (t.dataset.del) {
    const rec = S.byId(t.dataset.del);
    S.deleteRecipes([rec.id]);
    closePanels();
    render();
    undoToast(`«${rec.title}» удалён`);
    return;
  }
  if (t.dataset.fav) {
    const on = S.toggleFav(t.dataset.fav);
    toast(on ? 'Добавлено в избранное' : 'Убрано из избранного');
    render();
    return;
  }
  if (t.dataset.cart) return addOne(t.dataset.cart);
}

/* ================= события ================= */
function bind() {
  $('#themeBtn').addEventListener('click', () => {
    const i = THEMES.findIndex(t => t.id === S.get().settings.theme);
    applyTheme(THEMES[(i + 1) % THEMES.length].id);
  });
  window.addEventListener('mbm:theme', e => applyTheme(e.detail));
  window.addEventListener('mbm:program', e => { S.setUI({ program:e.detail }); render(); });

  $('#fontDown').addEventListener('click', () => { S.setting('font', Math.max(.8, +(S.get().settings.font - .1).toFixed(2))); applyFont(); });
  $('#fontUp').addEventListener('click', () => { S.setting('font', Math.min(1.6, +(S.get().settings.font + .1).toFixed(2))); applyFont(); });
  $('#soundBtn').addEventListener('click', () => {
    const on = !S.get().settings.sound;
    S.setting('sound', on); applySound();
    if (on) chime();
    toast(on ? 'Звук включён' : 'Звук выключен');
  });

  $('#progs').addEventListener('click', e => {
    const b = e.target.closest('[data-prog]');
    if (!b) return;
    const n = +b.dataset.prog;
    S.setUI({ program:n });
    if (n) setProgram(n);
    selection.clear();
    render();
    $('#catalog').scrollIntoView({ block:'nearest' });
  });

  $('#q').addEventListener('input', e => { S.setUI({ q:e.target.value }); activeView = null; render(); });
  $('#qClear').addEventListener('click', () => { S.setUI({ q:'' }); render(); $('#q').focus(); });
  $('#sort').addEventListener('change', e => { S.setUI({ sort:e.target.value }); render(); });

  $('#chips').addEventListener('click', e => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    S.setUI({ cat:b.dataset.cat });
    activeView = null;
    selection.clear();
    render();
  });

  $('#grid').addEventListener('click', e => {
    const open = e.target.closest('[data-open]');
    if (open) return openDrawer(open.dataset.open);
    const fav = e.target.closest('[data-fav]');
    if (fav) { const on = S.toggleFav(fav.dataset.fav); toast(on ? 'Добавлено в избранное' : 'Убрано из избранного'); render(); return; }
    const cart = e.target.closest('[data-cart]');
    if (cart) return addOne(cart.dataset.cart);
    const pick = e.target.closest('[data-pick]');
    if (pick) { pick.checked ? selection.add(pick.dataset.pick) : selection.delete(pick.dataset.pick); render(); }
  });
  $('#grid').addEventListener('keydown', e => {
    const h = e.target.closest('[data-handle]');
    if (!h) return;
    const id = h.dataset.handle;
    if (['ArrowUp','ArrowLeft'].includes(e.key)) { e.preventDefault(); if (S.nudge(id, -1)) { render(); $(`[data-handle="${id}"]`)?.focus(); } }
    if (['ArrowDown','ArrowRight'].includes(e.key)) { e.preventDefault(); if (S.nudge(id, 1)) { render(); $(`[data-handle="${id}"]`)?.focus(); } }
  });

  $('#bulkAll').addEventListener('click', () => { visible().forEach(r => selection.add(r.id)); render(); });
  $('#bulkClear').addEventListener('click', () => { selection.clear(); render(); });
  $('#bulkCart').addEventListener('click', () => {
    const rs = [...selection].map(S.byId).filter(r => r && r.cat !== 'guide');
    if (!rs.length) return toast('Выберите рецепты', 'warn');
    const { added, skipped } = S.addToList(rs);
    toast(`Добавлено позиций: ${added}. Пропущено домашних: ${skipped}`, 'ok');
    selection.clear(); render(); bumpCart();
  });
  $('#bulkFav').addEventListener('click', () => {
    let n = 0;
    [...selection].forEach(id => { const r = S.byId(id); if (r && r.cat !== 'guide' && !S.get().favorites.includes(id)) { S.toggleFav(id); n++; } });
    toast(n ? `В избранное: ${n}` : 'Нечего добавлять', n ? 'ok' : 'warn');
    selection.clear(); render();
  });
  $('#bulkDel').addEventListener('click', () => {
    const ids = [...selection];
    if (!ids.length) return;
    S.deleteRecipes(ids);
    selection.clear(); render();
    undoToast(`Удалено: ${ids.length}`);
  });

  $('#saveViewBtn').addEventListener('click', () => { $('#viewForm').hidden = false; $('#viewName').focus(); });
  $('#viewCancel').addEventListener('click', () => { $('#viewForm').hidden = true; $('#viewName').value = ''; });
  $('#viewForm').addEventListener('submit', e => {
    e.preventDefault();
    const v = S.saveView($('#viewName').value.trim() || 'Мой вид');
    $('#viewName').value = ''; $('#viewForm').hidden = true;
    activeView = v.id; render();
    toast('Вид сохранён', 'ok');
  });
  $('#views').addEventListener('click', e => {
    const use = e.target.closest('[data-view]'), drop = e.target.closest('[data-drop]');
    if (use) {
      const v = S.get().views.find(x => x.id === use.dataset.view);
      if (!v) return;
      S.setUI({ cat:v.cat, q:v.q, sort:v.sort });
      activeView = v.id; selection.clear(); render();
      toast(`Вид «${v.name}» применён`);
    }
    if (drop) { S.dropView(drop.dataset.drop); if (activeView === drop.dataset.drop) activeView = null; render(); }
  });

  $('#addBtn').addEventListener('click', () => openEditor(null));
  $('#eForm').addEventListener('submit', saveEditor);
  $('#eClose').addEventListener('click', closePanels);
  $('#eCancel').addEventListener('click', closePanels);
  ['#fTitle','#fIng','#fProgram','#fWeight','#fDelay'].forEach(s => {
    $(s).addEventListener('input', previewEditor);
    $(s).addEventListener('change', previewEditor);
  });

  $('#dClose').addEventListener('click', closePanels);
  $('#dBody').addEventListener('click', drawerAction);
  $('#dFoot').addEventListener('click', drawerAction);
  $('#scrim').addEventListener('click', closePanels);

  $('#cartBtn').addEventListener('click', openCart);
  $('#cClose').addEventListener('click', closePanels);
  $('#cCopy').addEventListener('click', () => S.get().list.length ? copy(S.listText(), 'Список скопирован') : toast('Список пуст', 'warn'));
  $('#cClear').addEventListener('click', () => { if (!S.get().list.length) return; S.clearList(); renderCart(); render(); undoToast('Список очищен'); });
  $('#pantryChips').addEventListener('click', e => {
    const b = e.target.closest('[data-pantry]');
    if (!b) return;
    S.togglePantry(b.dataset.pantry);
    renderCart(); render();
  });
  $('#cartList').addEventListener('click', e => {
    const rm = e.target.closest('[data-rm]');
    if (!rm) return;
    S.removeItem(rm.dataset.rm);
    renderCart(); render();
    undoToast('Продукт убран');
  });
  $('#cartList').addEventListener('change', e => {
    const b = e.target.closest('[data-bought]');
    if (!b) return;
    S.toggleBought(b.dataset.bought);
    renderCart(); render();
  });
  $('#addLineForm').addEventListener('submit', e => {
    e.preventDefault();
    const n = $('#addLineName').value.trim();
    if (!n) return;
    S.addManual(n, $('#addLineAmount').value.trim());
    $('#addLineName').value = ''; $('#addLineAmount').value = '';
    renderCart(); render();
    toast('Продукт добавлен', 'ok');
    $('#addLineName').focus();
  });

  $('#exportBtn').addEventListener('click', () => { download('mbm900-bakery.json', S.exportJSON()); toast('Файл сохранён', 'ok'); });
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      S.importJSON(await f.text());
      applyTheme(S.get().settings.theme);
      selection.clear(); render();
      toast('Данные загружены', 'ok', { label:'Отменить', fn:() => { S.undo(); render(); } });
    } catch (err) { toast(err.message || 'Файл не подошёл', 'danger'); }
    e.target.value = '';
  });
  $('#restoreBtn').addEventListener('click', () => { S.restoreBuiltIn(); render(); toast('Встроенные рецепты вернулись', 'ok'); });
  $('#wipeBtn').addEventListener('click', () => {
    S.wipe();
    applyTheme(S.get().settings.theme);
    selection.clear(); activeView = null; render();
    undoToast('Приложение сброшено к начальному состоянию');
  });

  $('#heroPlay').addEventListener('click', () => {
    const r = S.byId('m-whole') || RECIPES[0];
    $('#rail').scrollIntoView({ block:'nearest' });
    setTarget(r, 900);
    play(r, 900);
  });
  $('#heroCool').addEventListener('click', () => openDrawer('g-cool'));

  window.addEventListener('mbm:random', () => {
    const pool = visible().filter(r => r.cat !== 'guide');
    if (!pool.length) return toast('Нет рецептов для выбора', 'warn');
    const r = pool[Math.floor(Math.random() * pool.length)];
    openDrawer(r.id);
    toast(`Случайный рецепт: ${r.title}`);
  });
  window.addEventListener('mbm:copyplan', () => {
    const r = drawerId ? S.byId(drawerId) : S.byId('m-basic');
    if (!r || r.cat === 'guide') return toast('Откройте рецепт, чтобы скопировать инструкцию', 'warn');
    copy(planText(r, buildPlan(r, drawerWeight, { delayMin:drawerDelay })), 'Инструкция скопирована');
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { closePanels(); return; }
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#q').focus(); $('#q').select(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) {
      e.preventDefault();
      const label = S.undo();
      if (label) { render(); toast('Отменено: ' + label, 'ok'); }
      else toast('Нечего отменять');
    }
  });
}

/* ================= старт ================= */
applyTheme(S.get().settings.theme);
applyFont();
applySound();
initPanel();
bind();
render();
S.subscribe(() => { $('#cartCount').textContent = S.get().list.filter(i => !i.bought).length; renderPassport(); });

if ('serviceWorker' in navigator && !window.Capacitor && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}