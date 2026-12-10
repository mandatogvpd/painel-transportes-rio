// Menu rápido do painel flutuante. No topo, os três pilares do site (Mapa ao vivo, Painel de dados e Nosso Projeto); depois
// o destaque "Meus gastos" (100% no aparelho), os atalhos do mapa (linhas, rankings, bairros, BRT) e, separado no rodapé,
// o bloco institucional (apresentação, sobre os dados, privacidade e termos). Tudo abre DENTRO da janela do mapa, com
// "← Voltar" para o Menu; só "Painel de dados" e "Nosso Projeto" levam a outra página. Abre só quando a pessoa toca em "Menu".
import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Analytics01Icon, ArrowLeft01Icon, ArrowRight01Icon, Bus01Icon, Calculator01Icon, Home01Icon, InformationCircleIcon, Navigation03Icon, Location01Icon, MapsIcon, PlayCircleIcon, ShieldKeyIcon, Sorting05Icon, Train01Icon, File01Icon } from '@hugeicons/core-free-icons';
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

const PAGINAS = {
  sobre: { caminho: '/sobre-os-dados/', titulo: 'Sobre os dados' },
  privacidade: { caminho: '/privacidade/', titulo: 'Privacidade e permissões' },
  termos: { caminho: '/termos/', titulo: 'Termos de Uso' },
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
        <Atalho icone={Home01Icon} titulo="Nosso Projeto" nota="Como está a sua linha? e sobre o projeto" href="/inicio/" />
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
        <Atalho icone={PlayCircleIcon} titulo="Ver apresentação" nota="O passo a passo de boas-vindas" onClick={onApresentacao} />
        <Atalho icone={InformationCircleIcon} titulo="Sobre os dados" nota="De onde vem cada número" onClick={() => setTela('sobre')} />
        <Atalho icone={ShieldKeyIcon} titulo="Privacidade e permissões" nota="Sua localização fica no aparelho" onClick={() => setTela('privacidade')} />
        <Atalho icone={File01Icon} titulo="Termos de Uso" nota="Regras e limites das informações" onClick={() => setTela('termos')} />
      </div>
    </nav>
  );
}
