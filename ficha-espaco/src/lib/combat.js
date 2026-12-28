// Regras do painel de combate: fila, valores digitados, dano e custo das skills.
import { ALL_BARS, effectiveAttrs, effectiveBars, stepBar } from './sheet.js';
import { roll } from './dice.js';

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const barLabel = (key) => ALL_BARS.find((b) => b.key === key)?.label || key;

// ---------- fila ----------
export const emptyCombat = () => ({ round: 1, turn: 0, entries: [] });
const started = (st) => st.round > 1 || st.turn > 0;

/** Troca a fila sem mudar de quem é a vez. Antes de a luta começar, a vez é do primeiro. */
function withEntries(st, entries) {
  if (!started(st)) return { ...st, entries };
  const who = st.entries[st.turn]?.character_id;
  const at = entries.findIndex((e) => e.character_id === who);
  return { ...st, entries, turn: at >= 0 ? at : Math.min(st.turn, Math.max(0, entries.length - 1)) };
}
export const sortByInit = (st) => withEntries(st, st.entries.slice().sort((a, b) => (Number(b.init) || 0) - (Number(a.init) || 0)));
export function moveEntry(st, id, dir) {
  const i = st.entries.findIndex((e) => e.character_id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= st.entries.length) return st;
  const list = st.entries.slice();
  [list[i], list[j]] = [list[j], list[i]];
  return withEntries(st, list);
}
/** Põe no fim da fila quem ainda não está nela. */
export function addEntries(st, ids) {
  const has = new Set(st.entries.map((e) => e.character_id));
  const fresh = [...new Set(ids)].filter((id) => !has.has(id));
  return fresh.length ? { ...st, entries: [...st.entries, ...fresh.map((id) => ({ character_id: id, init: 0 }))] } : st;
}
/** Tira alguém da luta. Se era a vez dele, passa para o próximo; se ele era o último, começa outra rodada. */
export function dropEntry(st, id) {
  const at = st.entries.findIndex((e) => e.character_id === id);
  if (at < 0) return st;
  const entries = st.entries.filter((e) => e.character_id !== id);
  if (!entries.length) return { ...st, entries, turn: 0 };
  if (at < st.turn) return { ...st, entries, turn: st.turn - 1 };
  if (st.turn >= entries.length) return { round: st.round + 1, turn: 0, entries };
  return { ...st, entries };
}
export function nextTurn(st, dir) {
  const n = st.entries.length;
  if (!n) return st;
  const turn = st.turn + dir;
  if (turn >= n) return { ...st, turn: 0, round: st.round + 1 };
  if (turn < 0) return st.round > 1 ? { ...st, turn: n - 1, round: st.round - 1 } : st;
  return { ...st, turn };
}
/** Rola 1d20 (+ atributo real, com os estados) para cada um e arruma a fila. sheets: Map id -> ficha. */
export function rollInitiative(st, sheets, attr, rng = Math.random) {
  const entries = st.entries.map((e) => {
    const d = sheets.get(e.character_id);
    if (!d) return e;
    return { ...e, init: roll(attr ? `1d20+${attr}` : '1d20', effectiveAttrs(d), rng).total };
  });
  return sortByInit({ ...st, entries });
}

// ---------- valores ----------
const MAX_AMOUNT = 999999;
const MULT = { k: 1e3, mil: 1e3, mi: 1e6 };
/** "12", "1.500", "1,5 mil", "2k" -> número inteiro. Devolve 0 se não der para entender. */
export function parseAmount(text) {
  const m = /^(\d+(?:[.,]\d+)*)\s*(k|mil|mi)?$/.exec(fold(text).trim());
  if (!m) return 0;
  let n;
  if (/^\d{1,3}([.,]\d{3})+$/.test(m[1])) n = Number(m[1].replace(/[.,]/g, ''));
  else if (/^\d+$/.test(m[1])) n = Number(m[1]);
  else if (m[2] && /^\d+[.,]\d+$/.test(m[1])) n = Number(m[1].replace(',', '.'));
  else return 0; // "2,5" sozinho: as barras só têm números inteiros
  return Math.min(MAX_AMOUNT, Math.round(n * (MULT[m[2]] || 1)));
}

// ---------- barras ----------
/** Muda uma ou mais barras de uma vez. Devolve as barras novas e o que mudou de fato (para o registro e o desfazer). */
export function changeBars(data, deltas) {
  const caps = effectiveBars(data);
  const bars = {};
  const done = [];
  Object.entries(deltas).forEach(([key, delta]) => {
    if (!delta) return;
    const old = data.bars[key];
    const next = stepBar(key, old, delta, caps[key].max);
    const real = next.cur - caps[key].cur;
    if (!real && next.max === old.max) return;
    bars[key] = next;
    done.push({ key, delta: real, ...(next.max !== old.max ? { max: old.max } : {}) });
  });
  return { bars, done };
}
/** Desfaz o que changeBars fez, sem apagar o que aconteceu depois. */
export function undoBars(data, done) {
  const { bars } = changeBars(data, Object.fromEntries(done.map((x) => [x.key, -x.delta])));
  done.forEach((x) => {
    if (x.max === undefined) return;
    const now = bars[x.key] || data.bars[x.key];
    bars[x.key] = { ...now, max: x.max, cur: Math.min(now.cur, x.max) };
  });
  return bars;
}
/** Dano normal: gasta o Escudo primeiro e o resto sai do Sangue. */
export function splitDamage(data, n) {
  const shield = Math.min(effectiveBars(data).escudo.cur, n);
  return { escudo: -shield, sangue: -(n - shield) };
}
/** Junta dois ajustes seguidos na mesma barra (vários cliques em −1 viram uma linha só). null = não combinam. */
export function joinDone(old, now) {
  if (old.length !== 1 || now.length !== 1 || old[0].key !== now[0].key || now[0].max !== undefined) return null;
  return [{ ...old[0], delta: old[0].delta + now[0].delta }];
}
export const doneText = (done) => done.map((x) => `${x.delta < 0 ? '−' : '+'}${Math.abs(x.delta)} ${barLabel(x.key)}`).join(', ');

// ---------- custo das skills ----------
const RESOURCES = [
  ['mana', /\b(mana|mp|energia|magiculas?)\b/],
  ['sangue', /\b(sangue|vida|hp|pv)\b/],
  ['resistencia', /\b(resistencia|res|stamina|folego)\b/],
  ['insanidade', /\b(insanidade|sanidade)\b/],
  ['escudo', /\b(escudo|barreira)\b/],
];
const resourceOf = (t) => RESOURCES.find(([, re]) => re.test(t))?.[0];
/**
 * Lê o campo Custo: "10", "10 de mana", "10% da mana", "5 mana + 3 sangue", "Mana: 10".
 * Número sem nome é Mana. Insanidade como custo SOBE; as outras descem.
 * Devolve { deltas: {mana: -10}, other: ['1 munição'] }; `other` é o que o painel não sabe descontar.
 */
export function skillCost(text, ebars) {
  const deltas = {};
  const other = [];
  String(text || '').split(/\s*(?:\+|;|,\s)\s*|\s+e\s+/i).filter((p) => p.trim()).forEach((part) => {
    const m = /^([^\d]*)(\d+(?:[.,]\d+)*)\s*(%|(?:k|mil|mi)(?![a-z]))?\s*(.*)$/.exec(fold(part).trim());
    const before = m?.[1].replace(/[:\s-]+$/, '').trim() || '';
    const after = m?.[4].trim() || '';
    const named = m && resourceOf(`${before} ${after}`);
    const plain = m && /^(custo|custa|gasta)?$/.test(before) && /^($|[(/.]|por |a cada )/.test(after);
    const key = named || (plain ? 'mana' : '');
    if (!key || /^d\d/.test(after)) { other.push(part.trim()); return; }
    const pct = Number(m[2].replace(',', '.')) || 0;
    const n = m[3] === '%' ? Math.round((ebars[key].max * pct) / 100) : parseAmount(m[2] + (m[3] || ''));
    if (n > 0) deltas[key] = (deltas[key] || 0) + (key === 'insanidade' ? n : -n);
    else other.push(part.trim());
  });
  return { deltas, other };
}
/** Skills e talentos da ficha que têm algum custo que o painel sabe descontar. */
export function usableSkills(data) {
  const ebars = effectiveBars(data);
  return ['skills', 'talentos'].flatMap((list) => (data.lists?.[list] || []).map((s) => {
    const cost = skillCost(s.extra, ebars);
    const short = Object.entries(cost.deltas).filter(([k, v]) => v < 0 && ebars[k].cur < -v).map(([k]) => k);
    return { id: s.id, name: s.name || 'Sem nome', rank: s.rank || '', list, ...cost, short };
  })).filter((s) => Object.keys(s.deltas).length);
}
export const costText = (deltas) => Object.entries(deltas).map(([k, v]) => `${v < 0 ? '−' : '+'}${Math.abs(v)} ${barLabel(k)}`).join(', ');
