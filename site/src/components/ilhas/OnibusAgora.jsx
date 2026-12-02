// "Ônibus agora": pergunta à camada de cache do site (/api/agora, em functions/) quantos ônibus da
// linha mandaram sinal de GPS nos últimos minutos, por sentido. O navegador nunca chama a API da
// Prefeitura direto. Não há atualização automática (cada consulta conta na cota da Cloudflare): a
// pessoa clica em "Atualizar", liberado depois de 30 s (o tempo que o cache guarda a resposta).
// Junto, quando houver, as saídas programadas para a faixa horária de agora (não é a mesma medida:
// ônibus com GPS ligado não são saídas). Regras em docs/METODOLOGIA-LANDING.md.
import { useCallback, useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, GpsSignal01Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { TIPOS_DIA, horaRio, minutosRio, numero, partidasPlanejadasAgora, tipoDeDiaRio } from '../../lib/landing-comum.js';

const SENTIDOS = [
  ['ida', 'na ida'],
  ['volta', 'na volta'],
  ['circular', 'em linha circular'],
  ['sem_sentido', 'sem sentido informado']
];
const ESPERA_MS = 30_000;
const NOMES_SENTIDO = { ida: 'na ida', volta: 'na volta', circular: 'no circular' };

function Programado({ planejado }) {
  const [agora, setAgora] = useState(null);
  useEffect(() => {
    // Só no navegador (o build não sabe que horas a pessoa abre a página).
    const ms = Date.now();
    const tipo = tipoDeDiaRio(ms);
    setAgora({ tipo, faixas: partidasPlanejadasAgora(planejado, tipo, minutosRio(ms)) });
  }, [planejado]);
  if (!agora?.faixas) return null;
  const rotulo = TIPOS_DIA.find(t => t.chave === agora.tipo)?.rotulo.toLowerCase();
  const partes = Object.entries(agora.faixas).map(
    ([sentido, f]) => `${numero(f.partidas)} ${NOMES_SENTIDO[sentido] ?? sentido} (${f.inicio} às ${f.fim})`
  );
  return (
    <p className="agora__programado">
      Saídas programadas pela Prefeitura para esta faixa horária, no quadro de {rotulo}: {partes.join('; ')}.
      Em feriado vale o quadro de domingo.
    </p>
  );
}

export default function OnibusAgora({ linha, planejado = null }) {
  const [estado, setEstado] = useState({ situacao: 'carregando' });
  const [carregando, setCarregando] = useState(true);
  const [liberado, setLiberado] = useState(false);

  const consultar = useCallback(async () => {
    setCarregando(true);
    setLiberado(false);
    try {
      const r = await fetch(`/api/agora?linha=${encodeURIComponent(linha)}`, { headers: { Accept: 'application/json' } });
      const tipo = r.headers.get('Content-Type') ?? '';
      if (!tipo.includes('json')) throw new Error(`HTTP ${r.status}`);
      setEstado(await r.json());
    } catch {
      setEstado({ situacao: 'erro' });
    } finally {
      setCarregando(false);
      window.setTimeout(() => setLiberado(true), ESPERA_MS);
    }
  }, [linha]);

  useEffect(() => {
    consultar();
  }, [consultar]);

  const { situacao } = estado;
  const ok = situacao === 'ok';
  const mensagem =
    situacao === 'erro'
      ? 'Não deu para consultar o GPS agora. Confira a internet e tente de novo.'
      : estado.mensagem;

  return (
    <div className="agora" aria-live="polite" aria-busy={carregando}>
      {situacao === 'carregando' ? (
        <p className="agora__carregando">
          <span className="agora__pulso" aria-hidden="true" />
          Consultando o GPS da Prefeitura…
        </p>
      ) : ok ? (
        <>
          <p className="agora__total">
            <strong>{numero(estado.total)}</strong>
            <span>
              {estado.total === 1 ? 'ônibus mandou' : 'ônibus mandaram'} sinal de GPS nos últimos {estado.janela_minutos}{' '}
              minutos
            </span>
          </p>
          <ul className="agora__sentidos">
            {SENTIDOS.filter(([chave]) => estado.veiculos?.[chave] > 0).map(([chave, rotulo]) => (
              <li key={chave}>
                <strong>{numero(estado.veiculos[chave])}</strong> {rotulo}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="agora__aviso">
          <HugeiconsIcon icon={Alert02Icon} size={18} strokeWidth={1.8} aria-hidden="true" />
          <span>{mensagem}</span>
        </p>
      )}

      {situacao !== 'carregando' && (
        <p className="agora__fonte">
          <HugeiconsIcon icon={GpsSignal01Icon} size={15} strokeWidth={1.8} aria-hidden="true" />
          <span>
            {estado.dado_mais_recente
              ? `Dado mais recente às ${horaRio(estado.dado_mais_recente)} (horário do Rio)`
              : estado.consultado_em
                ? `Consulta às ${horaRio(estado.consultado_em)} (horário do Rio)`
                : 'Sem horário de dado'}
            {' · '}GPS da Prefeitura do Rio
          </span>
        </p>
      )}

      <Programado planejado={planejado} />

      <div className="agora__acoes">
        <button type="button" className="dados__botao" onClick={consultar} disabled={carregando || !liberado}>
          <HugeiconsIcon icon={RefreshIcon} size={15} strokeWidth={1.8} aria-hidden="true" />
          {carregando ? 'Consultando…' : liberado ? 'Atualizar' : 'Atualizar (em 30 s)'}
        </button>
        <span className="agora__nota">GPS ligado não quer dizer que o ônibus está levando passageiros.</span>
      </div>
    </div>
  );
}
