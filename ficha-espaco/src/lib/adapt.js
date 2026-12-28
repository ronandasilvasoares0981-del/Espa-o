// Ajusta uma criatura, um NPC ou um boss à força do grupo.
// Os números originais ficam em data.adaptBase e toda conta parte deles, então dá para adaptar de novo ou voltar atrás.
import { ATTRS, npcKind } from './sheet.js';

export const DIFFS = [['facil', 'Fácil', 0.7], ['normal', 'Normal', 1], ['dificil', 'Difícil', 1.4]];
const KEYS = ATTRS.map((a) => a.key);
const mean = (l) => (l.length ? l.reduce((a, v) => a + v, 0) / l.length : 0);
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const FIELDS = ['bars', 'attrs', 'attrMax'];
const baseOf = (d) => d.adaptBase || d;
export const isAdapted = (d) => Boolean(d?.adaptBase);

/** Golpes que ele aguenta quando o mestre informa o dano médio: 3 para uma criatura, 4 por player para um boss. */
export const defaultHits = (kind, players) => (kind === 'boss' ? 4 * Math.max(1, players) : 3);

/**
 * team: fichas (normalizadas) de quem vai lutar, pelos valores base, sem estados temporários.
 * Sangue: dano médio × golpes para cair ou, sem dano informado, o Sangue + Escudo do grupo
 *   (criatura e NPC: a média de um player; boss: a soma do grupo).
 * Mana, Resistência e atributos: média do grupo (boss: 25% a mais), mantendo o ponto forte de quem é adaptado.
 */
export function adaptPlan(npc, team, { diff = 'normal', damage = 0, hits = 0 } = {}) {
  if (!team.length) return null;
  const f = DIFFS.find(([k]) => k === diff)?.[2] ?? 1;
  const boss = npcKind(npc).id === 'boss';
  const base = baseOf(npc);
  const g = f * (boss ? 1.25 : 1);
  const life = team.map((t) => t.bars.sangue.max + t.bars.escudo.max);
  const byHits = damage > 0 ? damage * (hits > 0 ? hits : defaultHits(npcKind(npc).id, team.length)) : 0;
  const blood = Math.max(1, Math.round((byHits || (boss ? life.reduce((a, v) => a + v, 0) : mean(life))) * f));
  const pool = (key) => Math.max(1, Math.round(mean(team.map((t) => t.bars[key].max)) * g));
  const shield = Math.round((base.bars.escudo?.max || 0) * (blood / Math.max(1, base.bars.sangue.max)));

  const own = mean(KEYS.map((k) => base.attrs[k]));
  const target = mean(team.flatMap((t) => KEYS.map((k) => t.attrs[k]))) * g;
  const attrs = {};
  const attrMax = {};
  KEYS.forEach((k) => {
    attrs[k] = Math.round(target * (own > 0 ? clamp(base.attrs[k] / own, 0.5, 1.5) : 1));
    attrMax[k] = Math.max(base.attrMax[k], attrs[k]);
  });
  const full = (n) => ({ cur: n, max: n });
  return { bars: { ...base.bars, escudo: full(shield), sangue: full(blood), mana: full(pool('mana')), resistencia: full(pool('resistencia')) }, attrs, attrMax };
}
const pick = (d) => Object.fromEntries(FIELDS.map((k) => [k, d[k]]));
export const applyAdapt = (d, plan) => ({ ...d, ...plan, adaptBase: d.adaptBase || pick(d) });
export const restoreAdapt = (d) => { const { adaptBase, ...rest } = d; return adaptBase ? { ...rest, ...adaptBase } : d; };
