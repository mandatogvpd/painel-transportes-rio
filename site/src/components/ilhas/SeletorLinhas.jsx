// Escolha de uma ou mais linhas: campo de busca que abre a lista (opções entram em cascata, o fundo
// desliza até a opção sob o cursor) e as escolhidas viram pílulas removíveis. Vazio = todas.
// A busca põe primeiro o código exato, depois os códigos que começam com o texto e então o resto.
// `vazio` (opcional) troca a frase da lista sem resultado (ex.: enquanto a lista carrega).
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Cancel01Icon, Search01Icon, Tick02Icon } from '@hugeicons/core-free-icons';

const semAcento = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function relevancia(o, q) {
  const codigo = semAcento(o.rotulo);
  if (codigo === q) return 0;
  if (codigo.startsWith(q)) return 1;
  return 2;
}

export default function SeletorLinhas({
  opcoes,
  escolhidas,
  aoMudar,
  rotulo = 'Linhas',
  maximo = 8,
  exemplo = 'Buscar linha (ex.: 371, Madureira)',
  vazio = 'Nenhuma linha com esse nome.',
  aoDigitar
}) {
  const [texto, setTexto] = useState('');
  const [aberto, setAberto] = useState(false);
  const [destaque, setDestaque] = useState(0);
  const caixa = useRef(null);
  const id = useId();
  const filtradas = useMemo(() => {
    const q = semAcento(texto.trim());
    if (!q) return opcoes.slice(0, 40);
    const achadas = opcoes.filter(o => semAcento(`${o.rotulo} ${o.detalhe ?? ''}`).includes(q));
    // Ordenação estável: a ordem original vale dentro de cada grupo.
    return achadas
      .map((o, i) => [relevancia(o, q), i, o])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])
      .slice(0, 40)
      .map(([, , o]) => o);
  }, [texto, opcoes]);
  const idOpcao = i => `${id}-opcao-${i}`;
  useEffect(() => {
    const fora = e => {
      if (!caixa.current?.contains(e.target)) setAberto(false);
    };
    document.addEventListener('pointerdown', fora);
    return () => document.removeEventListener('pointerdown', fora);
  }, []);
  const alternar = valor => {
    if (escolhidas.includes(valor)) aoMudar(escolhidas.filter(v => v !== valor));
    else if (escolhidas.length < maximo) aoMudar([...escolhidas, valor]);
  };
  const porValor = useMemo(() => new Map(opcoes.map(o => [o.valor, o])), [opcoes]);

  return (
    <div className="seletor-linhas" ref={caixa}>
      <span className="seletor__rotulo">{rotulo}</span>
      <div className="seletor-linhas__campo" data-aberto={aberto ? '' : undefined}>
        <HugeiconsIcon icon={Search01Icon} size={15} strokeWidth={2} />
        <AnimatePresence initial={false}>
          {escolhidas.map(v => (
            <motion.button
              key={v}
              type="button"
              className="pilula-escolha"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              onClick={() => alternar(v)}
              aria-label={`Tirar ${porValor.get(v)?.rotulo ?? v}`}
            >
              {porValor.get(v)?.rotulo ?? v}
              <HugeiconsIcon icon={Cancel01Icon} size={12} strokeWidth={2.4} />
            </motion.button>
          ))}
        </AnimatePresence>
        <input
          type="search"
          value={texto}
          placeholder={escolhidas.length ? 'Adicionar outra…' : exemplo}
          aria-label={rotulo}
          aria-expanded={aberto}
          aria-controls={`${id}-lista`}
          aria-activedescendant={aberto && filtradas[destaque] ? idOpcao(destaque) : undefined}
          role="combobox"
          aria-autocomplete="list"
          onFocus={() => setAberto(true)}
          onChange={e => {
            setTexto(e.target.value);
            aoDigitar?.(e.target.value);
            setAberto(true);
            setDestaque(0);
          }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') setDestaque(d => Math.min(d + 1, filtradas.length - 1));
            else if (e.key === 'ArrowUp') setDestaque(d => Math.max(d - 1, 0));
            else if (e.key === 'Enter' && filtradas[destaque]) {
              e.preventDefault();
              alternar(filtradas[destaque].valor);
              setTexto('');
              setAberto(false);
            } else if (e.key === 'Escape') setAberto(false);
            else if (e.key === 'Backspace' && !texto && escolhidas.length) aoMudar(escolhidas.slice(0, -1));
          }}
        />
        {escolhidas.length > 0 && (
          <button type="button" className="seletor-linhas__limpar" onClick={() => aoMudar([])}>
            Limpar
          </button>
        )}
      </div>
      <AnimatePresence>
        {aberto && (
          <motion.ul
            id={`${id}-lista`}
            className="seletor__lista seletor-linhas__lista"
            role="listbox"
            aria-label={rotulo}
            aria-multiselectable={maximo > 1 ? 'true' : undefined}
            initial={{ opacity: 0, scale: 0.97, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -4 }}
            transition={{ duration: 0.16 }}
          >
            {filtradas.length === 0 && <li className="seletor-linhas__vazio">{vazio}</li>}
            {filtradas.map((o, i) => {
              const marcada = escolhidas.includes(o.valor);
              return (
                <motion.li
                  key={o.valor}
                  id={idOpcao(i)}
                  role="option"
                  aria-selected={marcada}
                  className="seletor__opcao"
                  data-highlighted={i === destaque ? '' : undefined}
                  initial={{ opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(i * 0.012, 0.2) }}
                  onPointerEnter={() => setDestaque(i)}
                  onPointerDown={e => {
                    e.preventDefault();
                    alternar(o.valor);
                    setTexto('');
                    setAberto(false);
                  }}
                >
                  {i === destaque && <motion.span layoutId="seletor-linhas-fundo" className="seletor-linhas__fundo" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                  <span className="seletor-linhas__texto">
                    <strong>{o.rotulo}</strong>
                    {o.detalhe && <span>{o.detalhe}</span>}
                  </span>
                  {marcada && <HugeiconsIcon icon={Tick02Icon} size={15} strokeWidth={2.2} className="seletor__marca" />}
                </motion.li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
      {escolhidas.length >= maximo && <span className="nota-de-rodape">Até {maximo} linhas de cada vez.</span>}
    </div>
  );
}
