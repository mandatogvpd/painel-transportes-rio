// Carrega o movimento suave só depois da primeira pintura do mapa (fora do pacote inicial).
// Não desenha nada: roda o hook que anima os ônibus pelo traçado.
import { useMovimentoSuave } from './useMovimentoSuave.js';

export default function Movimento(props) {
  useMovimentoSuave(props);
  return null;
}
