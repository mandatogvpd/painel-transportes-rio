// Tela "Como chegar" do Menu: os lugares que mais gente procura no Rio. Tocar num destino centraliza o mapa nele e a janela passa a listar as linhas
// de ônibus/BRT e as estações que deixam mais perto, com a distância real a pé (/api/caminho-pe) e os veículos ao vivo agora.
import { useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon, ArrowRight01Icon, Search01Icon } from '@hugeicons/core-free-icons';
import { DESTINOS, filtrarDestinos } from '../../lib/mapa-destinos.js';
import '../../styles/mapa-rodada3.css';

export default function TelaComoChegar({ onVoltar, onEscolher }) {
  const [texto, setTexto] = useState('');
  const lista = useMemo(() => filtrarDestinos(texto, DESTINOS), [texto]);
  return (
    <section className="mv-menu mv-tela" aria-label="Como chegar">
      <div className="mv-menu__topo">
        <button type="button" className="mv-voltar" onClick={onVoltar} aria-label="Voltar ao Menu">
          <HugeiconsIcon icon={ArrowLeft01Icon} size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <h2 className="mv-menu__titulo">Como chegar</h2>
      </div>
      <p className="mv-tela__texto">Os lugares que mais gente procura no Rio: estádios, aeroportos, rodoviária, pontos turísticos, praias e universidades.</p>
      <label className="mv-tela__filtro">
        <HugeiconsIcon icon={Search01Icon} size={18} strokeWidth={1.8} aria-hidden="true" />
        <span className="visualmente-oculto">Buscar um lugar</span>
        <input type="search" value={texto} placeholder="Buscar um lugar" autoComplete="off" onChange={(e) => setTexto(e.target.value)} />
      </label>
      <h3 className="mv-tela__subtitulo">Lugares</h3>
      {lista.length === 0 ? (
        <p className="mv-nota">Nenhum lugar com esse nome.</p>
      ) : (
        <ul className="mv-lista-tela">
          {lista.map((d) => (
            <li key={d.id}>
              <button type="button" className="mv-lista-tela__item" onClick={() => onEscolher(d)}>
                <span className="mv-lista-tela__texto">
                  <strong>{d.nome}</strong>
                  <small>{d.nota}</small>
                </span>
                <HugeiconsIcon icon={ArrowRight01Icon} size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mv-nota">As linhas e estações mostradas são as mais perto do local, em linha reta e a pé. O painel não traça rota de porta a porta.</p>
    </section>
  );
}
