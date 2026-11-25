// Lista suspensa para usar dentro de ilhas React (mesmo Select do Animate UI dos filtros das páginas).
import { Select } from '@animate-ui/react/primitives/base-ui/select';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon, Tick02Icon } from '@hugeicons/core-free-icons';

const VAZIO = '__todos__';

export default function SeletorLista({ rotulo, opcoes, valor, aoMudar, largura }) {
  const itens = opcoes.map(o => ({ value: o.valor === '' ? VAZIO : String(o.valor), label: o.rotulo }));
  return (
    <div className="seletor" style={largura ? { width: largura } : undefined}>
      {rotulo && <span className="seletor__rotulo">{rotulo}</span>}
      <Select.Root
        items={itens}
        value={valor === '' ? VAZIO : String(valor)}
        onValueChange={v => aoMudar(v === VAZIO ? '' : v)}
      >
        <Select.Trigger className="seletor__gatilho" aria-label={rotulo}>
          <Select.Value className="seletor__valor" />
          <Select.Icon className="seletor__seta">
            <HugeiconsIcon icon={ArrowDown01Icon} size={15} strokeWidth={2} />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner className="seletor__posicionador" sideOffset={8} alignItemWithTrigger={false}>
            <Select.Popup className="seletor__lista">
              {itens.map(o => (
                <Select.Item key={o.value} value={o.value} className="seletor__opcao">
                  <Select.ItemText>{o.label}</Select.ItemText>
                  <Select.ItemIndicator className="seletor__marca">
                    <HugeiconsIcon icon={Tick02Icon} size={15} strokeWidth={2.2} />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}
