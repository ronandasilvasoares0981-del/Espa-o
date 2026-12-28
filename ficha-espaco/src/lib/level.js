// Nível e XP: a mesma tabela do RPG Multiversal. Só o mestre dá XP e sobe o nível.
export const MAX_LEVEL = 500;
export const MAX_XP = 999999999;
const XP_1_A_9 = [500, 1630, 2770, 3900, 5030, 6160, 7300, 8430, 9560];

const whole = (n, min, max) => Math.min(max, Math.max(min, Math.trunc(Number(n)) || min));
export const cleanLevel = (n) => whole(n, 1, MAX_LEVEL);
export const cleanXp = (n) => whole(n, 0, MAX_XP);

/** XP que é preciso juntar para sair deste nível. */
export function xpForLevel(level) {
  const n = cleanLevel(level);
  if (n <= 9) return XP_1_A_9[n - 1];
  if (n <= 19) return 9560 + 744 * (n - 9);
  const k = n - 19;
  return 17000 + 744 * k + 10 * k * (k + 1);
}

/** Tudo que a barra de XP mostra. No nível máximo não há próximo. */
export function xpInfo(data) {
  const level = cleanLevel(data?.level);
  const xp = cleanXp(data?.xp);
  const top = level >= MAX_LEVEL;
  const next = xpForLevel(level);
  return { level, xp, next, top, pct: top ? 100 : Math.min(100, Math.floor((xp / next) * 100)), ready: !top && xp >= next };
}

/** Sobe um nível gastando o XP dele; o que sobra continua valendo. */
export function levelUp(data) {
  const { level, xp, next, ready } = xpInfo(data);
  return ready ? { level: level + 1, xp: xp - next } : { level, xp };
}

/** XP de cada um: o valor inteiro, ou a parte de cada um quando é para dividir. */
export const xpShare = (total, people, split) => (people > 0 ? (split ? Math.floor(total / people) : total) : 0);
export const fmtXp = (n) => Number(n || 0).toLocaleString('pt-BR');
