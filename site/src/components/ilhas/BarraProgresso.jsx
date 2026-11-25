// Barra fina no topo que acompanha a rolagem da página (Animate UI Scroll Progress).
import { ScrollProgress, ScrollProgressProvider } from '@animate-ui/react/primitives/scroll-progress';

export default function BarraProgresso() {
  return (
    <ScrollProgressProvider global>
      <ScrollProgress className="barra-progresso" aria-hidden="true" />
    </ScrollProgressProvider>
  );
}
