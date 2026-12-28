// Busca, filtro e ordem das fichas no painel do mestre.
import { ATTRS, NPC_KINDS, catInfo, normalizeSheet, npcKind } from './sheet.js';
import { MAX_XP } from './level.js';

const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** A ficha tem todas as palavras da busca? Procura no nome, player, rank, raça, profissões, categoria e tipo. */
export function sheetMatches(c, q) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const i = c.data?.info || {};
  const text = fold([c.name, i.player, i.rank, i.race, i.professions, catInfo(c.category).label, c.is_npc ? npcKind(c.data).label : ''].join(' '));
  return words.every((w) => text.includes(w));
}

export const KIND_FILTERS = [['', 'Todos'], ['player', 'Só players'], ['mestre', 'Só do mestre'], ...NPC_KINDS.map((k) => [k.id, `Só ${k.label}`])];
export const kindMatches = (c, kind) => {
  if (!kind) return true;
  if (kind === 'player') return !c.is_npc;
  if (kind === 'mestre') return c.is_npc;
  return c.is_npc && npcKind(c.data).id === kind;
};

export const totalAttrs = (d) => ATTRS.reduce((a, x) => a + d.attrs[x.key], 0);
const BY = {
  status: totalAttrs,
  sangue: (d) => d.bars.sangue.max,
  mana: (d) => d.bars.mana.max,
  moedas: (d) => d.coins,
  nivel: (d) => d.level + d.xp / (MAX_XP + 1),
};
export const SORTS = [['recentes', 'Mais recentes'], ['nome', 'Nome (A a Z)'], ['nivel', 'Maior nível'], ['status', 'Mais atributos'], ['sangue', 'Mais Sangue'], ['mana', 'Mais Mana'], ['moedas', 'Mais moedas']];
export const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR');

/** Ordena uma cópia. Empate mantém a ordem de chegada (mais recentes primeiro). */
export function sortSheets(list, by) {
  if (by === 'nome') return list.slice().sort(byName);
  if (!BY[by]) return list;
  return list.map((c) => ({ c, v: BY[by](normalizeSheet(c.data, c.category)) })).sort((a, b) => b.v - a.v).map((x) => x.c);
}
