// Rodapé de cada gráfico: "Ver dados" abre a tabela com os mesmos números (Collapsible do Animate
// UI, que anima a altura) e "Baixar CSV" exporta para o Excel. Os números chegam já formatados.
import { Collapsible } from '@animate-ui/react/primitives/base-ui/collapsible';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon, Download04Icon, Table01Icon } from '@hugeicons/core-free-icons';
import { baixarCsv, nomeDeArquivo } from './csv';

// `alinhar` (opcional): um item por coluna, 'esq' ou 'dir'. Sem ele, a 1ª coluna é o título da linha
// e as demais ficam à direita (números). Colunas de texto longo (descrições) usam 'esq'.
export default function PainelDados({ titulo, colunas, linhas, alinhar }) {
  if (!linhas?.length) return null;
  const classe = i => (i === 0 ? undefined : alinhar?.[i] === 'esq' ? 'esq' : 'num');
  return (
    <Collapsible.Root className="dados">
      <div className="dados__barra">
        <Collapsible.Trigger className="dados__botao">
          <HugeiconsIcon icon={Table01Icon} size={15} strokeWidth={1.8} />
          <span className="dados__abrir">Ver dados</span>
          <span className="dados__fechar">Esconder dados</span>
          <span className="dados__contagem">{linhas.length}</span>
          <HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={2} className="dados__seta" />
        </Collapsible.Trigger>
        <button
          type="button"
          className="dados__botao dados__botao--csv"
          onClick={() => baixarCsv(nomeDeArquivo(titulo), colunas, linhas)}
        >
          <HugeiconsIcon icon={Download04Icon} size={15} strokeWidth={1.8} />
          Baixar CSV
        </button>
      </div>
      <Collapsible.Panel className="dados__painel">
        <div className="dados__tabela">
          <table className="tabela-dados">
            <caption className="visualmente-oculto">{titulo}</caption>
            <thead>
              <tr>
                {colunas.map((c, i) => (
                  <th key={c} scope="col" className={classe(i)}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, k) => (
                <tr key={k}>
                  {l.map((v, i) =>
                    i === 0 ? (
                      <th key={i} scope="row">
                        {v}
                      </th>
                    ) : (
                      <td key={i} className={classe(i)}>
                        {v}
                      </td>
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
