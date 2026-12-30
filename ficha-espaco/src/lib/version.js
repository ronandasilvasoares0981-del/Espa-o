// Descobre se a Vercel já publicou uma versão mais nova do que a que está aberta.
// Cada publicação muda o nome dos arquivos em /assets/, que a página lista.
export const assetsOf = (html) => [...new Set(String(html).match(/\/assets\/[\w.-]+\.(?:js|css)/g) || [])].sort();

/** Nome curto da versão aberta, para a lista de erros. */
export const versionName = (assets) => (assets.find((a) => a.endsWith('.js')) || '').replace(/^\/assets\/(?:index-)?|\.js$/g, '') || 'local';

export const openAssets = () => assetsOf([...document.querySelectorAll('script[src],link[rel="stylesheet"]')].map((x) => x.getAttribute('src') || x.getAttribute('href')).join(' '));

/** Arquivos da versão nova, ou '' se a página aberta já é a atual (ou se não deu para saber). */
export function newerVersion(open, html) {
  const server = assetsOf(html);
  if (!open.length || !server.length) return '';
  return server.every((a) => open.includes(a)) ? '' : server.join(' ');
}

export async function checkVersion(open) {
  // o endereço com "?versao" passa direto pelo service worker, que guarda a página para abrir offline
  const res = await fetch(`/?versao=${Date.now()}`, { cache: 'no-store' });
  return res.ok ? newerVersion(open, await res.text()) : '';
}
