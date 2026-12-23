// Botões "Relatório executivo" e "Compartilhar" (AcoesDaPagina.astro).
// - Relatório: ao abrir, monta as folhas A4 do relatório (conteúdo do <template>, ver relatorio-paginas.ts)
//   e mostra numa janela, ajustadas à largura da tela; "Salvar em PDF" imprime só as folhas (uma cópia em
//   .relatorio-impressao, que o @media print de relatorio.css deixa como único conteúdo, com @page A4 sem
//   margem) e o navegador oferece "Salvar como PDF". A data de emissão é a do dia em que a pessoa abre.
// - Compartilhar: monta o cartão 1080×1920 (cartao-stories.js, só quando a janela abre), baixa ou
//   envia a imagem, abre o WhatsApp com o texto pronto ou copia o link. Logo depois da primeira
//   ação, a mesma janela passa para o convite de acompanhar as atualizações do painel e os novos painéis
//   do mandato (formulário → /api/contato). O convite fecha sem custo ("Agora não") e, depois de
//   dispensado ou enviado, não volta na visita.
import { NOME } from "./identidade.js";
import { FUSO } from "./landing-comum.js";
import { LARGURA_FOLHA_PX, montarPaginas } from "./relatorio-paginas";

interface Metrica {
  rotulo: string;
  valor: string;
  unidade: string;
  posicao: string | null;
}
interface Dados {
  tipo: "linha" | "cidade";
  codigo: string | null;
  titulo: string;
  url: string;
  urlCurta: string;
  whatsapp: string;
  cartao: {
    kicker: string;
    titulo: string;
    subtitulo: string | null;
    meta: { rotulo: string; valor: string }[];
    metricas: Metrica[];
    chamada: string;
  };
}

const LOGO = "/marca/no-ponto-rio-fundo-escuro.svg";
const LOGO_PEDRO = "/marca/pd2027-branca.svg";
const PARCEIRO = "/parceiros/diario-do-rio.png";
let convitePendente = true; // some depois de dispensado ou enviado, até recarregar a página

const q = <T extends Element>(raiz: ParentNode, seletor: string) => raiz.querySelector<T>(seletor)!;

function abrir(dialogo: HTMLDialogElement) {
  if (dialogo.open) return;
  dialogo.dispatchEvent(new Event("abrindo")); // o formulário de contato só é baixado agora (ligarCompartilhar)
  dialogo.showModal();
  document.documentElement.classList.add("dialogo-aberto");
}

function ligarFechar(dialogo: HTMLDialogElement) {
  dialogo.querySelectorAll<HTMLElement>("[data-fechar]").forEach((b) => b.addEventListener("click", () => dialogo.close()));
  // Clique fora da caixa (no fundo escurecido) também fecha.
  dialogo.addEventListener("click", (e) => {
    if (e.target === dialogo) dialogo.close();
  });
  dialogo.addEventListener("close", () => {
    if (!document.querySelector("dialog[open]")) document.documentElement.classList.remove("dialogo-aberto");
  });
}

// ------------------------------------------------------------------ relatório

/** "03/12/2026", no fuso do Rio (cabe na faixa de metadados do relatório, ao lado de "Emitido em"). */
function dataDeHoje() {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
}

function ligarRelatorio(dados: Dados) {
  const dialogo = document.querySelector<HTMLDialogElement>("[data-relatorio]");
  const modelo = document.querySelector<HTMLTemplateElement>("[data-relatorio-modelo]");
  const botao = document.querySelector<HTMLElement>("[data-relatorio-abrir]");
  if (!dialogo || !modelo || !botao) return;
  const rolagem = q<HTMLElement>(dialogo, ".relatorio-rolagem");
  const folha = q<HTMLElement>(dialogo, "[data-relatorio-folha]");
  const imprimir = q<HTMLButtonElement>(dialogo, "[data-relatorio-imprimir]");
  ligarFechar(dialogo);

  /** Folhas montadas (e a data de emissão usada nelas): refeitas só quando o dia muda. */
  let folhas: HTMLElement[] = [];
  let emissao = "";
  let montagem = 0;

  // A folha A4 tem largura fixa (210 mm); na janela ela encolhe para caber na tela (zoom de relatorio.css).
  const ajustarEscala = () => {
    const estilo = getComputedStyle(rolagem);
    const util = rolagem.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight);
    if (util > 0) folha.style.setProperty("--escala", String(Math.min(1, util / LARGURA_FOLHA_PX)));
  };
  if (typeof ResizeObserver === "function") new ResizeObserver(ajustarEscala).observe(rolagem);

  const montar = async () => {
    const hoje = dataDeHoje();
    if (folhas.length > 0 && hoje === emissao) return;
    const minha = ++montagem;
    folha.replaceChildren();
    folha.dataset.carregando = "";
    imprimir.disabled = true;
    try {
      const prontas = await montarPaginas(modelo, hoje);
      if (minha !== montagem) return;
      folhas = prontas;
      emissao = hoje;
      folha.replaceChildren(...prontas);
      imprimir.disabled = prontas.length === 0;
    } catch {
      if (minha !== montagem) return;
      const erro = document.createElement("p");
      erro.className = "relatorio-erro";
      erro.textContent = "Não foi possível montar o relatório agora. Recarregue a página e tente de novo.";
      folha.replaceChildren(erro);
    } finally {
      if (minha === montagem) delete folha.dataset.carregando;
    }
  };

  botao.addEventListener("click", () => {
    abrir(dialogo);
    rolagem.scrollTop = 0;
    ajustarEscala();
    void montar();
  });

  /** Desfaz a cópia de impressão (null quando não há impressão preparada). */
  let desfazerImpressao: (() => void) | null = null;

  /**
   * Prepara a impressão: uma cópia só das folhas, sem o zoom da janela, como único conteúdo do papel (o resto da
   * página some no @media print). Vale para o botão "Salvar em PDF" e também para Ctrl+P ou o menu do navegador com
   * a janela do relatório aberta (evento beforeprint); sem isso, o navegador imprimiria a janela e a página toda.
   */
  const prepararImpressao = () => {
    if (desfazerImpressao || folhas.length === 0) return;
    const copia = document.createElement("div");
    copia.className = "relatorio-impressao";
    copia.append(...folhas.map((f) => f.cloneNode(true)));
    const pagina = document.createElement("style");
    pagina.textContent = "@page { size: A4; margin: 0; }";
    document.head.append(pagina);
    document.body.append(copia);
    document.body.classList.add("imprimindo-relatorio");
    const titulo = document.title;
    document.title = `Relatório executivo - ${dados.titulo} - ${NOME}`;
    desfazerImpressao = () => {
      document.title = titulo;
      document.body.classList.remove("imprimindo-relatorio");
      copia.remove();
      pagina.remove();
      desfazerImpressao = null;
    };
  };

  imprimir.addEventListener("click", () => {
    if (folhas.length === 0) return;
    prepararImpressao();
    window.print();
  });
  window.addEventListener("beforeprint", () => {
    if (dialogo.open) prepararImpressao();
  });
  window.addEventListener("afterprint", () => desfazerImpressao?.());
}

// ------------------------------------------------------------------ compartilhar

function nomeDoArquivo(dados: Dados) {
  return dados.tipo === "linha" ? `linha-${dados.codigo}-no-ponto-rio.png` : "onibus-do-rio-no-ponto-rio.png";
}

async function copiarTexto(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Navegador sem permissão para a área de transferência: tenta o jeito antigo.
    const campo = document.createElement("textarea");
    campo.value = texto;
    campo.setAttribute("readonly", "");
    campo.style.position = "fixed";
    campo.style.opacity = "0";
    document.body.append(campo);
    campo.select();
    const ok = document.execCommand("copy");
    campo.remove();
    return ok;
  }
}

function ligarCompartilhar(dados: Dados) {
  const dialogo = document.querySelector<HTMLDialogElement>("[data-compartilhar]");
  const botao = document.querySelector<HTMLElement>("[data-compartilhar-abrir]");
  if (!dialogo || !botao) return;
  ligarFechar(dialogo);

  const canvas = q<HTMLCanvasElement>(dialogo, "[data-canvas]");
  const carregando = q<HTMLElement>(dialogo, "[data-carregando]");
  const aviso = q<HTMLElement>(dialogo, "[data-aviso]");
  const passoCartao = q<HTMLElement>(dialogo, '[data-passo="cartao"]');
  const passoContato = q<HTMLElement>(dialogo, '[data-passo="contato"]');
  const botaoEnviar = q<HTMLButtonElement>(dialogo, '[data-acao="enviar"]');
  const textoCopiar = q<HTMLElement>(dialogo, "[data-copiar-texto]");
  const textoWhatsApp = new URL(dados.whatsapp).searchParams.get("text") ?? dados.url;

  let montado: Promise<void> | null = null;
  let imagem: Promise<Blob> | null = null;

  const montar = () => {
    montado ??= (async () => {
      const { desenharCartao } = await import("./cartao-stories.js");
      await desenharCartao(canvas, { ...dados.cartao, url: dados.url, urlCurta: dados.urlCurta, logo: LOGO, logoPedro: LOGO_PEDRO, parceiro: PARCEIRO });
      carregando.hidden = true;
    })().catch(() => {
      carregando.textContent = "Não foi possível montar a imagem agora. O texto e o link continuam funcionando.";
      montado = null;
    });
    return montado;
  };
  const obterImagem = async () => {
    await montar();
    const { canvasParaBlob } = await import("./cartao-stories.js");
    return (imagem ??= canvasParaBlob(canvas).catch((e) => {
      imagem = null;
      throw e;
    }));
  };

  const mostrarPasso = (passo: "cartao" | "contato") => {
    passoCartao.hidden = passo !== "cartao";
    passoContato.hidden = passo !== "contato";
    const alvo = passo === "cartao" ? passoCartao : passoContato;
    alvo.classList.remove("compartilhar__passo--entra");
    void alvo.offsetWidth; // reinicia a animação de entrada
    alvo.classList.add("compartilhar__passo--entra");
    if (passo === "contato") q<HTMLInputElement>(passoContato, 'input[name="contato"]').focus({ preventScroll: true });
  };

  /** Depois de baixar, enviar, copiar ou abrir o WhatsApp: avisa e, se for a primeira vez, passa ao convite. */
  const aposAcao = (mensagem: string) => {
    aviso.textContent = mensagem;
    q<HTMLElement>(dialogo, "[data-feito]").textContent = mensagem;
    if (!convitePendente) return;
    convitePendente = false;
    window.setTimeout(() => dialogo.open && mostrarPasso("contato"), 900);
  };

  botao.addEventListener("click", () => {
    mostrarPasso("cartao");
    aviso.textContent = "";
    abrir(dialogo);
    void montar();
  });

  q<HTMLElement>(dialogo, '[data-acao="baixar"]').addEventListener("click", async () => {
    try {
      const blob = await obterImagem();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nomeDoArquivo(dados);
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      aposAcao("Imagem baixada. É só postar nos Stories ou no Status.");
    } catch {
      aviso.textContent = "Não foi possível gerar a imagem agora. Tente de novo.";
    }
  });

  // Celular: o menu de compartilhar do aparelho (Stories, Status, Instagram...) com a imagem anexada.
  if (typeof navigator.canShare === "function" && typeof navigator.share === "function") {
    const teste = new File([""], "teste.png", { type: "image/png" });
    if (navigator.canShare({ files: [teste] })) botaoEnviar.hidden = false;
  }
  botaoEnviar.addEventListener("click", async () => {
    try {
      const blob = await obterImagem();
      const arquivo = new File([blob], nomeDoArquivo(dados), { type: "image/png" });
      await navigator.share({ files: [arquivo], text: textoWhatsApp });
      aposAcao("Compartilhado!");
    } catch (e) {
      if ((e as DOMException)?.name !== "AbortError") aviso.textContent = "Não foi possível compartilhar a imagem. Use “Baixar imagem”.";
    }
  });

  q<HTMLElement>(dialogo, '[data-acao="whatsapp"]').addEventListener("click", () => aposAcao("Abrimos o WhatsApp com o texto pronto."));

  q<HTMLElement>(dialogo, '[data-acao="copiar"]').addEventListener("click", async () => {
    const ok = await copiarTexto(dados.url);
    if (!ok) {
      aviso.textContent = "Não foi possível copiar. O endereço está na imagem.";
      return;
    }
    textoCopiar.textContent = "Link copiado!";
    window.setTimeout(() => (textoCopiar.textContent = "Copiar link"), 2200);
    aposAcao("Link copiado.");
  });

  // Convite para acompanhar o painel e os próximos levantamentos do mandato (formulário em captacao.ts).
  // O código do formulário (captacao.ts) só é baixado quando a janela abre pela primeira vez.
  dialogo.addEventListener(
    "abrindo",
    () => {
      import("./captacao").then(({ ligarCaptacao }) =>
        ligarCaptacao(q<HTMLElement>(passoContato, "[data-captacao]"), {
          aoDispensar: () => mostrarPasso("cartao"),
          aoEnviar: () =>
            passoContato
              .querySelectorAll<HTMLElement>(".compartilhar__contato-titulo, .compartilhar__passo--contato > .dialogo__texto")
              .forEach((el) => (el.hidden = true)),
        }),
      );
    },
    { once: true },
  );
}

// ------------------------------------------------------------------ entrada

export function ligarAcoes() {
  const raiz = document.querySelector("[data-acoes]");
  const bruto = document.querySelector("[data-acoes-dados]")?.textContent;
  if (!raiz || !bruto) return;
  const dados = JSON.parse(bruto) as Dados;
  // Os botões só aparecem com JavaScript (sem ele, não há o que abrir).
  raiz.querySelectorAll<HTMLElement>("[hidden]").forEach((b) => (b.hidden = false));
  ligarRelatorio(dados);
  ligarCompartilhar(dados);
}
