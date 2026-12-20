import { RECIPES, GUIDE, PANTRY_DEFAULT, ingredientsOf, isHome } from './recipes.js';

const KEY = 'mbm900:v5';
const clone = o => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

const seedCustom = {
  id:'c-seed', cat:'mine', kind:'bread', custom:true, title:'Мой хлеб на каждый день',
  program:1, weights:[900], defaultWeight:900, tags:['мой рецепт','бюджет'],
  tip:'Базовая формула: 500 г муки на 340 мл воды. Если тесто мажется по форме — плюс 10 г муки, если сухое — плюс 10 мл воды.',
  ingredients:{ 900:[['Вода','340 мл'],['Растительное масло','20 г'],['Соль','8 г'],['Сахар','16 г'],['Пшеничная мука','500 г'],['Дрожжи','3 г']] }
};

function seedList() {
  const items = [];
  ['e-oat-flax','h-kefir'].forEach(id => {
    const r = RECIPES.find(x => x.id === id);
    if (!r) return;
    ingredientsOf(r, r.defaultWeight).forEach(([name, amount]) => {
      if (isHome(name, PANTRY_DEFAULT)) return;
      const hit = items.find(i => i.name.toLowerCase() === name.toLowerCase());
      if (hit) {
        if (amount && !hit.amounts.includes(amount)) hit.amounts.push(amount);
        if (!hit.recipes.includes(r.title)) hit.recipes.push(r.title);
      } else {
        items.push({ key:'k' + items.length, name, amounts:amount ? [amount] : [], recipes:[r.title], bought:false });
      }
    });
  });
  return items;
}

const initial = () => ({
  settings:{ theme:'bread', font:1, sound:true, hints:true, speed:1, warm:60, cool:25, times:{} },
  favorites:['m-basic','e-rye'],
  custom:[clone(seedCustom)],
  hidden:[],
  order:[],
  pantry:[...PANTRY_DEFAULT],
  list:seedList(),
  added:['e-oat-flax','h-kefir'],
  views:[{ id:'v1', name:'Бюджет на неделю', cat:'home', q:'мука', sort:'presses' }],
  ui:{ cat:'all', q:'', sort:'custom', program:0 }
});

const GUIDE_IDS = new Set(GUIDE.map(g => g.id));

function load() {
  const base = initial();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) || {};
    const merged = {
      ...base, ...p,
      settings:{ ...base.settings, ...(p.settings || {}) },
      ui:{ ...base.ui, ...(p.ui || {}) },
      pantry:Array.isArray(p.pantry) ? p.pantry : base.pantry,
      list:Array.isArray(p.list) ? p.list : base.list,
      custom:Array.isArray(p.custom) ? p.custom : base.custom,
      favorites:Array.isArray(p.favorites) ? p.favorites : base.favorites,
      views:Array.isArray(p.views) ? p.views : base.views,
      hidden:Array.isArray(p.hidden) ? p.hidden : [],
      order:Array.isArray(p.order) ? p.order : [],
      added:Array.isArray(p.added) ? p.added : []
    };
    merged.favorites = merged.favorites.filter(id => !GUIDE_IDS.has(id));
    return merged;
  } catch {
    return base;
  }
}

let state = load();
const subs = new Set();
let undoStack = [];

const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
const emit = () => { persist(); subs.forEach(f => f(state)); };

export const subscribe = fn => { subs.add(fn); return () => subs.delete(fn); };
export const get = () => state;

export function update(fn, { silent = false } = {}) {
  fn(state);
  silent ? persist() : emit();
}
export function replace(next) { state = next; emit(); }

export function allRecipes() {
  const built = RECIPES.filter(r => !state.hidden.includes(r.id));
  const guide = GUIDE.filter(r => !state.hidden.includes(r.id));
  return [...built, ...state.custom, ...guide];
}
export function byId(id) { return allRecipes().find(r => r.id === id); }

/* ---------- отмена destructive-действий ---------- */
function snapshot(label) {
  undoStack.push({
    label,
    data:clone({
      list:state.list, added:state.added, custom:state.custom,
      hidden:state.hidden, favorites:state.favorites, order:state.order
    })
  });
  if (undoStack.length > 20) undoStack.shift();
}
export function undo() {
  const last = undoStack.pop();
  if (!last) return null;
  Object.assign(state, last.data);
  emit();
  return last.label;
}
export const canUndo = () => undoStack.length > 0;

/* ---------- избранное ---------- */
export function toggleFav(id) {
  const r = byId(id);
  if (!r || r.cat === 'guide') return false;
  update(s => {
    s.favorites = s.favorites.includes(id) ? s.favorites.filter(x => x !== id) : [...s.favorites, id];
  });
  return state.favorites.includes(id);
}

/* ---------- порядок карточек ---------- */
export function orderedIds() {
  const ids = allRecipes().map(r => r.id);
  if (!state.order.length) return ids;
  return [...state.order.filter(i => ids.includes(i)), ...ids.filter(i => !state.order.includes(i))];
}
export function moveItem(id, toId) {
  update(s => {
    const base = orderedIds();
    const from = base.indexOf(id), to = base.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return;
    base.splice(to, 0, base.splice(from, 1)[0]);
    s.order = base;
  });
}
export function nudge(id, dir) {
  const ids = orderedIds();
  const i = ids.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return false;
  moveItem(id, ids[j]);
  return true;
}

/* ---------- CRUD рецептов ---------- */
export function saveRecipe(rec) {
  snapshot('сохранение рецепта');
  update(s => {
    const i = s.custom.findIndex(r => r.id === rec.id);
    if (i >= 0) s.custom[i] = rec; else s.custom.unshift(rec);
    s.order = [rec.id, ...s.order.filter(x => x !== rec.id)];
  });
}
export function deleteRecipes(ids) {
  snapshot('удаление');
  update(s => {
    const customIds = new Set(s.custom.map(r => r.id));
    s.custom = s.custom.filter(r => !ids.includes(r.id));
    s.hidden = [...new Set([...s.hidden, ...ids.filter(id => !customIds.has(id))])];
    s.favorites = s.favorites.filter(id => !ids.includes(id));
    s.added = s.added.filter(id => !ids.includes(id));
    s.order = s.order.filter(id => !ids.includes(id));
  });
}
export function restoreBuiltIn() { update(s => { s.hidden = []; }); }

/* ---------- список покупок ---------- */
function syncAdded() {
  const names = new Set(state.list.flatMap(i => i.recipes));
  state.added = state.added.filter(id => {
    const r = byId(id);
    return r && names.has(r.title);
  });
}

export function addToList(recipes, weightOf = () => null) {
  let added = 0, skipped = 0;
  update(s => {
    recipes.forEach(r => {
      const w = weightOf(r) || r.defaultWeight || null;
      const ing = ingredientsOf(r, w);
      ing.forEach(([name, amount]) => {
        if (isHome(name, s.pantry)) { skipped++; return; }
        const hit = s.list.find(i => i.name.toLowerCase() === name.toLowerCase());
        if (hit) {
          if (amount && !hit.amounts.includes(amount)) hit.amounts.push(amount);
          if (!hit.recipes.includes(r.title)) hit.recipes.push(r.title);
          hit.bought = false;
        } else {
          s.list.push({
            key:'k' + Date.now() + Math.random().toString(36).slice(2, 6),
            name, amounts:amount ? [amount] : [], recipes:[r.title], bought:false
          });
        }
        added++;
      });
      if (ing.length && !s.added.includes(r.id)) s.added.push(r.id);
    });
    syncAdded();
  });
  return { added, skipped };
}

export function addManual(name, amount) {
  update(s => {
    const hit = s.list.find(i => i.name.toLowerCase() === name.toLowerCase());
    if (hit) { if (amount && !hit.amounts.includes(amount)) hit.amounts.push(amount); hit.bought = false; }
    else s.list.push({ key:'k' + Date.now(), name, amounts:amount ? [amount] : [], recipes:['Вручную'], bought:false });
  });
}
export function removeItem(key) {
  snapshot('удаление продукта');
  update(s => { s.list = s.list.filter(i => i.key !== key); syncAdded(); });
}
export function toggleBought(key) {
  update(s => { const i = s.list.find(x => x.key === key); if (i) i.bought = !i.bought; });
}
export function clearList() {
  snapshot('очистка списка');
  update(s => { s.list = []; s.added = []; });
}
export function togglePantry(word) {
  update(s => {
    s.pantry = s.pantry.includes(word) ? s.pantry.filter(w => w !== word) : [...s.pantry, word];
    s.list = s.list.filter(i => !isHome(i.name, s.pantry));
    syncAdded();
  });
}
export function listText() {
  const open = state.list.filter(i => !i.bought);
  const done = state.list.filter(i => i.bought);
  const line = i => `• ${i.name}${i.amounts.length ? ' — ' + i.amounts.join(' + ') : ''}`;
  return ['Список покупок:', ...open.map(line), ...(done.length ? ['', 'Уже куплено:', ...done.map(line)] : [])].join('\n');
}

/* ---------- сохранённые виды ---------- */
export function saveView(name) {
  const v = { id:'v' + Date.now(), name, cat:state.ui.cat, q:state.ui.q, sort:state.ui.sort };
  update(s => { s.views.push(v); });
  return v;
}
export function dropView(id) { update(s => { s.views = s.views.filter(v => v.id !== id); }); }

/* ---------- настройки ---------- */
const SILENT = ['speed','warm','cool','hints'];
export function setting(k, v) { update(s => { s.settings[k] = v; }, { silent:SILENT.includes(k) }); }
export function setUI(patch) { update(s => { Object.assign(s.ui, patch); }, { silent:true }); }

/* ---------- экспорт / импорт / сброс ---------- */
export function exportJSON() {
  return JSON.stringify({ app:'mbm900', version:5, exported:new Date().toISOString(), ...state }, null, 2);
}
export function importJSON(text) {
  const data = JSON.parse(text);
  if (!data || data.app !== 'mbm900') throw new Error('Это не файл пекарни MBM-900');
  snapshot('импорт');
  const base = initial();
  replace({
    ...base, ...data,
    settings:{ ...base.settings, ...(data.settings || {}) },
    ui:{ ...base.ui, ...(data.ui || {}) }
  });
}
export function wipe() { snapshot('сброс приложения'); replace(initial()); }