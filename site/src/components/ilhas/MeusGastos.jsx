// "Meus gastos" (Menu do mapa): a pessoa lança o que pagou de passagem (1 toque) e monta o dia para ver quanto gasta
// por dia, por semana e por mês. TUDO fica no aparelho (localStorage, chaves "meus-gastos:"): não há envio a servidor.
// Tarifas, regra do Jaé e contas em src/lib/mapa-tarifas.js; leitura e gravação em src/lib/mapa-gastos-armazem.js.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon, ArrowLeft01Icon, ArrowUp01Icon, Delete02Icon, LockIcon, MinusSignIcon, PlusSignIcon, UndoIcon } from '@hugeicons/core-free-icons';
import '../../styles/mapa-gastos.css';
import LetreiroLed from './LetreiroLed.jsx';
import {
  ATALHOS_LANCAMENTO,
  AVISO_FONTES,
  FONTES_TARIFAS,
  MAX_TRECHOS,
  MODAIS_TARIFA,
  OUTRAS_TARIFAS_BARCAS,
  VIAGENS_POR_TARIFA_JAE,
  VIAGENS_POR_TARIFA_JAE_COM_BRT,
  adicionarLancamento,
  calcularProjecao,
  criarLancamento,
  dataHoraCurta,
  desfazerUltimo,
  lerValor,
  maisRecentesPrimeiro,
  modalDe,
  moverTrecho,
  novoId,
  paradasDaRotina,
  removerLancamento,
  reais,
  rotaDoTrajeto,
  totaisDosLancamentos,
} from '../../lib/mapa-tarifas.js';
import { PREFIXO_CHAVES, gravarDias, gravarLancamentos, gravarRotina, lerDias, lerLancamentos, lerRotina } from '../../lib/mapa-gastos-armazem.js';

const PRIVACIDADE = 'Seus gastos ficam só neste aparelho. O Painel não envia esses dados para lugar nenhum.';
const MOSTRADOS_NO_HISTORICO = 20;

const Icone = ({ icone, tamanho = 18 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;
const nomeModal = (id) => modalDe(id)?.rotulo ?? id;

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

function LancarGasto({ lancamentos, onMudar, onLancou }) {
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState(null); // { texto, desfazerId? }
  const [confirmando, setConfirmando] = useState(false);
  const [todos, setTodos] = useState(false);
  const campo = useRef(null);
  const cancelar = useRef(null);

  useEffect(() => {
    if (confirmando) cancelar.current?.focus();
  }, [confirmando]);

  const lancar = (valor, rotulo) => {
    const novo = criarLancamento({ valor, rotulo });
    onMudar(adicionarLancamento(lancamentos, novo));
    onLancou();
    setAviso({ texto: `Lançado: ${reais(novo.valor)} em ${novo.rotulo}.`, desfazerId: novo.id });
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
    setAviso({ texto: 'Lançamento desfeito.' });
  };
  const desfazerOUltimo = () => {
    const ultimo = maisRecentesPrimeiro(lancamentos)[0];
    if (!ultimo) return;
    onMudar(desfazerUltimo(lancamentos));
    setAviso({ texto: `Último lançamento desfeito: ${reais(ultimo.valor)} em ${ultimo.rotulo}.` });
  };
  const apagarItem = (l) => {
    onMudar(removerLancamento(lancamentos, l.id));
    setAviso({ texto: `Lançamento apagado: ${reais(l.valor)} em ${l.rotulo}.` });
  };
  const apagarTudo = () => {
    onMudar([]);
    setConfirmando(false);
    setAviso({ texto: 'Todos os lançamentos foram apagados.' });
  };

  const recentes = useMemo(() => maisRecentesPrimeiro(lancamentos), [lancamentos]);
  const visiveis = todos ? recentes : recentes.slice(0, MOSTRADOS_NO_HISTORICO);

  return (
    <section className="mg-bloco" aria-labelledby="mg-lancar">
      <h3 className="mg-bloco__titulo" id="mg-lancar">Lançar um gasto</h3>
      <div className="mg-atalhos">
        {ATALHOS_LANCAMENTO.map((a) => (
          <button type="button" className="mg-pilula" key={a.id} onClick={() => lancar(a.valor, a.rotulo)}>
            <span className="mg-pilula__nome"><Icone icone={PlusSignIcon} tamanho={15} />{a.rotulo}</span>
            <span className="mg-pilula__valor">{reais(a.valor)}</span>
          </button>
        ))}
      </div>
      <div className="mg-status" role="status" aria-live="polite">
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
      <details className="mg-mais">
        <summary>Outras tarifas das barcas</summary>
        <div className="mg-mais__corpo">
          <p>Charitas custa {reais(7.7)} e a Tarifa Social estadual, {reais(5)}. O botão das barcas acima é a tarifa de Araribóia, Cocotá e Paquetá ({reais(5)}).</p>
          <div className="mg-atalhos">
            {OUTRAS_TARIFAS_BARCAS.map((o) => (
              <button type="button" className="mg-pilula mg-pilula--pequena" key={o.id} onClick={() => lancar(o.valor, o.rotulo)}>
                <span className="mg-pilula__nome"><Icone icone={PlusSignIcon} tamanho={15} />{o.rotulo}</span>
                <span className="mg-pilula__valor">{reais(o.valor)}</span>
              </button>
            ))}
          </div>
          <p>Informado pelo gabinete em 10/12/2026 (Decreto Estadual nº 50.087/2026); conferir no ato oficial.</p>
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
      <details className="mg-mais mg-historico">
        <summary>Histórico ({lancamentos.length})</summary>
        <div className="mg-mais__corpo">
          {recentes.length === 0 ? (
            <p>Nenhum lançamento ainda.</p>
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
                    <button type="button" className="mg-icone" onClick={() => apagarItem(l)} aria-label={`Apagar o lançamento de ${reais(l.valor)} em ${l.rotulo}, ${dataHoraCurta(l.em)}`}>
                      <Icone icone={Delete02Icon} />
                    </button>
                  </li>
                ))}
              </ul>
              {recentes.length > MOSTRADOS_NO_HISTORICO && (
                <button type="button" className="mg-link" onClick={() => setTodos((t) => !t)}>
                  {todos ? `Mostrar só os ${MOSTRADOS_NO_HISTORICO} mais recentes` : `Ver todos os ${recentes.length} lançamentos`}
                </button>
              )}
              {confirmando ? (
                <div className="mg-confirma" role="group" aria-label="Confirmar a exclusão de todos os lançamentos">
                  <p>Apagar os {lancamentos.length} lançamentos deste aparelho? Isso não pode ser desfeito.</p>
                  <div className="mg-confirma__acoes">
                    <button type="button" className="mg-botao mg-botao--perigo" onClick={apagarTudo}>Sim, apagar tudo</button>
                    <button type="button" className="mg-botao mg-botao--claro" ref={cancelar} onClick={() => setConfirmando(false)}>Cancelar</button>
                  </div>
                </div>
              ) : (
                <div className="mg-hist__acoes">
                  <button type="button" className="mg-botao mg-botao--claro" onClick={desfazerOUltimo} aria-label="Desfazer o último lançamento">
                    <Icone icone={UndoIcon} tamanho={16} />Desfazer o último
                  </button>
                  <button type="button" className="mg-botao mg-botao--claro" onClick={() => setConfirmando(true)}>Apagar tudo</button>
                </div>
              )}
            </>
          )}
        </div>
      </details>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------ bloco 2: por dia

function PlanoDoDia({ rotina, dias, onRotina, onDias }) {
  const lista = useRef(null);
  const botaoAdicionar = useRef(null);
  const foco = useRef(null); // { id, acao } do botão que deve ficar com o foco depois de mexer na lista
  const [anuncio, setAnuncio] = useState('');
  const projecao = useMemo(() => calcularProjecao(rotina.trechos, dias), [rotina.trechos, dias]);
  const paradas = useMemo(() => paradasDaRotina(rotina), [rotina]);
  const { dia } = projecao;

  useLayoutEffect(() => {
    const alvo = foco.current;
    if (!alvo) return;
    foco.current = null;
    const achar = (id, acao) => lista.current?.querySelector(`[data-trecho="${CSS.escape(id)}"] [data-acao="${acao}"]:not(:disabled)`);
    const botao = alvo.id === 'adicionar' ? botaoAdicionar.current : achar(alvo.id, alvo.acao) ?? achar(alvo.id, alvo.acao === 'subir' ? 'descer' : 'subir');
    botao?.focus();
  });

  const mudarTrecho = (id, campos) => onRotina({ ...rotina, trechos: rotina.trechos.map((t) => (t.id === id ? { ...t, ...campos } : t)) });
  const adicionar = () => {
    if (rotina.trechos.length >= MAX_TRECHOS) return;
    const ultimo = rotina.trechos[rotina.trechos.length - 1];
    onRotina({ ...rotina, trechos: [...rotina.trechos, { id: novoId(), modal: ultimo?.modal ?? 'onibus', destino: '', intervalo: false }] });
    setAnuncio(`Trecho ${rotina.trechos.length + 1} adicionado.`);
  };
  const remover = (id, i) => {
    foco.current = { id: 'adicionar' };
    onRotina({ ...rotina, trechos: rotina.trechos.filter((t) => t.id !== id) });
    setAnuncio(`Trecho ${i + 1} removido.`);
  };
  const mover = (id, i, passo) => {
    foco.current = { id, acao: passo < 0 ? 'subir' : 'descer' };
    onRotina({ ...rotina, trechos: moverTrecho(rotina.trechos, i, passo) });
    setAnuncio(`Trecho movido para a posição ${i + passo + 1}.`);
  };

  return (
    <section className="mg-bloco" aria-labelledby="mg-dia">
      <h3 className="mg-bloco__titulo" id="mg-dia">Quanto vou gastar por dia?</h3>
      <p className="mg-nota">
        Monte o seu dia em ordem: cada seta (Casa → Trabalho) é um trecho, com o seu meio de transporte. O Painel conta quantas tarifas você paga.
      </p>

      <label className="mg-saida">
        <span>Saída</span>
        <input className="mg-campo" type="text" maxLength={24} placeholder="Casa" value={rotina.origem} aria-label="Ponto de saída do dia" onChange={(e) => onRotina({ ...rotina, origem: e.target.value })} />
      </label>

      <ol className="mg-trechos" ref={lista}>
        {rotina.trechos.map((t, i) => {
          const anterior = rotina.trechos[i - 1];
          const podeIntervalo = anterior && modalDe(t.modal)?.municipal && modalDe(anterior.modal)?.municipal;
          return (
            <li className="mg-trecho" key={t.id} data-trecho={t.id}>
              <div className="mg-trecho__topo">
                <span className="mg-trecho__n" aria-hidden="true">{i + 1}</span>
                <select className="mg-campo" value={t.modal} aria-label={`Meio de transporte do trecho ${i + 1}`} onChange={(e) => mudarTrecho(t.id, { modal: e.target.value })}>
                  {MODAIS_TARIFA.map((m) => (
                    <option value={m.id} key={m.id}>{m.rotulo}</option>
                  ))}
                </select>
                <div className="mg-trecho__acoes">
                  <button type="button" className="mg-icone" data-acao="subir" disabled={i === 0} onClick={() => mover(t.id, i, -1)} aria-label={`Subir o trecho ${i + 1}`}><Icone icone={ArrowUp01Icon} /></button>
                  <button type="button" className="mg-icone" data-acao="descer" disabled={i === rotina.trechos.length - 1} onClick={() => mover(t.id, i, 1)} aria-label={`Descer o trecho ${i + 1}`}><Icone icone={ArrowDown01Icon} /></button>
                  <button type="button" className="mg-icone" data-acao="remover" onClick={() => remover(t.id, i)} aria-label={`Remover o trecho ${i + 1}`}><Icone icone={Delete02Icon} /></button>
                </div>
              </div>
              <label className="mg-trecho__destino">
                <span className="mg-trecho__de">{paradas[i]} →</span>
                <input className="mg-campo" type="text" maxLength={24} placeholder="Destino (opcional)" value={t.destino} aria-label={`Destino do trecho ${i + 1}`} onChange={(e) => mudarTrecho(t.id, { destino: e.target.value })} />
              </label>
              {podeIntervalo && (
                <label className="mg-intervalo">
                  <input type="checkbox" checked={t.intervalo} onChange={(e) => mudarTrecho(t.id, { intervalo: e.target.checked })} />
                  <span>Mais de 3 h depois do trecho anterior (conta como outra viagem)</span>
                </label>
              )}
            </li>
          );
        })}
      </ol>
      <button type="button" className="mg-botao mg-botao--claro mg-adicionar" ref={botaoAdicionar} onClick={adicionar} disabled={rotina.trechos.length >= MAX_TRECHOS}>
        <Icone icone={PlusSignIcon} tamanho={16} />Adicionar trecho
      </button>
      {rotina.trechos.length >= MAX_TRECHOS && <p className="mg-nota">O dia pode ter até {MAX_TRECHOS} trechos.</p>}
      <p className="visualmente-oculto" role="status" aria-live="polite">{anuncio}</p>

      {dia.trajetos.length === 0 ? (
        <p className="mg-nota">Adicione um trecho para ver quanto você gasta por dia.</p>
      ) : (
        <div className="mg-resultado">
          <p className="mg-sequencia"><span className="visualmente-oculto">Seu dia: </span>{paradas.join(' → ')}</p>
          <h4 className="mg-resultado__titulo">Tarifas cobradas no dia: {dia.cobrancas}</h4>
          <ol className="mg-cobrancas">
            {dia.trajetos.map((tr, i) => (
              <li key={i}>
                <span className="mg-cobrancas__texto">
                  <strong>{rotaDoTrajeto(tr, paradas)}</strong>
                  <small>{descreverTrajeto(tr)}</small>
                </span>
                <b>{reais(tr.tarifa)}</b>
              </li>
            ))}
          </ol>
          {dia.integracaoAplicada ? (
            <p className="mg-jae mg-jae--sim">Integração do Jaé aplicada: você paga {reais(dia.total)} em vez de {reais(dia.semIntegracao)} (economia de {reais(dia.economia)} por dia).</p>
          ) : (
            dia.temMunicipal && <p className="mg-jae">Cada trajeto tem uma só viagem municipal, então a integração do Jaé não muda a conta.</p>
          )}

          <div className="mg-dias" role="group" aria-labelledby="mg-dias-rotulo">
            <span id="mg-dias-rotulo">Dias por semana</span>
            <button type="button" className="mg-icone mg-icone--contorno" onClick={() => onDias(dias - 1)} disabled={dias <= 1} aria-label="Um dia a menos por semana"><Icone icone={MinusSignIcon} /></button>
            <output className="mg-dias__valor" aria-live="polite">{dias}</output>
            <button type="button" className="mg-icone mg-icone--contorno" onClick={() => onDias(dias + 1)} disabled={dias >= 7} aria-label="Um dia a mais por semana"><Icone icone={PlusSignIcon} /></button>
          </div>
          <dl className="mg-totais">
            <div>
              <dt>Por dia</dt>
              <dd>{reais(projecao.diario)}</dd>
            </div>
            <div>
              <dt>Por semana ({projecao.dias} {projecao.dias === 1 ? 'dia' : 'dias'})</dt>
              <dd>{reais(projecao.semanal)}</dd>
            </div>
            <div>
              <dt>Por mês (média)</dt>
              <dd>{reais(projecao.mensal)}</dd>
            </div>
          </dl>
        </div>
      )}

      <p className="mg-nota">
        Como o Jaé entra na conta: uma tarifa de {reais(5)} vale por um trajeto (ida ou volta, em até 3 horas) com até {VIAGENS_POR_TARIFA_JAE} viagens de ônibus, VLT ou van, ou até {VIAGENS_POR_TARIFA_JAE_COM_BRT} se
        tiver BRT. Ida e volta são trajetos diferentes. Metrô, trem e barcas cobram a tarifa própria e não entram na integração.
      </p>
      <details className="mg-mais">
        <summary>De onde vêm as tarifas</summary>
        <div className="mg-mais__corpo">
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
        </div>
      </details>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------ tela

export default function MeusGastos({ onVoltar }) {
  const [lancamentos, setLancamentos] = useState(lerLancamentos);
  const [rotina, setRotina] = useState(lerRotina);
  const [dias, setDias] = useState(lerDias);
  const [agora, setAgora] = useState(() => new Date());
  const [pulso, setPulso] = useState(0);
  const [semArmazenamento, setSemArmazenamento] = useState(false);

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
      setRotina(lerRotina());
      setDias(lerDias());
    };
    window.addEventListener('storage', mudou);
    return () => window.removeEventListener('storage', mudou);
  }, []);

  const guardar = (ok) => {
    if (!ok) setSemArmazenamento(true);
  };
  const mudarLancamentos = (proximos) => {
    setLancamentos(proximos);
    setAgora(new Date());
    guardar(gravarLancamentos(proximos));
  };
  const mudarRotina = (proxima) => {
    setRotina(proxima);
    guardar(gravarRotina(proxima));
  };
  const mudarDias = (n) => {
    const limitado = Math.min(7, Math.max(1, n));
    setDias(limitado);
    guardar(gravarDias(limitado));
  };

  const totais = useMemo(() => totaisDosLancamentos(lancamentos, agora), [lancamentos, agora]);

  return (
    <div className="mg">
      <div className="mg-topo">
        <button type="button" className="mv-voltar" onClick={onVoltar} aria-label="Voltar ao menu"><Icone icone={ArrowLeft01Icon} tamanho={20} /></button>
        <h2 className="mg-titulo">Meus gastos</h2>
      </div>
      <Resumo totais={totais} pulso={pulso} />
      <LancarGasto lancamentos={lancamentos} onMudar={mudarLancamentos} onLancou={() => setPulso((p) => p + 1)} />
      <PlanoDoDia rotina={rotina} dias={dias} onRotina={mudarRotina} onDias={mudarDias} />
      {semArmazenamento && (
        <p className="mg-aviso" role="alert">Este navegador não deixou guardar os dados no aparelho. O que você fizer vale só até fechar a página.</p>
      )}
      <p className="mg-privacidade"><Icone icone={LockIcon} tamanho={16} />{PRIVACIDADE}</p>
    </div>
  );
}
