import { useMemo, useState } from 'react';
import { getCharacter, saveCharacter } from '../lib/api.js';
import { ATTRS, BARS, SHIELD, normalizeSheet, npcKind } from '../lib/sheet.js';
import { DIFFS, adaptPlan, applyAdapt, defaultHits, isAdapted, restoreAdapt } from '../lib/adapt.js';
import { parseAmount } from '../lib/combat.js';
import { byName } from '../lib/roster.js';
import { Btn, Empty, Field, Modal } from './ui.jsx';
import { useToast } from './Toast.jsx';

const ROWS = [SHIELD, ...BARS.filter((b) => b.key !== 'insanidade')];

/** Ajusta uma ficha do mestre à força de quem vai lutar, mostrando o antes e o depois. */
export default function AdaptModal({ npc, all, onClose, onDone }) {
  const toast = useToast();
  const players = useMemo(() => (all || []).filter((c) => !c.is_npc).sort(byName), [all]);
  const [off, setOff] = useState(new Set());
  const [diff, setDiff] = useState('normal');
  const [damage, setDamage] = useState('');
  const [hits, setHits] = useState('');
  const [busy, setBusy] = useState(false);

  const d = normalizeSheet(npc.data, npc.category);
  const kind = npcKind(d);
  const chosen = players.filter((c) => !off.has(c.id));
  const plan = adaptPlan(d, chosen.map((c) => normalizeSheet(c.data, c.category)), { diff, damage: parseAmount(damage), hits: parseAmount(hits) });
  const toggle = (id) => setOff((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function write(fn, text) {
    setBusy(true);
    try {
      // parte da ficha mais nova, para não apagar algo que mudou com a janela aberta
      const row = await getCharacter(npc.id);
      if (!row) throw new Error('Esta ficha foi apagada.');
      const res = await saveCharacter(row.id, row.rev, { data: fn(normalizeSheet(row.data, row.category)) });
      if (res.conflict) throw new Error('A ficha mudou agora mesmo. Tente de novo.');
      toast(text);
      onDone();
    } catch (e) { toast(e.message, { tone: 'err' }); setBusy(false); }
  }

  return (
    <Modal title={`Adaptar “${npc.name || kind.label}”`} onClose={onClose} wide>
      {!players.length ? <Empty>Ainda não há fichas de players para comparar.</Empty> : (
        <>
          <fieldset className="plain-set">
            <legend className="label">Quem vai lutar?</legend>
            <div className="pick-grid">
              {players.map((c) => (
                <label key={c.id} className="check"><input type="checkbox" checked={!off.has(c.id)} onChange={() => toggle(c.id)} /><span>{c.name || 'Sem nome'}</span></label>
              ))}
            </div>
          </fieldset>
          <div className="row wrap" role="group" aria-label="Dificuldade">
            {DIFFS.map(([k, l]) => <Btn key={k} size="sm" variant={diff === k ? 'primary' : 'ghost'} aria-pressed={diff === k} onClick={() => setDiff(k)}>{l}</Btn>)}
          </div>
          <div className="grid-form">
            <Field label="Dano médio de um ataque" hint="Opcional. Sem isto, o Sangue segue o Sangue do grupo."><input className="input" inputMode="numeric" value={damage} onChange={(e) => setDamage(e.target.value)} placeholder="Ex.: 12" /></Field>
            <Field label="Ataques para cair" hint="Só vale com o dano preenchido."><input className="input" inputMode="numeric" disabled={!parseAmount(damage)} value={hits} onChange={(e) => setHits(e.target.value)} placeholder={String(defaultHits(kind.id, chosen.length))} /></Field>
          </div>
        </>
      )}
      {plan ? (
        <table className="adapt-table">
          <thead><tr><th>{kind.icon} {kind.label}</th><th>Agora</th><th>Vai ficar</th></tr></thead>
          <tbody>
            {ROWS.filter((b) => !b.optional || d.bars[b.key].max > 0 || plan.bars[b.key].max > 0).map((b) => <tr key={b.key}><td>{b.label}</td><td>{d.bars[b.key].cur}/{d.bars[b.key].max}</td><td><strong>{plan.bars[b.key].max}/{plan.bars[b.key].max}</strong></td></tr>)}
            {ATTRS.map((a) => <tr key={a.key}><td>{a.label}</td><td>{d.attrs[a.key]}</td><td><strong>{plan.attrs[a.key]}</strong></td></tr>)}
          </tbody>
        </table>
      ) : players.length ? <p className="hint">Marque pelo menos um player.</p> : null}
      <p className="hint">É um ponto de partida: as barras voltam cheias e você pode ajustar qualquer número na ficha. O original fica guardado.</p>
      <div className="row end wrap">
        {isAdapted(d) ? <Btn disabled={busy} onClick={() => write(restoreAdapt, 'Voltou aos números originais.')}>Voltar ao original</Btn> : null}
        <Btn onClick={onClose}>Cancelar</Btn>
        <Btn variant="primary" disabled={busy || !plan} onClick={() => write((x) => applyAdapt(x, plan), 'Ficha adaptada ao grupo.')}>{busy ? 'Salvando…' : 'Adaptar'}</Btn>
      </div>
    </Modal>
  );
}
