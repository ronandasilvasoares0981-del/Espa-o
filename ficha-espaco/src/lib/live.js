// Tempo real que não perde nada: além de ouvir o aviso do Supabase, confere de novo quando a conexão volta,
// quando a aba ou o celular acorda e, sem conexão ao vivo, de tempos em tempos.
const WAIT = 250; // junta avisos seguidos numa conferência só
const EVERY = 10000;

/**
 * specs: [{table, filter?, event?}] → chama onChange(payload) em qualquer mudança.
 * resync: busca de novo o que está na tela. every: intervalo da conferência; always: confere mesmo com a conexão ao vivo.
 * Devolve a função que cancela tudo.
 */
export function watch(client, name, specs, onChange, { resync, every = EVERY, always = false } = {}) {
  let live = false;
  let timer = null;
  const again = () => {
    if (!resync || document.visibilityState === 'hidden') return;
    clearTimeout(timer);
    timer = setTimeout(resync, WAIT);
  };
  let ch = client.channel(`${name}-${Math.random().toString(36).slice(2, 8)}`);
  specs.forEach((s) => {
    const cfg = { event: s.event || '*', schema: 'public', table: s.table };
    if (s.filter) cfg.filter = s.filter;
    ch = ch.on('postgres_changes', cfg, onChange);
  });
  ch.subscribe((status) => {
    live = status === 'SUBSCRIBED';
    if (live) again(); // conectou ou reconectou: pode ter perdido avisos
  });
  if (!resync) return () => { client.removeChannel(ch); };

  const poll = setInterval(() => { if (always || !live) again(); }, every);
  document.addEventListener('visibilitychange', again);
  window.addEventListener('focus', again);
  window.addEventListener('online', again);
  return () => {
    clearTimeout(timer);
    clearInterval(poll);
    document.removeEventListener('visibilitychange', again);
    window.removeEventListener('focus', again);
    window.removeEventListener('online', again);
    client.removeChannel(ch);
  };
}
