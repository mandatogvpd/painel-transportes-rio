// Base do Feed de Denúncias (polimento da Rodada C, 19/12/2026). DESLIGADO: só aparece com PUBLIC_EXIBIR_FEED_DENUNCIAS=1 no
// build E com o banco DENUNCIAS ligado no Cloudflare (infra/denuncias.sql). Peça pura, usada pelo navegador e pela Function
// (functions/api/denuncias.js), com testes em tests/denuncias-feed.test.mjs. Contrato completo em docs/OPERACAO.md.
// Regras (Plano de ajustes, Etapa 3): moderação obrigatória da equipe antes de qualquer coisa aparecer; nome original nunca
// sai do banco (o feed mostra só "M* C*"); consentimento de publicação e autorização de contato são caixas SEPARADAS.

/** Flag de build: "1" ou "true" liga; vazio, "0" ou qualquer outra coisa deixa desligado. */
export const feedLigado = (v) => v === "1" || v === "true";
export const EXIBIR_FEED_DENUNCIAS = feedLigado(import.meta.env?.PUBLIC_EXIBIR_FEED_DENUNCIAS);

export const STATUS_DENUNCIA = ["pendente", "aprovada", "rejeitada"];
export const TEXTO_MIN = 10;
export const TEXTO_MAX = 1000;
export const NOME_MAX = 80;
/** Tipos de mídia aceitos no upload (R2). Vídeo curto e foto; nada de executável. */
export const MIDIAS_ACEITAS = ["image/jpeg", "image/png", "image/webp", "video/mp4"];
export const MIDIA_MAX_BYTES = 15 * 1024 * 1024;

/**
 * "Maria Clara" -> "M* C*"; "joão da silva" -> "J* d* S*"; vazio -> "Anônimo". Cada palavra vira a inicial + "*" (inicial
 * maiúscula, exceto partículas como "da", "de", "dos", que ficam minúsculas). Não sobra nenhuma outra letra do nome.
 */
export function mascararNome(nome) {
  const PARTICULAS = new Set(["da", "de", "do", "das", "dos", "e"]);
  const palavras = String(nome ?? "").normalize("NFC").trim().split(/\s+/).filter(Boolean);
  if (!palavras.length) return "Anônimo";
  return palavras
    .map((p) => {
      const inicial = Array.from(p)[0] ?? "";
      if (!/\p{L}/u.test(inicial)) return null;
      return `${PARTICULAS.has(p.toLowerCase()) ? inicial.toLowerCase() : inicial.toUpperCase()}*`;
    })
    .filter(Boolean)
    .join(" ") || "Anônimo";
}

const TEM_CONTATO = /(\+?\d[\d\s().-]{7,}\d)|([\w.+-]+@[\w-]+\.[\w.]+)/;

/**
 * Valida uma denúncia antes de gravar. `d` = { linha, ponto?, nome?, texto, consentePublicar, autorizaContato?, contato?, midia? }.
 * -> { ok: true, valor } (valor limpo, pronto para o banco) ou { ok: false, erros: [códigos] }.
 * Regras: texto de 10 a 1000 caracteres e sem telefone ou e-mail dentro (o contato vai no campo próprio, que nunca é publicado);
 * consentimento de publicação obrigatório; autorização de contato opcional e, quando marcada, exige o contato; mídia só como
 * referência (chave do R2) de tipo e tamanho aceitos.
 */
export function validarDenuncia(d, { linhaValida = () => true } = {}) {
  const erros = [];
  const linha = String(d?.linha ?? "").trim();
  const texto = String(d?.texto ?? "").replace(/\s+/g, " ").trim();
  const nome = String(d?.nome ?? "").trim().slice(0, NOME_MAX);
  const ponto = String(d?.ponto ?? "").trim().slice(0, 120);
  if (!linhaValida(linha)) erros.push("linha");
  if (texto.length < TEXTO_MIN) erros.push("texto_curto");
  if (texto.length > TEXTO_MAX) erros.push("texto_longo");
  if (TEM_CONTATO.test(texto)) erros.push("contato_no_texto");
  if (d?.consentePublicar !== true) erros.push("consentimento");
  const autorizaContato = d?.autorizaContato === true;
  const contato = autorizaContato ? String(d?.contato ?? "").trim().slice(0, 120) : "";
  if (autorizaContato && contato.length < 8) erros.push("contato");
  let midia = null;
  if (d?.midia) {
    const { chave, tipo, bytes } = d.midia;
    if (typeof chave !== "string" || !/^denuncias\/[\w-]{8,}\.(jpe?g|png|webp|mp4)$/.test(chave)) erros.push("midia_chave");
    else if (!MIDIAS_ACEITAS.includes(tipo)) erros.push("midia_tipo");
    else if (!(bytes > 0 && bytes <= MIDIA_MAX_BYTES)) erros.push("midia_tamanho");
    else midia = { chave, tipo, bytes };
  }
  if (erros.length) return { ok: false, erros };
  return {
    ok: true,
    valor: { linha, ponto, nome_original: nome, nome_exibicao: mascararNome(nome), texto, consente_publicar: 1, autoriza_contato: autorizaContato ? 1 : 0, contato, midia_chave: midia?.chave ?? null, midia_tipo: midia?.tipo ?? null, status: "pendente" },
  };
}

/** O que o feed público pode mostrar de uma denúncia: só as aprovadas, sem nome original nem contato. */
export function paraOFeed(registro) {
  if (registro?.status !== "aprovada") return null;
  return { id: registro.id, linha: registro.linha, ponto: registro.ponto || "", nome: registro.nome_exibicao || "Anônimo", texto: registro.texto, em: registro.criado_em, midia: registro.midia_chave ? { chave: registro.midia_chave, tipo: registro.midia_tipo } : null };
}
