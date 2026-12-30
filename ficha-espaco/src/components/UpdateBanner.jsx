import { useEffect, useRef, useState } from 'react';
import { checkVersion, openAssets } from '../lib/version.js';
import { Btn } from './ui.jsx';

const EVERY = 60 * 1000;
const MIN_GAP = 5000; // voltar para a janela várias vezes seguidas não repete a conferência

/** Faixa que avisa quando uma versão nova do site foi publicada. Nunca recarrega sozinha. */
export default function UpdateBanner() {
  const [found, setFound] = useState('');
  const later = useRef(''); // versão para a qual a pessoa disse "Depois"
  useEffect(() => {
    const open = openAssets();
    if (!open.length) return undefined; // rodando no computador, sem publicação
    let last = Date.now();
    const look = async () => {
      if (!navigator.onLine || document.visibilityState === 'hidden') return;
      last = Date.now();
      try { const v = await checkVersion(open); if (v !== later.current) setFound(v); } catch { /* sem internet: tenta depois */ }
    };
    const back = () => { if (Date.now() - last > MIN_GAP) look(); };
    const timer = setInterval(look, EVERY);
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, []);
  if (!found) return null;
  return (
    <div className="update-banner" role="status">
      <span className="grow">Nova versão do site disponível.</span>
      <Btn size="sm" variant="primary" onClick={() => window.location.reload()}>Atualizar agora</Btn>
      <Btn size="sm" onClick={() => { later.current = found; setFound(''); }}>Depois</Btn>
    </div>
  );
}
