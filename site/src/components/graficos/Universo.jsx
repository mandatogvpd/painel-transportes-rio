// "Universo" do cartão: uma linha padronizada com o período, até quando a fonte tem dado, a fonte e o
// que cada número conta. Os textos chegam prontos (src/lib/universo.ts monta tudo a partir dos dados):
// aqui só se desenha. Usado por CartaoGrafico.astro, CartaoR.jsx, Cartoes.astro e TabelaInterativa.jsx,
// sempre no mesmo formato. Campo ausente não aparece (nada de "—" inventado).
const CAMPOS = [
  ['periodo', 'Período'],
  ['dadosAte', 'Dados até'],
  ['fonte', 'Fonte'],
  ['conta', 'Conta'],
];

export default function Universo({ universo }) {
  const lista = (Array.isArray(universo) ? universo : [universo]).filter(u => u && CAMPOS.some(([c]) => u[c]));
  if (lista.length === 0) return null;
  return (
    <div className="universo">
      {lista.map((u, i) => (
        <div key={i} className="universo__linha">
          {u.sobre && <strong className="universo__sobre">{u.sobre}</strong>}
          <dl>
            {CAMPOS.filter(([c]) => u[c]).map(([c, rotulo]) => (
              <div key={c} className="universo__item">
                <dt>{rotulo}</dt>
                <dd>{u[c]}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}
