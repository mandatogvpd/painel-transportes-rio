// "Avisos da linha": agrupa, logo abaixo do letreiro, (1) os alertas operacionais medidos agora (frota abaixo do normal,
// trecho sem ônibus, sem sinal) e (2) os boletins vigentes do COR-Rio que citam um bairro por onde a linha passa. Só aparece
// quando há algo; "Fechar" esconde até trocar de linha. Regras e limites: docs/METODOLOGIA-MAPA.md.
// Polimento da Rodada C (19/12/2026): cada aviso é título curto + uma frase de passageiro + o método em letra menor, e o
// "Possível comboio" (detectado no cartão) entra aqui também, em vez de ser um bloco à parte.
// Ajuste de 19/12/2026: a caixa só aparece para alerta real (alertasDoCartao: nível "atencao") ou aviso vigente do COR; o espaço
// entre ônibus menor que 50% do trajeto é fato neutro e fica de fora.
import { useEffect, useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, Bus01Icon } from '@hugeicons/core-free-icons';
import { avisoDoFeed } from '../../lib/mapa-vivo.js';
import { alertasDaLinha, alertasDoCartao, tracadosPreparados } from '../../lib/mapa-alertas.js';
import { avisosQueAfetam, termosDaLinha } from '../../lib/mapa-avisos-linha.js';
import { minutosRio, partidasPlanejadasAgora, tipoDeDiaRio } from '../../lib/landing-comum.js';
import { avisoDeComboio } from '../../lib/mapa-comboio.js';
import { textoIntervalo } from '../../lib/mapa-previsto.js';

const diaRio = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const vigente = (a) => diaRio(a.em) === diaRio(new Date().toISOString()) || (a.valido_ate && a.valido_ate >= diaRio(new Date().toISOString()));

let promessa = null;
let quando = 0;
const carregarAvisos = () => {
  if (!promessa || Date.now() - quando > 5 * 60_000) {
    quando = Date.now();
    promessa = fetch('/api/avisos-transito', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (d?.situacao === 'ok' ? d.avisos.filter(vigente) : []))
      .catch(() => []);
  }
  return promessa;
};

export default function AvisosDaLinha({ linha, nomeLinha, bairros, vivo, dadosLinha, agora, calendario, comboio = null }) {
  const [fechado, setFechado] = useState(false);
  const [cor, setCor] = useState([]);
  useEffect(() => setFechado(false), [linha]);
  useEffect(() => {
    let ativo = true;
    carregarAvisos().then((a) => ativo && setCor(a));
    return () => {
      ativo = false;
    };
  }, [linha]);

  const operacionais = useMemo(() => {
    if (!vivo) return [];
    const i = vivo.linhas.indexOf(linha);
    const veiculos = vivo.v.filter((x) => x[0] === i).map((x) => ({ sentido: x[1], lat: x[2], lon: x[3], ordem: x[6] }));
    const faixas = partidasPlanejadasAgora(dadosLinha?.cartao?.planejado, tipoDeDiaRio(agora), minutosRio(agora));
    const frota = vivo.modos?.[i] === 'onibus' && !avisoDoFeed(vivo, agora) ? { habitual: dadosLinha?.habitual, agoraMs: agora, calendario } : null;
    const lista = alertasDaLinha({ veiculos, tracados: tracadosPreparados(dadosLinha), faixas, frota });
    const c = avisoDeComboio(comboio, textoIntervalo);
    return alertasDoCartao(c ? [...lista, c] : lista);
  }, [linha, vivo, dadosLinha, agora, calendario, comboio]);
  const doCor = useMemo(() => avisosQueAfetam(cor, termosDaLinha({ nomeLinha, bairros })), [cor, nomeLinha, bairros]);

  if (fechado || (!operacionais.length && !doCor.length)) return null;
  return (
    <section className="mvl-avisos" aria-label={`Avisos da linha ${linha}`}>
      <header>
        <strong>Avisos da linha</strong>
        <button type="button" onClick={() => setFechado(true)}>Fechar</button>
      </header>
      <ul>
        {operacionais.map((a) => (
          <li key={a.id}>
            <HugeiconsIcon icon={a.tipo === 'comboio' ? Bus01Icon : Alert02Icon} size={17} strokeWidth={1.8} aria-hidden="true" />
            <div className="mvl-avisos__corpo">
              <strong className="mvl-avisos__titulo">{a.titulo}</strong>
              <span className="mvl-avisos__linha">{a.linha ?? a.texto}</span>
              {a.detalhe && <small className="mvl-avisos__detalhe">{a.detalhe}</small>}
            </div>
          </li>
        ))}
        {doCor.map((a) => (
          <li key={`cor-${a.id}`}>
            <HugeiconsIcon icon={Alert02Icon} size={17} strokeWidth={1.8} aria-hidden="true" />
            <div>
              <a href={a.link} target="_blank" rel="noopener noreferrer">{a.titulo}</a>
              <small>COR-Rio · a linha passa por {a.motivo}</small>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
