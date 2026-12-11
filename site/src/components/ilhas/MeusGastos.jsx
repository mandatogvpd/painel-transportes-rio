// "Meus gastos" (Menu do mapa): a pessoa lança o que pagou de passagem (1 toque) e monta os "combos" de trajeto (Ida, Volta e
// extras) para ver quanto gasta por dia, por semana e por mês. TUDO fica no aparelho (localStorage, chaves "meus-gastos:"):
// não há envio a servidor. Tarifas, regra do Jaé e contas em src/lib/mapa-tarifas.js; leitura e gravação em
// src/lib/mapa-gastos-armazem.js.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon, ArrowRight01Icon, Cancel01Icon, Delete02Icon, InformationCircleIcon, LockIcon, MinusSignIcon, PlusSignIcon, UndoIcon } from '@hugeicons/core-free-icons';
import '../../styles/mapa-gastos.css';
import LetreiroLed from './LetreiroLed.jsx';
import {
  ATALHOS_LANCAMENTO,
  AVISO_FONTES,
  FONTES_TARIFAS,
  MAX_TRAJETOS_EXTRAS,
  MAX_TRANSPORTES_POR_TRAJETO,
  MODAIS_TARIFA,
  NOME_MAXIMO_TRAJETO,
  OUTRAS_TARIFAS_BARCAS,
  VIAGENS_POR_TARIFA_JAE,
  VIAGENS_POR_TARIFA_JAE_COM_BRT,
  adicionarLancamento,
  adicionarTransporte,
  botaoDoCabecalho,
  calcularCombos,
  criarLancamento,
  dataHoraCurta,
  itemDoCombo,
  lerValor,
  limparTudo as limparTudoDoEstado,
  maisRecentesPrimeiro,
  modalDe,
  nomeDoExtra,
  novoExtra,
  reais,
  removerLancamento,
  removerTransporte,
  temAlgoParaLimpar,
  totaisDosLancamentos,
} from '../../lib/mapa-tarifas.js';
import { PREFIXO_CHAVES, gravarCombos, gravarDias, gravarLancamentos, lerCombos, lerDias, lerLancamentos, removerRotinaAntiga } from '../../lib/mapa-gastos-armazem.js';

const PRIVACIDADE = 'Seus gastos ficam só neste aparelho. O Painel não envia esses dados para lugar nenhum.';
const PRIVACIDADE_CURTA = 'Fica só neste aparelho.';
const MOSTRADOS_NO_HISTORICO = 20;

const Icone = ({ icone, tamanho = 18 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
const nomeModal = (id) => modalDe(id)?.rotulo ?? id;
const reduzirMovimento = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** "Ônibus + BRT · 3 viagens em 1 tarifa (integração do Jaé)" */
function descreverTrajeto(tr) {
  if (tr.tipo === 'proprio') return `${nomeModal(tr.modais[0])} · tarifa própria, não integra`;
  const nomes = [...new Set(tr.modais.map(nomeModal))].join(' + ');
  return tr.viagens === 1 ? `${nomes} · 1 viagem, 1 tarifa do Jaé` : `${nomes} · ${tr.viagens} viagens em 1 tarifa (integração do Jaé)`;
}

// ------------------------------------------------------------------------------------------------ cartão-resumo

function Resumo({ totais, pulso }) {
  return (
    <section className="mg-resumo" aria-label="Resumo dos seus gastos">
      <p className="mg-resumo__rotulo">{totais.rotuloMes}</p>
      <div className="mg-resumo__visor">
        <p className="mg-resumo__total" key={pulso} data-pulso={pulso > 0 ? 'sim' : undefined}><LetreiroLed texto={reais(totais.mes)} /></p>
      </div>
      <p className="mg-resumo__sub">
        Semana <b>{reais(totais.semana)}</b> · Hoje <b>{reais(totais.hoje)}</b>
      </p>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------ bloco 1: lançar

/** "Meus combos": botões de 1 toque que lançam a Ida, a Volta, o Dia completo ou um trajeto extra do combo montado. */
function MeusCombos({ combos, onLancar, onMontar }) {
  const botoes = useMemo(() => {
    const feitos = [];
    const por = (qual, nome) => {
      const item = itemDoCombo(combos, qual);
      if (item) feitos.push({ qual, nome, ...item });
    };
    por('ida', 'Ida');
    por('volta', 'Volta');
    por('dia', 'Dia completo');
    combos.extras.forEach((e, i) => por(e.id, nomeDoExtra(e.nome, i)));
    // o "Dia completo" só faz sentido com mais de um trajeto montado
    const montados = ['ida', 'volta', ...combos.extras.map((e) => e.id)].filter((q) => itemDoCombo(combos, q)).length;
    return montados > 1 ? feitos : feitos.filter((b) => b.qual !== 'dia');
  }, [combos]);

  return (
    <div className="mg-combos" role="group" aria-labelledby="mg-combos-titulo" data-combos>
      <h4 className="mg-combos__titulo" id="mg-combos-titulo">Meus combos</h4>
      {botoes.length === 0 ? (
        <div className="mg-combos__vazio" data-combos-vazio>
          <p className="mg-nota">Monte o seu combo de Ida e Volta mais abaixo e lance tudo com 1 toque.</p>
          <button type="button" className="mg-botao mg-botao--claro" data-acao="montar-combo" onClick={onMontar}>Montar meu combo</button>
        </div>
      ) : (
        <div className="mg-atalhos">
          {botoes.map((b) => (
            <button
              type="button"
              className={`mg-pilula${b.qual === 'dia' ? ' mg-pilula--destaque' : ''}`}
              key={b.qual}
              data-combo={b.qual}
              onClick={() => onLancar(b.valor, b.rotulo)}
            >
              <span className="mg-pilula__nome"><Icone icone={PlusSignIcon} tamanho={15} /><span className="mg-pilula__texto">Lançar {b.nome}</span></span>
              <span className="mg-pilula__valor">{reais(b.valor)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function LancarGasto({ lancamentos, combos, aviso, onAviso, onMudar, onLancou, onMontar }) {
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [todos, setTodos] = useState(false);
  const campo = useRef(null);

  const lancar = (valor, rotulo) => {
    const novo = criarLancamento({ valor, rotulo });
    onMudar(adicionarLancamento(lancamentos, novo));
    onLancou();
    onAviso({ texto: `Lançado: ${reais(novo.valor)} em ${novo.rotulo}.`, desfazerId: novo.id });
  };
  const enviar = (e) => {
    e.preventDefault();
    const lido = lerValor(texto);
    if (lido.erro) {
      setErro(lido.erro);
      campo.current?.focus();
      return;
    }
    setErro('');
    setTexto('');
    lancar(lido.valor, 'Outro valor');
  };
  const desfazer = (id) => {
    onMudar(removerLancamento(lancamentos, id));
    onAviso({ texto: 'Lançamento desfeito.' });
  };
  const apagarItem = (l) => {
    onMudar(removerLancamento(lancamentos, l.id));
    onAviso({ texto: `Lançamento apagado: ${reais(l.valor)} em ${l.rotulo}.` });
  };

  const recentes = useMemo(() => maisRecentesPrimeiro(lancamentos), [lancamentos]);
  const visiveis = todos ? recentes : recentes.slice(0, MOSTRADOS_NO_HISTORICO);

  return (
    <section className="mg-bloco" aria-labelledby="mg-lancar">
      <h3 className="mg-bloco__titulo" id="mg-lancar">Lançar um gasto</h3>
      <MeusCombos combos={combos} onLancar={lancar} onMontar={onMontar} />
      <div className="mg-atalhos" data-atalhos="tarifas">
        {ATALHOS_LANCAMENTO.map((a) => (
          <button type="button" className="mg-pilula" key={a.id} onClick={() => lancar(a.valor, a.rotulo)}>
            <span className="mg-pilula__nome"><Icone icone={PlusSignIcon} tamanho={15} />{a.rotulo}</span>
            <span className="mg-pilula__valor">{reais(a.valor)}</span>
          </button>
        ))}
      </div>
      <div className="mg-status" role="status" aria-live="polite" data-status>
        {aviso ? (
          <>
            <span>{aviso.texto}</span>
            {aviso.desfazerId && (
              <button type="button" className="mg-link" onClick={() => desfazer(aviso.desfazerId)}>
                <Icone icone={UndoIcon} tamanho={16} />Desfazer
              </button>
            )}
          </>
        ) : (
          <span>Toque no que você pagou: cada toque soma uma passagem.</span>
        )}
      </div>
      <details className="mg-mais mg-barcas" data-barcas>
        <summary>
          <span className="mg-mais__seta" aria-hidden="true"><Icone icone={ArrowRight01Icon} tamanho={16} /></span>
          Outras tarifas das barcas
        </summary>
        <div className="mg-mais__corpo">
          <div className="mg-atalhos">
            {OUTRAS_TARIFAS_BARCAS.map((o) => (
              <button type="button" className="mg-pilula mg-pilula--pequena" key={o.id} onClick={() => lancar(o.valor, o.rotulo)}>
                <span className="mg-pilula__nome"><Icone icone={PlusSignIcon} tamanho={15} />{o.rotulo}</span>
                <span className="mg-pilula__valor">{reais(o.valor)}</span>
              </button>
            ))}
          </div>
        </div>
      </details>
      <form className="mg-outro" onSubmit={enviar} noValidate>
        <label htmlFor="mg-valor">Outro valor (ex.: 12,50)</label>
        <div className="mg-outro__linha">
          <input
            id="mg-valor"
            ref={campo}
            className="mg-campo"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="12,50"
            value={texto}
            aria-invalid={erro ? 'true' : undefined}
            aria-describedby={erro ? 'mg-valor-erro' : undefined}
            onChange={(e) => {
              setTexto(e.target.value);
              if (erro) setErro('');
            }}
          />
          <button type="submit" className="mg-botao">Lançar</button>
        </div>
        {erro && <p className="mg-erro" id="mg-valor-erro" role="alert">{erro}</p>}
      </form>
      <div className="mg-historico">
        <h4 className="mg-historico__titulo">Lançamentos ({lancamentos.length})</h4>
        {recentes.length === 0 ? (
          <p className="mg-nota">Nenhum lançamento ainda.</p>
        ) : (
          <>
            <ul className="mg-hist">
              {visiveis.map((l) => (
                <li key={l.id}>
                  <span className="mg-hist__texto">
                    <span className="mg-hist__rotulo">{l.rotulo}</span>
                    <small>{dataHoraCurta(l.em)}</small>
                  </span>
                  <strong>{reais(l.valor)}</strong>
                  <button type="button" className="mg-icone mg-icone--x" onClick={() => apagarItem(l)} aria-label={`Apagar o lançamento de ${reais(l.valor)} em ${l.rotulo}, ${dataHoraCurta(l.em)}`}>
                    <Icone icone={Cancel01Icon} />
                  </button>
                </li>
              ))}
            </ul>
            {recentes.length > MOSTRADOS_NO_HISTORICO && (
              <button type="button" className="mg-link" onClick={() => setTodos((t) => !t)}>
                {todos ? `Mostrar só os ${MOSTRADOS_NO_HISTORICO} mais recentes` : `Ver todos os ${recentes.length} lançamentos`}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------ bloco 2: por dia (combos)

/**
 * Um trajeto do combo (Ida, Volta ou extra): os transportes escolhidos, em ordem, e o valor isolado dele, já com a regra do Jaé.
 * `de` é o artigo + nome ("da Ida", "do trajeto Faculdade") e `a` o destino dos botões ("à Ida", "ao trajeto Faculdade").
 */
function BlocoTrajeto({ chave, titulo, dica, de, a, trechos, resultado, onTrechos, onAnunciar, cabecalho, rotuloGrupo }) {
  const raiz = useRef(null);
  const foco = useRef(null); // posição do chip removido: o foco vai para o vizinho
  const cheio = trechos.length >= MAX_TRANSPORTES_POR_TRAJETO;
  const idTitulo = `mg-trajeto-${chave}`;

  useLayoutEffect(() => {
    if (foco.current === null) return;
    const posicao = foco.current;
    foco.current = null;
    const chips = raiz.current?.querySelectorAll('.mg-chip') ?? [];
    (chips[Math.min(posicao, chips.length - 1)] ?? raiz.current?.querySelector('[data-transporte]'))?.focus();
  });

  const adicionar = (modal) => {
    const novos = adicionarTransporte(trechos, modal);
    if (novos === trechos) return;
    onTrechos(novos);
    onAnunciar(`${nomeModal(modal)} adicionado ${a}. ${novos.length} ${novos.length === 1 ? 'transporte' : 'transportes'}.`);
  };
  const remover = (t, i) => {
    foco.current = i;
    onTrechos(removerTransporte(trechos, t.id));
    onAnunciar(`${nomeModal(t.modal)} removido ${de}.`);
  };

  return (
    <div className="mg-trajeto" role="group" aria-labelledby={rotuloGrupo ? undefined : idTitulo} aria-label={rotuloGrupo} data-bloco={chave} ref={raiz}>
      <div className="mg-trajeto__cab">
        {cabecalho ?? (
          <h4 className="mg-trajeto__titulo" id={idTitulo}>
            {titulo} <span className="mg-trajeto__dica">{dica}</span>
          </h4>
        )}
        <b className="mg-trajeto__valor" data-valor={chave}>
          <span className="visualmente-oculto">Valor {de}: </span>
          {reais(resultado.vazio ? 0 : resultado.total)}
        </b>
      </div>

      {trechos.length === 0 ? (
        <p className="mg-nota">Nenhum transporte escolhido. Toque em um dos botões abaixo.</p>
      ) : (
        <ol className="mg-sel" aria-label={`Transportes ${de}, em ordem`}>
          {trechos.map((t, i) => (
            <li key={t.id}>
              <button type="button" className="mg-chip" data-acao="remover" data-trecho={t.id} onClick={() => remover(t, i)} aria-label={`Remover ${nomeModal(t.modal)} (transporte ${i + 1}) ${de}`}>
                <span className="mg-chip__n" aria-hidden="true">{i + 1}</span>
                {nomeModal(t.modal)}
                <Icone icone={Cancel01Icon} tamanho={14} />
              </button>
            </li>
          ))}
        </ol>
      )}

      <div className="mg-paleta" role="group" aria-label={`Transportes para adicionar ${a}`}>
        {MODAIS_TARIFA.map((m) => (
          <button type="button" className="mg-add" key={m.id} data-transporte={m.id} disabled={cheio} onClick={() => adicionar(m.id)} aria-label={`Adicionar ${m.rotulo} ${a}`}>
            <Icone icone={PlusSignIcon} tamanho={14} />{m.rotulo}
          </button>
        ))}
      </div>
      {cheio && <p className="mg-nota">Cada trajeto tem no máximo {MAX_TRANSPORTES_POR_TRAJETO} transportes.</p>}

      {!resultado.vazio && (
        <div className="mg-trajeto__res">
          <ol className="mg-cobrancas">
            {resultado.trajetos.map((tr, i) => (
              <li key={i}>
                <span className="mg-cobrancas__texto">
                  <strong>Tarifa {i + 1}</strong>
                  <small>{descreverTrajeto(tr)}</small>
                </span>
                <b>{reais(tr.tarifa)}</b>
              </li>
            ))}
          </ol>
          {resultado.integracaoAplicada ? (
            <p className="mg-jae mg-jae--sim">Integração do Jaé aplicada: {reais(resultado.total)} em vez de {reais(resultado.semIntegracao)} (economia de {reais(resultado.economia)}).</p>
          ) : (
            resultado.temMunicipal && <p className="mg-jae">Só uma viagem municipal por tarifa: a integração do Jaé não muda a conta.</p>
          )}
        </div>
      )}
    </div>
  );
}

function PlanoDoDia({ combos, dias, onCombos, onDias }) {
  const botaoAdicionar = useRef(null);
  const raiz = useRef(null);
  const foco = useRef(null); // id do trajeto extra novo (foco no nome) ou 'adicionar'
  const [anuncio, setAnuncio] = useState('');
  const calculo = useMemo(() => calcularCombos(combos, dias), [combos, dias]);

  useLayoutEffect(() => {
    const alvo = foco.current;
    if (!alvo) return;
    foco.current = null;
    if (alvo === 'adicionar') botaoAdicionar.current?.focus();
    else raiz.current?.querySelector(`[data-bloco="${CSS.escape(alvo)}"] input`)?.focus();
  });

  const mudarIda = (trechos) => onCombos({ ...combos, ida: { trechos } });
  const mudarVolta = (trechos) => onCombos({ ...combos, volta: { trechos } });
  const mudarExtra = (id, campos) => onCombos({ ...combos, extras: combos.extras.map((e) => (e.id === id ? { ...e, ...campos } : e)) });
  const adicionarExtra = () => {
    if (combos.extras.length >= MAX_TRAJETOS_EXTRAS) return;
    const novo = novoExtra();
    foco.current = novo.id;
    onCombos({ ...combos, extras: [...combos.extras, novo] });
    setAnuncio(`Trajeto extra ${combos.extras.length + 1} adicionado. Dê um nome a ele.`);
  };
  const removerExtra = (e, i) => {
    foco.current = 'adicionar';
    onCombos({ ...combos, extras: combos.extras.filter((x) => x.id !== e.id) });
    setAnuncio(`Trajeto ${nomeDoExtra(e.nome, i)} removido.`);
  };

  const soma = [`Ida ${reais(calculo.ida.vazio ? 0 : calculo.ida.total)}`, `Volta ${reais(calculo.volta.vazio ? 0 : calculo.volta.total)}`, ...calculo.extras.map((e) => `${e.nome} ${reais(e.vazio ? 0 : e.total)}`)].join(' + ');

  return (
    <section className="mg-bloco" aria-labelledby="mg-dia" ref={raiz} data-plano>
      <h3 className="mg-bloco__titulo" id="mg-dia">Quanto vou gastar por dia?</h3>
      <p className="mg-nota">
        Escolha os transportes da Ida e da Volta, na ordem em que você usa. O Painel aplica a regra do Jaé em cada trajeto (uma janela de 3 horas).
        O combo fica salvo neste aparelho e aparece em "Lançar um gasto" para lançar com 1 toque.
      </p>

      <BlocoTrajeto
        chave="ida"
        titulo="Ida"
        dica="(ex.: Casa → Trabalho)"
        de="da Ida"
        a="à Ida"
        trechos={combos.ida.trechos}
        resultado={calculo.ida}
        onTrechos={mudarIda}
        onAnunciar={setAnuncio}
      />
      <BlocoTrajeto
        chave="volta"
        titulo="Volta"
        dica="(ex.: Trabalho → Casa)"
        de="da Volta"
        a="à Volta"
        trechos={combos.volta.trechos}
        resultado={calculo.volta}
        onTrechos={mudarVolta}
        onAnunciar={setAnuncio}
      />
      {combos.extras.map((e, i) => {
        const nome = nomeDoExtra(e.nome, i);
        return (
          <BlocoTrajeto
            key={e.id}
            chave={e.id}
            de={`do trajeto ${nome}`}
            a={`ao trajeto ${nome}`}
            rotuloGrupo={`Trajeto extra: ${nome}`}
            trechos={e.trechos}
            resultado={calculo.extras[i]}
            onTrechos={(trechos) => mudarExtra(e.id, { trechos })}
            onAnunciar={setAnuncio}
            cabecalho={
              <div className="mg-trajeto__nome">
                <input
                  className="mg-campo"
                  type="text"
                  maxLength={NOME_MAXIMO_TRAJETO}
                  placeholder="Nome (ex.: Faculdade)"
                  value={e.nome}
                  aria-label={`Nome do trajeto extra ${i + 1}`}
                  onChange={(ev) => mudarExtra(e.id, { nome: ev.target.value })}
                />
                <button type="button" className="mg-icone" data-acao="remover-extra" onClick={() => removerExtra(e, i)} aria-label={`Remover o trajeto ${nome}`}><Icone icone={Delete02Icon} /></button>
              </div>
            }
          />
        );
      })}

      <button type="button" className="mg-botao mg-botao--claro mg-adicionar" ref={botaoAdicionar} data-acao="adicionar-trajeto" onClick={adicionarExtra} disabled={combos.extras.length >= MAX_TRAJETOS_EXTRAS}>
        <Icone icone={PlusSignIcon} tamanho={16} />Adicionar outro trajeto
      </button>
      <p className="mg-nota">
        {combos.extras.length >= MAX_TRAJETOS_EXTRAS
          ? `O combo pode ter até ${MAX_TRAJETOS_EXTRAS} trajetos extras.`
          : 'Para outro trajeto no dia, como faculdade ou academia. Para ida e volta dele, adicione dois.'}
      </p>
      <p className="visualmente-oculto" role="status" aria-live="polite">{anuncio}</p>

      {calculo.trajetosMontados === 0 ? (
        <p className="mg-nota">Escolha os transportes de pelo menos um trajeto para ver quanto você gasta por dia.</p>
      ) : (
        <div className="mg-resultado">
          <p className="mg-soma" data-soma>{soma}</p>
          <div className="mg-dias" role="group" aria-labelledby="mg-dias-rotulo">
            <span id="mg-dias-rotulo">Dias por semana</span>
            <button type="button" className="mg-icone mg-icone--contorno" onClick={() => onDias(dias - 1)} disabled={dias <= 1} aria-label="Um dia a menos por semana"><Icone icone={MinusSignIcon} /></button>
            <output className="mg-dias__valor" aria-live="polite">{dias}</output>
            <button type="button" className="mg-icone mg-icone--contorno" onClick={() => onDias(dias + 1)} disabled={dias >= 7} aria-label="Um dia a mais por semana"><Icone icone={PlusSignIcon} /></button>
          </div>
          <dl className="mg-totais">
            <div>
              <dt>Total do dia</dt>
              <dd data-total-dia>{reais(calculo.diario)}</dd>
            </div>
            <div>
              <dt>Por semana ({calculo.dias} {calculo.dias === 1 ? 'dia' : 'dias'})</dt>
              <dd>{reais(calculo.semanal)}</dd>
            </div>
            <div>
              <dt>Por mês (média)</dt>
              <dd>{reais(calculo.mensal)}</dd>
            </div>
          </dl>
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------------------------------------ regras e tarifas (recolhido)

/** Todas as notas longas num acordeão só, recolhido: regra do Jaé, atos das tarifas, tarifas das barcas e privacidade. */
function RegrasETarifas() {
  return (
    <details className="mg-mais mg-regras">
      <summary>
        <span className="mg-mais__seta" aria-hidden="true"><Icone icone={ArrowRight01Icon} tamanho={16} /></span>
        <Icone icone={InformationCircleIcon} tamanho={16} /> Regras e tarifas
      </summary>
      <div className="mg-mais__corpo">
        <p>
          Como o Jaé entra na conta: uma tarifa de {reais(5)} vale por um trajeto (ida ou volta, em até 3 horas) com até {VIAGENS_POR_TARIFA_JAE} viagens de ônibus, VLT ou van, ou até {VIAGENS_POR_TARIFA_JAE_COM_BRT} se
          tiver BRT. Ida e volta são trajetos diferentes: no combo, a Ida, a Volta e cada trajeto extra valem uma janela de 3 horas cada um. Metrô, trem e barcas cobram a tarifa própria e não entram na integração.
        </p>
        <p>Barcas: Charitas custa {reais(7.7)} e a Tarifa Social estadual, {reais(5)}. A tarifa de Araribóia, Cocotá e Paquetá é {reais(5)}. Informado pelo gabinete em 10/12/2026 (Decreto Estadual nº 50.087/2026); conferir no ato oficial.</p>
        <ul className="mg-fontes">
          {FONTES_TARIFAS.map((f) => (
            <li key={f.id}>
              <strong>{f.titulo}</strong>
              <span>{f.ato}</span>
              {f.nota && <span>{f.nota}</span>}
            </li>
          ))}
        </ul>
        <p>{AVISO_FONTES}</p>
        <p>A conta não considera gratuidades, meia-passagem nem descontos de integração entre metrô, trem ou barcas e o ônibus. O painel não estima nada além do que você monta aqui.</p>
        <p>{PRIVACIDADE}</p>
      </div>
    </details>
  );
}

// ------------------------------------------------------------------------------------------------ tela

export default function MeusGastos({ onVoltar }) {
  const [lancamentos, setLancamentos] = useState(lerLancamentos);
  const [combos, setCombos] = useState(lerCombos);
  const [dias, setDias] = useState(lerDias);
  const [agora, setAgora] = useState(() => new Date());
  const [pulso, setPulso] = useState(0);
  const [semArmazenamento, setSemArmazenamento] = useState(false);
  const [apagado, setApagado] = useState(null); // cópia do que o "Limpar tudo" apagou: enquanto existir, o botão do alto é "Desfazer"
  const [aviso, setAviso] = useState(null); // { texto, desfazerId? } da faixa "Lançado: ..." do bloco "Lançar um gasto"
  const [anuncio, setAnuncio] = useState(''); // leitor de tela: o que o botão do alto fez
  const raiz = useRef(null);

  // A rotina da versão anterior não é mais usada: sai do aparelho.
  useEffect(() => {
    removerRotinaAntiga();
  }, []);

  // O "hoje" e o "mês" mudam à meia-noite de Brasília, com a tela aberta.
  useEffect(() => {
    const atualizar = () => setAgora(new Date());
    const timer = window.setInterval(atualizar, 30_000);
    document.addEventListener('visibilitychange', atualizar);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', atualizar);
    };
  }, []);

  // Outra aba do Painel mexeu nos gastos: acompanha.
  useEffect(() => {
    const mudou = (e) => {
      if (e.key !== null && !e.key.startsWith(PREFIXO_CHAVES)) return;
      setLancamentos(lerLancamentos());
      setCombos(lerCombos());
      setDias(lerDias());
    };
    window.addEventListener('storage', mudou);
    return () => window.removeEventListener('storage', mudou);
  }, []);

  const guardar = (ok) => {
    if (!ok) setSemArmazenamento(true);
  };
  const aplicarLancamentos = (proximos) => {
    setLancamentos(proximos);
    setAgora(new Date());
    guardar(gravarLancamentos(proximos));
  };
  const aplicarCombos = (proximos) => {
    setCombos(proximos);
    guardar(gravarCombos(proximos));
  };
  const aplicarDias = (n) => {
    const limitado = Math.min(7, Math.max(1, n));
    setDias(limitado);
    guardar(gravarDias(limitado));
  };
  // Qualquer mudança nova (lançamento, combo, dias) vale mais que a cópia guardada: o botão do alto volta a ser "Limpar tudo".
  const mudarLancamentos = (proximos) => {
    aplicarLancamentos(proximos);
    setApagado(null);
  };
  const mudarCombos = (proximos) => {
    aplicarCombos(proximos);
    setApagado(null);
  };
  const mudarDias = (n) => {
    aplicarDias(n);
    setApagado(null);
  };

  // O botão do alto é um só. "Limpar tudo": 1 toque, sem pergunta; apaga os lançamentos e o combo e vira "Desfazer", que devolve
  // tudo. Volta a "Limpar tudo" ao desfazer ou assim que houver algo novo.
  const temAlgo = temAlgoParaLimpar(lancamentos, combos);
  const modoBotao = botaoDoCabecalho({ temAlgo, apagado: apagado !== null });
  const limparTudo = () => {
    const { depois, copia } = limparTudoDoEstado({ lancamentos, combos, dias });
    aplicarLancamentos(depois.lancamentos);
    aplicarCombos(depois.combos);
    setApagado(copia);
    setAviso(null); // some a faixa "Lançado: ... Desfazer": o único "Desfazer" é o do alto
    setAnuncio('Tudo apagado. O botão do alto agora é Desfazer.');
  };
  const desfazerLimpar = () => {
    if (!apagado) return;
    aplicarLancamentos(apagado.lancamentos);
    aplicarCombos(apagado.combos);
    aplicarDias(apagado.dias);
    setApagado(null);
    setAviso(null);
    setAnuncio('Tudo de volta.');
  };

  const montarCombo = () => {
    const alvo = raiz.current?.querySelector('[data-bloco="ida"] [data-transporte]');
    if (!alvo) return;
    alvo.scrollIntoView({ block: 'center', behavior: reduzirMovimento() ? 'auto' : 'smooth' });
    alvo.focus({ preventScroll: true });
  };

  const totais = useMemo(() => totaisDosLancamentos(lancamentos, agora), [lancamentos, agora]);

  return (
    <div className="mg" ref={raiz}>
      <div className="mg-topo">
        <button type="button" className="mv-voltar" onClick={onVoltar} aria-label="Voltar ao menu"><Icone icone={ArrowLeft01Icon} tamanho={20} /></button>
        <h2 className="mg-titulo">Meus gastos</h2>
        {modoBotao && (
          <button
            type="button"
            key="limpar-ou-desfazer"
            className={`mg-botao mg-limpar ${modoBotao === 'desfazer' ? 'mg-limpar--desfazer' : 'mg-botao--claro'}`}
            data-acao={modoBotao === 'desfazer' ? 'desfazer-limpar' : 'limpar-tudo'}
            onClick={modoBotao === 'desfazer' ? desfazerLimpar : limparTudo}
          >
            {modoBotao === 'desfazer' && <Icone icone={UndoIcon} tamanho={16} />}
            {modoBotao === 'desfazer' ? 'Desfazer' : 'Limpar tudo'}
          </button>
        )}
      </div>
      <p className="visualmente-oculto" role="status" aria-live="polite">{anuncio}</p>
      <Resumo totais={totais} pulso={pulso} />
      <LancarGasto
        lancamentos={lancamentos}
        combos={combos}
        aviso={aviso}
        onAviso={setAviso}
        onMudar={mudarLancamentos}
        onLancou={() => setPulso((p) => p + 1)}
        onMontar={montarCombo}
      />
      <PlanoDoDia combos={combos} dias={dias} onCombos={mudarCombos} onDias={mudarDias} />
      {semArmazenamento && (
        <p className="mg-aviso" role="alert">Este navegador não deixou guardar os dados no aparelho. O que você fizer vale só até fechar a página.</p>
      )}
      <RegrasETarifas />
      <p className="mg-privacidade"><Icone icone={LockIcon} tamanho={16} />{PRIVACIDADE_CURTA}</p>
    </div>
  );
}
