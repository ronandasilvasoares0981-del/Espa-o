import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveBars, newSheet, normalizeSheet, shownBars, stepBar } from '../src/lib/sheet.js';
import { addEntries, changeBars, dropEntry, joinDone, moveEntry, nextTurn, parseAmount, rollInitiative, skillCost, sortByInit, splitDamage, undoBars, usableSkills } from '../src/lib/combat.js';
import { kindMatches, sheetMatches, sortSheets } from '../src/lib/roster.js';
import { adaptPlan, applyAdapt, restoreAdapt } from '../src/lib/adapt.js';

const sheet = (patch = {}) => normalizeSheet({ ...newSheet('humano'), ...patch });
const bars = (b) => ({ ...newSheet().bars, ...b });
const q = (...l) => l.map(([character_id, init]) => ({ character_id, init }));
const ids = (st) => st.entries.map((e) => e.character_id).join('');

test('escudo é opcional, não fica negativo e ganha limite ao ser dado', () => {
  const d = sheet();
  assert.deepEqual(d.bars.escudo, { cur: 0, max: 0 });
  assert.equal(shownBars(d.bars).some((b) => b.key === 'escudo'), false);
  assert.deepEqual(stepBar('escudo', d.bars.escudo, 8), { cur: 8, max: 8 });
  assert.equal(stepBar('escudo', { cur: 3, max: 8 }, -10).cur, 0);
  assert.equal(shownBars({ escudo: { cur: 0, max: 8 } })[0].key, 'escudo');
  assert.deepEqual(normalizeSheet({ bars: { sangue: { cur: 5, max: 9 } } }).bars.escudo, { cur: 0, max: 0 }, 'ficha antiga');
});

test('buff de máximo deixa curar acima do base; debuff limita', () => {
  const buff = { id: '1', type: 'buff', name: 'x', mods: [{ target: 'sangue', kind: 'flat', value: 15 }] };
  const d = sheet({ effects: [buff] });
  const up = changeBars(d, { sangue: 99 });
  assert.equal(up.bars.sangue.cur, 45);
  assert.equal(sheet({ effects: [buff], bars: up.bars }).bars.sangue.cur, 45);
  assert.equal(sheet({ bars: up.bars }).bars.sangue.cur, 30, 'sem o buff volta ao base');
  const weak = sheet({ effects: [{ ...buff, mods: [{ target: 'sangue', kind: 'flat', value: -10 }] }] });
  assert.equal(changeBars(weak, { sangue: -5 }).bars.sangue.cur, 15);
});

test('dano gasta o escudo primeiro e dá para desfazer', () => {
  const d = sheet({ bars: bars({ escudo: { cur: 5, max: 10 } }) });
  assert.deepEqual(splitDamage(d, 12), { escudo: -5, sangue: -7 });
  assert.equal(splitDamage(d, 3).escudo, -3);
  const hit = changeBars(d, splitDamage(d, 12));
  const after = sheet({ bars: { ...d.bars, ...hit.bars } });
  assert.equal(after.bars.sangue.cur, 23);
  assert.deepEqual({ ...after.bars, ...undoBars(after, hit.done) }, d.bars);
  const given = changeBars(sheet(), { escudo: 6 });
  const shielded = sheet({ bars: { ...sheet().bars, ...given.bars } });
  assert.deepEqual(undoBars(shielded, given.done).escudo, { cur: 0, max: 0 });
});

test('valores digitados', () => {
  assert.equal(parseAmount('12'), 12);
  assert.equal(parseAmount('1.500'), 1500);
  assert.equal(parseAmount('1,5 mil'), 1500);
  assert.equal(parseAmount('2k'), 2000);
  ['2,5', 'abc', '', '-3', '1d6'].forEach((x) => assert.equal(parseAmount(x), 0, x));
});

test('custo das skills', () => {
  const eb = effectiveBars(sheet({ bars: bars({ mana: { cur: 50, max: 50 } }) }));
  const cost = (t) => skillCost(t, eb);
  assert.deepEqual(cost('10').deltas, { mana: -10 });
  assert.deepEqual(cost('Mana: 10').deltas, { mana: -10 });
  assert.deepEqual(cost('10% da mana').deltas, { mana: -5 });
  assert.deepEqual(cost('5 de mana + 3 de sangue').deltas, { mana: -5, sangue: -3 });
  assert.deepEqual(cost('4 mana e 2 Insanidade').deltas, { mana: -4, insanidade: 2 });
  assert.deepEqual(cost('3 por turno').deltas, { mana: -3 });
  assert.deepEqual(cost('1 munição + 5 mana'), { deltas: { mana: -5 }, other: ['1 munição'] });
  assert.deepEqual(joinDone([{ key: 'mana', delta: -1 }], [{ key: 'mana', delta: -5 }]), [{ key: 'mana', delta: -6 }]);
  assert.equal(joinDone([{ key: 'mana', delta: -1 }], [{ key: 'sangue', delta: -5 }]), null);
  assert.deepEqual(cost('2 turnos').deltas, {});
  assert.deepEqual(cost('1d6 de sangue').deltas, {});
  assert.deepEqual(cost('Passiva').deltas, {});
  const d = sheet({ lists: { ...newSheet().lists, skills: [{ id: 'a', name: 'Raio', extra: '12' }, { id: 'b', name: 'Olhar', extra: '' }] } });
  const u = usableSkills(d);
  assert.equal(u.length, 1);
  assert.deepEqual(u[0].short, ['mana'], 'só tem 10 de mana');
});

test('fila: quem está na vez continua na vez', () => {
  const st = { round: 2, turn: 1, entries: q(['a', 5], ['b', 10], ['c', 15]) };
  const s = sortByInit(st);
  assert.equal(ids(s), 'cba'); assert.equal(s.turn, 1);
  assert.equal(moveEntry(st, 'b', -1).turn, 0);
  assert.equal(sortByInit({ round: 1, turn: 0, entries: st.entries }).turn, 0, 'antes de começar vale o primeiro');
  assert.equal(dropEntry(st, 'a').turn, 0, 'tirar quem já agiu não pula ninguém');
  assert.equal(dropEntry(st, 'b').turn, 1);
  assert.deepEqual({ ...dropEntry({ ...st, turn: 2 }, 'c'), entries: 0 }, { round: 3, turn: 0, entries: 0 });
  assert.equal(addEntries(st, ['a']), st);
  assert.equal(ids(addEntries(st, ['d', 'd', 'a'])), 'abcd');
  assert.deepEqual([nextTurn({ ...st, turn: 2 }, 1).round, nextTurn({ ...st, turn: 0 }, -1).turn], [3, 2]);
  const first = { ...st, round: 1, turn: 0 };
  assert.equal(nextTurn(first, -1), first);
});

test('rolar iniciativa soma o atributo e ordena', () => {
  const st = { round: 1, turn: 0, entries: q(['a', 0], ['b', 0], ['x', 7]) };
  const sheets = new Map([['a', sheet({ attrs: { fisico: 1, foco: 0, mental: 0 } })], ['b', sheet({ attrs: { fisico: 9, foco: 0, mental: 0 } })]]);
  const s = rollInitiative(st, sheets, 'fisico', () => 0.45);
  assert.deepEqual(s.entries.map((e) => e.init), [19, 11, 7]);
  assert.equal(ids(s), 'bax');
  assert.equal(rollInitiative(st, sheets, '', () => 0.45).entries[0].init, 10);
});

test('busca, filtro e ordem das fichas', () => {
  const c = (name, is_npc, data = {}, category = 'alien') => ({ id: name, name, is_npc, category, data });
  const boss = c('Rainha', true, { npcKind: 'boss', attrs: { fisico: 9 } });
  const npc = c('Zé', true);
  const pl = c('Ana', false, { info: { player: 'João' }, coins: 5 });
  assert.equal(sheetMatches(pl, 'joao ana'), true);
  assert.equal(sheetMatches(boss, 'boss alien'), true);
  assert.equal(sheetMatches(pl, 'npc'), false);
  assert.deepEqual([boss, npc, pl].map((x) => kindMatches(x, 'npc')), [false, true, false]);
  assert.deepEqual([boss, npc, pl].map((x) => kindMatches(x, 'mestre')), [true, true, false]);
  assert.equal(sortSheets([npc, pl, boss], 'status')[0].name, 'Rainha');
  assert.equal(sortSheets([npc, pl, boss], 'moedas')[0].name, 'Ana');
  assert.deepEqual(sortSheets([npc, pl, boss], 'nome').map((x) => x.name), ['Ana', 'Rainha', 'Zé']);
});

test('adaptar ao grupo parte sempre do original e volta atrás', () => {
  const hero = sheet({ attrs: { fisico: 10, foco: 10, mental: 10 } });
  const npc = sheet({ npcKind: 'boss', attrs: { fisico: 6, foco: 3, mental: 0 } });
  const p = adaptPlan(npc, [hero, hero]);
  assert.deepEqual(p.bars.sangue, { cur: 60, max: 60 }, 'boss: soma do grupo');
  assert.ok(p.attrs.fisico > p.attrs.foco && p.attrs.foco > p.attrs.mental, 'mantém o ponto forte');
  const once = applyAdapt(npc, p);
  assert.deepEqual(adaptPlan(once, [hero, hero]), p, 'adaptar de novo dá o mesmo');
  assert.deepEqual(restoreAdapt(applyAdapt(once, adaptPlan(once, [hero], { diff: 'dificil' }))), npc);
  const creature = { ...npc, npcKind: 'criatura' };
  assert.equal(adaptPlan(creature, [hero, hero]).bars.sangue.max, 30, 'criatura: média de um player');
  assert.equal(adaptPlan(creature, [hero], { damage: 12 }).bars.sangue.max, 36);
  assert.equal(adaptPlan(npc, [hero, hero], { damage: 10, hits: 5 }).bars.sangue.max, 50);
  assert.equal(adaptPlan(npc, []), null);
});
