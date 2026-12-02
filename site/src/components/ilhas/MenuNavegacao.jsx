// Menu principal: um botão por grupo; cada um abre um painel com as abas, ícone e resumo.
// Animate UI (Base UI Navigation Menu): o painel desliza entre os grupos e as abas entram em cascata.
import { NavigationMenu } from '@animate-ui/react/primitives/base-ui/navigation-menu';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { ICONE_ABA, ICONE_GRUPO } from '../../lib/icones';

// Nomes curtos nos botões (cabem no celular); o nome completo fica no painel.
const CURTO = { 'Dinheiro e fiscalização': 'Dinheiro', 'Entenda os dados': 'Sobre' };

export default function MenuNavegacao({ grupos, atual }) {
  const inicio = grupos.find(g => g.titulo === 'Início');
  const demais = grupos.filter(g => g.titulo !== 'Início');
  return (
    <NavigationMenu.Root className="nav">
      <NavigationMenu.List className="nav__lista">
        {inicio && (
          <NavigationMenu.Item>
            <NavigationMenu.Link className="nav__gatilho" href={inicio.abas[0].href} active={atual === inicio.abas[0].href}>
              Início
            </NavigationMenu.Link>
          </NavigationMenu.Item>
        )}
        {demais.map(grupo => {
          const ativo = grupo.abas.some(a => a.href === atual);
          return (
            <NavigationMenu.Item key={grupo.titulo}>
              <NavigationMenu.Trigger className="nav__gatilho" data-ativo={ativo ? '' : undefined}>
                {CURTO[grupo.titulo] ?? grupo.titulo}
                <NavigationMenu.Icon className="nav__seta">
                  <HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={2} />
                </NavigationMenu.Icon>
              </NavigationMenu.Trigger>
              <NavigationMenu.Content className="nav__conteudo">
                <p className="nav__titulo-grupo">
                  <HugeiconsIcon icon={ICONE_GRUPO[grupo.titulo]} size={16} strokeWidth={1.8} />
                  {grupo.titulo}
                </p>
                <ul className="nav__abas">
                  {grupo.abas.map(aba => (
                    <li key={aba.href}>
                      <NavigationMenu.Link className="nav__aba" href={aba.href} active={aba.href === atual}>
                        <span className="nav__icone" aria-hidden="true">
                          <HugeiconsIcon icon={ICONE_ABA[aba.href]} size={20} strokeWidth={1.6} />
                        </span>
                        <span>
                          <span className="nav__rotulo">{aba.rotulo}</span>
                          <span className="nav__resumo">{aba.resumo}</span>
                        </span>
                      </NavigationMenu.Link>
                    </li>
                  ))}
                </ul>
              </NavigationMenu.Content>
            </NavigationMenu.Item>
          );
        })}
      </NavigationMenu.List>
      <NavigationMenu.Portal>
        <NavigationMenu.Positioner className="nav__posicionador" sideOffset={10} align="start" collisionPadding={12}>
          <NavigationMenu.Popup className="nav__popup">
            <NavigationMenu.Viewport className="nav__viewport" />
          </NavigationMenu.Popup>
        </NavigationMenu.Positioner>
      </NavigationMenu.Portal>
    </NavigationMenu.Root>
  );
}
