// Grão e linhas finas por cima do mapa do topo da landing (Noise do React Bits, rb/Noise.jsx).
// Fica DENTRO de .hm__cena, depois do canvas: acima do mapa e abaixo do véu (.hm__veu, z 10) e do
// texto (.hm__conteudo, z 20), então o texto nunca leva grão. Não recebe clique (pointer-events: none
// no próprio componente) e, com "reduzir movimento", o grão fica parado (o Noise cuida disso).
// Os valores vêm de HERO_MAPA.acabamento (src/lib/hero-mapa.js); o resto é fixo: mistura "overlay",
// sem cor, sem poeira, riscos nem cintilação, 24 quadros por segundo.
// Atenção ao copiar exemplos da página do React Bits: no JSX, número e booleano vão entre chaves
// (colored={false}, contrast={0.6}); entre aspas viram texto, e texto conta como verdadeiro.
import Noise from '../rb/Noise';

export default function HeroRuido({ opacidade, linhas }) {
  return (
    <Noise
      blendMode="overlay"
      colored={false}
      contrast={0.6}
      dust={0}
      flicker={0}
      fps={24}
      opacity={opacidade}
      scanlines={linhas}
      scratches={0}
      size={1}
    />
  );
}
