// Painel do Radar de trânsito (dentro do painel do mapa). Só fatos medidos, em duas abas e uma faixa:
//   aba "Trânsito lento": pontos onde vários ônibus estão quase parados (cada um tem o seu ponto no mapa);
//   aba "Linhas demorando": linhas com grande intervalo ou frota muito baixa (seus ônibus ficam em destaque no mapa);
//   faixa "Avisos do COR de hoje" (recolhida): o mesmo componente da tela inicial (AvisosTransito).
// Regras de detecção (e o "como calculamos"): docs/METODOLOGIA-MAPA.md. Nada é estimado: sem medida, o painel diz "ainda medindo".
import { useEffect, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowRight01Icon, Cancel01Icon, Location01Icon, Pulse01Icon } from '@hugeicons/core-free-icons';
import AvisosTransito from './AvisosTransito.jsx';
import { estiloDoDistintivo, corDaLinha, rotuloDoVeiculo } from '../../lib/mapa-pilula.js';
import { horaRio, numero } from '../../lib/landing-comum.js';
import { textoIdade } from '../../lib/mapa-vivo.js';

const Icone = ({ icone, tamanho = 18 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;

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

export default function RadarMapa({ radar, aba = 'lento', onAba, selecionada = -1, onSelecionar, vivo, nomeDaLinha, coresLinhas, onAbrirLinha, onVoarPara, onFechar }) {
  const [todas, setTodas] = useState(false);
  const { criticas, retencoes, medidos, gpsParadoS, analisadas, totalDeLinhas, carregando } = radar;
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

      <div className="mv-radar__abas" role="tablist" aria-label="O que mostrar no Radar">
        {[['lento', 'Trânsito lento', retencoes.length], ['linhas', 'Linhas demorando', criticas.length]].map(([id, rotulo, n]) => (
          <button key={id} type="button" role="tab" id={`radar-a-${id}`} aria-selected={aba === id} aria-controls={`radar-p-${id}`} tabIndex={aba === id ? 0 : -1} onClick={() => onAba?.(id)}>
            {rotulo}
            <span className="mv-radar__n">{numero(n)}</span>
          </button>
        ))}
      </div>

      {aba === 'lento' && (
        <div className="mv-radar__bloco" role="tabpanel" id="radar-p-lento" aria-labelledby="radar-a-lento">
          <p className="mv-radar__aba-sub">Trechos com ônibus quase parados agora</p>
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
          ) : gpsParadoS != null ? (
            <p className="mv-nota" role="status">Sem leitura nova do GPS há {textoIdade(gpsParadoS)}. O Radar volta a medir quando o sinal voltar.</p>
          ) : medidos === 0 ? (
            <p className="mv-nota" role="status">Medindo… em cerca de 2 minutos o Radar compara as leituras do GPS.</p>
          ) : (
            <p className="mv-nota">Nenhum ponto de trânsito lento agora. Os ônibus estão andando.</p>
          )}
        </div>

      )}

      {aba === 'linhas' && (
        <div className="mv-radar__bloco" role="tabpanel" id="radar-p-linhas" aria-labelledby="radar-a-linhas">
          <p className="mv-radar__aba-sub">Linhas com poucos carros ou grande vão agora</p>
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
                        {c.comboio && <small className="mv-radar__comboio">Possível comboio: {c.comboio.onibus} ônibus juntos ({c.comboio.sentido === 1 ? 'volta' : 'ida'})</small>}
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

      )}

      <AvisosTransito mostrarVazio />
    </section>
  );
}
