import { useState } from 'react';
import { giveXp, setLevel } from '../lib/api.js';
import { parseAmount } from '../lib/combat.js';
import { MAX_LEVEL, cleanLevel, fmtXp, levelUp, xpInfo } from '../lib/level.js';
import { Btn } from './ui.jsx';
import { useToast } from './Toast.jsx';

/** Barra de nível e XP, só para ver. */
export default function XpBar({ data }) {
  const { level, xp, next, top, pct, ready } = xpInfo(data);
  return (
    <div className="xp tone-xp">
      <div className="xp-top"><strong>Nível {level}</strong><span>{top ? 'Nível máximo' : `${fmtXp(xp)} / ${fmtXp(next)} XP`}</span></div>
      <div className="meter" role="progressbar" aria-label="XP para o próximo nível" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${pct}%` }} /></div>
      {ready ? <small className="xp-ready">Pronto para subir de nível!</small> : null}
    </div>
  );
}

/** A mesma barra com os controles do mestre: dar ou tirar XP, subir e corrigir o nível. */
export function XpControl({ id, data, runSystemRpc }) {
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [fix, setFix] = useState('');
  const [busy, setBusy] = useState(false);
  const { ready, xp } = xpInfo(data);
  const n = parseAmount(amount);

  async function run(fn, after) {
    setBusy(true);
    try { await runSystemRpc(fn); after?.(); } catch (e) { toast(e.message, { tone: 'err' }); } finally { setBusy(false); }
  }
  const give = (sign) => { if (n && !busy) run(async () => (await giveXp([id], sign * n))[0], () => setAmount('')); };
  const up = () => { const v = levelUp(data); run(() => setLevel(id, v), () => toast(`Subiu para o nível ${v.level}!`)); };

  return (
    <div className="stack-s">
      <XpBar data={data} />
      <form className="row wrap" onSubmit={(e) => { e.preventDefault(); give(1); }}>
        <input className="input w-auto num" inputMode="numeric" placeholder="XP" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Quantidade de XP" />
        <Btn size="sm" type="submit" variant="primary" disabled={!n || busy}>+ Dar XP</Btn>
        <Btn size="sm" disabled={!n || busy} onClick={() => give(-1)}>− Tirar</Btn>
        {ready ? <Btn size="sm" variant="primary" disabled={busy} onClick={up}>⬆ Subir nível</Btn> : null}
      </form>
      <details className="fx-picker">
        <summary>Corrigir nível</summary>
        <form className="row wrap" onSubmit={(e) => { e.preventDefault(); if (fix && !busy) run(() => setLevel(id, { level: cleanLevel(fix), xp }), () => setFix('')); }}>
          <input className="input w-auto num" type="number" min="1" max={MAX_LEVEL} placeholder="Nível" value={fix} onChange={(e) => setFix(e.target.value)} aria-label="Novo nível" />
          <Btn size="sm" type="submit" disabled={!fix || busy}>Definir</Btn>
          <small className="muted">O XP atual não muda.</small>
        </form>
      </details>
    </div>
  );
}
