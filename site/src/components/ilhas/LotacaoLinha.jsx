// Lotação no cartão da linha (Rodada C): DESLIGADA por padrão. O CartaoLinha só carrega este arquivo com
// PUBLIC_EXIBIR_LOTACAO=1 (lib/mapa-lotacao.js). Mostra a lotação típica da hora (quando o robô publicar /dados/mapa/lotacao.json,
// depois da validação da equipe) e os relatos "Lotado" da última hora, sempre como "estimativa experimental".
import { useEffect, useState } from 'react';
import { lotacaoTipica, lotadosNaUltimaHora, textoLotacao } from '../../lib/mapa-lotacao.js';
import { minutosRio } from '../../lib/landing-comum.js';

let promessa = null;
const carregar = () =>
  (promessa ??= fetch('/dados/mapa/lotacao.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => d?.linhas ?? {})
    .catch(() => ({})));

export default function LotacaoLinha({ linha, relatos, agora }) {
  const [tabela, setTabela] = useState(null);
  useEffect(() => {
    let vivo = true;
    carregar().then((d) => vivo && setTabela(d));
    return () => {
      vivo = false;
    };
  }, []);
  const texto = textoLotacao({ tipica: lotacaoTipica(tabela?.[linha], Math.floor(minutosRio(agora) / 60)), lotados: lotadosNaUltimaHora(relatos) });
  if (!texto) return null;
  return (
    <p className="mv-nota mvl-lotacao" data-lotacao="experimental">
      {texto}
    </p>
  );
}
