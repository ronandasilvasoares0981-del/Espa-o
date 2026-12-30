import test from 'node:test';
import assert from 'node:assert/strict';
import { assetsOf, newerVersion, versionName } from '../src/lib/version.js';

const page = (js, css) => `<script type="module" crossorigin src="/assets/index-${js}.js"></script><link rel="stylesheet" href="/assets/index-${css}.css">`;

test('avisa quando a página publicada pede outros arquivos', () => {
  const open = assetsOf(page('Aa_1-x', 'c1'));
  assert.equal(newerVersion(open, page('Aa_1-x', 'c1')), '');
  assert.notEqual(newerVersion(open, page('Bb2', 'c1')), '');
  assert.notEqual(newerVersion(open, page('Aa_1-x', 'c2')), '');
});
test('resposta estranha ou site rodando no computador não avisa', () => {
  assert.equal(newerVersion(assetsOf(page('a', 'b')), '<h1>Manutenção</h1>'), '');
  assert.equal(newerVersion([], page('a', 'b')), '');
});
test('nome curto da versão', () => {
  assert.equal(versionName(assetsOf(page('Aa_1-x', 'c1'))), 'Aa_1-x');
  assert.equal(versionName([]), 'local');
});
