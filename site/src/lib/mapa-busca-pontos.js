// Busca de pontos de ônibus pelo nome (Rodada B, 18/12/2026). O índice é montado no build (scripts/gerar-pontos-h3.mjs) a
// partir dos mesmos arquivos de pontos por célula H3; o navegador só o baixa quando a pessoa digita 3 letras ou mais na busca
// do mapa. Cada item leva a célula (para abrir o cartão do ponto) e o bairro (para distinguir pontos de mesmo nome).
import { criarLocalizador } from "./mapa-bairros-indice.js";

export const TERMO_MIN_PONTO = 3;
const semAcento = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * `celulas`: Map(id da célula -> { celula, pontos: [[id, nome, lat, lon, ...]] }); `bairros`: lista de bairros.json.
 * Devolve { versao, celulas: [ids], bairros: [nomes], pontos: [[nome, id, iCelula, iBairro | -1]] }, em ordem de nome.
 */
export function montarIndiceDePontos(celulas, bairros = []) {
  const localizar = criarLocalizador(bairros);
  const nomeDoBairro = new Map(bairros.map((b) => [String(b.id), b.nome]));
  const listaCelulas = [...celulas.keys()].sort();
  const iCelula = new Map(listaCelulas.map((c, i) => [c, i]));
  const listaBairros = [];
  const iBairro = new Map();
  const pontos = [];
  const vistos = new Set();
  for (const [cel, dados] of celulas) {
    for (const [id, nome, lat, lon] of dados.pontos) {
      if (vistos.has(id) || !nome) continue;
      vistos.add(id);
      const bairro = nomeDoBairro.get(localizar(lon, lat)) ?? null;
      let ib = -1;
      if (bairro) {
        if (!iBairro.has(bairro)) {
          iBairro.set(bairro, listaBairros.length);
          listaBairros.push(bairro);
        }
        ib = iBairro.get(bairro);
      }
      pontos.push([nome, id, iCelula.get(cel), ib]);
    }
  }
  pontos.sort((a, b) => a[0].localeCompare(b[0], "pt-BR") || a[1].localeCompare(b[1]));
  return { versao: 1, celulas: listaCelulas, bairros: listaBairros, pontos };
}

/**
 * Pontos cujo nome casa com o texto (sem acento; quem começa com o texto vem antes). Também casa "nome + bairro"
 * ("Uruguai Tijuca"). Devolve [{ id, nome, cel, bairro }].
 */
export function buscarPontos(indice, texto, limite = 5) {
  const q = semAcento(texto).trim().replace(/\s+/g, " ");
  if (!indice?.pontos || q.length < TERMO_MIN_PONTO) return [];
  const comeca = [];
  const contem = [];
  for (const [nome, id, ic, ib] of indice.pontos) {
    const n = semAcento(nome);
    const bairro = ib >= 0 ? indice.bairros[ib] : "";
    const item = { id, nome, cel: indice.celulas[ic], bairro };
    if (n.startsWith(q)) comeca.push(item);
    else if (n.includes(q) || (bairro && `${n} ${semAcento(bairro)}`.includes(q))) contem.push(item);
    if (comeca.length >= limite) break;
  }
  return [...comeca, ...contem].slice(0, limite);
}
