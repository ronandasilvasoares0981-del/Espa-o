import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { RANKS, itemQty, moveItem, setItemQty } from '../lib/sheet.js';
import { photoFit, uploadPhoto } from '../lib/image.js';
import { Btn, Modal } from './ui.jsx';
import { useToast } from './Toast.jsx';
import { Cropper } from './PhotoBox.jsx';
import { CardBadge } from './sections.jsx';

const NO_ADJUST = { x: 0, y: 0, z: 1 };
const VIEW_KEY = 'ficha-espaco:itens-view';
const readView = () => { try { return localStorage.getItem(VIEW_KEY) === 'grade' ? 'grade' : 'lista'; } catch { return 'lista'; } };

/** Lista ou Grade: a escolha fica guardada no aparelho e vale para Equipamentos, Skills e Talentos. */
export function useItemsView() {
  const [view, setView] = useState(readView);
  const pick = (v) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* sem armazenamento: vale só agora */ } };
  return [view, pick];
}

export function ViewToggle({ view, onPick, label }) {
  return (
    <div className="view-toggle" role="group" aria-label={`Modo de exibição de ${label}`}>
      {[['lista', '☰ Lista'], ['grade', '▦ Grade']].map(([id, text]) => (
        <Btn key={id} size="sm" variant={view === id ? 'primary' : 'ghost'} aria-pressed={view === id} onClick={() => onPick(id)}>{text}</Btn>
      ))}
    </div>
  );
}

function PhotoButton({ item, userId, onPatch }) {
  const toast = useToast();
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  async function pick(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true);
    try { onPatch({ photo: await uploadPhoto(f, userId), photoAdj: NO_ADJUST }); } catch (er) { toast(er.message, { tone: 'err' }); } finally { setBusy(false); }
  }
  return (
    <>
      <input ref={ref} type="file" accept="image/*" hidden onChange={pick} />
      <Btn size="sm" disabled={busy} onClick={() => ref.current?.click()}>{busy ? 'Enviando…' : item.photo ? '📷 Trocar' : '📷 Foto'}</Btn>
    </>
  );
}

function Badges({ def, item }) {
  const qty = itemQty(item);
  // em ficha antiga o campo "Qtd. / tipo" pode ter só o número: ele já aparece como xN
  const extra = def.qty && item.qty === undefined && /^\d+$/.test(String(item.extra || '').trim()) ? '' : item.extra;
  return (
    <>
      {def.qty ? <span className="chip">x{qty}</span> : null}
      {def.rank ? <span className="chip rank">Rank {item.rank || 'F'}</span> : null}
      {extra ? <span className="chip">{def.rank ? `${def.extra}: ` : ''}{extra}</span> : null}
    </>
  );
}

function ItemText({ def, item, editing, onPatch, onDone }) {
  if (editing) {
    return (
      <div className="stack-s">
        <input className="input" autoFocus placeholder={`${def.one} — nome`} value={item.name || ''} onChange={(e) => onPatch({ name: e.target.value })} aria-label="Nome" />
        <div className="item-head">
          {def.rank ? (
            <select className="input item-rank" value={item.rank || 'F'} onChange={(e) => onPatch({ rank: e.target.value })} aria-label="Rank">
              {RANKS.map((r) => <option key={r} value={r}>Rank {r}</option>)}
            </select>
          ) : null}
          <input className="input item-extra" placeholder={def.extra} value={item.extra || ''} onChange={(e) => onPatch({ extra: e.target.value })} aria-label={def.extra} />
        </div>
        <textarea className="input" rows={6} placeholder="Descrição" value={item.desc || ''} onChange={(e) => onPatch({ desc: e.target.value })} aria-label="Descrição" />
        <div className="row"><Btn size="sm" variant="primary" onClick={onDone}>Pronto</Btn><small className="muted">Salva automaticamente.</small></div>
      </div>
    );
  }
  return (
    <>
      <div className="item-title"><h4>{item.name || 'Sem nome'}</h4><Badges def={def} item={item} /></div>
      {item.desc ? <p className="item-desc">{item.desc}</p> : <p className="muted">Sem descrição.</p>}
      {item.card ? <CardBadge n={item.card} /> : null}
    </>
  );
}

function ItemControls({ def, item, index, total, editing, userId, onPatch, onMove, onEdit, onRemove }) {
  const qty = itemQty(item);
  const name = item.name || def.one;
  return (
    <div className="item-controls">
      {def.qty ? (
        <div className="item-qty">
          <Btn size="sm" disabled={qty <= 0} onClick={() => onPatch(setItemQty(item, qty - 1))} aria-label={`Diminuir ${name}`}>−</Btn>
          <input className="input" type="number" min="0" value={qty} onChange={(e) => onPatch(setItemQty(item, e.target.value))} aria-label={`Quantidade de ${name}`} />
          <Btn size="sm" onClick={() => onPatch(setItemQty(item, qty + 1))} aria-label={`Aumentar ${name}`}>+</Btn>
        </div>
      ) : null}
      <PhotoButton item={item} userId={userId} onPatch={onPatch} />
      {item.photo ? <Btn size="sm" onClick={() => onPatch({ photo: '', photoAdj: NO_ADJUST })}>Tirar foto</Btn> : null}
      {!editing ? <Btn size="sm" onClick={onEdit}>✎ Editar</Btn> : null}
      <div className="item-order">
        <Btn size="sm" disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Subir ${name}`}>▲</Btn>
        <Btn size="sm" disabled={index === total - 1} onClick={() => onMove(1)} aria-label={`Descer ${name}`}>▼</Btn>
      </div>
      <Btn size="sm" variant="danger" onClick={onRemove}>Tirar</Btn>
    </div>
  );
}

function PhotoFrame({ item }) {
  return <img src={item.photo} alt="" loading="lazy" draggable="false" style={photoFit(item.photoAdj)} />;
}

function Lightbox({ src, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="lightbox" role="dialog" aria-label="Foto ampliada" onClick={onClose}><img src={src} alt="" /></div>;
}

/**
 * Equipamentos, Skills e Talentos: foto à esquerda, texto no meio e botões à direita (Lista), ou quadros (Grade).
 * As janelas (`windows`) devem ser desenhadas fora do cartão: o vidro (backdrop-filter) prenderia um position: fixed dentro dele.
 */
export function useItemCards({ def, items, shown, view, canEdit, userId, setList, onRemove }) {
  const [editId, setEditId] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [cropId, setCropId] = useState(null);
  const [zoom, setZoom] = useState('');
  const closeDetail = useCallback(() => { setDetailId(null); setEditId(null); }, []);
  const closeZoom = useCallback(() => setZoom(''), []);
  const closeCrop = useCallback(() => setCropId(null), []);

  // pelo id, e não pela posição: a foto pode terminar de enviar depois de a lista mudar
  const patch = (id) => (p) => setList((a) => a.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const controls = (it, i) => (canEdit ? (
    <ItemControls def={def} item={it} index={i} total={items.length} editing={editId === it.id} userId={userId}
      onPatch={patch(it.id)} onEdit={() => setEditId(it.id)}
      onMove={(dir) => setList((a) => moveItem(a, i, dir))}
      onRemove={() => { closeDetail(); onRemove(i); }} />
  ) : null);
  const text = (it) => <ItemText def={def} item={it} editing={canEdit && editId === it.id} onPatch={patch(it.id)} onDone={() => setEditId(null)} />;
  const adjust = (it) => (canEdit ? <Btn size="sm" onClick={() => setCropId(it.id)}>✂ Ajustar</Btn> : null);

  const content = view === 'grade' ? (
    <ul className="item-grid">
      {shown.map(({ it }) => (
        <li key={it.id}>
          <button type="button" className="item-tile" onClick={() => { setEditId(null); setDetailId(it.id); }} aria-label={`Abrir ${it.name || def.one}`}>
            <span className="item-frame">{it.photo ? <PhotoFrame item={it} /> : <Icon kind="m" name={def.key} size={64} />}</span>
            {def.qty ? <span className="item-tile-tag">x{itemQty(it)}</span> : def.rank ? <span className="item-tile-tag">Rank {it.rank || 'F'}</span> : null}
            <span className="item-tile-name">{it.name || 'Sem nome'}</span>
          </button>
        </li>
      ))}
    </ul>
  ) : (
    <ul className="list">
      {shown.map(({ it, i }) => (
        <li key={it.id} className={`item-row${it.photo ? ' has-photo' : ''}${canEdit ? ' has-controls' : ''}`}>
          {it.photo ? (
            <div className="item-photo-col">
              <button type="button" className="item-frame" onClick={() => setZoom(it.photo)} aria-label={`Ampliar foto de ${it.name || def.one}`}><PhotoFrame item={it} /></button>
              {adjust(it)}
            </div>
          ) : null}
          <div className="item-text">{text(it)}</div>
          {controls(it, i)}
        </li>
      ))}
    </ul>
  );

  const at = items.findIndex((x) => x.id === detailId);
  const detail = detailId ? items[at] : null;
  const crop = cropId ? items.find((x) => x.id === cropId) : null;
  const windows = (
    <>
      {detail && !crop && view === 'grade' ? (
        <Modal title={def.one} onClose={closeDetail} wide>
          <div className={`item-detail${detail.photo ? ' has-photo' : ''}`}>
            {detail.photo ? <div className="item-photo-col"><div className="item-frame"><PhotoFrame item={detail} /></div>{adjust(detail)}</div> : null}
            <div className="item-text">{text(detail)}</div>
          </div>
          {controls(detail, at)}
        </Modal>
      ) : null}
      {crop?.photo ? (
        <Cropper whole src={crop.photo} adj={crop.photoAdj} hint="A foto aparece inteira. Use o controle para aproximar e arraste para mover." onClose={closeCrop}
          onSave={(a) => { patch(crop.id)({ photoAdj: a }); closeCrop(); }} />
      ) : null}
      {zoom ? <Lightbox src={zoom} onClose={closeZoom} /> : null}
    </>
  );
  const openNew = (id) => { setEditId(id); if (view === 'grade') setDetailId(id); };
  return { content, windows, openNew };
}
