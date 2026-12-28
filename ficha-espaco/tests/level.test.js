import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_LEVEL, levelUp, xpForLevel, xpInfo, xpShare } from '../src/lib/level.js';
import { newSheet, normalizeSheet, sameUnprotected } from '../src/lib/sheet.js';
import { sortSheets } from '../src/lib/roster.js';

test('tabela de XP igual à do Multiversal e sempre crescente', () => {
  assert.deepEqual([1, 2, 9, 10, 19, 20].map(xpForLevel), [500, 1630, 9560, 10304, 17000, 17764]);
  for (let n = 2; n <= MAX_LEVEL; n += 1) assert.ok(xpForLevel(n) > xpForLevel(n - 1), `nível ${n}`);
});
test('a barra só enche quando dá para subir', () => {
  assert.deepEqual(xpInfo({ level: 1, xp: 499 }), { level: 1, xp: 499, next: 500, top: false, pct: 99, ready: false });
  assert.equal(xpInfo({ level: 1, xp: 500 }).ready, true);
  assert.equal(xpInfo({ level: MAX_LEVEL, xp: 9e8 }).ready, false);
});
test('subir de nível gasta o XP e guarda a sobra', () => {
  assert.deepEqual(levelUp({ level: 1, xp: 620 }), { level: 2, xp: 120 });
  assert.deepEqual(levelUp({ level: 2, xp: 120 }), { level: 2, xp: 120 });
});
test('XP do grupo: para cada um ou dividido', () => {
  assert.deepEqual([xpShare(100, 3, false), xpShare(100, 3, true), xpShare(100, 0, true)], [100, 33, 0]);
});
test('fichas antigas ou estragadas começam no nível 1 com 0 XP', () => {
  assert.deepEqual([newSheet().level, newSheet().xp], [1, 0]);
  const n = normalizeSheet({ level: 'x', xp: -5 });
  assert.deepEqual([n.level, n.xp], [1, 0]);
  assert.equal(normalizeSheet({ level: 3.9 }).level, 3);
});
test('mudança só de nível e XP não conta como edição de outra pessoa', () => {
  assert.equal(sameUnprotected({ level: 1, xp: 0 }, { level: 2, xp: 9 }), true);
});
test('ordenar por nível desempata pelo XP', () => {
  const c = (id, level, xp) => ({ id, category: 'humano', data: { level, xp } });
  assert.deepEqual(sortSheets([c('a', 2, 5), c('b', 3, 0), c('c', 2, 90)], 'nivel').map((x) => x.id), ['b', 'c', 'a']);
});
