// Tela "Bairros" do Menu: os bairros do Rio por região, cada um com quantas linhas passam ali (índice calculado no build,
// /dados/mapa/bairros-linhas.json). Tocar num bairro abre o detalhe na própria janela (pílulas das linhas, pontos
// principais e estações) e o mapa enquadra o contorno dele.
import { useEffect, useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon, ArrowRight01Icon, Search01Icon } from '@hugeicons/core-free-icons';
import { NOMES_DO_MODO } from '../../lib/mapa-camadas.js';
import { agruparBairros, textoLinhas } from '../../lib/mapa-menu-telas.js';
import PilulaLinha from './PilulaLinha.jsx';

const NOMES_ESTACAO = { ...NOMES_DO_MODO, brt: 'BRT' };

export default function TelaBairros({ bairros, aoAbrir, coresLinhas, modoDe, estacoes, onVoltar, onFocarBairro, onLimparBairro, onAbrirLinha, onVoarPara, onEstacao }) {
  const [filtro, setFiltro] = useState('');
  const [indice, setIndice] = useState(null); // { bairros: { id: { l, p, e } } }
  const [erro, setErro] = useState(false);
  const [aberto, setAberto] = useState(null);
  useEffect(() => {
    aoAbrir?.(); // pede os contornos dos bairros (arquivo à parte, só baixa uma vez)
    let vivo = true;
    fetch('/dados/mapa/bairros-linhas.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => vivo && setIndice(d.bairros ?? {}))
      .catch(() => vivo && setErro(true));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const grupos = useMemo(() => agruparBairros(bairros, filtro), [bairros, filtro]);

  const abrir = (b) => {
    setAberto(b);
    onFocarBairro(b);
  };
  const voltarDoDetalhe = () => {
    setAberto(null);
    onLimparBairro();
  };

  if (aberto) {
    const d = indice?.[String(aberto.id)];
    const linhas = d?.l ?? [];
    return (
      <section className="mv-menu mv-tela" aria-label={`Bairro ${aberto.nome}`}>
        <div className="mv-menu__topo">
          <button type="button" className="mv-voltar" onClick={voltarDoDetalhe} aria-label="Voltar à lista de bairros">
            <HugeiconsIcon icon={ArrowLeft01Icon} size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <h2 className="mv-menu__titulo">{aberto.nome}</h2>
        </div>
        <p className="mv-tela__texto">
          {aberto.regiao ? `${aberto.regiao} · ` : ''}
          {d ? `${textoLinhas(linhas.length)} passam aqui. Toque numa linha para ver o trajeto no mapa.` : erro ? 'Não deu para carregar as linhas deste bairro agora.' : 'Carregando as linhas…'}
        </p>
        {linhas.length > 0 && (
          <div className="mv-pilulas" role="list" aria-label={`Linhas que passam em ${aberto.nome}`}>
            {linhas.map((c) => (
              <span role="listitem" key={c}>
                <PilulaLinha codigo={c} modo={modoDe(c)} cores={coresLinhas} comoBotao onClick={() => onAbrirLinha(c)} />
              </span>
            ))}
          </div>
        )}
        {d?.p?.length > 0 && (
          <>
            <h3 className="mv-tela__subtitulo">Pontos com mais linhas</h3>
            <ul className="mv-lista-tela">
              {d.p.map(([nome, n, lat, lon]) => (
                <li key={`${nome}${lat}`}>
                  <button type="button" className="mv-lista-tela__item" onClick={() => onVoarPara(lat, lon, 17)}>
                    <span className="mv-lista-tela__texto">
                      <strong>{nome}</strong>
                      <small>{textoLinhas(n)}</small>
                    </span>
                    <HugeiconsIcon icon={ArrowRight01Icon} size={16} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {d?.e?.length > 0 && (
          <>
            <h3 className="mv-tela__subtitulo">Estações</h3>
            <ul className="mv-lista-tela">
              {d.e.map(([nome, modo], k) => {
                const est = estacoes?.find((x) => x.nome === nome && x.modo === modo);
                const miolo = (
                  <span className="mv-lista-tela__texto">
                    <strong>{nome}</strong>
                    <small>{NOMES_ESTACAO[modo] ?? modo}</small>
                  </span>
                );
                return (
                  <li key={`${nome}${modo}${k}`}>
                    {est ? (
                      <button type="button" className="mv-lista-tela__item" onClick={() => onEstacao(est)}>
                        {miolo}
                        <HugeiconsIcon icon={ArrowRight01Icon} size={16} strokeWidth={1.8} aria-hidden="true" />
                      </button>
                    ) : (
                      <div className="mv-lista-tela__item mv-lista-tela__item--fixo">{miolo}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {d && linhas.length === 0 && <p className="mv-nota">Nenhuma linha de ônibus com ponto ou traçado dentro deste bairro nos dados oficiais.</p>}
      </section>
    );
  }

  return (
    <section className="mv-menu mv-tela" aria-label="Bairros">
      <div className="mv-menu__topo">
        <button type="button" className="mv-voltar" onClick={onVoltar} aria-label="Voltar ao Menu">
          <HugeiconsIcon icon={ArrowLeft01Icon} size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <h2 className="mv-menu__titulo">Bairros</h2>
      </div>
      <p className="mv-tela__texto">Os bairros do Rio por região. Em cada um: as linhas que passam e os pontos principais.</p>
      <label className="mv-tela__filtro">
        <HugeiconsIcon icon={Search01Icon} size={18} strokeWidth={1.8} aria-hidden="true" />
        <span className="visualmente-oculto">Filtrar bairros pelo nome</span>
        <input type="search" value={filtro} placeholder="Filtrar pelo nome do bairro" autoComplete="off" onChange={(e) => setFiltro(e.target.value)} />
      </label>
      {!bairros?.length && <p className="mv-nota">Carregando os bairros…</p>}
      {bairros?.length > 0 && grupos.length === 0 && <p className="mv-nota">Nenhum bairro com esse nome.</p>}
      {grupos.map((g) => (
        <div key={g.regiao} className="mv-tela__grupo">
          <h3 className="mv-tela__subtitulo">{g.regiao}</h3>
          <ul className="mv-lista-tela">
            {g.itens.map((b) => {
              const n = indice?.[String(b.id)]?.l.length;
              return (
                <li key={b.id}>
                  <button type="button" className="mv-lista-tela__item" onClick={() => abrir(b)}>
                    <span className="mv-lista-tela__texto">
                      <strong>{b.nome}</strong>
                      <small>{n == null ? (erro ? '' : '…') : textoLinhas(n)}</small>
                    </span>
                    <HugeiconsIcon icon={ArrowRight01Icon} size={16} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
