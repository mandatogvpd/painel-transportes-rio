// Painel-resumo do "Radar de atrasos e lentidão" (dentro do painel do mapa). Mostra, só com fatos medidos:
// linhas com maior irregularidade agora, trechos com retenção medida e interdições do COR-Rio.
// Regras de detecção: docs/METODOLOGIA-MAPA.md. Nada é estimado: sem medida, o painel diz "ainda medindo".
import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, ArrowRight01Icon, Cancel01Icon, Location01Icon, Pulse01Icon } from '@hugeicons/core-free-icons';
import { estiloDoDistintivo, corDaLinha, rotuloDoVeiculo } from '../../lib/mapa-pilula.js';
import { horaRio, numero } from '../../lib/landing-comum.js';
import { DESLOCAMENTO_RETIDO_M, INTERVALO_MAX_S, INTERVALO_MIN_S, MIN_LINHAS_RETIDAS, MIN_VEICULOS_RETIDOS, PONTA_DO_TRACADO_M } from '../../lib/mapa-radar.js';

const Icone = ({ icone, tamanho = 18 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
const horaCurta = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

const TITULO_DO_TIPO = { sem_sinal: 'Sem sinal de ônibus', vao: 'Ônibus demorando a passar', frota: 'Poucos ônibus rodando' };
const NIVEIS_LEGENDA = [
  { id: 'vermelho', rotulo: 'Vermelho', texto: 'Severo: 8 ou mais ônibus quase parados, pouquíssimos ônibus rodando ou 60% do trajeto sem ônibus', cor: '#e5322d' },
  { id: 'laranja', rotulo: 'Laranja', texto: 'Moderado: 6 ou 7 ônibus quase parados ou de 40% a 59% do trajeto sem ônibus', cor: '#f28c00' },
  { id: 'amarelo', rotulo: 'Amarelo', texto: 'Atenção: 4 ou 5 ônibus quase parados, de linhas diferentes', cor: '#ffd60a' },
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
          <p className="mv-nota">O mapa mostra só os trechos com retenção ou atraso medido agora. Os ônibus normais ficam escondidos. Toque num trecho para abrir a linha.</p>
          <ul className="mv-radar__legenda" aria-label="Legenda das cores">
            {NIVEIS_LEGENDA.map((n) => (
              <li key={n.id}>
                <span className="mv-radar__amostra" style={{ background: n.cor }} aria-hidden="true" />
                <span><strong>{n.rotulo}</strong> · {niveis?.[n.id] ?? 0} {(niveis?.[n.id] ?? 0) === 1 ? 'linha' : 'linhas'}<small>{n.texto}</small></span>
              </li>
            ))}
          </ul>
          {carregando && <p className="mv-nota" role="status">Analisando as linhas… {numero(analisadas)} de {numero(totalDeLinhas)}</p>}
          {!carregando && (niveis?.vermelho ?? 0) + (niveis?.laranja ?? 0) + (niveis?.amarelo ?? 0) === 0 && <p className="mv-nota">Nenhum trajeto congestionado medido agora.</p>}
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
          <p className="mv-nota" role="status">Medindo… em cerca de 1 minuto o painel compara duas leituras do GPS.</p>
        ) : (
          <p className="mv-nota">Nenhuma retenção medida agora ({numero(medidos)} ônibus medidos).</p>
        )}
      </div>

      <div className="mv-radar__bloco">
        <h3>Avisos de trânsito de hoje (COR-Rio)</h3>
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
      </div>

      </>)}

      <details className="mv-mais mv-radar__como">
        <summary>Entenda o cálculo</summary>
        <div>
          <p><strong>Linhas com problema:</strong> menos da metade dos ônibus que costumam rodar nesse dia e hora (média das últimas 8 semanas), mais da metade do trajeto sem nenhum ônibus, ou nenhum sinal numa hora em que havia saídas previstas. São as mesmas regras do cartão de cada linha.</p>
          <p><strong>Retenção:</strong> ônibus em viagem que andaram até {DESLOCAMENTO_RETIDO_M} m entre duas leituras seguidas do GPS ({INTERVALO_MIN_S} a {INTERVALO_MAX_S} segundos de intervalo). Só vale com pelo menos {MIN_VEICULOS_RETIDOS} ônibus de {MIN_LINHAS_RETIDAS} linhas diferentes, e quando eles são 60% ou mais dos ônibus medidos ali. Ônibus parados nos primeiros e últimos {PONTA_DO_TRACADO_M} m do trajeto (terminais e pontos finais) e ônibus sem viagem atribuída ficam de fora.</p>
          <p><strong>Cores dos trajetos:</strong> vermelho, laranja e amarelo seguem a tabela da legenda. O trecho pintado é onde o problema foi medido: o pedaço sem ônibus, ou o pedaço em volta dos ônibus parados.</p>
          <p>Não é velocidade oficial da Prefeitura nem previsão de tempo: é o deslocamento medido nas coordenadas do GPS.</p>
        </div>
      </details>
    </section>
  );
}
