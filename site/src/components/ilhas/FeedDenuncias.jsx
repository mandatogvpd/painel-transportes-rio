// Feed de Denúncias (base pronta, DESLIGADA; polimento da Rodada C). Só é baixado com PUBLIC_EXIBIR_FEED_DENUNCIAS=1 no build e só
// mostra denúncias APROVADAS pela equipe, com o nome mascarado ("M* C*"). Sem a API ligada (404/503), não mostra nada.
// O formulário de envio com foto/vídeo entra junto com o bucket R2 (contrato em docs/OPERACAO.md, "Feed de Denúncias").
import { useEffect, useState } from 'react';

const dataHora = (ms) => new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export default function FeedDenuncias({ linha }) {
  const [lista, setLista] = useState(null);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/denuncias?linha=${encodeURIComponent(linha)}`, { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => vivo && setLista(d?.situacao === 'ok' ? d.denuncias : []))
      .catch(() => vivo && setLista([]));
    return () => {
      vivo = false;
    };
  }, [linha]);
  if (!lista?.length) return null;
  return (
    <section className="mvd-feed" aria-label={`Denúncias aprovadas da linha ${linha}`}>
      <h3>O que outras pessoas denunciaram</h3>
      <ul>
        {lista.map((d) => (
          <li key={d.id}>
            <p>{d.texto}</p>
            <small>{d.nome} · {dataHora(d.em)}{d.ponto ? ` · ${d.ponto}` : ''}</small>
          </li>
        ))}
      </ul>
      <small className="mvd-nota">Toda denúncia passa pela revisão da equipe antes de aparecer. Nomes aparecem só com as iniciais.</small>
    </section>
  );
}
