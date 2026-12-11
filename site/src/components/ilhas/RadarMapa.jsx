// Painel do Radar de trânsito (dentro do painel do mapa). Só fatos medidos, em três blocos curtos:
//   1. Trânsito lento agora: pontos onde vários ônibus estão quase parados (cada um tem o seu ponto no mapa);
//   2. Linhas com maior demora agora;
//   3. Avisos do COR de hoje (recolhido).
// Regras de detecção (e o "como calculamos"): docs/METODOLOGIA-MAPA.md. Nada é estimado: sem medida, o painel diz "ainda medindo".
import { useEffect, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, ArrowDown01Icon, ArrowRight01Icon, Cancel01Icon, Location01Icon, Pulse01Icon } from '@hugeicons/core-free-icons';
import { estiloDoDistintivo, corDaLinha, rotuloDoVeiculo } from '../../lib/mapa-pilula.js';
import { horaRio, numero } from '../../lib/landing-comum.js';

const Icone = ({ icone, tamanho = 18 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
const horaCurta = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

const LINHAS_VISIVEIS = 8;
const TITULO_DO_TIPO = { sem_sinal: 'Sem ônibus com sinal agora', vao: 'Grande intervalo sem ônibus', frota: 'Poucos ônibus rodando agora' };
const sentidoDoAlerta = (principal) => {
  const m = /^vao-(\d)/.exec(principal?.id ?? '');
  return m ? (m[1] === '0' ? 'Ida' : 'Volta') : '';
};
const listaDeLinhas = (linhas) => `Linhas ${linhas.slice(0, 5).join(', ')}${linhas.length > 5 ? ` e mais ${linhas.length - 5}` : ''}`;

function Pilula({ codigo, modo, cores }) {
  return (
    <span className="mv-badge" style={estiloDoDistintivo(corDaLinha(codigo, modo, cores))}>
      {rotuloDoVeiculo(codigo, modo)}
    </span>
  );
}

function useAvisosDoCor() {
  const [avisos, setAvisos] = useState(null);
  useEffect(() => {
    let vivo = true;
    fetch('/api/avisos-transito', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => vivo && setAvisos(d?.situacao === 'ok' ? d.avisos : []))
      .catch(() => vivo && setAvisos([]));
    return () => {
      vivo = false;
    };
  }, []);
  return avisos;
}

export default function RadarMapa({ radar, selecionada = -1, onSelecionar, vivo, nomeDaLinha, coresLinhas, onAbrirLinha, onVoarPara, onFechar }) {
  const avisos = useAvisosDoCor();
  const [todas, setTodas] = useState(false);
  const { criticas, retencoes, medidos, analisadas, totalDeLinhas, carregando } = radar;
  const topo = todas ? criticas : criticas.slice(0, LINHAS_VISIVEIS);
  const refs = useRef(new Map());
  // Tocou no ponto do mapa: o item correspondente da lista rola até a vista.
  useEffect(() => {
    if (selecionada >= 0) refs.current.get(selecionada)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selecionada]);
  return (
    <section className="mv-radar" aria-label="Radar de trânsito">
      <header className="mv-radar__topo">
        <span className="mv-radar__icone" aria-hidden="true"><Icone icone={Pulse01Icon} tamanho={20} /></span>
        <div>
          <h2 className="mv-radar__titulo">Radar de trânsito</h2>
          <p className="mv-radar__sub">Dados do GPS da Prefeitura{vivo ? ` às ${horaRio(vivo.gerado_em)}` : ''}</p>
        </div>
        <button type="button" className="mv-fechar" onClick={onFechar} aria-label="Desligar o Radar de trânsito" title="Desligar o Radar">
          <Icone icone={Cancel01Icon} />
        </button>
      </header>

      <div className="mv-radar__bloco">
        <h3>Trânsito lento agora</h3>
        {retencoes.length > 0 ? (
          <ul className="mv-radar__lista">
            {retencoes.map((r, i) => (
              <li key={`${r.lat}${r.lon}`} ref={(el) => (el ? refs.current.set(i, el) : refs.current.delete(i))}>
                <button
                  type="button"
                  aria-current={i === selecionada ? 'true' : undefined}
                  onClick={() => {
                    onSelecionar?.(r);
                    onVoarPara(r.lat, r.lon, 16);
                  }}
                >
                  <span className="mv-radar__ponto" aria-hidden="true">{numero(r.veiculos)}</span>
                  <span className="mv-radar__texto">
                    <strong>{numero(r.veiculos)} ônibus quase parados</strong>
                    <small>{listaDeLinhas(r.linhas)}</small>
                  </span>
                  <Icone icone={Location01Icon} tamanho={16} />
                </button>
              </li>
            ))}
          </ul>
        ) : medidos === 0 ? (
          <p className="mv-nota" role="status">Medindo… em cerca de 2 minutos o Radar compara as leituras do GPS.</p>
        ) : (
          <p className="mv-nota">Nenhum ponto de trânsito lento agora. Os ônibus estão andando.</p>
        )}
      </div>

      <div className="mv-radar__bloco">
        <h3>Linhas com maior demora agora</h3>
        {carregando && <p className="mv-nota" role="status">Analisando as linhas… {numero(analisadas)} de {numero(totalDeLinhas)}</p>}
        {topo.length > 0 ? (
          <ul className="mv-radar__lista mv-radar__lista--linhas">
            {topo.map((c) => {
              const sentido = sentidoDoAlerta(c.principal);
              return (
                <li key={c.linha}>
                  <button type="button" onClick={() => onAbrirLinha(c.linha)}>
                    <Pilula codigo={c.linha} modo={c.modo} cores={coresLinhas} />
                    <span className="mv-radar__texto">
                      <strong>{TITULO_DO_TIPO[c.principal.tipo] ?? c.principal.titulo}{sentido ? ` (${sentido})` : ''}</strong>
                      <small>{nomeDaLinha(c.linha)}</small>
                    </span>
                    <Icone icone={ArrowRight01Icon} tamanho={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          !carregando && <p className="mv-nota">Nenhuma linha com demora grave agora.</p>
        )}
        {criticas.length > LINHAS_VISIVEIS && (
          <button type="button" className="mv-radar__mais" aria-expanded={todas} onClick={() => setTodas((v) => !v)}>
            {todas ? 'Mostrar menos' : `Ver mais ${numero(criticas.length - LINHAS_VISIVEIS)} ${criticas.length - LINHAS_VISIVEIS === 1 ? 'linha' : 'linhas'}`}
          </button>
        )}
        {criticas.length > 0 && <p className="mv-nota">As outras linhas ficam esmaecidas no mapa.</p>}
      </div>

      <details className="mv-radar__bloco mv-radar__avisos-det">
        <summary>
          <span>Avisos do COR de hoje</span>
          <span className="mv-radar__badge" aria-label={avisos === null ? 'consultando' : `${avisos.length} ${avisos.length === 1 ? 'aviso' : 'avisos'} hoje`}>{avisos === null ? '…' : avisos.length}</span>
          <HugeiconsIcon className="mv-radar__seta" icon={ArrowDown01Icon} size={16} strokeWidth={1.8} aria-hidden="true" />
        </summary>
        {avisos === null && <p className="mv-nota">Consultando o COR-Rio…</p>}
        {avisos && avisos.length === 0 && <p className="mv-nota">Nenhum aviso do COR para hoje.</p>}
        {avisos && avisos.length > 0 && (
          <ul className="mv-radar__avisos">
            {avisos.slice(0, 5).map((a) => (
              <li key={a.id}>
                <Icone icone={Alert02Icon} tamanho={16} />
                <span>
                  <a href={a.link} target="_blank" rel="noopener noreferrer">{a.titulo}</a>
                  <small>{horaCurta(a.em)} · COR-Rio</small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  );
}
