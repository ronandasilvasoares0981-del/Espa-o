// Pontos por nível. Como no RPG Multiversal, o mestre soma os pontos quando o nível sobe e anota onde foram gastos.
// Números da mesa: dá para mudar aqui (vale para todos) ou em "Editar" na aba Pontos (vale só para aquela ficha).
import { cleanLevel } from './level.js';

export const PER_LEVEL = { attr: 1, up: 1 }; // pontos de Atributo e de Upgrade a cada nível
/** Total de Upgrade para uma skill ou talento chegar em cada rank. Para melhorar, paga só a diferença. */
export const RANK_COST = { F: 0, E: 1, D: 1, C: 2, B: 2, A: 3, S: 5 };
const RANKS = Object.keys(RANK_COST);
const MAX_LOG = 200;

const whole = (v) => Math.min(999999, Math.max(0, Math.trunc(Number(v)) || 0));
const rate = (v, d) => (Number.isFinite(v) ? whole(v) : d);

/** Caderno limpo. Ficha sem caderno começa no nível 1 e sem pontos, então tudo que ela já subiu fica para somar. */
export function readPoints(p) {
  return {
    level: cleanLevel(p?.level),
    attr: whole(p?.attr),
    up: whole(p?.up),
    perAttr: rate(p?.perAttr, PER_LEVEL.attr),
    perUp: rate(p?.perUp, PER_LEVEL.up),
    log: Array.isArray(p?.log) ? p.log.filter((x) => x && x.id && x.text) : [],
  };
}
export const addNote = (p, text, id, at) => ({ ...p, log: [{ id, at, text }, ...p.log].slice(0, MAX_LOG) });

/** Níveis que já subiram na ficha e ainda não viraram pontos. */
export function pendingPoints(data) {
  const p = readPoints(data?.points);
  const to = cleanLevel(data?.level);
  const n = to - p.level;
  return n > 0 ? { from: p.level, to, attr: n * p.perAttr, up: n * p.perUp } : null;
}
export function countPoints(data, id, at) {
  const p = readPoints(data?.points);
  const w = pendingPoints(data);
  if (!w) return p;
  return addNote({ ...p, level: w.to, attr: p.attr + w.attr, up: p.up + w.up }, `Nível ${w.from} → ${w.to}: +${w.attr} de Atributo e +${w.up} de Upgrade`, id, at);
}

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Gasta 1 ponto para somar 1 em um atributo. Devolve null se faltar ponto ou se o atributo já estiver no máximo. */
export function spendAttr(data, key, label, id, at) {
  const p = readPoints(data.points);
  const now = Number(data.attrs[key]) || 0;
  if (p.attr < 1 || now >= data.attrMax[key]) return null;
  return { attrs: { ...data.attrs, [key]: now + 1 }, points: addNote({ ...p, attr: p.attr - 1 }, `−1 de Atributo: ${label} ${now} → ${now + 1}`, id, at) };
}

/** Próximo rank e quanto custa; null no último rank. */
export function nextRankCost(rank) {
  const from = RANK_COST[rank] === undefined ? 'F' : rank;
  const to = RANKS[RANKS.indexOf(from) + 1];
  return to ? { from, to, cost: RANK_COST[to] - RANK_COST[from] } : null;
}
/** Skills e talentos que ainda podem subir de rank. */
export const upgradable = (data) => ['skills', 'talentos'].flatMap((list) => (data.lists?.[list] || []).map((s) => {
  const next = nextRankCost(s.rank);
  return next ? { id: s.id, list, name: s.name || 'Sem nome', ...next } : null;
})).filter(Boolean);
/** Caderno depois de pagar a subida de rank; null se faltar ponto. */
export function spendUpgrade(data, item, id, at) {
  const p = readPoints(data.points);
  if (p.up < item.cost) return null;
  return addNote({ ...p, up: p.up - item.cost }, `${item.cost ? `−${item.cost}` : 'Sem custo'} de Upgrade: ${item.name} ${item.from} → ${item.to}`, id, at);
}
