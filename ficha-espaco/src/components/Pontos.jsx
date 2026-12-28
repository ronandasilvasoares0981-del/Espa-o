import { useState } from 'react';
import { setSystemStrict } from '../lib/api.js';
import { ATTRS, makeId } from '../lib/sheet.js';
import { RANK_COST, addNote, countPoints, nextRankCost, pendingPoints, readPoints, spendAttr, spendUpgrade, upgradable } from '../lib/points.js';
import { Btn, Empty, Field, fmtDate } from './ui.jsx';
import { useToast } from './Toast.jsx';

const SHOW = 8;
const now = () => new Date().toISOString();

function CostTable() {
  return (
    <details className="fx-picker">
      <summary>Quanto custa cada rank</summary>
      <div className="stack-s">
        <table className="adapt-table">
          <thead><tr><th>Rank</th><th>Total de Upgrade</th><th>Para subir a partir do anterior</th></tr></thead>
          <tbody>
            {Object.entries(RANK_COST).map(([r, c], i, l) => (
              <tr key={r}><td>{r}</td><td>{i ? c : 'nasce assim'}</td><td>{i ? nextRankCost(l[i - 1][0]).cost || 'grátis' : '—'}</td></tr>
            ))}
          </tbody>
        </table>
        <ul className="points-rules">
          <li>Ponto de Atributo só aumenta Físico, Foco ou Mental, até o máximo de cada um.</li>
          <li>Ponto de Upgrade só melhora o rank de skills e talentos.</li>
          <li>Para melhorar, paga só a diferença entre os ranks. Exemplo: de B para A, 1 ponto.</li>
          <li>Quem soma e gasta os pontos é o mestre.</li>
        </ul>
      </div>
    </details>
  );
}

function EditForm({ p, onSave }) {
  const [v, setV] = useState({ attr: p.attr, up: p.up, perAttr: p.perAttr, perUp: p.perUp });
  const field = (k, label) => <Field label={label}><input className="input" type="number" min="0" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>;
  return (
    <form className="stack-s" onSubmit={(e) => { e.preventDefault(); onSave(v); }}>
      <div className="grid-form">
        {field('attr', 'Pontos de Atributo guardados')}
        {field('up', 'Pontos de Upgrade guardados')}
        {field('perAttr', 'Atributo por nível')}
        {field('perUp', 'Upgrade por nível')}
      </div>
      <div className="row end"><Btn type="submit" variant="primary">Salvar</Btn></div>
    </form>
  );
}

/** Caderno de pontos: o que cada nível deu, onde foi gasto e o que sobrou. O player só lê. */
export default function PointsTab({ ctx }) {
  const { draft, isMaster, canEdit, id, runSystemRpc, updateData } = ctx;
  const d = draft.data;
  const p = readPoints(d.points);
  const pend = pendingPoints(d);
  const edit = isMaster && canEdit;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(false);
  const [line, setLine] = useState('');
  const items = upgradable(d);

  async function save(patch) {
    if (busy) return false;
    setBusy(true);
    try { await runSystemRpc(() => setSystemStrict(id, patch)); return true; } catch (e) { toast(e.message, { tone: 'err' }); return false; } finally { setBusy(false); }
  }
  async function upgrade(s) {
    const points = spendUpgrade(d, s, makeId(), now());
    // primeiro paga, depois sobe: se o pagamento falhar, o rank não muda
    if (points && await save({ points })) {
      updateData((x) => ({ ...x, lists: { ...x.lists, [s.list]: x.lists[s.list].map((y) => (y.id === s.id ? { ...y, rank: s.to } : y)) } }));
      toast(`${s.name} subiu para o rank ${s.to}.`);
    }
  }
  async function saveNumbers(v) {
    const next = readPoints({ ...p, ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Number(x)])) });
    const totals = next.attr !== p.attr || next.up !== p.up;
    if (await save({ points: totals ? addNote(next, `Correção do mestre: Atributo ${p.attr} → ${next.attr}, Upgrade ${p.up} → ${next.up}`, makeId(), now()) : next })) setEditing(false);
  }
  async function note(e) {
    e.preventDefault();
    const text = line.trim();
    if (text && await save({ points: addNote(p, text, makeId(), now()) })) setLine('');
  }

  return (
    <div className="stack">
      <div className="card stack-s">
        <div className="row"><h3 className="grow">Pontos</h3>{edit ? <Btn size="sm" onClick={() => setEditing(!editing)}>{editing ? 'Fechar' : 'Editar'}</Btn> : null}</div>
        {pend ? (
          <div className="notice row wrap points-pend" role="status">
            <span className="grow">Nível {pend.from} → {pend.to}: +{pend.attr} de Atributo e +{pend.up} de Upgrade{edit ? '.' : ', esperando o mestre somar.'}</span>
            {edit ? <Btn size="sm" variant="primary" disabled={busy} onClick={() => save({ points: countPoints(d, makeId(), now()) })}>Somar os pontos</Btn> : null}
          </div>
        ) : null}
        <div className="grid2 points-tiles">
          <div><strong>{p.attr}</strong><span>Pontos de Atributo</span><small className="muted">+{p.perAttr} por nível</small></div>
          <div><strong>{p.up}</strong><span>Pontos de Upgrade</span><small className="muted">+{p.perUp} por nível, para skills e talentos</small></div>
        </div>
        {editing ? <EditForm p={p} onSave={saveNumbers} /> : null}
        <CostTable />
      </div>

      {edit ? (
        <div className="card stack-s">
          <h3>Gastar</h3>
          <div className="row wrap">
            {ATTRS.map((a) => {
              const full = d.attrs[a.key] >= d.attrMax[a.key];
              return <Btn key={a.key} disabled={busy || full || !p.attr} title={full ? 'Já está no máximo' : undefined} onClick={() => { const patch = spendAttr(d, a.key, a.label, makeId(), now()); if (patch) save(patch); }}>+1 {a.label} ({d.attrs[a.key]}/{d.attrMax[a.key]})</Btn>;
            })}
          </div>
          {items.length ? (
            <select className="input" value="" disabled={busy} aria-label="Subir o rank de uma skill ou talento" onChange={(e) => { const s = items.find((x) => `${x.list}:${x.id}` === e.target.value); if (s) upgrade(s); }}>
              <option value="">Subir o rank de uma skill ou talento…</option>
              {items.map((s) => <option key={`${s.list}:${s.id}`} value={`${s.list}:${s.id}`} disabled={s.cost > p.up}>{s.name}: {s.from} → {s.to} ({s.cost ? `${s.cost} de Upgrade` : 'grátis'}{s.cost > p.up ? ', falta ponto' : ''})</option>)}
            </select>
          ) : <small className="muted">Nenhuma skill ou talento para melhorar.</small>}
        </div>
      ) : null}

      <div className="card stack-s">
        <h3>Histórico de pontos</h3>
        {p.log.length ? (
          <ul className="combat-log points-log">
            {(all ? p.log : p.log.slice(0, SHOW)).map((x) => (
              <li key={x.id}><small className="muted">{fmtDate(x.at)}</small><span className="grow">{x.text}</span>
                {editing ? <Btn size="sm" disabled={busy} onClick={() => save({ points: { ...p, log: p.log.filter((y) => y.id !== x.id) } })} aria-label={`Apagar anotação: ${x.text}`}>✕</Btn> : null}</li>
            ))}
          </ul>
        ) : <Empty>Nada anotado ainda.</Empty>}
        {p.log.length > SHOW ? <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Mostrar menos' : `Ver tudo (${p.log.length})`}</button> : null}
        {edit ? (
          <form className="row" onSubmit={note}>
            <input className="input grow" maxLength={200} value={line} onChange={(e) => setLine(e.target.value)} placeholder="Nova anotação" aria-label="Nova anotação" />
            <Btn type="submit" disabled={busy || !line.trim()}>Anotar</Btn>
          </form>
        ) : null}
      </div>
    </div>
  );
}
