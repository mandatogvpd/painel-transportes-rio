// Alertas operacionais da linha aberta. Carregado só quando há uma linha escolhida (fora do
// pacote inicial do mapa). Regras: docs/METODOLOGIA-MAPA.md.
import { useMemo } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, InformationCircleIcon } from '@hugeicons/core-free-icons';
import { avisoDoFeed } from '../../lib/mapa-vivo.js';
import { alertasDaLinha, tracadosPreparados } from '../../lib/mapa-alertas.js';
import { minutosRio, partidasPlanejadasAgora, tipoDeDiaRio } from '../../lib/landing-comum.js';

export default function AlertasDaLinha({ linha, vivo, dadosLinha, agora, calendario }) {
  const alertas = useMemo(() => {
    const i = vivo.linhas.indexOf(linha);
    const veiculos = vivo.v.filter((x) => x[0] === i).map((x) => ({ sentido: x[1], lat: x[2], lon: x[3], ordem: x[6] }));
    const faixas = partidasPlanejadasAgora(dadosLinha?.cartao?.planejado, tipoDeDiaRio(agora), minutosRio(agora));
    // A comparação com o habitual só vale com o retrato íntegro e para ônibus (a referência é do GPS dos ônibus).
    const frota = vivo.modos?.[i] === 'onibus' && !avisoDoFeed(vivo, agora) ? { habitual: dadosLinha?.habitual, agoraMs: agora, calendario } : null;
    return alertasDaLinha({ veiculos, tracados: tracadosPreparados(dadosLinha), faixas, frota });
  }, [linha, vivo, dadosLinha, agora, calendario]);
  if (!alertas.length) return null;
  // Uma linha curta por alerta (título + o número); o texto inteiro com o método abre em "Como medimos".
  return (
    <ul className="mv-alertas" aria-label="Alertas desta linha">
      {alertas.map((a) => (
        <li key={a.id} className={`mv-alerta mv-alerta--curto${a.nivel === 'info' ? ' mv-alerta--info' : ''}`}>
          <details>
            <summary>
              <HugeiconsIcon icon={a.nivel === 'info' ? InformationCircleIcon : Alert02Icon} size={17} strokeWidth={1.8} aria-hidden="true" />
              <span>
                <strong>{a.titulo}</strong>
                {a.curto ? ` · ${a.curto}` : ''}
              </span>
            </summary>
            <p>{a.texto}</p>
          </details>
        </li>
      ))}
    </ul>
  );
}
