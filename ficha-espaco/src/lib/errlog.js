// Anota no banco os erros que acontecem na tela de quem usa o site (só o mestre vê a lista).
// Nunca pode atrapalhar o site: qualquer falha aqui é ignorada.
import { supabase } from '../supabase.js';
import { openAssets, versionName } from './version.js';

const MAX = 8; // por página aberta
const seen = new Set();
let off = false;

// não são defeitos do site: internet caiu, extensão do navegador, aviso inofensivo
const NOISE = [/ResizeObserver loop/i, /^Script error\.?$/i, /extension:\/\//i, /Failed to fetch/i, /Load failed/i, /NetworkError/i, /network connection was lost/i, /AbortError|aborted/i];
export const isNoise = (message, stack = '') => !message || NOISE.some((r) => r.test(message) || r.test(stack));

/** Tira o que não deve ser guardado: e-mails, chaves de acesso e códigos de link. */
export const cleanText = (t, max) => String(t ?? '')
  .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[chave]')
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[e-mail]')
  .replace(/\/ler\/[^\s/?#)]+/g, '/ler/[link]')
  .replace(/(https?:\/\/[^\s?#)]+)[?#][^\s)]*/g, '$1')
  .slice(0, max);

export function deviceName(ua) {
  const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Outro';
  const nav = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Outro';
  return `${os} · ${nav}`;
}

/** kind: 'tela' (a tela quebrou) ou 'script' (erro sem quebrar tudo). */
export async function logError(kind, err, extra = '') {
  try {
    if (off || !supabase || seen.size >= MAX) return;
    const message = cleanText(err?.message || err, 500).trim();
    if (isNoise(message, err?.stack)) return;
    const page = cleanText(window.location.hash.slice(1) || '/', 120);
    const key = `${page}|${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    const { data } = await supabase.auth.getSession();
    if (!data?.session) return; // só quem está com a conta aberta
    const stack = cleanText([err?.stack, extra].filter(Boolean).join('\n---'), 3000);
    const { error } = await supabase.rpc('log_client_error', { p: { kind, message, stack, page, version: versionName(openAssets()), device: deviceName(navigator.userAgent) } });
    if (error) off = true; // o SQL ainda não rodou, por exemplo: não insiste
  } catch { /* nunca atrapalha o site */ }
}

export function watchErrors() {
  window.addEventListener('error', (e) => { if (e.error || e.message) logError('script', e.error || e.message); });
  window.addEventListener('unhandledrejection', (e) => logError('script', e.reason));
}
