// Canal para a pessoa pedir acesso, correção ou exclusão dos seus dados (LGPD, art. 18).
// Em 04/12/2026 o gabinete pediu para NÃO escrever o e-mail no texto do site; por isso o contato só aparece
// se for definido no build, na variável PUBLIC_CONTATO_LGPD (um e-mail ou um endereço de página). Sem ela,
// as páginas de Privacidade e Termos mandam a pessoa procurar o Gabinete pelos canais oficiais.
// O gabinete precisa decidir qual canal público usar antes da publicação (docs/OPERACAO.md, "Pré-lançamento").
const bruto = (import.meta.env.PUBLIC_CONTATO_LGPD ?? "").trim();

export const contatoLgpd: { texto: string; href: string } | null = bruto
  ? { texto: bruto.replace(/^mailto:/, ""), href: /^(https?:|mailto:)/.test(bruto) ? bruto : `mailto:${bruto}` }
  : null;
