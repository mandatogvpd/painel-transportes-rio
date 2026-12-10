// Tela "Todas as linhas" do Menu: busca por número ou bairro, chips (Todas, Com mapa, Ônibus, BRT, Executivo, VLT), contador e lista de
// pílulas coloridas (cor oficial) com o nome do trajeto. Tocar numa linha abre o cartão dela e enquadra no mapa.
import { useEffect, useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon, Search01Icon } from '@hugeicons/core-free-icons';
import { carregarListaDeLinhas } from '../../lib/mapa-lista-dados.js';
import { FILTROS, filtrarLinhas, textoContagem } from '../../lib/mapa-lista-linhas.js';
import { trajetoComSeta } from '../../lib/mapa-menu-telas.js';
import { contarDaLinha } from '../../lib/mapa-vivo.js';
import PilulaLinha from './PilulaLinha.jsx';
import SeloAr from './SeloAr.jsx';
import '../../styles/mapa-rodada3.css';

export default function TelaTodasLinhas({ vivo, coresLinhas, bairros, aoAbrirBairros, onVoltar, onAbrirLinha }) {
  const [dados, setDados] = useState(null);
  const [filtro, setFiltro] = useState('todas');
  const [texto, setTexto] = useState('');
  useEffect(() => {
    let ativo = true;
    carregarListaDeLinhas().then((d) => ativo && setDados(d));
    aoAbrirBairros?.(); // os bairros entram na busca ("Número ou bairro")
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const vivas = useMemo(() => new Set(vivo?.linhas ?? []), [vivo]);
  // "Bairro": acha o bairro pelo nome e traz as linhas que passam nele (índice do build).
  const [porBairro, setPorBairro] = useState(null);
  useEffect(() => {
    if (!texto.trim() || porBairro) return;
    fetch('/dados/mapa/bairros-linhas.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setPorBairro(d.bairros ?? {}))
      .catch(() => {});
  }, [texto, porBairro]);
  const visiveis = useMemo(() => {
    if (!dados) return [];
    const base = filtrarLinhas(dados.lista, { filtro, texto, vivas });
    const t = texto.trim();
    if (!t || !porBairro || !bairros?.length) return base;
    const sem = (x) => String(x).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const achados = bairros.filter((b) => sem(b.nome).includes(sem(t)));
    const codigos = new Set(achados.flatMap((b) => porBairro[b.id]?.l ?? []));
    if (!codigos.size) return base;
    const extras = filtrarLinhas(dados.lista, { filtro, texto: '', vivas }).filter((l) => codigos.has(l[0]) && !base.includes(l));
    return [...base, ...extras].sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'pt-BR', { numeric: true }));
  }, [dados, filtro, texto, vivas, porBairro, bairros]);

  return (
    <section className="mv-menu mv-tela" aria-label="Todas as linhas">
      <div className="mv-menu__topo">
        <button type="button" className="mv-voltar" onClick={onVoltar} aria-label="Voltar ao Menu">
          <HugeiconsIcon icon={ArrowLeft01Icon} size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <h2 className="mv-menu__titulo">Todas as linhas</h2>
      </div>
      <label className="mv-tela__filtro">
        <HugeiconsIcon icon={Search01Icon} size={18} strokeWidth={1.8} aria-hidden="true" />
        <span className="visualmente-oculto">Buscar por número ou bairro</span>
        <input type="search" value={texto} placeholder="Número ou bairro" autoComplete="off" onChange={(e) => setTexto(e.target.value)} />
      </label>
      <div className="mvl-chips" role="group" aria-label="Filtrar por tipo de linha">
        {FILTROS.map((f) => (
          <button key={f.id} type="button" className="mvl-chip" aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>
            {f.rotulo}
          </button>
        ))}
      </div>
      {!dados && <p className="mv-nota">Carregando as linhas…</p>}
      {dados && dados.lista.length === 0 && <p className="mv-aviso"><span>Não deu para carregar a lista de linhas agora. Tente de novo daqui a pouco.</span></p>}
      {dados && dados.lista.length > 0 && (
        <>
          <p className="mvl-contagem" role="status">{textoContagem(visiveis.length)}</p>
          {visiveis.length === 0 ? (
            <p className="mv-nota">Nenhuma linha encontrada{filtro === 'mapa' ? ' com sinal agora' : ''}.</p>
          ) : (
            <ul className="mvl-lista">
              {visiveis.map(([codigo, nome, tipo, ar]) => (
                <li key={codigo}>
                  <button type="button" className="mvl-lista__item" onClick={() => onAbrirLinha(codigo)} aria-label={`Linha ${codigo}: ${nome}`}>
                    <PilulaLinha codigo={codigo} modo={tipo === 'brt' ? 'brt' : tipo === 'vlt' ? 'vlt' : 'onibus'} cores={coresLinhas} />
                    <span className="mvl-lista__nome">{trajetoComSeta(nome).replace(' ↔ ', ' - ')}</span>
                    <SeloAr ar={ar} />
                    {filtro === 'mapa' && vivo && <small className="mvl-lista__vivo">{contarDaLinha(vivo, codigo).total}</small>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
