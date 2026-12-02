// Leitura (no build) do manifesto dos quadros do mapa, gerado por `npm --prefix site run frames`.
// O navegador não busca o manifesto: o que ele precisa vai embutido no HTML da landing.
import fs from "node:fs";
import path from "node:path";
import { HERO_MAPA, pastaDosQuadros, urlDoQuadro } from "./hero-mapa.js";

export interface FormatoDosQuadros {
  quadros: number;
  largura: number;
  altura: number;
  versao: string;
  peso_bytes: number;
}

export interface TemaDosQuadros extends FormatoDosQuadros {
  /** Cor da borda esquerda dos quadros em paisagem (#rrggbb): o fundo da seção. */
  fundo: string;
  /** Recorte vertical para telas estreitas (celular em pé), quando gerado. */
  retrato?: FormatoDosQuadros;
}

export type NomeDoTema = "light" | "dark";

export interface ManifestoDosQuadros {
  fps: number;
  temas: Partial<Record<NomeDoTema, TemaDosQuadros>>;
}

const COR = /^#[0-9a-f]{6}$/i;
const VERSAO = /^[0-9a-f]{6,64}$/i;
const PUBLICO = path.resolve(process.cwd(), "public", "frames");

function formatoValido(t: unknown): t is FormatoDosQuadros {
  if (!t || typeof t !== "object") return false;
  const v = t as Record<string, unknown>;
  return (
    Number.isInteger(v.quadros) &&
    (v.quadros as number) > 0 &&
    Number.isFinite(v.largura) &&
    Number.isFinite(v.altura) &&
    typeof v.versao === "string" &&
    VERSAO.test(v.versao)
  );
}

/** Confere que o último quadro existe (uma pasta faltando seria quadro quebrado no ar). */
function pastaCompleta(pasta: string, quadros: number) {
  return fs.existsSync(path.join(PUBLICO, pasta, `frame_${String(quadros).padStart(4, "0")}.webp`));
}

let cache: ManifestoDosQuadros | null | undefined;

/** O manifesto, só com os temas e formatos completos e válidos; null quando ainda não há quadros. */
export function lerManifestoDosQuadros(): ManifestoDosQuadros | null {
  if (cache !== undefined) return cache;
  const caminho = path.join(PUBLICO, "manifest.json");
  cache = null;
  if (!fs.existsSync(caminho)) return cache;
  const bruto = JSON.parse(fs.readFileSync(caminho, "utf-8")) as ManifestoDosQuadros;
  const temas: ManifestoDosQuadros["temas"] = {};
  for (const [nome, t] of Object.entries(bruto.temas ?? {}) as [NomeDoTema, TemaDosQuadros][]) {
    if (!formatoValido(t) || typeof t.fundo !== "string" || !COR.test(t.fundo)) continue;
    if (!pastaCompleta(pastaDosQuadros(nome, "paisagem"), t.quadros)) continue;
    const { retrato, ...paisagem } = t;
    const retratoOk =
      formatoValido(retrato) && pastaCompleta(pastaDosQuadros(nome, "retrato"), retrato.quadros);
    temas[nome] = retratoOk ? { ...paisagem, retrato } : paisagem;
  }
  if (Object.keys(temas).length > 0) cache = { fps: bruto.fps, temas };
  return cache;
}

export interface QuadroInicial {
  /** Consulta para o <source> do <picture> (o 1º que combina vence; a última fica vazia). */
  midia: string;
  /** Consulta que só este quadro atende (para o preload não baixar dois). */
  midiaExclusiva: string;
  url: string;
  largura: number;
  altura: number;
}

const juntar = (...partes: string[]) => partes.filter(Boolean).join(" and ");

/**
 * Primeiro quadro de cada combinação de tema e formato, com as consultas de mídia que escolhem cada
 * um (tema do aparelho e proporção da tela), na ordem do <picture>: o último é o padrão (claro,
 * paisagem), que vai na <img>. O tema escolhido no botão do site o motor resolve depois, no canvas.
 */
export function quadrosIniciais(manifesto: ManifestoDosQuadros | null): QuadroInicial[] {
  if (!manifesto) return [];
  const padrao: NomeDoTema = manifesto.temas.light ? "light" : "dark";
  // O tema do aparelho que não é o padrão vem antes; o padrão fecha a lista.
  const ordem: NomeDoTema[] = [
    ...(["dark", "light"] as const).filter((t) => t !== padrao && manifesto.temas[t]),
    padrao,
  ];
  const doisTemas = ordem.length > 1;
  // Limite do retrato como fração para a consulta de mídia (ex.: 0,8 → 80/100).
  const limite = Math.round(HERO_MAPA.limiteRetrato * 100);
  const lista: QuadroInicial[] = [];
  for (const tema of ordem) {
    const t = manifesto.temas[tema]!;
    const doAparelho = `(prefers-color-scheme: ${tema})`;
    const temaMidia = tema === padrao ? "" : doAparelho;
    const temaExclusivo = doisTemas ? doAparelho : "";
    if (t.retrato) {
      const estreita = `(max-aspect-ratio: ${limite}/100)`;
      lista.push({
        midia: juntar(temaMidia, estreita),
        midiaExclusiva: juntar(temaExclusivo, estreita),
        url: urlDoQuadro(pastaDosQuadros(tema, "retrato"), 1, t.retrato.versao),
        largura: t.retrato.largura,
        altura: t.retrato.altura,
      });
    }
    lista.push({
      midia: temaMidia,
      midiaExclusiva: juntar(temaExclusivo, t.retrato ? `(min-aspect-ratio: ${limite + 1}/100)` : ""),
      url: urlDoQuadro(pastaDosQuadros(tema, "paisagem"), 1, t.versao),
      largura: t.largura,
      altura: t.altura,
    });
  }
  return lista;
}
