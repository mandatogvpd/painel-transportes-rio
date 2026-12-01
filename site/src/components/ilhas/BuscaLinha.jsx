// Busca da landing ("Como está a sua linha?"): a mesma busca de linhas do painel (SeletorLinhas),
// que, ao escolher uma linha, abre a página dela (/linha/<código>/). A lista (código, nome e
// consórcio) vem de /dados/landing/indice.json, baixada quando o navegador está livre ou quando a
// pessoa chega no campo (o arquivo fica guardado pelo navegador entre as páginas).
import { useEffect, useRef, useState } from 'react';
import SeletorLinhas from './SeletorLinhas';

let promessa = null;

function carregarIndice() {
  promessa ??= fetch('/dados/landing/indice.json')
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(d =>
      d.linhas
        .map(([codigo, nome, consorcio]) => ({
          valor: codigo,
          rotulo: codigo,
          detalhe: [nome, consorcio].filter(Boolean).join(' · ')
        }))
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR', { numeric: true }))
    )
    .catch(erro => {
      promessa = null; // permite tentar de novo
      throw erro;
    });
  return promessa;
}

const FRASES = {
  esperando: 'Carregando a lista de linhas…',
  carregando: 'Carregando a lista de linhas…',
  pronta: 'Nenhuma linha com esse número ou nome. Confira o número no letreiro do ônibus.',
  erro: 'Não deu para carregar a lista de linhas. Confira a internet e tente de novo.'
};

export default function BuscaLinha({ rotulo = 'Número ou nome da linha', exemplo = 'Digite o número ou o nome da linha' }) {
  const [opcoes, setOpcoes] = useState([]);
  const [situacao, setSituacao] = useState('esperando');
  const situacaoAtual = useRef('esperando');

  const carregar = () => {
    if (situacaoAtual.current === 'carregando' || situacaoAtual.current === 'pronta') return;
    situacaoAtual.current = 'carregando';
    setSituacao('carregando');
    carregarIndice()
      .then(lista => {
        situacaoAtual.current = 'pronta';
        setOpcoes(lista);
        setSituacao('pronta');
      })
      .catch(() => {
        situacaoAtual.current = 'erro';
        setSituacao('erro');
      });
  };

  useEffect(() => {
    // Adianta o download quando o navegador estiver livre (a pessoa costuma ir direto ao campo).
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(carregar, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(carregar, 1200);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="busca-linha" onFocusCapture={carregar} onPointerEnter={carregar}>
      <SeletorLinhas
        opcoes={opcoes}
        escolhidas={[]}
        maximo={1}
        rotulo={rotulo}
        exemplo={exemplo}
        vazio={FRASES[situacao]}
        aoMudar={valores => {
          if (valores[0]) window.location.assign(`/linha/${encodeURIComponent(valores[0])}/`);
        }}
      />
    </div>
  );
}
