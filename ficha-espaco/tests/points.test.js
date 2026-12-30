import test from 'node:test';
import assert from 'node:assert/strict';
import { countPoints, nextRankCost, pendingPoints, readPoints, spendAttr, spendUpgrade, upgradable } from '../src/lib/points.js';
import { RANKS, newSheet, normalizeSheet } from '../src/lib/sheet.js';
import { RANK_COST } from '../src/lib/points.js';

const sheet = (o = {}) => normalizeSheet({ ...newSheet(), ...o });

test('ficha sem caderno: tudo que ela já subiu fica para somar', () => {
  assert.equal(pendingPoints(sheet()), null);
  assert.deepEqual(pendingPoints(sheet({ level: 4 })), { from: 1, to: 4, attr: 3, up: 3 });
});
test('somar uma vez só, mesmo se o nível for corrigido para baixo e voltar', () => {
  const points = countPoints(sheet({ level: 4 }), 'a', 'hoje');
  assert.deepEqual([points.level, points.attr, points.up, points.log.length], [4, 3, 3, 1]);
  assert.equal(pendingPoints(sheet({ level: 2, points })), null);
  assert.equal(pendingPoints(sheet({ level: 4, points })), null);
  assert.equal(countPoints(sheet({ level: 4, points }), 'b', 'hoje').log.length, 1);
});
test('ganho por nível pode ser mudado na ficha, inclusive para zero', () => {
  assert.deepEqual(pendingPoints(sheet({ level: 3, points: { level: 1, perAttr: 2, perUp: 0 } })), { from: 1, to: 3, attr: 4, up: 0 });
});
test('gastar em atributo respeita os pontos e o máximo', () => {
  const s = sheet({ points: { attr: 1 }, attrs: { fisico: 5, foco: 20, mental: 0 } });
  const r = spendAttr(s, 'fisico', 'Físico', 'x', 'hoje');
  assert.deepEqual([r.attrs.fisico, r.points.attr, r.points.log[0].text], [6, 0, '−1 de Atributo: Físico 5 → 6']);
  assert.equal(spendAttr(s, 'foco', 'Foco', 'x', 'hoje'), null);
  assert.equal(spendAttr({ ...s, points: null }, 'fisico', 'Físico', 'x', 'hoje'), null);
});
test('subir de rank paga só a diferença', () => {
  assert.deepEqual(Object.keys(RANK_COST), RANKS);
  assert.deepEqual(RANKS.map((r) => nextRankCost(r)?.cost), [1, 0, 1, 0, 1, 2, undefined]);
  const s = sheet({ points: { up: 1 }, lists: { skills: [{ id: '1', name: 'Rajada', rank: 'B' }, { id: '2', rank: 'S' }], talentos: [{ id: '3', name: 'Nova', rank: 'A' }] } });
  const [a, b] = upgradable(s);
  assert.equal(upgradable(s).length, 2);
  assert.deepEqual([spendUpgrade(s, a, 'x', 'h').up, spendUpgrade(s, b, 'x', 'h')], [0, null]);
});
test('caderno estragado não quebra a ficha', () => {
  assert.equal(sheet({ points: 'x' }).points, null);
  assert.deepEqual(readPoints({ attr: -3, up: 'x', log: [null, { text: 'sem id' }] }), { level: 1, attr: 0, up: 0, perAttr: 1, perUp: 1, log: [] });
});
