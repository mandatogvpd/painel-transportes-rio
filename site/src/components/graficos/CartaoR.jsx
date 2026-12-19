// Cartão de gráfico para dentro das ilhas (mesmo visual do CartaoGrafico.astro): Spotlight Card,
// título, frase de leitura, o gráfico e o rodapé "Ver dados / Baixar CSV".
import SpotlightCard from '../rb/SpotlightCard';
import PainelDados from './PainelDados';
import Universo from './Universo';

export default function CartaoR({ titulo, descricao, tabela, universo, children, className = '' }) {
  return (
    <SpotlightCard
      theme="light"
      spotlightColor="rgba(0, 188, 232, 0.5)"
      intensity={0.12}
      spotlightSize={320}
      borderGlow={0.7}
      proximity={60}
      flare={false}
      className={`cartao-luz ${className}`}
    >
      <figure className="grafico">
        <figcaption>{titulo}</figcaption>
        {descricao && <p className="grafico__descricao">{descricao}</p>}
        {universo && <Universo universo={universo} />}
        {children}
        {tabela && <PainelDados titulo={titulo} colunas={tabela.colunas} linhas={tabela.linhas} alinhar={tabela.alinhar} />}
      </figure>
    </SpotlightCard>
  );
}
