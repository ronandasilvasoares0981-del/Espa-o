import { useCallback, useEffect, useMemo, useState } from 'react';
import { addShare, createCharacter, deleteCharacter, getCharacter, listAll, listPlayers, listRolls, listShares, removeShare, saveCharacter, subscribe } from '../lib/api.js';
import { CATEGORIES, NPC_KINDS, catInfo, effectiveBars, normalizeSheet, npcKind, shownBars } from '../lib/sheet.js';
import { KIND_FILTERS, SORTS, kindMatches, sheetMatches, sortSheets, totalAttrs } from '../lib/roster.js';
import AdaptModal from './Adaptar.jsx';
import ErrosTab from './Erros.jsx';
import CombatTab from './Combate.jsx';
import { AdjustedPhoto } from './PhotoBox.jsx';
import { Btn, Empty, Field, Modal, fmtDate } from './ui.jsx';
import { useToast } from './Toast.jsx';
import { CartasTab, LojaTab } from './MasterShop.jsx';

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function useAll() {
  const [all, setAll] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => { try { setAll(await listAll()); setErr(''); } catch (e) { setErr(e.message); } }, []);
  useEffect(() => { load(); return subscribe('master-chars', [{ table: 'characters' }], () => load(), { resync: load }); }, [load]);
  return { all, setAll, err, reload: load };
}

// ---------- fichas ----------
const remembered = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const remember = (k, v) => { try { localStorage.setItem(k, v); } catch { /* vale só agora */ } };

function KindPicker({ value, onChange }) {
  return (
    <div className="kind-row" role="group" aria-label="Tipo">
      {NPC_KINDS.map((k) => <Btn key={k.id} size="sm" variant={value === k.id ? 'primary' : 'ghost'} aria-pressed={value === k.id} onClick={() => onChange(k.id)}>{k.icon} {k.label}</Btn>)}
    </div>
  );
}

function NewNpcModal({ onClose, onCreate }) {
  const [cat, setCat] = useState('alien');
  const [name, setName] = useState('');
  const [kind, setKind] = useState('npc');
  return (
    <Modal title="Novo personagem do mestre" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); onCreate(cat, name.trim(), kind); }}>
        <KindPicker value={kind} onChange={setKind} />
        <div className="cat-grid">
          {CATEGORIES.map((c) => (
            <button type="button" key={c.id} className={`cat-opt${cat === c.id ? ' on' : ''}`} onClick={() => setCat(c.id)}><span className="cat-ico">{c.icon}</span><strong>{c.label}</strong></button>
          ))}
        </div>
        <Field label="Nome"><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="row end"><Btn onClick={onClose}>Cancelar</Btn><Btn variant="primary" type="submit">Criar</Btn></div>
      </form>
    </Modal>
  );
}

function SheetsTab({ user, data, onOpen }) {
  const toast = useToast();
  const { all, err, reload } = data;
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState(() => remembered('fichas-ordem', 'recentes'));
  const [npcModal, setNpcModal] = useState(false);
  const [adapting, setAdapting] = useState(null);
  const list = useMemo(() => sortSheets((all || []).filter((c) => (!cat || c.category === cat) && kindMatches(c, kind) && sheetMatches(c, q)), sort), [all, q, cat, kind, sort]);
  async function createNpc(category, name, npcKindId) {
    try { const row = await createCharacter({ ownerId: user.id, category, isNpc: true, name, npcKind: npcKindId }); setNpcModal(false); onOpen(row.id); } catch (e) { toast(e.message, { tone: 'err' }); }
  }
  async function remove(c) {
    if (!window.confirm(`Apagar “${c.name || 'sem nome'}”? Isso não pode ser desfeito.`)) return;
    try { await deleteCharacter(c.id); reload(); } catch (e) { toast(e.message, { tone: 'err' }); }
  }
  return (
    <div className="stack">
      <div className="card row wrap">
        <input className="input search grow" type="search" placeholder="Buscar por nome, player, rank ou raça…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-auto" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria">
          <option value="">Todas as categorias</option>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <select className="input w-auto" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo">
          {KIND_FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className="input w-auto" value={sort} onChange={(e) => { setSort(e.target.value); remember('fichas-ordem', e.target.value); }} aria-label="Ordenar por">
          {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <Btn variant="primary" onClick={() => setNpcModal(true)}>+ NPC, criatura ou boss</Btn>
      </div>
      {err ? <div className="notice warn">{err}</div> : null}
      {all === null ? <p className="muted pad">Carregando…</p> : list.length ? (
        <div className="char-grid">
          {list.map((c) => {
            const d = normalizeSheet(c.data, c.category);
            const eb = effectiveBars(d);
            const k = npcKind(d);
            return (
              <article key={c.id} className="card char">
                <button type="button" className="char-open" onClick={() => onOpen(c.id)}>
                  <AdjustedPhoto src={d.photos[0]} adj={d.photoAdjust[0]} className="photo-sm" label="" />
                  <div className="char-info">
                    <span className="badge">{catInfo(c.category).icon} {catInfo(c.category).label}{c.is_npc ? ` · ${k.icon} ${k.label}` : ''}</span>
                    <h3>{c.name || 'Sem nome'}</h3>
                    <p className="muted">{c.is_npc ? 'Do mestre' : `Player: ${d.info.player || '—'}`}</p>
                    <div className="mini-bars">
                      {shownBars(eb).map((b) => <span key={b.key} className={`mb tone-${b.tone}`} title={b.label}>{eb[b.key].cur}/{eb[b.key].max}</span>)}
                      <span className="mb lvl" title="Nível">Nv {d.level}</span>
                      <span className="mb" title="Soma dos atributos">Atributos {totalAttrs(d)}</span>
                      <span className="mb coin" title="Moedas">🪙 {d.coins}</span>
                    </div>
                  </div>
                </button>
                <div className="row wrap">
                  {c.is_npc ? <Btn size="sm" className="grow" onClick={() => setAdapting(c)}>Adaptar ao grupo</Btn> : null}
                  <Btn size="sm" className="grow" variant="danger" onClick={() => remove(c)}>Apagar</Btn>
                </div>
              </article>
            );
          })}
        </div>
      ) : <Empty>Nenhuma ficha encontrada.</Empty>}
      {adapting ? <AdaptModal npc={adapting} all={all} onClose={() => setAdapting(null)} onDone={() => { setAdapting(null); reload(); }} /> : null}
      {npcModal ? <NewNpcModal onClose={() => setNpcModal(false)} onCreate={createNpc} /> : null}
    </div>
  );
}

// ---------- NPCs e compartilhamento ----------
function ShareModal({ npc, onClose }) {
  const toast = useToast();
  const [players, setPlayers] = useState(null);
  const [shared, setShared] = useState(new Set());
  useEffect(() => {
    Promise.all([listPlayers(), listShares(npc.id)]).then(([p, s]) => { setPlayers(p); setShared(new Set(s.map((x) => x.user_id))); }).catch((e) => toast(e.message, { tone: 'err' }));
  }, [npc.id, toast]);
  async function toggle(uid) {
    const on = shared.has(uid);
    try {
      if (on) await removeShare(npc.id, uid); else await addShare(npc.id, uid);
      setShared((s) => { const n = new Set(s); if (on) n.delete(uid); else n.add(uid); return n; });
    } catch (e) { toast(e.message, { tone: 'err' }); }
  }
  return (
    <Modal title={`Compartilhar “${npc.name || 'NPC'}”`} onClose={onClose}>
      <p className="hint">Os players marcados veem este NPC (somente leitura) e podem convidá-lo para uma party — com a sua aprovação.</p>
      {players === null ? <p className="muted">Carregando players…</p> : players.length ? (
        <ul className="plain-list">
          {players.map((p) => (
            <li key={p.user_id}>
              <label className="check">
                <input type="checkbox" checked={shared.has(p.user_id)} onChange={() => toggle(p.user_id)} />
                <span><strong>{p.email}</strong><small>{p.characters?.length ? p.characters.join(', ') : 'sem fichas ainda'}</small></span>
              </label>
            </li>
          ))}
        </ul>
      ) : <Empty>Nenhuma conta encontrada.</Empty>}
    </Modal>
  );
}

function NpcsTab({ data, onOpen }) {
  const npcs = (data.all || []).filter((c) => c.is_npc);
  const [sharing, setSharing] = useState(null);
  const toast = useToast();
  async function setKind(c, kind) {
    try {
      const row = await getCharacter(c.id); // a versão mais nova, para não apagar outra mudança
      const res = row ? await saveCharacter(row.id, row.rev, { data: { ...row.data, npcKind: kind } }) : { conflict: true };
      if (res.conflict) toast('A ficha mudou agora mesmo. Tente de novo.', { tone: 'err' });
      data.reload();
    } catch (e) { toast(e.message, { tone: 'err' }); }
  }
  return (
    <div className="stack">
      {npcs.length ? (
        <div className="char-grid">
          {npcs.map((c) => (
            <article key={c.id} className="card char">
              <button type="button" className="char-open" onClick={() => onOpen(c.id)}>
                <AdjustedPhoto src={normalizeSheet(c.data, c.category).photos[0]} adj={normalizeSheet(c.data, c.category).photoAdjust[0]} className="photo-sm" label="" />
                <div className="char-info"><span className="badge">{catInfo(c.category).icon} {catInfo(c.category).label}</span><h3>{c.name || 'Sem nome'}</h3></div>
              </button>
              <KindPicker value={npcKind(c.data).id} onChange={(k) => setKind(c, k)} />
              <Btn size="sm" onClick={() => setSharing(c)}>Compartilhar</Btn>
            </article>
          ))}
        </div>
      ) : <Empty>Nada por aqui. Use “+ NPC, criatura ou boss” na aba Fichas.</Empty>}
      {sharing ? <ShareModal npc={sharing} onClose={() => setSharing(null)} /> : null}
    </div>
  );
}

// ---------- rolagens ----------
function RollsTab() {
  const [rolls, setRolls] = useState(null);
  const [q, setQ] = useState('');
  const [more, setMore] = useState(true);
  useEffect(() => {
    listRolls({ limit: 60 }).then((r) => { setRolls(r); setMore(r.length === 60); }).catch(() => setRolls([]));
    return subscribe('rolls-feed', [{ table: 'rolls', event: 'INSERT' }], (p) => setRolls((l) => [p.new, ...(l || [])].slice(0, 500)));
  }, []);
  async function loadMore() {
    const last = rolls[rolls.length - 1];
    const r = await listRolls({ limit: 60, before: last?.created_at });
    setRolls((l) => [...l, ...r]); setMore(r.length === 60);
  }
  const shown = (rolls || []).filter((r) => !q || norm(`${r.character_name} ${r.expression}`).includes(norm(q)));
  return (
    <div className="stack">
      <div className="card row"><input className="input search grow" type="search" placeholder="Filtrar por personagem ou expressão…" value={q} onChange={(e) => setQ(e.target.value)} /><span className="live">● ao vivo</span></div>
      {rolls === null ? <p className="muted pad">Carregando…</p> : shown.length ? (
        <ul className="history card">
          {shown.map((r) => (
            <li key={r.id} className={r.detail?.crit || ''}>
              <span className="when">{fmtDate(r.created_at)}</span>
              <b>{r.character_name || '—'}</b>
              <code>{r.expression}</code>
              <strong>{r.total}</strong>
              {r.detail?.crit ? <em>{r.detail.crit === 'crit' ? 'crítico' : 'falha crítica'}</em> : null}
            </li>
          ))}
        </ul>
      ) : <Empty>Nenhuma rolagem ainda.</Empty>}
      {more && rolls?.length ? <Btn onClick={loadMore}>Carregar mais</Btn> : null}
    </div>
  );
}

export default function Master({ user, onOpen }) {
  // volta para a última aba (ex.: abrir uma ficha no meio do combate e voltar)
  const [tab, setTabNow] = useState(() => remembered('mestre-aba', 'fichas'));
  const setTab = (k) => { setTabNow(k); remember('mestre-aba', k); };
  const data = useAll();
  const tabs = [['fichas', 'Fichas'], ['npcs', 'NPCs e bosses'], ['rolagens', 'Rolagens'], ['combate', 'Combate'], ['loja', 'Loja'], ['cartas', 'Cartas'], ['erros', 'Erros']];
  return (
    <main className="page">
      <h1 className="display pagetitle">Painel do Mestre</h1>
      <div className="tabs" role="tablist">
        {tabs.map(([k, l]) => <button type="button" role="tab" aria-selected={tab === k} key={k} className={`tab${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'fichas' ? <SheetsTab user={user} data={data} onOpen={onOpen} /> : null}
      {tab === 'npcs' ? <NpcsTab data={data} onOpen={onOpen} /> : null}
      {tab === 'rolagens' ? <RollsTab /> : null}
      {tab === 'combate' ? <CombatTab user={user} data={data} /> : null}
      {tab === 'loja' ? <LojaTab user={user} data={data} /> : null}
      {tab === 'cartas' ? <CartasTab user={user} /> : null}
      {tab === 'erros' ? <ErrosTab data={data} /> : null}
    </main>
  );
}
