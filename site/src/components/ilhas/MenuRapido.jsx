// Menu rápido do painel flutuante: atalhos úteis e a calculadora "Quanto você gasta de passagem" (100% no aparelho,
// sem servidor). Abre dentro do painel só quando a pessoa toca em "Menu"; o estado inicial do mapa não muda.
import { useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon, ArrowRight01Icon, Bus01Icon, Calculator01Icon, InformationCircleIcon, Location01Icon, MapsIcon, ShieldKeyIcon, Sorting05Icon, Train01Icon } from '@hugeicons/core-free-icons';
import { MODAIS_TARIFA, VIAGENS_POR_TARIFA_JAE, calcularGasto } from '../../lib/mapa-tarifas.js';

const reais = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const Icone = ({ icone, tamanho = 20 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.7} aria-hidden="true" />;

function Atalho({ icone, titulo, nota, href, onClick }) {
  const miolo = (
    <>
      <Icone icone={icone} />
      <span className="mv-menu__texto"><strong>{titulo}</strong>{nota && <small>{nota}</small>}</span>
      <Icone icone={ArrowRight01Icon} tamanho={16} />
    </>
  );
  return href ? <a className="mv-menu__item" href={href}>{miolo}</a> : <button type="button" className="mv-menu__item" onClick={onClick}>{miolo}</button>;
}

function Calculadora({ onVoltar }) {
  const [dias, setDias] = useState(5);
  const [viagens, setViagens] = useState({});
  const [tarifas, setTarifas] = useState(() => Object.fromEntries(MODAIS_TARIFA.map((m) => [m.id, m.tarifa == null ? '' : String(m.tarifa).replace('.', ',')])));
  const [integracao, setIntegracao] = useState(false);
  const valores = useMemo(() => Object.fromEntries(Object.entries(tarifas).map(([k, v]) => [k, v === '' ? null : Number(String(v).replace(',', '.'))])), [tarifas]);
  const r = useMemo(() => calcularGasto({ dias, viagens, integracao }, valores), [dias, viagens, integracao, valores]);
  const usou = Object.values(viagens).some((n) => Number(n) > 0);
  const num = (fn) => (e) => fn(e.target.value === '' ? '' : Math.max(0, Number(e.target.value)));
  return (
    <div className="mv-calc">
      <button type="button" className="mv-voltar" onClick={onVoltar} aria-label="Voltar ao menu"><Icone icone={ArrowLeft01Icon} /></button>
      <h2 className="mv-menu__titulo">Quanto você gasta de passagem</h2>
      <p className="mv-nota">Monte a sua rotina. As contas ficam no seu aparelho; nada é enviado.</p>
      <label className="mv-calc__campo">
        <span>Dias por semana</span>
        <input type="number" inputMode="numeric" min="0" max="7" value={dias} onChange={num((v) => setDias(v === '' ? 0 : Math.min(7, v)))} />
      </label>
      <fieldset className="mv-calc__modais">
        <legend>Viagens por dia, em cada modal</legend>
        <p className="mv-nota">Conte cada vez que você embarca (ida e volta de ônibus = 2).</p>
        {MODAIS_TARIFA.map((m) => (
          <div className="mv-calc__linha" key={m.id}>
            <span className="mv-calc__nome">{m.rotulo}</span>
            <label>
              <span className="visualmente-oculto">Viagens por dia de {m.rotulo}</span>
              <input type="number" inputMode="numeric" min="0" max="20" value={viagens[m.id] ?? ''} placeholder="0" onChange={num((v) => setViagens((x) => ({ ...x, [m.id]: v })))} />
            </label>
            <label className="mv-calc__tarifa">
              <span>R$</span>
              <input type="text" inputMode="decimal" value={tarifas[m.id]} placeholder="valor" aria-label={`Tarifa de ${m.rotulo}, em reais`} onChange={(e) => setTarifas((t) => ({ ...t, [m.id]: e.target.value }))} />
            </label>
          </div>
        ))}
      </fieldset>
      <label className="mv-calc__integracao">
        <input type="checkbox" checked={integracao} onChange={(e) => setIntegracao(e.target.checked)} />
        <span>Uso a integração do Bilhete Único / Jaé entre ônibus, BRT e VLT</span>
      </label>
      <div className="mv-calc__resultado" role="status" aria-live="polite">
        {usou ? (
          <>
            <p><span>Por semana</span><strong>{reais(r.semanal)}</strong></p>
            <p><span>Por mês</span><strong>{reais(r.mensal)}</strong></p>
            {r.semValor.length > 0 && <p className="mv-nota">Falta informar a tarifa de: {r.semValor.map((id) => MODAIS_TARIFA.find((m) => m.id === id)?.rotulo ?? 'ônibus, BRT e VLT').join(', ')}. Esse modal ficou fora da soma.</p>}
          </>
        ) : (
          <p className="mv-nota">Informe quantas viagens você faz por dia para ver o gasto.</p>
        )}
      </div>
      <details className="mv-mais">
        <summary>De onde vêm as tarifas</summary>
        <div>
          <p>Ônibus, BRT e VLT municipais: R$ 5,00 desde 4/1/2026, reajuste da Prefeitura do Rio (<a href="https://diariodotransporte.com.br/2025/12/30/aumento-de-tarifas-de-onibus-e-vlt-no-rio-de-janeiro-paes-define-valor-em-r-5/" target="_blank" rel="noopener noreferrer">Diário do Transporte</a>).</p>
          <p>Metrô: R$ 7,90 para o passageiro comum em jan/2026 (<a href="https://www.brasildefato.com.br/2026/01/12/rio-tem-aumento-na-tarifa-dos-transportes-e-no-repasse-as-empresas-de-onibus/" target="_blank" rel="noopener noreferrer">Brasil de Fato</a>); pode ter mudado.</p>
          <p>Integração: com ela marcada, o painel conta uma tarifa a cada {VIAGENS_POR_TARIFA_JAE} viagens municipais no dia (regra publicada em ago/2026; confirme no site do Jaé).</p>
          <p>Trem e barcas: não conseguimos conferir o valor atual, então ficam em branco. Digite o que você paga. Corrija qualquer valor acima se ele estiver diferente.</p>
          <p>É uma conta simples, sem gratuidades, descontos nem tarifa social. O painel não estima nada além do que você informa.</p>
        </div>
      </details>
    </div>
  );
}

export default function MenuRapido({ onFechar, onBairros }) {
  const [tela, setTela] = useState('lista');
  if (tela === 'calculadora') return <Calculadora onVoltar={() => setTela('lista')} />;
  return (
    <nav className="mv-menu" aria-label="Menu rápido">
      <div className="mv-menu__topo">
        <button type="button" className="mv-voltar" onClick={onFechar} aria-label="Fechar o menu"><Icone icone={ArrowLeft01Icon} /></button>
        <h2 className="mv-menu__titulo">Menu</h2>
      </div>
      <div className="mv-menu__grupo">
        <Atalho icone={Calculator01Icon} titulo="Quanto você gasta de passagem" nota="Monte sua rotina e veja o custo do mês" onClick={() => setTela('calculadora')} />
      </div>
      <div className="mv-menu__grupo">
        <Atalho icone={Bus01Icon} titulo="Todas as linhas" nota="Busque qualquer linha" href="/linhas/" />
        <Atalho icone={Sorting05Icon} titulo="Rankings de qualidade (IQT)" nota="Quem está melhor e pior" href="/rankings/" />
        <Atalho icone={MapsIcon} titulo="Bairros" nota="Veja os ônibus de um bairro" onClick={onBairros} />
        <Atalho icone={Train01Icon} titulo="BRT" nota="Estações e linhas" href="/brt/" />
        <Atalho icone={InformationCircleIcon} titulo="Sobre os dados" nota="De onde vem cada número" href="/sobre-os-dados/" />
        <Atalho icone={ShieldKeyIcon} titulo="Privacidade e permissões" nota="Sua localização fica no aparelho" href="/privacidade/" />
        <Atalho icone={InformationCircleIcon} titulo="Termos de Uso" nota="Regras e limites das informações" href="/termos/" />
      </div>
    </nav>
  );
}
