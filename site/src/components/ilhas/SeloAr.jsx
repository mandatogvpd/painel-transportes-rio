// Selo discreto de ar-condicionado ("❄ 94%") nas linhas com alta taxa oficial de viagens com ar. Vem do painel (SMTR), não é estimativa.
import { seloDeAr } from '../../lib/mapa-lista-linhas.js';

export default function SeloAr({ ar }) {
  const t = seloDeAr(ar);
  if (!t) return null;
  return (
    <span className="mvl-ar" title={`${t} das viagens com ar-condicionado (dados oficiais)`}>
      <span aria-hidden="true">❄</span> {t}
      <span className="visualmente-oculto"> das viagens com ar-condicionado</span>
    </span>
  );
}
