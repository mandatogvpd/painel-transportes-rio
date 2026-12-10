// Tela "BRT" do Menu: todas as linhas do BRT, com trajeto, horário de funcionamento em dia útil (do GTFS, quando o GTFS traz)
// e quantos veículos estão com sinal agora. Tocar numa linha a abre e enquadra no mapa. Dados: /dados/vivo/brt.json (build).
import { useEffect, useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { contarDaLinha } from '../../lib/mapa-vivo.js';
import { numero } from '../../lib/landing-comum.js';
import { horarioDoDia, trajetoComSeta } from '../../lib/mapa-menu-telas.js';
import PilulaLinha from './PilulaLinha.jsx';

export default function TelaBrt({ vivo, coresLinhas, onVoltar, onAbrirLinha }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo2 = true;
    fetch('/dados/vivo/brt.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => vivo2 && setDados(d.linhas ?? []))
      .catch(() => vivo2 && setErro(true));
    return () => {
      vivo2 = false;
    };
  }, []);
  const linhas = useMemo(() => dados ?? [], [dados]);
  return (
    <section className="mv-menu mv-tela" aria-label="BRT">
      <div className="mv-menu__topo">
        <button type="button" className="mv-voltar" onClick={onVoltar} aria-label="Voltar ao Menu">
          <HugeiconsIcon icon={ArrowLeft01Icon} size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <h2 className="mv-menu__titulo">BRT</h2>
      </div>
      <p className="mv-tela__texto">Todas as linhas do BRT do Rio. Toque na linha para ver estações, horários e ônibus ao vivo.</p>
      {erro && <p className="mv-aviso"><span>Não deu para carregar a lista do BRT agora. Tente de novo daqui a pouco.</span></p>}
      {!dados && !erro && <p className="mv-nota">Carregando as linhas…</p>}
      {dados && (
        <>
          <h3 className="mv-tela__subtitulo">Linhas ({numero(linhas.length)})</h3>
          <ul className="mv-lista-tela">
            {linhas.map((l) => {
              const ao = vivo ? contarDaLinha(vivo, l.codigo).total : null;
              const hora = horarioDoDia(l.horario);
              return (
                <li key={l.codigo}>
                  <button type="button" className="mv-lista-tela__item" onClick={() => onAbrirLinha(l.codigo)}>
                    <PilulaLinha codigo={l.codigo} modo="brt" cores={coresLinhas} />
                    <span className="mv-lista-tela__texto">
                      <strong>{trajetoComSeta(l.nome)}</strong>
                      <small>{[l.tipo, hora].filter(Boolean).join(' · ')}</small>
                      {ao != null && (
                        <small className={`mv-lista-tela__vivo${ao > 0 ? ' mv-lista-tela__vivo--sim' : ''}`}>
                          {ao > 0 ? `${numero(ao)} ${ao === 1 ? 'veículo' : 'veículos'} agora` : 'Nenhum veículo com sinal agora'}
                        </small>
                      )}
                    </span>
                    <HugeiconsIcon icon={ArrowRight01Icon} size={16} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
