// Avisos de trânsito (interdições) publicados pelo COR-Rio, em UMA linha que expande. Os dados vêm de
// /api/avisos-transito (functions/_lib/avisos.js), que lê a API oficial do site do COR. O painel não
// resume nem inventa: mostra o título do boletim, o horário e o link para o COR. Se não houver aviso
// recente ou o COR oscilar, o bloco simplesmente não aparece.
import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, ArrowDown01Icon } from '@hugeicons/core-free-icons';

const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
const ehHoje = (iso) => dia(iso) === dia(new Date().toISOString());

export default function AvisosTransito() {
  const [avisos, setAvisos] = useState([]);
  useEffect(() => {
    let vivo = true;
    const ler = () =>
      fetch('/api/avisos-transito', { headers: { Accept: 'application/json' } })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => vivo && setAvisos(d?.situacao === 'ok' ? d.avisos : []))
        .catch(() => {});
    ler();
    const t = window.setInterval(ler, 10 * 60_000);
    return () => {
      vivo = false;
      window.clearInterval(t);
    };
  }, []);
  if (!avisos.length) return null;
  const [maisNovo] = avisos;
  const n = avisos.length;
  return (
    <details className="mv-avisos">
      <summary>
        <span className="mv-avisos__icone" aria-hidden="true">
          <HugeiconsIcon icon={Alert02Icon} size={18} strokeWidth={2} />
        </span>
        <span className="mv-avisos__texto">
          <strong>{maisNovo.titulo}</strong>
          <small>
            {n} {n === 1 ? 'aviso de trânsito' : 'avisos de trânsito'} · COR-Rio
          </small>
        </span>
        <HugeiconsIcon className="mv-avisos__seta" icon={ArrowDown01Icon} size={16} strokeWidth={1.8} aria-hidden="true" />
      </summary>
      <ul className="mv-avisos__lista">
        {avisos.map((a) => (
          <li key={a.id}>
            <a href={a.link} target="_blank" rel="noopener noreferrer">
              {a.titulo}
            </a>
            <small>
              {ehHoje(a.em) ? 'Hoje' : dia(a.em)}, {hora(a.em)} · fonte: COR-Rio (cor.rio)
            </small>
          </li>
        ))}
      </ul>
    </details>
  );
}
