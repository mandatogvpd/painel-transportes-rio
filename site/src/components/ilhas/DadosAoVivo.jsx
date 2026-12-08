// "Ver dados" e "Baixar CSV" da situação ao vivo das linhas: uma linha por linha do retrato, com a
// contagem de veículos com sinal por sentido. Só contagens: sem posições e sem códigos de veículo.
// Carregada só quando a pessoa abre o bloco. Tabela com paginação, como no resto do painel.
import { useMemo, useState } from 'react';
import { csvDoRetrato, linhasDoRetrato } from '../../lib/mapa-alertas.js';
import { numero } from '../../lib/landing-comum.js';

const POR_PAGINA = 15;
const MODO = { onibus: 'Ônibus', brt: 'BRT', vlt: 'VLT' };
const normalizar = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function DadosAoVivo({ vivo, onAbrirLinha }) {
  const [pagina, setPagina] = useState(0);
  const [filtro, setFiltro] = useState('');
  const todas = useMemo(() => linhasDoRetrato(vivo), [vivo]);
  const lista = useMemo(() => {
    const q = normalizar(filtro.trim());
    return q ? todas.filter((l) => normalizar(l.codigo).includes(q)) : todas;
  }, [todas, filtro]);
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const atual = Math.min(pagina, paginas - 1);
  const visiveis = lista.slice(atual * POR_PAGINA, (atual + 1) * POR_PAGINA);

  const baixar = () => {
    const blob = new Blob([csvDoRetrato(vivo)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mapa-ao-vivo-${vivo.gerado_em.slice(0, 16).replace(/[:T]/g, '-')}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mv-dados">
      <p className="mv-nota">Veículos com sinal nos últimos {Math.round(vivo.janela_segundos / 60)} minutos, por linha. Leitura de {new Date(vivo.gerado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.</p>
      <label className="mv-dados__filtro">
        <span className="visualmente-oculto">Filtrar por código da linha</span>
        <input type="search" value={filtro} placeholder="Filtrar por código" autoComplete="off" onChange={(e) => { setFiltro(e.target.value); setPagina(0); }} />
      </label>
      <div className="mv-dados__rolagem">
        <table className="mv-dados__tabela">
          <caption className="visualmente-oculto">Veículos com sinal por linha</caption>
          <thead>
            <tr><th scope="col">Linha</th><th scope="col">Modo</th><th scope="col" className="num">Veículos</th><th scope="col" className="num">Ida</th><th scope="col" className="num">Volta</th></tr>
          </thead>
          <tbody>
            {visiveis.map((l) => (
              <tr key={l.codigo}>
                <th scope="row"><button type="button" className="mv-dados__linha" onClick={() => onAbrirLinha(l.codigo)}>{l.codigo}</button></th>
                <td>{MODO[l.modo] ?? l.modo}</td>
                <td className="num">{numero(l.total)}</td>
                <td className="num">{numero(l.ida)}</td>
                <td className="num">{numero(l.volta)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mv-dados__rodape">
        <button type="button" className="mv-botao mv-botao--claro" disabled={atual === 0} onClick={() => setPagina(atual - 1)}>Anterior</button>
        <span>Página {atual + 1} de {paginas} · {numero(lista.length)} linhas</span>
        <button type="button" className="mv-botao mv-botao--claro" disabled={atual >= paginas - 1} onClick={() => setPagina(atual + 1)}>Próxima</button>
        <button type="button" className="mv-botao" onClick={baixar}>Baixar CSV</button>
      </div>
    </div>
  );
}
