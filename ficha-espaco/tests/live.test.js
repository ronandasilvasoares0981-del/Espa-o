import test from 'node:test';
import assert from 'node:assert/strict';
import { watch } from '../src/lib/live.js';

function setup(t, opts) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  globalThis.window = new EventTarget();
  const seen = { sync: 0, removed: 0 };
  const ch = { on(_, cfg, cb) { seen.cfg = cfg; seen.emit = cb; return ch; }, subscribe(cb) { seen.status = cb; return ch; } };
  const client = { channel: () => ch, removeChannel: () => { seen.removed += 1; } };
  seen.stop = watch(client, 'x', [{ table: 'characters', filter: 'id=eq.1' }], (p) => { seen.got = p; }, { resync: () => { seen.sync += 1; }, ...opts });
  return seen;
}

test('repassa o aviso e confere de novo ao reconectar', (t) => {
  const s = setup(t);
  assert.deepEqual(s.cfg, { event: '*', schema: 'public', table: 'characters', filter: 'id=eq.1' });
  s.emit({ a: 1 });
  assert.deepEqual(s.got, { a: 1 });
  s.status('SUBSCRIBED'); t.mock.timers.tick(300);
  s.status('CHANNEL_ERROR'); s.status('SUBSCRIBED'); t.mock.timers.tick(300);
  assert.equal(s.sync, 2);
});
test('ao vivo não fica consultando; sem conexão confere a cada 10 s', (t) => {
  const s = setup(t);
  s.status('SUBSCRIBED'); t.mock.timers.tick(30000);
  assert.equal(s.sync, 1);
  s.status('TIMED_OUT'); t.mock.timers.tick(10000); t.mock.timers.tick(300);
  assert.equal(s.sync, 2);
});
test('always confere mesmo ao vivo, mas nunca com a aba escondida', (t) => {
  const s = setup(t, { always: true });
  t.mock.timers.tick(10000); t.mock.timers.tick(300);
  assert.equal(s.sync, 1);
  document.visibilityState = 'hidden'; t.mock.timers.tick(30000);
  assert.equal(s.sync, 1);
});
test('acordar a aba junta os sinais numa conferência; cancelar para tudo', (t) => {
  const s = setup(t);
  document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus'));
  t.mock.timers.tick(300);
  assert.equal(s.sync, 1);
  s.stop(); window.dispatchEvent(new Event('focus')); t.mock.timers.tick(30000);
  assert.deepEqual([s.sync, s.removed], [1, 1]);
});
