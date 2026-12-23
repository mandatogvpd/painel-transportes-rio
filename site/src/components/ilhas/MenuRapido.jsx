// Menu rápido do painel flutuante. No topo, os caminhos do site (Mapa ao vivo, Painel de dados, página inicial e Nossa Missão); depois
// o destaque "Meus gastos" (100% no aparelho), os atalhos do mapa (linhas, rankings, bairros, BRT) e, separado no rodapé,
// o bloco institucional (apresentação, sobre os dados, privacidade e termos). Tudo abre DENTRO da janela do mapa, com
// "← Voltar" para o Menu; só "Painel de dados" e a página inicial levam a outra página. Abre só quando a pessoa toca em "Menu".
import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Analytics01Icon, ArrowLeft01Icon, ArrowRight01Icon, Bus01Icon, Calculator01Icon, Flag01Icon, Home01Icon, InformationCircleIcon, Navigation03Icon, Location01Icon, MapsIcon, PlayCircleIcon, ShieldKeyIcon, Sorting05Icon, SmartPhone01Icon, Train01Icon } from '@hugeicons/core-free-icons';
import { PASSOS_IOS, estadoDoNavegador, modoDeInstalar } from '../../lib/instalar-app.js';
import { ASSINATURA, INSTAGRAM_PEDRO, NOME } from '../../lib/identidade.js';
import MeusGastos from './MeusGastos.jsx';
import PaginaNaJanela from './PaginaNaJanela.jsx';
import TelaBairros from './TelaBairros.jsx';
import TelaBrt from './TelaBrt.jsx';
import TelaComoChegar from './TelaComoChegar.jsx';
import TelaTodasLinhas from './TelaTodasLinhas.jsx';
import '../../styles/mapa-menu.css';

const Icone = ({ icone, tamanho = 20 }) => <HugeiconsIcon icon={icone} size={tamanho} strokeWidth={1.7} aria-hidden="true" />;

function Atalho({ icone, titulo, nota, href, onClick }) {
  const miolo = (
    <>
      <Icone icone={icone} />
      <span className="mv-menu__texto"><strong>{titulo}</strong>{nota && <small>{nota}</small>}</span>
      <Icone icone={ArrowRight01Icon} tamanho={16} />
    </>
  );
  return href ? <a className="mv-menu__item" href={href}>{miolo}</a> : <button type="button" className="mv-menu__item" onClick={onClick}>{miolo}</button>;
}

/**
 * "Instalar no celular" (PWA, Rodada B): discreto, no bloco institucional. No Android abre o pedido do navegador; no iPhone,
 * mostra o caminho do Safari. Já instalado, ou sem como instalar, não aparece.
 */
function InstalarApp() {
  const [modo, setModo] = useState(null);
  const [ajuda, setAjuda] = useState(false);
  useEffect(() => {
    const ver = () => setModo(modoDeInstalar(estadoDoNavegador()));
    ver();
    addEventListener('pedido-instalar', ver);
    return () => removeEventListener('pedido-instalar', ver);
  }, []);
  if (!modo) return null;
  const instalar = async () => {
    if (modo === 'ios') return setAjuda((a) => !a);
    const pedido = window.__pedidoInstalar;
    if (!pedido) return;
    pedido.prompt();
    await pedido.userChoice.catch(() => null);
    window.__pedidoInstalar = null;
    setModo(modoDeInstalar(estadoDoNavegador()));
  };
  return (
    <>
      <Atalho icone={SmartPhone01Icon} titulo="Instalar no celular" nota="Abre direto no mapa, como um app" onClick={instalar} />
      {ajuda && (
        <p className="mv-menu__ajuda" role="status">
          {PASSOS_IOS}
        </p>
      )}
    </>
  );
}

const PAGINAS = {
  sobre: { caminho: '/sobre-os-dados/', titulo: 'Sobre os dados' },
  privacidade: { caminho: '/privacidade/', titulo: 'Privacidade e Termos' },
};

export default function MenuRapido({
  onFechar,
  onBuscarLinha,
  onApresentacao,
  onRankings,
  // telas Bairros e BRT
  bairros,
  aoAbrirBairros,
  coresLinhas,
  modoDe,
  estacoes,
  vivo,
  onFocarBairro,
  onLimparBairro,
  onAbrirLinha,
  onVoarPara,
  onEstacao,
  onEscolherDestino,
  onTela,
}) {
  const [tela, setTelaBruta] = useState('lista');
  const setTela = (t) => {
    setTelaBruta(t);
    onTela?.();
  };
  const voltar = () => setTela('lista');
  if (tela === 'gastos') return <MeusGastos onVoltar={voltar} />;
  if (tela === 'bairros') {
    return (
      <TelaBairros
        bairros={bairros}
        aoAbrir={aoAbrirBairros}
        coresLinhas={coresLinhas}
        modoDe={modoDe}
        estacoes={estacoes}
        onVoltar={() => {
          onLimparBairro();
          voltar();
        }}
        onFocarBairro={onFocarBairro}
        onLimparBairro={onLimparBairro}
        onAbrirLinha={(c) => {
          onFechar();
          onAbrirLinha(c);
        }}
        onVoarPara={onVoarPara}
        onEstacao={(e) => {
          onFechar();
          onEstacao(e);
        }}
      />
    );
  }
  if (tela === 'linhas') {
    return (
      <TelaTodasLinhas
        vivo={vivo}
        coresLinhas={coresLinhas}
        bairros={bairros}
        aoAbrirBairros={aoAbrirBairros}
        onVoltar={voltar}
        onAbrirLinha={(c) => {
          onFechar();
          onAbrirLinha(c);
        }}
      />
    );
  }
  if (tela === 'chegar') {
    return (
      <TelaComoChegar
        onVoltar={voltar}
        onEscolher={(d) => {
          onFechar();
          onEscolherDestino(d);
        }}
      />
    );
  }
  if (tela === 'brt') {
    return (
      <TelaBrt
        vivo={vivo}
        coresLinhas={coresLinhas}
        onVoltar={voltar}
        onAbrirLinha={(c) => {
          onFechar();
          onAbrirLinha(c);
        }}
      />
    );
  }
  if (PAGINAS[tela]) return <PaginaNaJanela caminho={PAGINAS[tela].caminho} titulo={PAGINAS[tela].titulo} onVoltar={voltar} onIrPara={setTela} />;
  return (
    <nav className="mv-menu" aria-label="Menu rápido">
      <div className="mv-menu__topo">
        <button type="button" className="mv-voltar" onClick={onFechar} aria-label="Fechar o menu"><Icone icone={ArrowLeft01Icon} /></button>
        <h2 className="mv-menu__titulo">Menu</h2>
      </div>
      <div className="mv-menu__grupo" role="group" aria-label="Seções do site">
        <Atalho icone={Location01Icon} titulo="Mapa ao vivo" nota="Você está aqui" onClick={onFechar} />
        <Atalho icone={Analytics01Icon} titulo="Painel de dados" nota="Números, rankings e notas oficiais" href="/painel/" />
        <Atalho icone={Home01Icon} titulo="Página inicial" nota="Como está a sua linha?" href="/" />
        <Atalho icone={Flag01Icon} titulo="Nossa Missão" nota="Por que o site existe e para quem" href="/nossa-missao/" />
      </div>
      <button type="button" className="mv-menu__destaque" onClick={() => setTela('gastos')}>
        <span className="mv-menu__destaque-icone"><Icone icone={Calculator01Icon} tamanho={22} /></span>
        <span className="mv-menu__texto"><strong>Meus gastos</strong><small>Lance o que pagou e veja quanto gasta por mês</small></span>
        <Icone icone={ArrowRight01Icon} tamanho={18} />
      </button>
      <div className="mv-menu__grupo">
        <Atalho icone={Bus01Icon} titulo="Todas as linhas" nota="Busque pelo número ou pelo bairro" onClick={() => setTela('linhas')} />
        <Atalho icone={Navigation03Icon} titulo="Como chegar" nota="Maracanã, aeroportos, praias e outros destinos" onClick={() => setTela('chegar')} />
        <Atalho icone={Sorting05Icon} titulo="Rankings" nota="Quais linhas são melhores e piores" onClick={onRankings} />
        <Atalho icone={MapsIcon} titulo="Bairros" nota="As linhas que passam em cada bairro" onClick={() => setTela('bairros')} />
        <Atalho icone={Train01Icon} titulo="BRT" nota="Todas as linhas, horários e veículos ao vivo" onClick={() => setTela('brt')} />
      </div>
      <div className="mv-menu__grupo mv-menu__institucional" role="group" aria-label="Sobre o site">
        <InstalarApp />
        <Atalho icone={PlayCircleIcon} titulo="Ver apresentação" nota="O passo a passo de boas-vindas" onClick={onApresentacao} />
        <Atalho icone={InformationCircleIcon} titulo="Sobre os dados" nota="De onde vem cada número" onClick={() => setTela('sobre')} />
        <Atalho icone={ShieldKeyIcon} titulo="Privacidade e Termos" nota="Seus dados, regras e limites" onClick={() => setTela('privacidade')} />
      </div>
      {/* Assinatura (o mapa não tem rodapé e, no celular, nem barra com a marca): logo do No Ponto Rio, que volta ao início, e a do Pedro Duarte, que leva ao Instagram, em arquivo oficial gerado no build (/marca/). As duas versões vêm no HTML e o CSS mostra a do tema (mapa.css, .mv-menu__assinatura). */}
      <footer className="mv-menu__assinatura">
        <div className="mv-menu__marcas">
          <a className="mv-menu__logos" href="/">
            <img className="mv-menu__logo-npr mv-menu__logo--claro" src="/marca/no-ponto-rio-fundo-claro.svg" alt="" aria-hidden="true" width="456" height="387" />
            <img className="mv-menu__logo-npr mv-menu__logo--escuro" src="/marca/no-ponto-rio-fundo-escuro.svg" alt="" aria-hidden="true" width="456" height="387" />
            <span className="visualmente-oculto">{NOME}, página inicial</span>
          </a>
          <span className="mv-menu__fio" aria-hidden="true" />
          <a className="mv-menu__logos" href={INSTAGRAM_PEDRO} target="_blank" rel="noopener noreferrer">
            <img className="mv-menu__logo-pd mv-menu__logo--claro" src="/marca/pd2027-preta.svg" alt="" aria-hidden="true" width="1666" height="269" />
            <img className="mv-menu__logo-pd mv-menu__logo--escuro" src="/marca/pd2027-branca.svg" alt="" aria-hidden="true" width="1666" height="269" />
            <span className="visualmente-oculto">Pedro Duarte no Instagram (abre em outra aba)</span>
          </a>
        </div>
        <p>{ASSINATURA}.</p>
      </footer>
    </nav>
  );
}
