// Cartão do ônibus tocado no mapa (modos ônibus e BRT): letreiro LED com o número, o destino e o código do carro; situação ao
// vivo e botão "Seguir"; "Pelo caminho" (o ônibus, o próximo ponto, os 3 seguintes e o final, com distância real pelo
// traçado oficial, nunca minutos inventados); "Ver a linha"; relato rápido; e a ficha técnica "O carro" do cadastro de licenciamento
// da SMTR (só os campos que o cadastro tem). Também acende, no mapa, o trecho à frente e os nomes dos próximos pontos.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon, Bus01Icon, Navigation03Icon, StarIcon } from '@hugeicons/core-free-icons';
import { decodificarPolilinha, textoIdade } from '../../lib/mapa-vivo.js';
import { acharVeiculo } from '../../lib/mapa-seguir.js';
import { prepararSentido } from '../../lib/mapa-linha.js';
import { caminhoDoOnibus, fichaDoVeiculo, frenteDoOnibus, situacaoDoVeiculo, somarLeitura } from '../../lib/mapa-onibus.js';
import { textoDistancia } from '../../lib/mapa-pontos.js';
import { estiloDoDistintivo, corDaLinha, rotuloDoVeiculo } from '../../lib/mapa-pilula.js';
import { numero } from '../../lib/landing-comum.js';
import LetreiroLed from './LetreiroLed.jsx';
import RelatoLinha from './RelatoLinha.jsx';
import '../../styles/mapa-rodada3.css';

const Icone = ({ icone, tamanho = 18 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.8} aria-hidden="true" />;

const cacheLinhas = new Map();
const carregarLinha = (codigo) => {
  if (!cacheLinhas.has(codigo)) {
    cacheLinhas.set(codigo, fetch(`/dados/vivo/linhas/${encodeURIComponent(codigo)}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  return cacheLinhas.get(codigo);
};
let promessaFichas = null;
const carregarFichas = () => {
  promessaFichas ??= fetch('/dados/vivo/veiculos.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return promessaFichas;
};

const dataBR = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

export default function CartaoOnibus({
  veiculo,
  linhaAberta,
  dadosLinhaAberta,
  cores,
  vivo,
  seguindo,
  onSeguir,
  favorita,
  onFavorita,
  onVoltar,
  rotuloVoltar,
  onVerLinha,
  onPonto,
  onFrente,
  corPessoal,
}) {
  const codigo = veiculo.linha;
  const [dadosProprios, setDadosProprios] = useState(null);
  useEffect(() => {
    let ativo = true;
    setDadosProprios(null);
    if (!(linhaAberta === codigo && dadosLinhaAberta)) carregarLinha(codigo).then((d) => ativo && setDadosProprios(d));
    return () => {
      ativo = false;
    };
  }, [codigo, linhaAberta, dadosLinhaAberta]);
  const dados = linhaAberta === codigo && dadosLinhaAberta ? dadosLinhaAberta : dadosProprios;

  const [fichas, setFichas] = useState(null);
  useEffect(() => {
    let ativo = true;
    carregarFichas().then((t) => ativo && setFichas(t ?? false));
    return () => {
      ativo = false;
    };
  }, []);
  const ficha = useMemo(() => (fichas && veiculo.ordem ? fichaDoVeiculo(fichas, veiculo.ordem) : null), [fichas, veiculo.ordem]);

  // Posição ao vivo (o retrato novo move o ônibus; o cartão acompanha).
  const viva = useMemo(() => acharVeiculo(vivo, { linha: codigo, ordem: veiculo.ordem }, veiculo.coordenadas) ?? { lon: veiculo.coordenadas[0], lat: veiculo.coordenadas[1] }, [vivo, codigo, veiculo.ordem, veiculo.coordenadas]);
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const idade = veiculo.idade + (agora - veiculo.em) / 1000;

  // Situação: duas leituras seguidas da posição (o GPS aberto não traz velocidade).
  const historico = useRef({ chave: '', lista: [] });
  const [situacao, setSituacao] = useState(null);
  useEffect(() => {
    const chave = `${codigo}:${veiculo.ordem}`;
    if (historico.current.chave !== chave) historico.current = { chave, lista: [] };
    historico.current.lista = somarLeitura(historico.current.lista, { em: Date.now(), lat: viva.lat, lon: viva.lon });
    setSituacao(situacaoDoVeiculo(historico.current.lista));
  }, [viva.lat, viva.lon, codigo, veiculo.ordem]);

  const sentidoId = Number.isInteger(veiculo.sentido) && veiculo.sentido >= 0 ? veiculo.sentido : dados?.sentidos?.[0]?.id ?? null;
  const sentido = useMemo(() => (dados && sentidoId != null ? prepararSentido(dados, sentidoId) : null), [dados, sentidoId]);
  const coords = useMemo(() => {
    const s = dados?.sentidos?.find((x) => x.id === sentidoId);
    return s ? decodificarPolilinha(s.tracado) : null;
  }, [dados, sentidoId]);
  const caminho = useMemo(() => (sentido ? caminhoDoOnibus(sentido, viva, 3) : null), [sentido, viva]);
  const corLinha = corPessoal ?? (cores?.[codigo] ? `#${cores[codigo]}` : '');
  const frente = useMemo(() => {
    const f = sentido && coords && caminho ? frenteDoOnibus(sentido, coords, caminho) : null;
    if (!f) return null;
    const features = [];
    if (f.linha.length > 1) features.push({ type: 'Feature', properties: { cor: corLinha }, geometry: { type: 'LineString', coordinates: f.linha } });
    for (const p of f.pontos) features.push({ type: 'Feature', properties: { cor: corLinha, nome: p.nome }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } });
    return { type: 'FeatureCollection', features };
  }, [sentido, coords, caminho, corLinha]);
  useEffect(() => {
    onFrente?.(frente);
  }, [frente, onFrente]);
  useEffect(() => () => onFrente?.(null), [onFrente]);

  const destino = dados?.sentidos?.find((s) => s.id === sentidoId)?.destino ?? '';
  const nomeLinha = dados?.nome ?? '';
  const rotulo = rotuloDoVeiculo(codigo, veiculo.modo);
  const selos = [ficha?.ar ? 'Com ar' : null, ficha?.elevador ? 'Elevador' : null].filter(Boolean);
  const textosLed = [destino || nomeLinha.split(' - ').pop(), nomeLinha.replace(' ↔ ', ' - '), veiculo.ordem ? `Onibus ${veiculo.ordem}` : null, selos.length ? selos.join(' ') : null].filter((t, i, l) => t && l.indexOf(t) === i);

  const aoPonto = useCallback((p) => onPonto?.({ ...p, sentido: sentidoId, ordem: p.i + 1 }), [onPonto, sentidoId]);
  const [todos, setTodos] = useState(false);
  const estiloPilula = estiloDoDistintivo(corDaLinha(codigo, veiculo.modo, cores));

  return (
    <section className="mv-veiculo mvl-cartao mvo" aria-label={`${veiculo.modo === 'brt' ? 'BRT' : 'Ônibus'} ${codigo} selecionado`}>
      <div className="mvl-topo">
        <button type="button" className="mv-voltar" onClick={onVoltar} aria-label={rotuloVoltar}>
          <Icone icone={ArrowLeft01Icon} />
        </button>
        <h2 className="mvl-topo__titulo">
          <span className="visualmente-oculto">{veiculo.modo === 'brt' ? 'BRT' : 'Ônibus'} {codigo}{destino ? `, rumo a ${destino}` : ''}{veiculo.ordem ? `, código ${veiculo.ordem}` : ''}</span>
        </h2>
        <div className="mvl-topo__acoes">
          <button type="button" className="mv-fechar mv-estrela" aria-pressed={favorita} aria-label={favorita ? `Tirar a linha ${codigo} das suas linhas` : `Guardar a linha ${codigo} nas suas linhas`} onClick={onFavorita}>
            <Icone icone={StarIcon} />
          </button>
        </div>
      </div>

      <div className="mvl-visor">
        <LetreiroLed fixo={rotulo} textos={textosLed.length ? textosLed : ['']} colunas={104} rotulo={`${veiculo.modo === 'brt' ? 'BRT' : 'Ônibus'} ${codigo}${destino ? `, rumo a ${destino}` : ''}${veiculo.ordem ? `, código ${veiculo.ordem}` : ''}`} />
      </div>
      <div className="mvl-subtitulo mvo-sub">
        <p>
          {nomeLinha ? `${nomeLinha.replace(' ↔ ', ' - ')} · ` : ''}
          {veiculo.ordem ? <>ônibus <strong>{veiculo.ordem}</strong></> : 'ônibus sem código no GPS'}
        </p>
        {selos.length > 0 && (
          <p className="mvo-selos">
            {ficha?.ar && <span>❄ Com ar</span>}
            {ficha?.elevador && <span>♿ Elevador</span>}
          </p>
        )}
      </div>

      <div className="mvo-status">
        <p role="status">
          <span className={`mvo-status__ponto${situacao?.estado === 'parado' ? ' mvo-status__ponto--parado' : ''}`} aria-hidden="true" />
          {situacao?.estado === 'movimento' && <strong>Em movimento</strong>}
          {situacao?.estado === 'parado' && <strong>Parado</strong>}
          {!situacao && <strong>Sinal</strong>}
          {' · '}há {textoIdade(idade)}
          {situacao?.estado === 'parado' && situacao.desde && agora - situacao.desde >= 60_000 ? ` · sem se mover há ${textoIdade((agora - situacao.desde) / 1000)}` : ''}
        </p>
        <button type="button" className="mvo-seguir" aria-pressed={seguindo} aria-label={seguindo ? 'Seguindo este ônibus (toque para parar)' : 'Seguir este ônibus'} onClick={onSeguir}>
          <Icone icone={Navigation03Icon} tamanho={16} /> {seguindo ? 'Seguindo' : 'Seguir'}
        </button>
      </div>

      {caminho && (
        <section className="mvo-caminho" aria-label="Pelo caminho">
          <h3>Pelo caminho</h3>
          <ol>
            <li className="mvo-caminho__onibus">
              <span className="mvl-tempo__no mvl-tempo__no--onibus" aria-hidden="true"><Icone icone={Bus01Icon} tamanho={14} /></span>
              <span>{caminho.aposOUltimo ? 'Ônibus no fim do trajeto' : `Ônibus aqui · a ${textoDistancia(caminho.metrosAoProximo)} do próximo ponto`}</span>
            </li>
            {!caminho.aposOUltimo && caminho.proximoEhOFinal && (
              <li className="mvo-caminho__ponto mvo-caminho__ponto--proximo">
                <span className="mvl-tempo__no" aria-hidden="true" />
                <button type="button" onClick={() => aoPonto(caminho.final)}>
                  <small>Próximo ponto · final</small>
                  <b>{caminho.final.nome}</b>
                  <em>{textoDistancia(caminho.final.metros)}</em>
                </button>
              </li>
            )}
            {caminho.proximos.map((p, n) => (
              <li key={p.id} className={`mvo-caminho__ponto${n === 0 ? ' mvo-caminho__ponto--proximo' : ''}`}>
                <span className="mvl-tempo__no" aria-hidden="true" />
                <button type="button" onClick={() => aoPonto(p)}>
                  {n === 0 && <small>Próximo ponto</small>}
                  <b>{p.nome}</b>
                  {n === 0 && <em>{textoDistancia(p.metros)}</em>}
                </button>
              </li>
            ))}
            {caminho.restantes > 0 && (
              <li className="mvl-tempo__lacuna">
                <span aria-hidden="true" className="mvl-tempo__no mvl-tempo__no--lacuna" />
                <button type="button" className="mvo-mais" aria-expanded={todos} onClick={() => setTodos((t) => !t)}>
                  {todos ? 'recolher' : `mais ${numero(caminho.restantes)} ${caminho.restantes === 1 ? 'ponto' : 'pontos'}`}
                </button>
              </li>
            )}
            {todos && sentido && caminho.indiceDoProximo != null &&
              sentido.pontos.slice(caminho.indiceDoProximo + caminho.proximos.length, sentido.pontos.length - 1).map((p, k) => (
                <li key={p.id} className="mvo-caminho__ponto">
                  <span className="mvl-tempo__no" aria-hidden="true" />
                  <button type="button" onClick={() => aoPonto({ ...p, i: caminho.indiceDoProximo + caminho.proximos.length + k })}><b>{p.nome}</b></button>
                </li>
              ))}
            {!caminho.aposOUltimo && !caminho.proximoEhOFinal && caminho.final && (
              <li className="mvo-caminho__ponto mvo-caminho__ponto--final">
                <span className="mvl-tempo__no" aria-hidden="true" />
                <button type="button" onClick={() => aoPonto(caminho.final)}>
                  <b>{caminho.final.nome}</b>
                  <small>ponto final</small>
                </button>
              </li>
            )}
          </ol>
        </section>
      )}
      {!caminho && dados && <p className="mv-nota">Este ônibus está fora do traçado oficial da linha agora; por isso não mostramos os próximos pontos.</p>}

      <button type="button" className="mvo-ver-linha" onClick={onVerLinha}>
        <span className="mv-badge" style={estiloPilula}>{rotulo}</span> Ver a linha
      </button>

      <RelatoLinha linha={codigo} rotuloLinha={rotulo} />

      <section className="mvl-bloco mvo-carro" aria-label="O carro">
        <h3>O carro</h3>
        {fichas === null && <p className="mv-nota">Carregando a ficha…</p>}
        {fichas !== null && !veiculo.ordem && <p className="mv-nota">O GPS não informou o código deste ônibus, então não dá para mostrar a ficha técnica.</p>}
        {fichas !== null && veiculo.ordem && !ficha && <p className="mv-nota">Este carro não está no cadastro de licenciamento{fichas ? ` de ${dataBR(fichas.data)}` : ''}.</p>}
        {ficha && (
          <>
            <p className="mvo-carro__nome">
              <strong>{[ficha.carroceria, ficha.chassi].filter(Boolean).join(' · ') || 'Veículo'}</strong>
              <small>Carro {ficha.id}</small>
            </p>
            <dl className="mvo-carro__grade">
              {ficha.ano && <div><dt>Ano</dt><dd>{ficha.ano}</dd></div>}
              {ficha.tecnologia && <div><dt>Tipo</dt><dd>{ficha.tecnologia}</dd></div>}
              {dados?.cartao?.consorcio && <div><dt>Consórcio</dt><dd>{dados.cartao.consorcio}</dd></div>}
              {ficha.combustivel && <div><dt>Combustível</dt><dd>{ficha.combustivel}</dd></div>}
              {ficha.vistoria && <div><dt>Última vistoria</dt><dd>{dataBR(ficha.vistoria)}</dd></div>}
            </dl>
            <p className="mvo-carro__selos">
              {ficha.ar === true && <span>❄ Ar-condicionado</span>}
              {ficha.ar === false && <span className="mvo-carro__sem">Sem ar-condicionado</span>}
              {ficha.elevador === true && <span>♿ Elevador</span>}
              {ficha.elevador === false && <span className="mvo-carro__sem">Sem elevador</span>}
            </p>
            <small className="mvl-bloco__nota">Cadastro de licenciamento da SMTR de {dataBR(ficha.cadastroDe)}. O código vem do GPS e pode não ser o número pintado na lateral.</small>
          </>
        )}
      </section>
    </section>
  );
}
