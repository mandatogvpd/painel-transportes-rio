// Lista suspensa dos filtros, com o Select do Animate UI (Base UI): a lista abre com escala e as
// opções entram em cascata, o fundo desliza até a opção sob o cursor e o "✓" anima na escolhida.
//
// O <select> nativo da página continua sendo a fonte da verdade: esta ilha lê as opções dele
// (inclusive quando o script da página as troca), mostra a lista animada no lugar e, ao escolher,
// grava o valor no nativo e dispara "input" e "change". Assim o script de filtro não muda, e sem
// JavaScript (ou se a ilha falhar) o <select> nativo continua lá.
import { useEffect, useRef, useState } from 'react';
import { Select } from '@animate-ui/react/primitives/base-ui/select';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon, Tick02Icon } from '@hugeicons/core-free-icons';

// O Base UI reserva o valor vazio para "nada escolhido"; "Todos" (valor "") ganha um apelido.
const VAZIO = '__todos__';
const paraLista = v => (v === '' ? VAZIO : v);
const paraNativo = v => (v === VAZIO ? '' : v);

function lerNativo(sel) {
  return {
    opcoes: [...sel.options].map(o => ({ value: paraLista(o.value), label: o.textContent ?? '' })),
    valor: paraLista(sel.value),
    desligado: sel.disabled,
    dica: sel.title
  };
}

export default function SeletorFiltro({ alvo }) {
  const [estado, setEstado] = useState(null);
  const nativoRef = useRef(null);

  useEffect(() => {
    const sel = document.getElementById(alvo);
    if (!sel) return undefined;
    nativoRef.current = sel;
    const ler = () => setEstado(lerNativo(sel));
    ler();
    sel.dataset.substituido = '';
    // O script da página troca as opções (consórcios de cada trimestre) e o valor: acompanha.
    const obs = new MutationObserver(ler);
    obs.observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'title'] });
    sel.addEventListener('change', ler);
    sel.addEventListener('input', ler);
    return () => {
      obs.disconnect();
      sel.removeEventListener('change', ler);
      sel.removeEventListener('input', ler);
      delete sel.dataset.substituido;
    };
  }, [alvo]);

  if (!estado) return null;

  const escolher = valor => {
    const sel = nativoRef.current;
    if (!sel || valor == null) return;
    sel.value = paraNativo(valor);
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const rotulo = document.querySelector(`label[for="${alvo}"]`);

  return (
    <Select.Root items={estado.opcoes} value={estado.valor} onValueChange={escolher} disabled={estado.desligado}>
      <Select.Trigger
        className="seletor__gatilho"
        aria-label={rotulo?.textContent ?? undefined}
        title={estado.dica || undefined}
      >
        <Select.Value className="seletor__valor" />
        <Select.Icon className="seletor__seta">
          <HugeiconsIcon icon={ArrowDown01Icon} size={15} strokeWidth={2} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="seletor__posicionador" sideOffset={8} alignItemWithTrigger={false}>
          <Select.Popup className="seletor__lista">
            {estado.opcoes.map(o => (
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
  );
}
