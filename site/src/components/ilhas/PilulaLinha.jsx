// Pílula do número da linha, na cor oficial dela (mesma do mapa). Usada nas telas Bairros e BRT do Menu.
import { corDaLinha, estiloDoDistintivo, rotuloDoVeiculo } from '../../lib/mapa-pilula.js';

export default function PilulaLinha({ codigo, modo = 'onibus', cores, comoBotao, onClick }) {
  const estilo = estiloDoDistintivo(corDaLinha(codigo, modo, cores));
  if (comoBotao) {
    return (
      <button type="button" className="mv-badge mv-badge--botao" style={estilo} onClick={onClick} aria-label={`Abrir a linha ${rotuloDoVeiculo(codigo, modo)} no mapa`}>
        {rotuloDoVeiculo(codigo, modo)}
      </button>
    );
  }
  return (
    <span className="mv-badge" style={estilo}>
      {rotuloDoVeiculo(codigo, modo)}
    </span>
  );
}
