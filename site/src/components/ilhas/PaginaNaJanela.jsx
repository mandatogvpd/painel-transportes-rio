// Mostra dentro da janela do mapa o texto de uma página do site (Sobre os dados, Privacidade e Termos de Uso)
// sem sair do mapa. O texto continua morando só nas páginas /sobre-os-dados/ e /privacidade/ (que seguem
// existindo para busca e para o rodapé das outras páginas): aqui a página é baixada, o miolo é extraído (sem cabeçalho,
// rodapé e scripts) e exibido com o estilo do mapa. Se o download falhar, aparece um link para a página inteira.
import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';

const memoria = new Map();
const INTERNAS = { '/sobre-os-dados/': 'sobre', '/privacidade/': 'privacidade' };

/** Miolo da página em HTML: só o texto do conteúdo (a página é do próprio site, então o HTML é de confiança). */
export function extrairMiolo(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const principal = doc.querySelector('main#conteudo, main.conteudo, main');
  if (!principal) return null;
  principal.querySelectorAll('.cabecalho-pagina, footer, script, style, astro-island, [data-nao-janela]').forEach((n) => n.remove());
  // Os ids saem para não repetir os do mapa; a âncora fica em data-ancora, para o índice da página funcionar aqui dentro.
  principal.querySelectorAll('[id]').forEach((n) => {
    n.dataset.ancora = n.id;
    n.removeAttribute('id');
  });
  const miolo = principal.innerHTML.trim();
  return miolo || null;
}

export default function PaginaNaJanela({ caminho, titulo, onVoltar, onIrPara }) {
  const [miolo, setMiolo] = useState(memoria.get(caminho) ?? null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    if (memoria.has(caminho)) {
      setMiolo(memoria.get(caminho));
      return undefined;
    }
    let vivo = true;
    setMiolo(null);
    setErro(false);
    fetch(caminho)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((html) => {
        const m = extrairMiolo(html);
        if (!m) throw new Error('sem conteúdo');
        memoria.set(caminho, m);
        if (vivo) setMiolo(m);
      })
      .catch(() => vivo && setErro(true));
    return () => {
      vivo = false;
    };
  }, [caminho]);

  // Links para as outras páginas desta família abrem na própria janela; os demais seguem normalmente.
  const aoClicar = (ev) => {
    const a = ev.target.closest?.('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (href.startsWith('#')) {
      ev.preventDefault();
      ev.currentTarget.querySelector(`[data-ancora="${CSS.escape(href.slice(1))}"]`)?.scrollIntoView({ block: 'start' });
      return;
    }
    const alvo = INTERNAS[new URL(href, location.origin).pathname];
    if (alvo && onIrPara) {
      ev.preventDefault();
      onIrPara(alvo);
    }
  };
  return (
    <section className="mv-menu mv-pagina" aria-label={titulo}>
      <div className="mv-menu__topo">
        <button type="button" className="mv-voltar" onClick={onVoltar} aria-label="Voltar ao Menu">
          <HugeiconsIcon icon={ArrowLeft01Icon} size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <h2 className="mv-menu__titulo">{titulo}</h2>
      </div>
      {miolo && <div className="mv-pagina__texto" onClick={aoClicar} dangerouslySetInnerHTML={{ __html: miolo }} />}
      {!miolo && !erro && <p className="mv-nota">Carregando…</p>}
      {erro && (
        <p className="mv-aviso">
          <span>Não deu para carregar aqui. <a href={caminho}>Abrir a página inteira</a>.</span>
        </p>
      )}
    </section>
  );
}
