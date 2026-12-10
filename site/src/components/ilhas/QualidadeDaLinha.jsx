import { useEffect, useState } from 'react';
import { nivelDoIqt } from '../../lib/mapa-iqt.js';
import { TIPOS_DIA, minutosRio, numero, partidasPlanejadasAgora, pct, tipoDeDiaRio, trimestreBR } from '../../lib/landing-comum.js';

// Dados de qualidade do cartão da linha: baixados só depois que a pessoa escolhe uma linha.
export default function QualidadeDaLinha({ cartao, periodos }) {
  const [agora, setAgora] = useState(null);
  useEffect(() => {
    const ms = Date.now(); // só no navegador: o build não sabe que horas a pessoa abre a página
    const tipo = tipoDeDiaRio(ms);
    setAgora({ tipo, faixas: partidasPlanejadasAgora(cartao?.planejado, tipo, minutosRio(ms)) });
  }, [cartao]);
  if (!cartao) {
    return <p className="mv-nota">Sem dados de qualidade desta linha no painel.</p>;
  }
  const rotuloDia = agora && TIPOS_DIA.find((t) => t.chave === agora.tipo)?.rotulo.toLowerCase();
  const temDetalhe = (cartao.intervalo && (cartao.intervalo.ida || cartao.intervalo.volta)) || agora?.faixas;
  return (
    <div className="mv-qualidade">
      {(cartao.nota || cartao.ar) && (
        <dl className="mv-qualidade__blocos">
          {cartao.nota && (
            <div>
              <dt>Nota (IQT)</dt>
              <dd>
                <strong className="mv-iqt" data-nivel={nivelDoIqt(cartao.nota.nota)?.nivel}>{numero(cartao.nota.nota, 2)}</strong>
                <span>{nivelDoIqt(cartao.nota.nota)?.texto ?? ''} · de 0 a 1</span>
              </dd>
            </div>
          )}
          {cartao.ar && (
            <div>
              <dt>Ar-condicionado</dt>
              <dd>
                <strong>{pct(cartao.ar.pct_com_ar)}</strong>
                <span>das viagens</span>
              </dd>
            </div>
          )}
        </dl>
      )}
      {temDetalhe && (
        <details className="mv-mais">
          <summary>Detalhes da qualidade</summary>
          <dl className="mv-qualidade__detalhes">
            {cartao.nota && (
              <div>
                <dt>Nota da Prefeitura (IQT)</dt>
                <dd>{trimestreBR(cartao.nota.trimestre)}</dd>
              </div>
            )}
            {cartao.ar && periodos?.ar && (
              <div>
                <dt>Viagens com ar-condicionado</dt>
                <dd>{periodos.ar.inicio.slice(8)}/{periodos.ar.inicio.slice(5, 7)} a {periodos.ar.fim.slice(8)}/{periodos.ar.fim.slice(5, 7)}</dd>
              </div>
            )}
            {cartao.intervalo && (cartao.intervalo.ida || cartao.intervalo.volta) && (
              <div>
                <dt>Tempo entre ônibus (manhã)</dt>
                <dd>
                  {['ida', 'volta']
                    .filter((s) => cartao.intervalo[s])
                    .map((s) => (
                      <span key={s} className="mv-par">
                        {s === 'ida' ? 'Ida' : 'Volta'}: passa a cada <strong>~{numero(cartao.intervalo[s].registrado_min, 0)} min</strong> (previsto: {numero(cartao.intervalo[s].planejado_min, 0)} min)
                      </span>
                    ))}
                </dd>
              </div>
            )}
            {agora?.faixas && (
              <div>
                <dt>Saídas previstas agora ({rotuloDia})</dt>
                <dd>
                  {Object.entries(agora.faixas).map(([sentido, f]) => (
                    <span key={sentido} className="mv-par">
                      {sentido === 'ida' ? 'Ida' : sentido === 'volta' ? 'Volta' : 'Circular'}: <strong>{numero(f.partidas)}</strong> ({f.inicio} às {f.fim})
                    </span>
                  ))}
                </dd>
              </div>
            )}
          </dl>
        </details>
      )}
    </div>
  );
}
