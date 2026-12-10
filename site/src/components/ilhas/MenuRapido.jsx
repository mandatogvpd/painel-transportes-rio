// Menu rápido do painel flutuante: os três pilares do site (Mapa ao vivo, Painel de dados e Início / O projeto), "Meus gastos"
// (lançamentos e rotina de passagem, 100% no aparelho, sem servidor), a apresentação de boas-vindas e atalhos úteis. Abre dentro do painel só quando a pessoa toca em "Menu"; o estado inicial do mapa não muda.
import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Analytics01Icon, ArrowLeft01Icon, ArrowRight01Icon, Bus01Icon, Calculator01Icon, Home01Icon, InformationCircleIcon, Location01Icon, MapsIcon, PlayCircleIcon, ShieldKeyIcon, Sorting05Icon, Train01Icon } from '@hugeicons/core-free-icons';
import MeusGastos from './MeusGastos.jsx';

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

export default function MenuRapido({ onFechar, onBairros, onApresentacao, onRankings }) {
  const [tela, setTela] = useState('lista');
  if (tela === 'gastos') return <MeusGastos onVoltar={() => setTela('lista')} />;
  return (
    <nav className="mv-menu" aria-label="Menu rápido">
      <div className="mv-menu__topo">
        <button type="button" className="mv-voltar" onClick={onFechar} aria-label="Fechar o menu"><Icone icone={ArrowLeft01Icon} /></button>
        <h2 className="mv-menu__titulo">Menu</h2>
      </div>
      <div className="mv-menu__grupo" role="group" aria-label="Seções do site">
        <Atalho icone={Location01Icon} titulo="Mapa ao vivo" nota="Você está aqui" onClick={onFechar} />
        <Atalho icone={Analytics01Icon} titulo="Painel de dados" nota="Números, rankings e notas oficiais" href="/painel/" />
        <Atalho icone={Home01Icon} titulo="Início / O projeto" nota="Como está a sua linha? e sobre o projeto" href="/inicio/" />
      </div>
      <div className="mv-menu__grupo">
        <Atalho icone={Calculator01Icon} titulo="Meus gastos" nota="Lance o que pagou e veja quanto gasta por mês" onClick={() => setTela('gastos')} />
      </div>
      <div className="mv-menu__grupo">
        <Atalho icone={Bus01Icon} titulo="Todas as linhas" nota="Busque qualquer linha" href="/linhas/" />
        <Atalho icone={Sorting05Icon} titulo="Rankings" nota="Qualidade (IQT) e espera, aqui no mapa" onClick={onRankings} />
        <Atalho icone={MapsIcon} titulo="Bairros" nota="Veja os ônibus de um bairro" onClick={onBairros} />
        <Atalho icone={Train01Icon} titulo="BRT" nota="Estações e linhas" href="/brt/" />
        <Atalho icone={PlayCircleIcon} titulo="Ver apresentação" nota="O passo a passo de boas-vindas" onClick={onApresentacao} />
        <Atalho icone={InformationCircleIcon} titulo="Sobre os dados" nota="De onde vem cada número" href="/sobre-os-dados/" />
        <Atalho icone={ShieldKeyIcon} titulo="Privacidade e permissões" nota="Sua localização fica no aparelho" href="/privacidade/" />
        <Atalho icone={InformationCircleIcon} titulo="Termos de Uso" nota="Regras e limites das informações" href="/termos/" />
      </div>
    </nav>
  );
}
