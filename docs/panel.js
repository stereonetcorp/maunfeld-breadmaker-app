import { PROGRAMS, prog, CRUSTS, buildPlan, fmtDelay, programMinutes, fmtClock, finishClock, timeKey } from './recipes.js';
import { get, setting } from './store.js';

const PKEY = 'mbm900:panel';
const STAGES = ['замешивание','расстойка','выпекание','подогрев'];
let panel = { program:1, weight:900, crust:'medium', delay:0, stage:0, stageMin:0 };
try { panel = { ...panel, ...JSON.parse(localStorage.getItem(PKEY) || '{}') }; } catch {}

let target = null;
let playing = false, cancelPlay = false, running = false;
let audio = null;

const $ = s => document.querySelector(s);
const el = {};
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;' }[c]));
const savePanel = () => { try { localStorage.setItem(PKEY, JSON.stringify(panel)); } catch {} };
const isStageMode = () => [8, 13].includes(prog(panel.program).n);
const curKey = () => { const p = prog(panel.program); return timeKey(p.n, p.size ? panel.weight : null, p.size); };
const curMinutes = () => { const p = prog(panel.program); return programMinutes(p.n, p.size ? panel.weight : null, get().settings.times); };

/* ---------- звук ---------- */
function tone(freq, dur = .12, type = 'sine', gain = .06, when = 0) {
  if (!get().settings.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime + when;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + .012);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + dur + .02);
  } catch {}
}
export const clickSound = () => tone(880, .05, 'triangle', .035);
export const chime = () => { tone(784, .18, 'sine', .07, 0); tone(988, .18, 'sine', .06, .16); tone(1319, .34, 'sine', .05, .32); };

/* ---------- дисплей ---------- */
function lcd() {
  const p = prog(panel.program);
  const st = get().settings;
  const minutes = curMinutes();
  const finish = finishClock(minutes, panel.delay);

  el.prog.textContent = p.n;
  el.time.textContent = panel.delay
    ? fmtDelay(panel.delay)
    : (isStageMode() && panel.stageMin ? fmtDelay(panel.stageMin) : fmtClock(minutes));
  el.note.textContent = running
    ? 'Программа идёт: на дисплее мигают две точки'
    : isStageMode()
      ? `Этап: ${STAGES[panel.stage]}. «Настройка» — следующий этап, «Время» — +10 минут к этапу.`
      : (minutes != null
        ? `Длительность ${fmtClock(minutes)}${finish ? ' · если нажать СТАРТ сейчас, хлеб готов к ' + finish : ''}`
        : p.desc);
  el.lcd.dataset.run = running ? '1' : '0';

  el.ind.querySelectorAll('[data-i]').forEach(s => {
    const k = s.dataset.i;
    const isCrust = ['light','medium','dark'].includes(k);
    const active = isCrust ? (p.crust && k === panel.crust) : (p.size && k === String(panel.weight));
    s.classList.toggle('on', active);
    s.classList.toggle('dim', isCrust ? !p.crust : !p.size);
  });

  const dis = {
    menu:playing,
    crust:playing || !p.crust,
    size:playing || !p.size,
    time:playing || (!p.delayOk && !isStageMode()),
    set:playing,
    start:playing
  };
  el.panelRoot.querySelectorAll('[data-key]').forEach(b => { b.disabled = !!dis[b.dataset.key]; });

  el.tProgram.value = String(p.n);
  el.tProgram.disabled = playing;
  [...el.tWeight.children].forEach(b => {
    b.disabled = playing || !p.size;
    b.setAttribute('aria-pressed', String(+b.dataset.w === panel.weight));
  });
  [...el.tCrust.children].forEach(b => {
    b.disabled = playing || !p.crust;
    b.setAttribute('aria-pressed', String(b.dataset.c === panel.crust));
  });
  el.tDelay.value = panel.delay;
  el.tDelay.disabled = playing || !p.delayOk;
  el.tDelayVal.textContent = p.delayOk ? fmtDelay(panel.delay) : 'недоступно';

  el.tProgTime.value = minutes ?? 180;
  el.tProgTimeVal.textContent = fmtClock(minutes);
  el.tProgTimeHint.textContent = minutes == null
    ? 'Для этой программы времени нет в базе — выставь со своего дисплея, оно запомнится.'
    : (st.times[curKey()] != null
      ? 'Это твоё значение для данной программы и веса.'
      : 'Время снято с дисплея твоей хлебопечки. Можно поправить — запомнится.');

  el.target.innerHTML = target
    ? `Цель: <b>${esc(target.recipe.title)}</b> · программа ${prog(target.recipe.program).n}${target.weight ? ' · ' + target.weight + ' г' : ''}`
    : 'Выбери программу на панели или в списке выше';

  el.play.innerHTML = playing
    ? '<svg><use href="#i-pause"/></svg>Остановить показ'
    : '<svg><use href="#i-play"/></svg>Показать нажатия';
}

function log(html, now = false) {
  const li = document.createElement('li');
  li.innerHTML = html;
  if (now) li.className = 'now';
  el.log.prepend(li);
  while (el.log.children.length > 24) el.log.lastElementChild.remove();
}

function press(key, { silent = false } = {}) {
  const p = prog(panel.program);
  const btn = el.panelRoot.querySelector(`[data-key="${key}"]`);
  if (btn) { btn.classList.add('down', 'flash'); setTimeout(() => btn.classList.remove('down', 'flash'), 220); }
  if (!silent) clickSound();

  if (key === 'menu') {
    panel.program = panel.program % 13 + 1;
    panel.stage = 0; panel.stageMin = 0;
    const n = prog(panel.program);
    const m = programMinutes(n.n, n.size ? panel.weight : null, get().settings.times);
    log(`<b>МЕНЮ</b> → ${n.n}. ${esc(n.name)}${m != null ? ' · ' + fmtClock(m) : ''}`, true);
  }
  if (key === 'crust') {
    if (!p.crust) { log('КОРОЧКА неактивна в этой программе'); return; }
    const order = ['light','medium','dark'];
    panel.crust = order[(order.indexOf(panel.crust) + 1) % 3];
    log(`<b>КОРОЧКА</b> → ${CRUSTS[panel.crust]}`, true);
  }
  if (key === 'size') {
    if (!p.size) { log('РАЗМЕР неактивен в этой программе'); return; }
    panel.weight = panel.weight === 900 ? 700 : 900;
    const m = curMinutes();
    log(`<b>РАЗМЕР</b> → ${panel.weight} г${m != null ? ' · ' + fmtClock(m) : ''}`, true);
  }
  if (key === 'time') {
    if (isStageMode()) {
      panel.stageMin = panel.stageMin >= 180 ? 0 : panel.stageMin + 10;
      log(`<b>ВРЕМЯ</b> → этап «${STAGES[panel.stage]}» ${panel.stageMin ? fmtDelay(panel.stageMin) : '0 мин'}`, true);
    } else if (!p.delayOk) {
      log('ВРЕМЯ недоступно для «Джем»');
    } else {
      panel.delay = panel.delay >= 780 ? 0 : panel.delay + 30;
      log(`<b>ВРЕМЯ</b> → отложенный старт ${fmtDelay(panel.delay)}`, true);
    }
  }
  if (key === 'set') {
    if (isStageMode()) {
      panel.stage = (panel.stage + 1) % STAGES.length;
      panel.stageMin = 0;
      log(`<b>НАСТРОЙКА</b> → этап «${STAGES[panel.stage]}», длительность ставится кнопкой ВРЕМЯ`, true);
    } else {
      log('НАСТРОЙКА работает в программах 8 «Выпекание» и 13 «Ручной режим» — там она переключает этапы');
    }
  }
  if (key === 'start') {
    running = !running;
    log(running
      ? '<b>СТАРТ/СТОП</b> → программа запущена, мигают две точки'
      : '<b>СТАРТ/СТОП</b> → программа остановлена', true);
  }
  savePanel();
  lcd();
}

/* ---------- показ последовательности ---------- */
const wait = ms => new Promise(r => setTimeout(r, ms));
const stepMs = () => 760 / (get().settings.speed || 1);
const KEY_LABEL = { menu:'МЕНЮ', crust:'КОРОЧКА', size:'РАЗМЕР', time:'ВРЕМЯ', set:'НАСТРОЙКА', start:'СТАРТ/СТОП' };

export async function play(recipe, weight) {
  if (playing) { cancelPlay = true; return; }
  const r = recipe || (target && target.recipe);
  if (!r || r.kind === 'guide') return;

  const plan = buildPlan(r, weight || (target && target.weight) || r.defaultWeight, { delayMin:panel.delay });
  playing = true; cancelPlay = false; running = false;
  panel.program = 1; panel.crust = 'medium'; panel.weight = 900; panel.stage = 0; panel.stageMin = 0;
  savePanel();
  el.log.innerHTML = '';
  el.bar.style.width = '0%';
  lcd();
  log(`Показ нажатий: <b>${esc(r.title)}</b>${plan.weight ? ' · ' + plan.weight + ' г' : ''}`);

  const total = plan.steps.length;
  for (let i = 0; i < total; i++) {
    if (cancelPlay) break;
    const s = plan.steps[i];
    el.bar.style.width = Math.round((i + 1) / total * 100) + '%';

    if (s.off) {
      const b = el.panelRoot.querySelector(`[data-key="${s.key}"]`);
      if (b) { b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 420); }
      log(`${KEY_LABEL[s.key]} — неактивна, пропускаем`);
    } else if (s.key === 'menu') {
      const times = s.count || 0;
      for (let k = 0; k < times; k++) {
        if (cancelPlay) break;
        press('menu', { silent:true });
        await wait(Math.max(110, stepMs() / 2.4));
      }
      if (!times) log('МЕНЮ не нужен — программа 1 уже выбрана');
    } else if (s.key === 'crust') {
      press('crust', { silent:true });
    } else if (s.key === 'size') {
      const want = plan.weight || 900;
      if (panel.weight !== want) press('size', { silent:true });
      else log(`РАЗМЕР: оставляем ${want} г`);
    } else if (s.key === 'start') {
      press('start', { silent:true });
      tone(660, .16, 'triangle', .05);
    }

    log(esc(s.text), true);
    lcd();
    await wait(stepMs());
  }

  const cancelled = cancelPlay;
  playing = false; cancelPlay = false;
  el.bar.style.width = cancelled ? '0%' : '100%';
  if (cancelled) log('Показ остановлен');
  else {
    log('Готово. После сигнала: удерживай СТАРТ/СТОП 2–3 секунды, вынь форму прихватками и остуди хлеб 20–25 минут.');
    chime();
  }
  lcd();
}

export function setTarget(recipe, weight) {
  target = recipe && recipe.kind !== 'guide' ? { recipe, weight:weight || recipe.defaultWeight || null } : null;
  if (target) {
    panel.program = recipe.program;
    if (target.weight && prog(panel.program).size) panel.weight = target.weight;
    savePanel();
  }
  lcd();
}
export function setProgram(n) { panel.program = n; panel.stage = 0; panel.stageMin = 0; savePanel(); lcd(); }
export function setWeight(w) { if (prog(panel.program).size) { panel.weight = w; savePanel(); lcd(); } }
export function setCrust(c) { if (prog(panel.program).crust) { panel.crust = c; savePanel(); lcd(); } }

/* ---------- таймеры ---------- */
const timers = [
  { id:'warm', label:'Подогрев', hint:'Столько печь держит хлеб тёплым. Лучше вынуть раньше.', color:'var(--warn)', left:0, total:0, run:false, flash:false },
  { id:'cool', label:'Остывание', hint:'Хлеб на решётке вне формы. Потом можно резать.', color:'var(--ok)', left:0, total:0, run:false, flash:false },
  { id:'rye', label:'Ржаной в полотенце', hint:'Дозревание ржаного хлеба — 2 часа.', color:'var(--accent-3)', left:0, total:0, run:false, flash:false }
];
const mmss = s => `${String(Math.floor(s / 60)).padStart(2,'0')}:${String(Math.floor(s % 60)).padStart(2,'0')}`;

function durationOf(t) {
  const s = get().settings;
  return t.id === 'warm' ? s.warm * 60 : t.id === 'cool' ? s.cool * 60 : 7200;
}

function renderTimers() {
  el.timers.innerHTML = '';
  timers.forEach(t => {
    const total = t.total || durationOf(t);
    const left = t.run || t.left ? t.left : total;
    const card = document.createElement('div');
    card.className = 'timer' + (t.run ? ' run' : '') + (t.flash ? ' done' : '');
    card.style.setProperty('--tc', t.color);
    card.innerHTML = `
      <div class="timer-top"><svg><use href="#i-timer"/></svg><b>${t.label}</b><span class="t-left">${mmss(Math.ceil(left))}</span></div>
      <p>${t.hint}</p>
      <div class="timer-ctrl">
        <button class="ib" data-t="${t.id}" data-a="toggle" title="${t.run ? 'Пауза' : 'Старт'}"><svg><use href="#${t.run ? 'i-pause' : 'i-play'}"/></svg></button>
        <button class="ib" data-t="${t.id}" data-a="reset" title="Сброс"><svg><use href="#i-reset"/></svg></button>
        <button class="ib" data-t="${t.id}" data-a="minus" title="Минус 5 минут">−5</button>
        <button class="ib" data-t="${t.id}" data-a="plus" title="Плюс 5 минут">+5</button>
      </div>
      <div class="timer-bar"><i style="width:${total ? (1 - left / total) * 100 : 0}%"></i></div>`;
    el.timers.appendChild(card);
    t.node = card;
    if (t.flash) setTimeout(() => { t.flash = false; card.classList.remove('done'); }, 1500);
  });
}

function tickTimers() {
  let dirty = false;
  timers.forEach(t => {
    if (!t.run || !t.node) return;
    t.left = Math.max(0, t.left - .25);
    const total = t.total || durationOf(t);
    t.node.querySelector('.t-left').textContent = mmss(Math.ceil(t.left));
    t.node.querySelector('.timer-bar i').style.width = (1 - t.left / total) * 100 + '%';
    if (t.left <= 0) {
      t.run = false; t.flash = true; dirty = true; chime();
      window.dispatchEvent(new CustomEvent('mbm:toast', { detail:{
        text: t.id === 'warm' ? 'Подогрев закончился — хлеб пора вынимать из формы.' : t.id === 'cool' ? 'Хлеб остыл. Можно резать.' : 'Ржаной хлеб дозрел — снимайте полотенце.',
        kind:'ok' } }));
    }
  });
  if (dirty) renderTimers();
}

export function startTimer(id) {
  const t = timers.find(x => x.id === id);
  if (!t) return;
  t.total = durationOf(t);
  t.left = t.total;
  t.run = true;
  renderTimers();
}

/* ---------- инициализация ---------- */
export function initPanel() {
  Object.assign(el, {
    lcd:$('#lcd'), ind:$('#lcdInd'), prog:$('#lcdProg'), time:$('#lcdTime'), note:$('#lcdNote'),
    bar:$('#lcdBar'), log:$('#log'), tools:$('#tools'), target:$('#panelTarget'), play:$('#tPlay'),
    timers:$('#timers'), tWeight:$('#tWeight'), tCrust:$('#tCrust'), tDelay:$('#tDelay'),
    tDelayVal:$('#tDelayVal'), tProgram:$('#tProgram'),
    tProgTime:$('#tProgTime'), tProgTimeVal:$('#tProgTimeVal'), tProgTimeHint:$('#tProgTimeHint'),
    panelRoot:$('#lcd').closest('.panel')
  });

  el.tProgram.innerHTML = PROGRAMS.map(p => `<option value="${p.n}">${p.n}. ${p.name}</option>`).join('');
  el.tProgram.value = String(panel.program);

  el.panelRoot.addEventListener('click', e => {
    const b = e.target.closest('[data-key]');
    if (!b || b.disabled) return;
    press(b.dataset.key);
  });

  el.tProgram.addEventListener('change', () => {
    panel.program = +el.tProgram.value;
    panel.stage = 0; panel.stageMin = 0;
    savePanel(); lcd();
    const p = prog(panel.program);
    log(`Программа выбрана вручную: ${p.n}. ${esc(p.name)}`);
    window.dispatchEvent(new CustomEvent('mbm:program', { detail:p.n }));
  });

  el.tWeight.addEventListener('click', e => {
    const b = e.target.closest('[data-w]');
    if (!b || b.disabled) return;
    panel.weight = +b.dataset.w; savePanel(); lcd(); clickSound();
    log(`<b>РАЗМЕР</b> → ${panel.weight} г`, true);
  });

  el.tCrust.addEventListener('click', e => {
    const b = e.target.closest('[data-c]');
    if (!b || b.disabled) return;
    panel.crust = b.dataset.c; savePanel(); lcd(); clickSound();
    log(`<b>КОРОЧКА</b> → ${CRUSTS[panel.crust]}`, true);
  });

  const setDelay = v => { panel.delay = Math.max(0, Math.min(780, v)); savePanel(); lcd(); };
  el.tDelay.addEventListener('input', () => setDelay(+el.tDelay.value));
  $('#tDelayMinus').addEventListener('click', () => setDelay(panel.delay - 30));
  $('#tDelayPlus').addEventListener('click', () => setDelay(panel.delay + 30));

  const setProgTime = v => {
    const val = Math.max(10, Math.min(300, Math.round(v)));
    setting('times', { ...get().settings.times, [curKey()]: val });
    lcd();
  };
  el.tProgTime.addEventListener('input', () => setProgTime(+el.tProgTime.value));
  $('#tProgTimeMinus').addEventListener('click', () => setProgTime((curMinutes() ?? 180) - 5));
  $('#tProgTimePlus').addEventListener('click', () => setProgTime((curMinutes() ?? 180) + 5));

  const s = get().settings;
  const speed = $('#tSpeed'), warm = $('#tWarm'), cool = $('#tCool'), hints = $('#tHints'), theme = $('#tTheme');
  speed.value = s.speed; warm.value = s.warm; cool.value = s.cool; hints.checked = s.hints; theme.value = s.theme;
  $('#tSpeedVal').textContent = (+s.speed).toFixed(1) + '×';
  $('#tWarmVal').textContent = s.warm + ' мин';
  $('#tCoolVal').textContent = s.cool + ' мин';

  speed.addEventListener('input', () => { setting('speed', +speed.value); $('#tSpeedVal').textContent = (+speed.value).toFixed(1) + '×'; });
  warm.addEventListener('input', () => { setting('warm', +warm.value); $('#tWarmVal').textContent = warm.value + ' мин'; const t = timers.find(x => x.id === 'warm'); if (!t.run) { t.total = 0; t.left = 0; } renderTimers(); });
  cool.addEventListener('input', () => { setting('cool', +cool.value); $('#tCoolVal').textContent = cool.value + ' мин'; const t = timers.find(x => x.id === 'cool'); if (!t.run) { t.total = 0; t.left = 0; } renderTimers(); });
  hints.addEventListener('change', () => { setting('hints', hints.checked); el.note.style.display = hints.checked ? '' : 'none'; el.log.style.display = hints.checked ? '' : 'none'; });
  theme.addEventListener('change', () => window.dispatchEvent(new CustomEvent('mbm:theme', { detail:theme.value })));

  $('#tReset').addEventListener('click', () => {
    if (playing) cancelPlay = true;
    panel = { program:1, weight:900, crust:'medium', delay:0, stage:0, stageMin:0 };
    running = false;
    savePanel();
    el.bar.style.width = '0%';
    lcd();
    log('Пульт сброшен: программа 1, 900 г, средняя корочка');
  });
  $('#tRandom').addEventListener('click', () => window.dispatchEvent(new CustomEvent('mbm:random')));
  $('#tCopy').addEventListener('click', () => window.dispatchEvent(new CustomEvent('mbm:copyplan')));
  el.play.addEventListener('click', () => { playing ? (cancelPlay = true) : play(); });

  el.timers.addEventListener('click', e => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    const t = timers.find(x => x.id === b.dataset.t);
    if (!t) return;
    const a = b.dataset.a;
    if (a === 'toggle') {
      if (t.run) t.run = false;
      else {
        if (!t.left || t.left <= 0) { t.total = durationOf(t); t.left = t.total; }
        else t.total = t.total || durationOf(t);
        t.run = true;
      }
      clickSound();
    }
    if (a === 'reset') { t.run = false; t.total = durationOf(t); t.left = t.total; }
    if (a === 'minus' || a === 'plus') {
      const d = a === 'plus' ? 300 : -300;
      t.total = Math.max(60, (t.total || durationOf(t)) + d);
      t.left = Math.max(0, Math.min(t.total, (t.left || durationOf(t)) + d));
    }
    renderTimers();
  });

  el.note.style.display = s.hints ? '' : 'none';
  el.log.style.display = s.hints ? '' : 'none';
  renderTimers();
  lcd();
  log('Пульт готов. Времена программ — с дисплея твоей хлебопечки.');
  setInterval(tickTimers, 250);
  setInterval(() => { if (!playing) lcd(); }, 30000);
}

export function syncThemeSelect(theme) {
  const t = $('#tTheme');
  if (t) t.value = theme;
}