// Sugestões locais (instantâneas) para o endereço de Casa e Trabalho, enquanto a busca remota ainda carrega.
// Nada sai do aparelho aqui. Fontes, da mais para a menos leve:
//   - lugares conhecidos (`mapa-destinos.js`, lista fixa pequena) e bairros/estações (já carregados pelo mapa; as pontas de
//     metrô e trem, os "terminais", vêm junto com as estações);
//   - nomes de logradouros tirados dos pontos de ônibus: um índice estático e pequeno, `/dados/mapa/logradouros.json`, gerado no
//     build por `scripts/gerar-indice-logradouros.mjs` a partir dos mesmos pontos do "perto de mim". Só é baixado quando a pessoa
//     abre o campo de endereço (nunca na abertura do mapa). Se o arquivo não existir (build sem GTFS), as sugestões ficam só com
//     bairros, estações e lugares conhecidos.
// LIMITAÇÃO: o índice só conhece nomes de ruas por onde passa ônibus do GTFS; não tem número de porta (o pino cai no ponto
// de ônibus daquele nome, marcado como "aproximado": a pessoa arrasta o pino). Rua + número de verdade vem do /api/enderecos.

/** Minúsculas, sem acento, espaços colapsados. Mesma regra da chave de cache do servidor. */
export function normalizarTermo(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const CAIXA_RIO = { oeste: -43.8, sul: -23.1, leste: -43.08, norte: -22.74 };
const RAIO_AGRUPAR_KM = 1;
const MAX_LOCAIS_POR_NOME = 2;

function distanciaKm(a, b) {
  const dx = (a[1] - b[1]) * Math.cos((22.9 * Math.PI) / 180) * 111.32;
  const dy = (a[0] - b[0]) * 110.57;
  return Math.hypot(dx, dy);
}

/**
 * Gera o índice de logradouros a partir dos pontos de ônibus. `pontos` = lista de [nome, lat, lon].
 * Mesmo nome em vários pontos próximos (até 1 km) vira um só; nome que aparece em mais de 2 lugares distantes ("Santo Antônio"
 * existe em vários bairros) é descartado, porque a sugestão levaria a um lugar que a pessoa talvez não quis dizer.
 * Devolve { versao, itens: [[nome, lat, lon]] } ordenado por nome, pronto para gravar em JSON.
 */
export function agruparLogradouros(pontos) {
  const porNome = new Map();
  for (const [nomeBruto, lat, lon] of pontos) {
    const nome = String(nomeBruto ?? "").replace(/\s+/g, " ").trim();
    const la = Number(lat);
    const lo = Number(lon);
    if (nome.length < 3 || !Number.isFinite(la) || !Number.isFinite(lo)) continue;
    if (la < CAIXA_RIO.sul || la > CAIXA_RIO.norte || lo < CAIXA_RIO.oeste || lo > CAIXA_RIO.leste) continue;
    const chave = normalizarTermo(nome);
    const e = porNome.get(chave) ?? { nome, locais: [] };
    if (!e.locais.some((l) => distanciaKm(l, [la, lo]) <= RAIO_AGRUPAR_KM)) e.locais.push([la, lo]);
    porNome.set(chave, e);
  }
  const itens = [];
  for (const e of porNome.values()) {
    if (e.locais.length > MAX_LOCAIS_POR_NOME) continue;
    for (const [la, lo] of e.locais) itens.push([e.nome, Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5]);
  }
  itens.sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  return { versao: 1, itens };
}

/** Lê o JSON do índice e já guarda o nome normalizado de cada item (uma vez só). Tolera dado ausente ou torto. */
export function indexarLogradouros(dados) {
  return (Array.isArray(dados?.itens) ? dados.itens : [])
    .map(([nome, lat, lon]) => ({ nome: String(nome ?? ""), chave: normalizarTermo(nome), lat: Number(lat), lon: Number(lon) }))
    .filter((x) => x.nome && Number.isFinite(x.lat) && Number.isFinite(x.lon));
}

/** Baixa o índice uma vez só por sessão (o resultado, mesmo vazio, fica guardado em `estado`). Nunca lança. */
export function carregarLogradouros(buscar = fetch, estado = ESTADO_PADRAO) {
  estado.promessa ??= Promise.resolve()
    .then(() => buscar("/dados/mapa/logradouros.json"))
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => indexarLogradouros(d))
    .catch(() => []);
  return estado.promessa;
}
const ESTADO_PADRAO = { promessa: null };

/** Primeiro os que começam pelo termo, depois os que só o contêm. Para ao juntar `limite` itens. */
function filtrar(lista, q, nomeDe, limite) {
  const comeca = [];
  const contem = [];
  for (const x of lista) {
    const c = nomeDe(x);
    const pos = c.indexOf(q);
    if (pos === 0) comeca.push(x);
    else if (pos > 0) contem.push(x);
    if (comeca.length >= limite) break;
  }
  return [...comeca, ...contem].slice(0, limite);
}

/** Lugares conhecidos (`DESTINOS`) cujo nome contém o termo. */
export function sugerirDestinos(texto, destinos, limite = 3) {
  const q = normalizarTermo(texto);
  if (q.length < 2) return [];
  return filtrar(destinos ?? [], q, (d) => normalizarTermo(d.nome), limite).map((d) => ({ tipo: "destino", nome: d.nome, detalhe: "lugar conhecido", lat: d.lat, lon: d.lon }));
}

/** Nomes de logradouros (do índice já carregado) que contêm o termo; o pino cai no ponto de ônibus, "aproximado". */
export function sugerirLogradouros(texto, indice, limite = 4) {
  const q = normalizarTermo(texto);
  if (q.length < 3) return [];
  return filtrar(indice ?? [], q, (x) => x.chave, limite).map((x) => ({ tipo: "logradouro", nome: x.nome, detalhe: "ponto de ônibus nesta rua", lat: x.lat, lon: x.lon, precisao: "aproximado" }));
}
