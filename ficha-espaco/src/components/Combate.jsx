import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCombat, giveXp, saveCombat, setBars } from '../lib/api.js';
import { ALL_BARS, ATTRS, catInfo, effectiveAttrs, effectiveBars, makeId, normalizeSheet, npcKind } from '../lib/sheet.js';
import { addEntries, changeBars, costText, doneText, dropEntry, emptyCombat, joinDone, moveEntry, nextTurn, parseAmount, rollInitiative, sortByInit, splitDamage, undoBars, usableSkills } from '../lib/combat.js';
import { fmtXp, xpInfo, xpShare } from '../lib/level.js';
import { KIND_FILTERS, byName, kindMatches, sheetMatches } from '../lib/roster.js';
import { Btn, Empty } from './ui.jsx';
import { useToast } from './Toast.jsx';
import { AttrIcon, EffectChips } from './sections.jsx';

const lsGet = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* vale só agora */ } };
const INIT_KEY = 'combate-iniciativa';
const LOG_SIZE = 8;

/** Campo para tirar ou somar um valor qualquer em uma barra. Enter tira. */
function AmountInput({ label, onApply }) {
  const [v, setV] = useState('');
  const n = parseAmount(v);
  const go = (sign) => { if (n) { onApply(sign * n); setV(''); } };
  return (
    <div className="cbar-amount">
      <input className="input" inputMode="decimal" placeholder="Valor" value={v} onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(-1); } }} aria-label={`Valor para ${label}`} />
      <Btn size="sm" disabled={!n} onClick={() => go(-1)} aria-label={`Tirar de ${label}`}>− Tirar</Btn>
      <Btn size="sm" disabled={!n} onClick={() => go(1)} aria-label={`Somar em ${label}`}>+ Somar</Btn>
    </div>
  );
}

function DamageRow({ d, onDamage }) {
  const [v, setV] = useState('');
  const n = parseAmount(v);
  const parts = splitDamage(d, n);
  const go = (e) => { e.preventDefault(); if (n) { onDamage(n); setV(''); } };
  return (
    <form className="damage-row" onSubmit={go}>
      <input className="input" inputMode="decimal" placeholder="Dano" value={v} onChange={(e) => setV(e.target.value)} aria-label="Dano recebido" />
      <Btn type="submit" variant="danger" disabled={!n}>Aplicar dano</Btn>
      <small className="muted">{n ? costText(Object.fromEntries(Object.entries(parts).filter(([, x]) => x))) : d.bars.escudo.cur > 0 ? 'Gasta o Escudo primeiro e o resto sai do Sangue.' : 'Sai do Sangue.'}</small>
    </form>
  );
}

function SkillPicker({ d, onUse }) {
  const list = usableSkills(d);
  if (!list.length) return null;
  return (
    <select className="input" value="" aria-label="Usar skill e descontar o custo" onChange={(e) => { const s = list.find((x) => `${x.list}:${x.id}` === e.target.value); if (s) onUse(s); }}>
      <option value="">✨ Usar skill ou talento (desconta o custo)…</option>
      {list.map((s) => (
        <option key={`${s.list}:${s.id}`} value={`${s.list}:${s.id}`}>{s.name}{s.rank ? ` (${s.rank})` : ''}: {costText(s.deltas)}{s.other.length ? ` e ${s.other.join(', ')}` : ''}{s.short.length ? ' · falta recurso' : ''}</option>
      ))}
    </select>
  );
}

function AddBar({ list, onAdd }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const shown = list.filter((c) => kindMatches(c, kind) && sheetMatches(c, q)).sort(byName);
  return (
    <div className="card row wrap">
      <input className="input search grow" type="search" placeholder="Buscar quem vai lutar…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar quem vai lutar" />
      <select className="input w-auto" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo de personagem">
        {KIND_FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <select className="input w-auto" value="" disabled={!shown.length} onChange={(e) => { if (e.target.value) { onAdd([e.target.value]); setQ(''); } }} aria-label="Adicionar ao combate">
        <option value="">{shown.length ? `+ Adicionar… (${shown.length})` : 'Ninguém para adicionar'}</option>
        {shown.map((c) => <option key={c.id} value={c.id}>{c.name || 'Sem nome'}{c.is_npc ? ` (${npcKind(c.data).label})` : ''}</option>)}
      </select>
      {(kind || q.trim()) && shown.length > 1 ? <Btn onClick={() => { onAdd(shown.map((c) => c.id)); setQ(''); }}>+ Todos os {shown.length}</Btn> : null}
    </div>
  );
}

/** XP para os players que estão no combate: o mesmo para cada um, ou um total dividido. */
function GroupXp({ people, onGive }) {
  const [v, setV] = useState('');
  const [split, setSplit] = useState(false);
  const [busy, setBusy] = useState(false);
  const each = xpShare(parseAmount(v), people, split);
  const go = async (e) => {
    e.preventDefault();
    if (!each || busy) return;
    setBusy(true);
    if (await onGive(each)) setV('');
    setBusy(false);
  };
  return (
    <form className="card row wrap" onSubmit={go}>
      <strong>XP do grupo</strong>
      <input className="input w-auto num" inputMode="numeric" placeholder="XP" value={v} onChange={(e) => setV(e.target.value)} aria-label="XP para o grupo" />
      <select className="input w-auto" value={split ? 'd' : 'c'} onChange={(e) => setSplit(e.target.value === 'd')} aria-label="Como dar o XP">
        <option value="c">para cada player</option>
        <option value="d">dividir entre os players</option>
      </select>
      <Btn type="submit" variant="primary" disabled={!each || busy}>Dar XP</Btn>
      <small className="muted grow">{!people ? 'Nenhum player no combate.' : each ? `${fmtXp(each)} XP para cada um (${people} ${people === 1 ? 'player' : 'players'}).` : 'Só os players do combate recebem.'}</small>
    </form>
  );
}

export default function CombatTab({ user, data }) {
  const toast = useToast();
  const { all, setAll, reload } = data;
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  const [attr, setAttr] = useState(() => lsGet(INIT_KEY, 'fisico'));
  const [log, setLog] = useState([]);

  // ---------- fila: guardada no servidor logo depois de cada mudança ----------
  const stRef = useRef(null);
  const pending = useRef(null);
  const timer = useRef(null);
  const load = useCallback(() => {
    setErr('');
    getCombat(user.id).then((c) => {
      const s = c ? { round: c.round, turn: c.turn, entries: c.entries || [] } : emptyCombat();
      stRef.current = s; setSt(s);
    }).catch((e) => setErr(e.message)); // sem a fila do servidor não abre uma vazia, que apagaria a de verdade
  }, [user.id]);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const n = pending.current;
    if (!n) return;
    pending.current = null;
    saveCombat(user.id, n).catch((e) => { if (!pending.current) pending.current = n; toast(`O combate não foi salvo: ${e.message}`, { tone: 'err' }); });
  }, [user.id, toast]);
  useEffect(() => {
    load();
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, [load, flush]);
  const change = (fn) => {
    const n = fn(stRef.current);
    if (n === stRef.current) return;
    stRef.current = n; setSt(n);
    pending.current = n;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  };

  // ---------- barras: aparecem na hora e são enviadas uma de cada vez por ficha ----------
  const over = useRef({}); // id -> barras já mudadas aqui e ainda não confirmadas
  const queue = useRef({}); // id -> { n, p, failed }
  const [, redraw] = useState(0);
  const rows = useMemo(() => new Map((all || []).map((c) => [c.id, c])), [all]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const sheetOf = (id) => {
    const c = rowsRef.current.get(id);
    return c ? normalizeSheet({ ...c.data, bars: { ...c.data?.bars, ...over.current[id] } }, c.category) : null;
  };
  function writeBars(id, bars) {
    over.current[id] = { ...over.current[id], ...bars };
    redraw((x) => x + 1);
    const q = queue.current[id] || (queue.current[id] = { n: 0, p: Promise.resolve(), failed: false });
    q.n += 1;
    q.p = q.p.then(() => setBars(id, bars)).catch((e) => { q.failed = true; toast(e.message, { tone: 'err' }); }).then(async () => {
      q.n -= 1;
      if (q.n) return;
      delete queue.current[id];
      const mine = over.current[id];
      if (q.failed) await reload();
      else setAll((l) => (l || []).map((x) => (x.id === id ? { ...x, data: { ...x.data, bars: { ...x.data?.bars, ...mine } } } : x)));
      if (!queue.current[id]) delete over.current[id];
      redraw((x) => x + 1);
    });
  }
  /** Muda as barras e anota no registro, de onde dá para desfazer. */
  function act(id, deltas, why) {
    const d = sheetOf(id);
    if (!d) return;
    const { bars, done } = changeBars(d, deltas);
    if (!done.length) return;
    writeBars(id, bars);
    const name = rowsRef.current.get(id)?.name || 'Sem nome';
    setLog((l) => {
      const joined = !why && l[0]?.id === id && !l[0].why ? joinDone(l[0].done, done) : null;
      const all = joined || done;
      const rest = joined ? l.slice(1) : l;
      if (joined && !joined[0].delta && joined[0].max === undefined) return rest; // −1 e +1 se anulam
      return [{ key: makeId(), id, why, done: all, text: `${name}: ${doneText(all)}${why ? ` (${why})` : ''}` }, ...rest].slice(0, LOG_SIZE);
    });
  }
  /** Dá XP e troca só nível e XP nas fichas da tela, sem mexer em barras ainda a caminho. */
  async function sendXp(ids, amount) {
    try {
      const got = new Map((await giveXp(ids, amount)).map((r) => [r.id, r]));
      setAll((l) => (l || []).map((x) => { const r = got.get(x.id); return r ? { ...x, rev: r.rev, data: { ...x.data, level: r.data.level, xp: r.data.xp } } : x; }));
      return true;
    } catch (e) { toast(e.message, { tone: 'err' }); return false; }
  }
  async function groupXp(ids, amount) {
    if (!await sendXp(ids, amount)) return false;
    setLog((l) => [{ key: makeId(), xp: { ids, amount }, text: `+${fmtXp(amount)} XP para ${ids.map((id) => rowsRef.current.get(id)?.name || 'Sem nome').join(', ')}` }, ...l].slice(0, LOG_SIZE));
    return true;
  }
  async function undo(x) {
    if (x.xp) {
      setLog((l) => l.filter((y) => y.key !== x.key)); // sai antes: dois cliques não tiram duas vezes
      if (!await sendXp(x.xp.ids, -x.xp.amount)) setLog((l) => [x, ...l].slice(0, LOG_SIZE));
      return;
    }
    const d = sheetOf(x.id);
    if (d) writeBars(x.id, undoBars(d, x.done));
    setLog((l) => l.filter((y) => y.key !== x.key));
  }
  function spendSkill(id, s) {
    if (s.short.length && !window.confirm(`Falta recurso para usar “${s.name}” (${costText(s.deltas)}). Descontar mesmo assim? A barra pode ficar negativa.`)) return;
    act(id, s.deltas, s.name);
    if (s.other.length) toast(`Desconte à mão: ${s.other.join(', ')}.`);
  }

  if (err) return <div className="notice warn row wrap"><span className="grow">Não foi possível abrir o combate: {err}</span><Btn size="sm" onClick={load}>Tentar de novo</Btn></div>;
  if (st === null || all === null) return <p className="muted pad">Carregando…</p>;
  const inCombat = new Set(st.entries.map((e) => e.character_id));
  const players = st.entries.map((e) => e.character_id).filter((id) => rows.has(id) && !rows.get(id).is_npc);
  const rollAll = () => change((s) => rollInitiative(s, new Map(s.entries.map((e) => [e.character_id, sheetOf(e.character_id)])), attr));

  return (
    <div className="stack">
      <div className="card row wrap">
        <div className="round"><small>Rodada</small><strong>{st.round}</strong></div>
        <Btn onClick={() => change((s) => nextTurn(s, -1))}>◀ Turno</Btn>
        <Btn variant="primary" onClick={() => change((s) => nextTurn(s, 1))}>Próximo turno ▶</Btn>
        <Btn disabled={!st.entries.length} onClick={rollAll}>🎲 Rolar iniciativa</Btn>
        <select className="input w-auto" value={attr} onChange={(e) => { setAttr(e.target.value); lsSet(INIT_KEY, e.target.value); }} aria-label="Dado da iniciativa">
          {ATTRS.map((a) => <option key={a.key} value={a.key}>1d20 + {a.label}</option>)}
          <option value="">Só 1d20</option>
        </select>
        <Btn onClick={() => change(sortByInit)}>Ordenar por iniciativa</Btn>
        <Btn variant="danger" onClick={() => { if (window.confirm('Zerar o combate? As barras das fichas não mudam.')) { change(emptyCombat); setLog([]); } }}>Zerar</Btn>
      </div>
      <AddBar list={all.filter((c) => !inCombat.has(c.id))} onAdd={(ids) => change((s) => addEntries(s, ids))} />
      <GroupXp people={players.length} onGive={(n) => groupXp(players, n)} />
      {log.length ? (
        <div className="card stack-s">
          <h3>Últimas ações</h3>
          <ul className="combat-log" aria-live="polite">
            {log.map((x) => <li key={x.key}><span className="grow">{x.text}</span><Btn size="sm" onClick={() => undo(x)} aria-label={`Desfazer ${x.text}`}>Desfazer</Btn></li>)}
          </ul>
        </div>
      ) : null}
      {st.entries.length ? (
        <ul className="list">
          {st.entries.map((e, i) => {
            const id = e.character_id;
            const c = rows.get(id);
            const remove = <Btn size="sm" onClick={() => change((s) => dropEntry(s, id))} aria-label="Remover do combate">✕</Btn>;
            if (!c) return <li key={id} className="card row"><span className="muted grow">Ficha removida</span>{remove}</li>;
            const d = sheetOf(id);
            const eb = effectiveBars(d);
            const eff = effectiveAttrs(d);
            const kind = npcKind(d);
            const boss = c.is_npc && kind.id === 'boss';
            return (
              <li key={id} className={`card combat-row${i === st.turn ? ' active' : ''}${boss ? ' is-boss' : ''}`} aria-current={i === st.turn ? 'step' : undefined}>
                <div className="combat-head">
                  <strong className="combat-pos">{i + 1}º</strong>
                  <label className="mini"><span>Iniciativa</span><input className="input" type="number" value={e.init ?? 0} onChange={(ev) => { const init = Number(ev.target.value) || 0; change((s) => ({ ...s, entries: s.entries.map((x) => (x.character_id === id ? { ...x, init } : x)) })); }} /></label>
                  <div className="grow"><strong>{c.name || 'Sem nome'}</strong><small className="muted"> {catInfo(c.category).label}{c.is_npc ? ` · ${kind.icon} ${kind.label}` : ''}{i === st.turn ? ' · na vez' : ''}</small></div>
                  <div className="combat-tools">
                    <Btn size="sm" disabled={i === 0} onClick={() => change((s) => moveEntry(s, id, -1))} aria-label="Subir na fila">▲</Btn>
                    <Btn size="sm" disabled={i === st.entries.length - 1} onClick={() => change((s) => moveEntry(s, id, 1))} aria-label="Descer na fila">▼</Btn>
                    <a className="btn btn-ghost btn-sm" href={`#/ficha/${id}`}>Abrir</a>
                    {remove}
                  </div>
                </div>
                <div className="chips combat-stats">
                  <span className="chip lvl">Nv {d.level}{!c.is_npc && xpInfo(d).ready ? ' · pode subir' : ''}</span>
                  {ATTRS.map((a) => <span key={a.key} className="chip"><AttrIcon k={a.key} size={18} />&nbsp;{a.label} {eff[a.key]}</span>)}
                  {d.effects.length ? <EffectChips effects={d.effects} /> : null}
                </div>
                <div className="combat-act">
                  <DamageRow d={d} onDamage={(n) => act(id, splitDamage(sheetOf(id), n), `dano ${n}`)} />
                  <SkillPicker d={d} onUse={(s) => spendSkill(id, s)} />
                </div>
                <div className="combat-bars">
                  {ALL_BARS.map((b) => (
                    <div key={b.key} className={`cbar tone-${b.tone}`}>
                      <span>{b.label}</span>
                      <div className="cbar-ctl">
                        <Btn size="sm" onClick={() => act(id, { [b.key]: -5 })} aria-label={`${b.label} −5`}>−5</Btn>
                        <Btn size="sm" onClick={() => act(id, { [b.key]: -1 })} aria-label={`${b.label} −1`}>−1</Btn>
                        <strong>{eb[b.key].cur}/{eb[b.key].max}</strong>
                        <Btn size="sm" onClick={() => act(id, { [b.key]: 1 })} aria-label={`${b.label} +1`}>+1</Btn>
                        <Btn size="sm" onClick={() => act(id, { [b.key]: 5 })} aria-label={`${b.label} +5`}>+5</Btn>
                      </div>
                      <AmountInput label={b.label} onApply={(n) => act(id, { [b.key]: n })} />
                    </div>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      ) : <Empty>Adicione personagens ao combate para controlar iniciativa, dano e barras.</Empty>}
    </div>
  );
}
