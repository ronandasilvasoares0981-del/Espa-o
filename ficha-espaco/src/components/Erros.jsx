import { useCallback, useEffect, useState } from 'react';
import { clearErrors, listErrors, listPlayers } from '../lib/api.js';
import { Btn, Empty, fmtDate } from './ui.jsx';

const KINDS = { tela: 'A tela quebrou', script: 'Erro no site' };
const PAGES = { party: 'Party', mestre: 'Painel do Mestre', ler: 'Link de leitura' };

/** Erros que aconteceram na tela de quem usa o site. Só o mestre vê. */
export default function ErrosTab({ data }) {
  const [list, setList] = useState(null);
  const [users, setUsers] = useState({});
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try {
      setList(await listErrors());
      setErr('');
      const ps = await listPlayers().catch(() => []);
      setUsers(Object.fromEntries(ps.map((p) => [p.user_id, p.characters?.length ? `${p.characters.join(', ')} (${p.email})` : p.email])));
    } catch (e) { setErr(e.message); setList([]); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const pageName = (page) => {
    const [a, b] = page.split('/').filter(Boolean);
    if (!a) return 'Lista de fichas';
    if (a === 'ficha') { const c = (data.all || []).find((x) => x.id === b); return c ? `Ficha de ${c.name || 'sem nome'}` : 'Ficha'; }
    return PAGES[a] || page;
  };
  async function clear() {
    if (!window.confirm('Apagar todos os erros desta lista? Isso não mexe nas fichas.')) return;
    try { await clearErrors(list[0].last_at); load(); } catch (e) { setErr(e.message); }
  }

  if (list === null) return <p className="muted pad">Carregando…</p>;
  return (
    <div className="stack">
      <div className="card row wrap">
        <p className="muted grow">Quando algo quebra na tela de alguém, aparece aqui. Só o mestre vê. Some sozinho depois de 30 dias.</p>
        <Btn size="sm" onClick={load}>Atualizar</Btn>
        {list.length ? <Btn size="sm" variant="danger" onClick={clear}>Apagar lista</Btn> : null}
      </div>
      {err ? <div className="notice warn">{err}</div> : null}
      {list.length ? (
        <ul className="list">
          {list.map((e) => (
            <li key={e.id} className="card stack-s err-item">
              <div className="chips"><strong>{KINDS[e.kind] || KINDS.script}</strong><span className="chip">{pageName(e.page)}</span>{e.times > 1 ? <span className="chip">{e.times}×</span> : null}</div>
              <span>{e.message}</span>
              <small className="muted">{users[e.user_id] || 'Conta não encontrada'} · {fmtDate(e.last_at)} · {e.device}{e.version ? ` · versão ${e.version}` : ''}</small>
              {e.stack ? <details className="fx-picker"><summary>Detalhes técnicos</summary><pre>{e.stack}</pre></details> : null}
            </li>
          ))}
        </ul>
      ) : err ? null : <Empty>Nenhum erro registrado.</Empty>}
    </div>
  );
}
