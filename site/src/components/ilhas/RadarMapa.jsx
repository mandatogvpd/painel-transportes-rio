// Painel-resumo do "Radar de atrasos e lentidão" (dentro do painel do mapa). Mostra, só com fatos medidos:
// linhas com maior irregularidade agora, trechos com retenção medida e interdições do COR-Rio.
// Regras de detecção: docs/METODOLOGIA-MAPA.md. Nada é estimado: sem medida, o painel diz "ainda medindo".
import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, ArrowDown01Icon, ArrowRight01Icon, Cancel01Icon, Location01Icon, Pulse01Icon } from '@hugeicons/core-free-icons';
import { estiloDoDistintivo, corDaLinha, rotuloDoVeiculo } from '../../lib/mapa-pilula.js';
import { horaRio, numero } from '../../lib/landing-comum.js';
import { INTERVALO_MAX_S, INTERVALO_MIN_S, LEITURAS_LENTAS_MIN, MIN_LINHAS_RETIDAS, MIN_VEICULOS_RETIDOS, PONTA_DO_TRACADO_M, VELOCIDADE_RETIDO_KMH } from '../../lib/mapa-radar.js';
import { FROTA_COM_VAO, FROTA_SEVERA, MAX_ANOMALIAS, RETIDOS_LARANJA, RETIDOS_VERMELHO, VAO_LARANJA, VAO_MINIMO_M } from '../../lib/mapa-congestionamento.js';

const Icone = ({ icone, tamanho = 18 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
const horaCurta = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

const TITULO_DO_TIPO = { sem_sinal: 'Sem sinal de ônibus', vao: 'Ônibus demorando a passar', frota: 'Poucos ônibus rodando' };
const NIVEIS_LEGENDA = [
  { id: 'vermelho', rotulo: 'Vermelho', texto: `Severo: ${RETIDOS_VERMELHO} ou mais ônibus quase parados, ou 85% do trajeto sem ônibus com a frota bem abaixo do habitual`, cor: '#e5322d' },
  { id: 'laranja', rotulo: 'Laranja', texto: `Moderado: ${RETIDOS_LARANJA} ou ${RETIDOS_VERMELHO - 1} ônibus quase parados, ou de ${Math.round(VAO_LARANJA * 100)}% a 84% do trajeto sem ônibus`, cor: '#f28c00' },
  { id: 'amarelo', rotulo: 'Amarelo', texto: `Atenção: ${MIN_VEICULOS_RETIDOS} a ${RETIDOS_LARANJA - 1} ônibus quase parados, de linhas diferentes`, cor: '#ffd60a' },
];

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

export default function RadarMapa({ radar, modo = 'resumo', onModo, niveis, vivo, nomeDaLinha, coresLinhas, onAbrirLinha, onVoarPara, onFechar }) {
  const avisos = useAvisosDoCor();
  const { criticas, retencoes, medidos, analisadas, totalDeLinhas, carregando } = radar;
  const topo = criticas.slice(0, 8);
  return (
    <section className="mv-radar" aria-label="Radar de atrasos e lentidão">
      <header className="mv-radar__topo">
        <span className="mv-radar__icone" aria-hidden="true"><Icone icone={Pulse01Icon} tamanho={20} /></span>
        <div>
          <h2 className="mv-radar__titulo">Radar de atrasos e lentidão</h2>
          <p className="mv-radar__sub">
            Só fatos medidos · GPS da Prefeitura{vivo ? ` às ${horaRio(vivo.gerado_em)}` : ''}
          </p>
        </div>
        <button type="button" className="mv-fechar" onClick={onFechar} aria-label="Desligar o Radar de atrasos e lentidão" title="Desligar o Radar">
          <Icone icone={Cancel01Icon} />
        </button>
      </header>

      <div className="mv-radar__modos" role="group" aria-label="O que mostrar no mapa">
        <button type="button" aria-pressed={modo === 'resumo'} onClick={() => onModo?.('resumo')}>Linhas e retenções</button>
        <button type="button" aria-pressed={modo === 'trajetos'} onClick={() => onModo?.('trajetos')}>Trajetos congestionados</button>
      </div>

      {modo === 'trajetos' && (
        <div className="mv-radar__bloco">
          <h3>Trajetos congestionados agora</h3>
          <p className="mv-nota">O mapa mostra só as anomalias mais graves medidas agora (no máximo {MAX_ANOMALIAS}); o trânsito normal fica limpo e os ônibus normais ficam escondidos. Toque num trecho para abrir a linha.</p>
          <ul className="mv-radar__legenda" aria-label="Legenda das cores">
            {NIVEIS_LEGENDA.map((n) => (
              <li key={n.id}>
                <span className="mv-radar__amostra" style={{ background: n.cor }} aria-hidden="true" />
                <span><strong>{n.rotulo}</strong> · {niveis?.[n.id] ?? 0} {(niveis?.[n.id] ?? 0) === 1 ? 'linha' : 'linhas'}<small>{n.texto}</small></span>
              </li>
            ))}
          </ul>
          {carregando && <p className="mv-nota" role="status">Analisando as linhas… {numero(analisadas)} de {numero(totalDeLinhas)}</p>}
          {!carregando && (niveis?.vermelho ?? 0) + (niveis?.laranja ?? 0) + (niveis?.amarelo ?? 0) === 0 && (medidos === 0 ? <p className="mv-nota" role="status">Medindo… a lentidão só vale depois de {LEITURAS_LENTAS_MIN} intervalos seguidos do GPS (cerca de 2 minutos).</p> : <p className="mv-nota">Nenhum trajeto congestionado medido agora. É bom sinal: o trânsito de ônibus está dentro do normal.</p>)}
        </div>
      )}

      {modo === 'resumo' && (<>
      <div className="mv-radar__bloco">
        <h3>Linhas com maior irregularidade agora</h3>
        {carregando && (
          <p className="mv-nota" role="status">Analisando as linhas… {numero(analisadas)} de {numero(totalDeLinhas)}</p>
        )}
        {topo.length > 0 ? (
          <ul className="mv-radar__lista">
            {topo.map((c) => (
              <li key={c.linha}>
                <button type="button" onClick={() => onAbrirLinha(c.linha)}>
                  <Pilula codigo={c.linha} modo={c.modo} cores={coresLinhas} />
                  <span className="mv-radar__texto">
                    <strong>{TITULO_DO_TIPO[c.principal.tipo] ?? c.principal.titulo}</strong>
                    <small>{nomeDaLinha(c.linha)}{c.principal.curto ? ` · ${c.principal.curto}` : ''}</small>
                  </span>
                  <Icone icone={ArrowRight01Icon} tamanho={16} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          !carregando && <p className="mv-nota">Nenhuma linha com problema grave agora, entre as {numero(analisadas)} analisadas.</p>
        )}
        {criticas.length > topo.length && <p className="mv-nota">Mais {numero(criticas.length - topo.length)} {criticas.length - topo.length === 1 ? 'linha' : 'linhas'} com problema agora. As outras ficam esmaecidas no mapa.</p>}
      </div>

      <div className="mv-radar__bloco">
        <h3>Trechos com retenção de ônibus, medida agora</h3>
        {retencoes.length > 0 ? (
          <ul className="mv-radar__lista">
            {retencoes.slice(0, 6).map((r, i) => (
              <li key={`${r.lat}${r.lon}${i}`}>
                <button type="button" onClick={() => onVoarPara(r.lat, r.lon, 16)}>
                  <span className="mv-radar__ponto" aria-hidden="true"><Icone icone={Location01Icon} tamanho={16} /></span>
                  <span className="mv-radar__texto">
                    <strong>{numero(r.veiculos)} ônibus quase parados</strong>
                    <small>Das linhas {r.linhas.slice(0, 5).join(', ')}{r.linhas.length > 5 ? ` e mais ${r.linhas.length - 5}` : ''}</small>
                  </span>
                  <Icone icone={ArrowRight01Icon} tamanho={16} />
                </button>
              </li>
            ))}
          </ul>
        ) : medidos === 0 ? (
          <p className="mv-nota" role="status">Medindo… em cerca de 2 minutos o painel compara três leituras do GPS.</p>
        ) : (
          <p className="mv-nota">Nenhuma retenção medida agora ({numero(medidos)} ônibus medidos).</p>
        )}
      </div>

      <details className="mv-radar__bloco mv-radar__avisos-det">
        <summary>
          <span>Avisos de trânsito de hoje (COR-Rio)</span>
          <span className="mv-radar__badge" aria-label={avisos === null ? 'consultando' : `${avisos.length} ${avisos.length === 1 ? 'aviso' : 'avisos'} hoje`}>{avisos === null ? '…' : avisos.length}</span>
          <HugeiconsIcon className="mv-radar__seta" icon={ArrowDown01Icon} size={16} strokeWidth={1.8} aria-hidden="true" />
        </summary>
        {avisos === null && <p className="mv-nota">Consultando o COR-Rio…</p>}
        {avisos && avisos.length === 0 && <p className="mv-nota">Nenhum aviso do COR-Rio para hoje.</p>}
        {avisos && avisos.length > 0 && (
          <ul className="mv-radar__avisos">
            {avisos.slice(0, 5).map((a) => (
              <li key={a.id}>
                <Icone icone={Alert02Icon} tamanho={16} />
                <span>
                  <a href={a.link} target="_blank" rel="noopener noreferrer">{a.titulo}</a>
                  <small>{horaCurta(a.em)} · fonte: COR-Rio</small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </details>

      </>)}

      <details className="mv-mais mv-radar__como">
        <summary>Entenda o cálculo</summary>
        <div>
          <p><strong>Linhas com problema:</strong> menos da metade dos ônibus que costumam rodar nesse dia e hora (média das últimas 8 semanas), mais da metade do trajeto sem nenhum ônibus, ou nenhum sinal numa hora em que havia saídas previstas. São as mesmas regras do cartão de cada linha.</p>
          <p><strong>Retenção:</strong> ônibus em viagem com velocidade abaixo de {VELOCIDADE_RETIDO_KMH} km/h (deslocamento medido entre leituras do GPS com {INTERVALO_MIN_S} a {INTERVALO_MAX_S} segundos de intervalo) em {LEITURAS_LENTAS_MIN} intervalos seguidos. Só vale com pelo menos {MIN_VEICULOS_RETIDOS} ônibus de {MIN_LINHAS_RETIDAS} linhas diferentes na mesma região, e quando eles são 60% ou mais dos ônibus medidos ali. Ônibus nos primeiros e últimos {PONTA_DO_TRACADO_M} m do trajeto (terminais, pontos finais e reguladores) e ônibus sem viagem atribuída (garagem) ficam de fora.</p>
          <p><strong>Desvio grave:</strong> só com a média habitual da própria linha (últimas 8 semanas, mesmo dia e hora, mínimo de 6 ônibus): {Math.round(VAO_LARANJA * 100)}% ou mais do trajeto (e {VAO_MINIMO_M / 1000} km ou mais) sem ônibus com a frota abaixo de {Math.round(FROTA_COM_VAO * 100)}% do habitual, ou frota abaixo de {Math.round(FROTA_SEVERA * 100)}% do habitual. Sem base habitual, nada é pintado.</p>
          <p><strong>Cores dos trajetos:</strong> vermelho, laranja e amarelo seguem a tabela da legenda. O trecho pintado é só onde o problema foi medido (o pedaço sem ônibus ou o pedaço em volta dos ônibus parados), e o mapa mostra no máximo as {MAX_ANOMALIAS} anomalias mais graves da cidade.</p>
          <p>Não é velocidade oficial da Prefeitura nem previsão de tempo: é o deslocamento medido nas coordenadas do GPS.</p>
        </div>
      </details>
    </section>
  );
}
