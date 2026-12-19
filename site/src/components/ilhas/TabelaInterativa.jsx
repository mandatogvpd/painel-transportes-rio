// Tabela interativa: busca, filtros (listas suspensas do Animate UI), ordenação por qualquer coluna,
// paginação, barras proporcionais, variação colorida (▲ azul sobe, ▼ vermelho cai, sempre com o
// sinal e a seta, nunca só a cor) e exportação do recorte filtrado em CSV.
// Dentro de outra ilha, `aoEscolher` + `escolhidas` deixam clicar na linha para mandá-la aos gráficos.
import { useEffect, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Download04Icon, Search01Icon } from '@hugeicons/core-free-icons';
import SeletorLista from './SeletorLista';
import { formatar } from '../graficos/comum';
import { baixarCsv, nomeDeArquivo } from '../graficos/csv';
import { ligarTabela } from '../../lib/realce';
import Universo from '../graficos/Universo';

const semAcento = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const comparaTexto = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

function Variacao({ v }) {
  if (v === null || v === undefined || Number.isNaN(v)) return <span title="sem o período anterior para comparar">—</span>;
  const pct = `${Math.abs(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  if (v > 0.0005) return <span className="variacao variacao--sobe"><span aria-hidden="true">▲</span> +{pct}<span className="visualmente-oculto"> (subiu)</span></span>;
  if (v < -0.0005) return <span className="variacao variacao--desce"><span aria-hidden="true">▼</span> −{pct}<span className="visualmente-oculto"> (caiu)</span></span>;
  return <span className="variacao">＝ 0,0%</span>;
}

export default function TabelaInterativa({
  titulo,
  colunas,
  linhas,
  filtros = [],
  busca,
  ordemInicial,
  porPagina = 15,
  aoEscolher,
  escolhidas = [],
  chaveLinha,
  universo
}) {
  const [texto, setTexto] = useState('');
  const [valoresFiltro, setValoresFiltro] = useState(() => Object.fromEntries(filtros.map(f => [f.chave, ''])));
  const [ordem, setOrdem] = useState(ordemInicial ?? { chave: colunas.find(c => c.tipo === 'numero')?.chave, dir: 'desc' });
  const [pagina, setPagina] = useState(1);
  const caixa = useRef(null);
  useEffect(() => {
    if (caixa.current) ligarTabela(caixa.current);
  }, []);

  const opcoesFiltro = useMemo(
    () =>
      Object.fromEntries(
        filtros.map(f => [f.chave, [...new Set(linhas.map(l => l[f.chave]).filter(v => v !== null && v !== undefined && v !== ''))].sort(comparaTexto.compare)])
      ),
    [filtros, linhas]
  );

  const filtradas = useMemo(() => {
    const q = semAcento(texto.trim());
    const lista = linhas.filter(
      l =>
        filtros.every(f => !valoresFiltro[f.chave] || String(l[f.chave]) === valoresFiltro[f.chave]) &&
        (!q || (busca?.chaves ?? colunas.map(c => c.chave)).some(k => semAcento(l[k]).includes(q)))
    );
    const col = colunas.find(c => c.chave === ordem.chave);
    if (!col) return lista;
    const sinal = ordem.dir === 'asc' ? 1 : -1;
    return [...lista].sort((a, b) => {
      const va = a[ordem.chave];
      const vb = b[ordem.chave];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      return (col.tipo === 'numero' ? va - vb : comparaTexto.compare(String(va), String(vb))) * sinal;
    });
  }, [linhas, texto, valoresFiltro, ordem, colunas, filtros, busca]);

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const atual = Math.min(pagina, totalPaginas);
  const fatia = filtradas.slice((atual - 1) * porPagina, atual * porPagina);
  const maximos = useMemo(
    () => Object.fromEntries(colunas.filter(c => c.barra).map(c => [c.chave, Math.max(1e-9, ...filtradas.map(l => l[c.chave] ?? 0))])),
    [colunas, filtradas]
  );
  const ordenar = chave => {
    const col = colunas.find(c => c.chave === chave);
    setOrdem(o => ({ chave, dir: o.chave === chave ? (o.dir === 'asc' ? 'desc' : 'asc') : col?.tipo === 'numero' ? 'desc' : 'asc' }));
    setPagina(1);
  };
  const celula = (c, l) => {
    const v = l[c.chave];
    if (c.variacao) return <Variacao v={v} />;
    if (c.tipo === 'numero') {
      const t = formatar(v, c.formato ?? 'inteiro');
      if (!c.barra) return t;
      return (
        <span className="celula-barra">
          <span className="celula-barra__trilho" aria-hidden="true">
            <span className="celula-barra__barra" style={{ width: `${Math.max(1, ((v ?? 0) / maximos[c.chave]) * 100)}%` }} />
          </span>
          {t}
        </span>
      );
    }
    return v ?? '—';
  };
  const textoCsv = (c, l) => {
    const v = l[c.chave];
    if (v === null || v === undefined) return '';
    if (c.variacao) return `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
    return c.tipo === 'numero' ? formatar(v, c.formato ?? 'inteiro') : v;
  };
  const numeros = n => n.toLocaleString('pt-BR');

  return (
    <div className="tabela-interativa">
      <div className="tabela-interativa__controles">
        {busca && (
          <div className="seletor campo-busca-grupo">
            <span className="seletor__rotulo">{busca.rotulo ?? 'Buscar'}</span>
            <label className="campo-busca">
              <HugeiconsIcon icon={Search01Icon} size={15} strokeWidth={2} />
              <input
                type="search"
                value={texto}
                placeholder={busca.exemplo ?? 'Buscar'}
                aria-label={busca.rotulo ?? 'Buscar'}
                onChange={e => {
                  setTexto(e.target.value);
                  setPagina(1);
                }}
              />
            </label>
          </div>
        )}
        {filtros.map(f => (
          <SeletorLista
            key={f.chave}
            rotulo={f.rotulo}
            largura={200}
            opcoes={[{ valor: '', rotulo: 'Todos' }, ...opcoesFiltro[f.chave].map(v => ({ valor: String(v), rotulo: String(v) }))]}
            valor={valoresFiltro[f.chave]}
            aoMudar={v => {
              setValoresFiltro(s => ({ ...s, [f.chave]: v }));
              setPagina(1);
            }}
          />
        ))}
        <button
          type="button"
          className="dados__botao dados__botao--csv tabela-interativa__csv"
          onClick={() => baixarCsv(nomeDeArquivo(titulo), colunas.map(c => c.rotulo), filtradas.map(l => colunas.map(c => textoCsv(c, l))))}
        >
          <HugeiconsIcon icon={Download04Icon} size={15} strokeWidth={1.8} />
          Baixar CSV
        </button>
      </div>
      {universo && <Universo universo={universo} />}
      <p className="tabela-interativa__contagem" aria-live="polite">
        {filtradas.length === 0
          ? 'Nenhuma linha com esses filtros.'
          : `${numeros((atual - 1) * porPagina + 1)}–${numeros((atual - 1) * porPagina + fatia.length)} de ${numeros(filtradas.length)}`}
        {aoEscolher && ' · clique numa linha para vê-la nos gráficos'}
      </p>
      <div className="tabela-rolagem" ref={caixa} data-ilha="">
        <table className="tabela-densa">
          <caption className="visualmente-oculto">{titulo}</caption>
          <thead>
            <tr>
              {colunas.map(c => (
                <th
                  key={c.chave}
                  scope="col"
                  className={c.tipo === 'numero' || c.variacao ? 'num' : undefined}
                  aria-sort={ordem.chave === c.chave ? (ordem.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button type="button" className="ordenar" title={c.dica ? `${c.dica}. Clique para ordenar.` : 'Clique para ordenar.'} onClick={() => ordenar(c.chave)}>
                    {c.rotulo}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fatia.length === 0 ? (
              <tr>
                <td colSpan={colunas.length}>Nenhuma linha com esses filtros.</td>
              </tr>
            ) : (
              fatia.map((l, k) => {
                const id = chaveLinha ? l[chaveLinha] : k;
                const marcada = aoEscolher && escolhidas.includes(id);
                return (
                  <tr
                    key={id ?? k}
                    className={aoEscolher ? 'linha-escolhivel' : undefined}
                    aria-selected={aoEscolher ? Boolean(marcada) : undefined}
                    onClick={aoEscolher ? () => aoEscolher(id) : undefined}
                  >
                    {colunas.map((c, i) =>
                      i === 0 ? (
                        <th key={c.chave} scope="row" className="sigla">
                          {marcada && <span className="linha-escolhivel__marca" aria-hidden="true" />}
                          {celula(c, l)}
                        </th>
                      ) : (
                        <td key={c.chave} className={c.tipo === 'numero' || c.variacao ? 'num' : c.classe}>
                          {celula(c, l)}
                        </td>
                      )
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {totalPaginas > 1 && (
        <nav className="paginacao paginacao--compacta" aria-label="Páginas da tabela">
          <span className="paginacao__tamanho">
            Página {atual} de {totalPaginas}
          </span>
          <div className="paginacao__nav">
            <button type="button" className="paginacao__passo" disabled={atual <= 1} onClick={() => setPagina(atual - 1)}>
              ‹ Anterior
            </button>
            <button type="button" className="paginacao__passo" disabled={atual >= totalPaginas} onClick={() => setPagina(atual + 1)}>
              Próxima ›
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
