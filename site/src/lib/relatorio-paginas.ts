// Montagem das páginas A4 do relatório executivo (padrão das Notas Técnicas do mandato).
//
// O relatório chega como um <article data-nt> de blocos soltos (capa, metadados, títulos, parágrafos, faixa de
// números, listas, tabelas e quadros; ver components/relatorio/Nt*.astro). Aqui eles são distribuídos em folhas
// de 210 × 296,6 mm, na ordem, com as regras de quebra de página que o CSS de impressão sozinho não garante em
// todos os navegadores:
//   - data-bloco: não se parte (parágrafo, faixa de números, quadro de destaque, capa, metadados);
//   - data-junto: fica na mesma folha do bloco seguinte (títulos de seção e de tabela);
//   - data-cola: fica na mesma folha do bloco anterior (a nota de uma tabela);
//   - data-lista: a lista segue na folha seguinte, item por item (a numeração já vem escrita);
//   - data-tabela: vai inteira para a folha seguinte quando não cabe no que sobrou; só se uma tabela for maior
//     que uma folha ela é dividida, linha por linha, com o cabeçalho repetido. As cores alternadas das linhas já
//     vêm escritas (classe nt-zebra), então a alternância continua certa.
// Folha final curta: se a última folha ficar com pouco conteúdo (uma caixa solta, por exemplo, que na impressão
// parece uma página em branco), o relatório é montado de novo com os espaços verticais menores (classe
// nt-pagina--compacta, em relatorio.css) e essa versão só vale se tiver menos folhas.
// Cada folha ganha o cabeçalho corrente (a partir da 2ª) e o rodapé institucional com o número da página, como
// na Nota Técnica. A medida é toda em mm/pt, então o que se vê na janela é o que sai no PDF.

// Rodapé do guia 2027: as duas logos (arquivos oficiais) e a assinatura aprovada pelo gabinete em 17/12/2026.
const RODAPE = "Desenvolvido pelo mandato do vereador Pedro Duarte com apoio da Comissão de Assuntos Urbanos";
const RODAPE_CASA = "Gabinete do Vereador Pedro Duarte · Câmara Municipal do Rio de Janeiro";
const LOGO_PD = "/marca/pd2027-preta.svg";
const LOGO_CAU = "/marca/comissao-marinho.svg";
/** Tolerância de arredondamento (px) ao medir se um bloco coube na folha. */
const TOLERANCIA = 0.5;
/** Folga (px) deixada no fim de cada folha, para o texto não encostar na borda da área útil. */
const FOLGA = 1;
/** Última folha com menos que esta fração da área útil preenchida conta como "curta" e tenta a versão compacta. */
const FOLHA_CURTA = 0.3;

type Recipiente = { raiz: HTMLElement; alvo: HTMLElement };

interface Grupo {
  /** Peças que se distribuem pelas folhas, na ordem. */
  pecas: HTMLElement[];
  /** Cria o recipiente das peças na folha atual (lista, tabela com cabeçalho) ou null quando a peça entra solta. */
  abrir: (() => Recipiente) | null;
  /** Título que fica junto do bloco seguinte. */
  junto: boolean;
  /** Vai para a folha seguinte inteiro (todas as peças juntas) se não couber no que sobrou, enquanto couber numa folha. */
  inteiro: boolean;
  /** Blocos que ficam colados depois do grupo (nota da tabela). */
  cauda: HTMLElement[];
}

interface Folha {
  pagina: HTMLElement;
  conteudo: HTMLElement;
}

function criarFolha(compacta: boolean): Folha {
  const pagina = document.createElement("div");
  pagina.className = compacta ? "nt-pagina nt-pagina--compacta" : "nt-pagina";
  pagina.setAttribute("role", "group");
  const conteudo = document.createElement("div");
  conteudo.className = "nt-conteudo";
  pagina.append(conteudo);
  return { pagina, conteudo };
}

/** O último bloco da folha cabe na área útil? (a medida de cada bloco já inclui o que veio antes dele). */
function cabe(conteudo: HTMLElement): boolean {
  const ultimo = conteudo.lastElementChild;
  if (!ultimo) return true;
  const limite = conteudo.getBoundingClientRect().bottom - FOLGA + TOLERANCIA;
  return ultimo.getBoundingClientRect().bottom <= limite;
}

/** Transforma os filhos do relatório em grupos de peças (bloco solto, itens de lista, linhas de tabela). */
function agrupar(raiz: HTMLElement): Grupo[] {
  const grupos: Grupo[] = [];
  for (const el of Array.from(raiz.children) as HTMLElement[]) {
    const anterior = grupos.at(-1);
    if (el.hasAttribute("data-cola") && anterior) {
      anterior.cauda.push(el);
    } else if (el.hasAttribute("data-lista")) {
      const itens = (Array.from(el.children) as HTMLElement[]).filter((li) => li.hasAttribute("data-bloco"));
      grupos.push({
        pecas: itens,
        junto: false,
        inteiro: false,
        cauda: [],
        abrir: () => {
          const lista = el.cloneNode(false) as HTMLElement;
          return { raiz: lista, alvo: lista };
        },
      });
    } else if (el.hasAttribute("data-tabela")) {
      const linhas = Array.from(el.querySelectorAll<HTMLElement>(":scope > tbody > tr"));
      const colgroup = el.querySelector(":scope > colgroup");
      const cabeca = el.querySelector(":scope > thead");
      const corpo = el.querySelector(":scope > tbody");
      grupos.push({
        pecas: linhas,
        junto: false,
        inteiro: true,
        cauda: [],
        abrir: () => {
          const tabela = el.cloneNode(false) as HTMLElement;
          if (colgroup) tabela.append(colgroup.cloneNode(true));
          if (cabeca) tabela.append(cabeca.cloneNode(true));
          const tbody = (corpo ?? document.createElement("tbody")).cloneNode(false) as HTMLElement;
          tabela.append(tbody);
          return { raiz: tabela, alvo: tbody };
        },
      });
    } else {
      grupos.push({ pecas: [el], abrir: null, junto: el.hasAttribute("data-junto"), inteiro: false, cauda: [] });
    }
  }
  return grupos;
}

/** Distribui os blocos pelas folhas dentro da mesa de medição (fora da tela, sem zoom). */
function paginar(raiz: HTMLElement, mesa: HTMLElement, compacta: boolean): Folha[] {
  const folhas: Folha[] = [];
  let folha!: Folha;
  /** Títulos (data-junto) no fim da folha atual, à espera do bloco seguinte. */
  let cabecas: HTMLElement[] = [];

  const nova = () => {
    folha = criarFolha(compacta);
    folhas.push(folha);
    mesa.append(folha.pagina);
  };
  nova();

  /** Começa uma folha nova; os títulos que estavam no fim da anterior (se pedido) vão junto para o topo dela. */
  const virarFolha = (levarCabecas: boolean) => {
    const levar = levarCabecas ? cabecas : [];
    levar.forEach((h) => h.remove());
    nova();
    levar.forEach((h) => folha.conteudo.append(h));
    return levar;
  };
  /** Abre o recipiente do grupo (lista, tabela) na folha atual, quando ele tem um. */
  const abrirEm = (g: Grupo): Recipiente | null => {
    if (!g.abrir) return null;
    const r = g.abrir();
    folha.conteudo.append(r.raiz);
    return r;
  };
  const porEm = (peca: HTMLElement, r: Recipiente | null) => (r ? r.alvo : folha.conteudo).append(peca);

  /** Tenta pôr o grupo inteiro (e a nota colada nele) na folha atual; se não couber, desfaz. */
  const tentarInteiro = (g: Grupo): boolean => {
    const r = abrirEm(g);
    if (!r) return false;
    g.pecas.forEach((p) => r.alvo.append(p));
    g.cauda.forEach((c) => folha.conteudo.append(c));
    if (cabe(folha.conteudo)) return true;
    g.cauda.forEach((c) => c.remove());
    r.raiz.remove();
    return false;
  };

  /** Grupo inteiro na folha atual ou, se não couber e houver outra coisa nela, inteiro na folha seguinte. */
  const colocarInteiro = (g: Grupo): boolean => {
    if (tentarInteiro(g)) {
      cabecas = [];
      return true;
    }
    // Folha só com os títulos do grupo (ou vazia): dividir aqui mesmo, não adianta virar a folha.
    if (folha.conteudo.childElementCount - cabecas.length <= 0) return false;
    virarFolha(true);
    if (tentarInteiro(g)) {
      cabecas = [];
      return true;
    }
    return false; // maior que uma folha inteira: divide linha por linha (já na folha nova)
  };

  const colocarGrupo = (g: Grupo) => {
    if (g.inteiro && colocarInteiro(g)) return;
    let rec: Recipiente | null = null;
    for (const peca of g.pecas) {
      if (!rec) rec = abrirEm(g);
      porEm(peca, rec);
      if (cabe(folha.conteudo)) {
        cabecas = g.junto ? [...cabecas, peca] : [];
        continue;
      }

      // Não coube: tira a peça e, se o recipiente ficou sem peças, tira o recipiente também.
      peca.remove();
      const vazio = rec ? rec.alvo.childElementCount === 0 : true;
      if (rec && vazio) rec.raiz.remove();
      if (folha.conteudo.childElementCount === 0) {
        // Folha vazia e a peça não cabe nela: é maior que a folha. Fica onde está (não há o que fazer).
        rec = abrirEm(g);
        porEm(peca, rec);
        cabecas = g.junto ? [peca] : [];
        continue;
      }
      // Viúva: o último item de uma lista não fica sozinho na folha seguinte; o anterior vai junto com ele.
      let anterior: HTMLElement | null = null;
      if (rec && !vazio && !g.inteiro && peca === g.pecas[g.pecas.length - 1] && rec.alvo.childElementCount >= 2) {
        anterior = rec.alvo.lastElementChild as HTMLElement;
        anterior.remove();
      }
      // Os títulos do fim da folha vão junto para a seguinte (só quando esta é a 1ª peça do grupo na folha).
      const levar = virarFolha(vazio);
      rec = abrirEm(g);
      if (anterior) porEm(anterior, rec);
      porEm(peca, rec);
      cabecas = g.junto ? [...levar, peca] : [];
    }
    // Só chega aqui com a cauda (nota) por colocar se o grupo foi dividido linha por linha.
    g.cauda.forEach((c) => colocarGrupo({ pecas: [c], abrir: null, junto: false, inteiro: false, cauda: [] }));
  };

  agrupar(raiz).forEach(colocarGrupo);
  // Nunca sai folha vazia (seria uma página em branco no papel): descarta as que ficaram sem nenhum bloco.
  return folhas.filter((f) => f.conteudo.childElementCount > 0);
}

/** Troca "{{emissao}}" pela data nos textos do relatório. */
function preencherEmissao(raiz: HTMLElement, emissao: string) {
  const andador = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  for (let n = andador.nextNode(); n; n = andador.nextNode()) {
    if (n.nodeValue?.includes("{{emissao}}")) n.nodeValue = n.nodeValue.replaceAll("{{emissao}}", emissao);
  }
}

/** Cabeçalho corrente (a partir da 2ª folha) e rodapé com o número da página, como na Nota Técnica. */
function decorar(folhas: Folha[], cabecalho: string) {
  folhas.forEach(({ pagina }, i) => {
    pagina.setAttribute("aria-label", `Página ${i + 1} de ${folhas.length}`);
    if (i > 0 && cabecalho) {
      const cab = document.createElement("p");
      cab.className = "nt-cab-corrente";
      const texto = document.createElement("span");
      texto.textContent = cabecalho;
      cab.append(texto);
      pagina.append(cab);
    }
    const rodape = document.createElement("footer");
    rodape.className = "nt-rodape";
    const pd = document.createElement("img");
    pd.className = "nt-rodape__logo nt-rodape__logo--pd";
    pd.src = LOGO_PD;
    pd.alt = "Pedro Duarte, o vereador da cidade";
    const cau = document.createElement("img");
    cau.className = "nt-rodape__logo nt-rodape__logo--cau";
    cau.src = LOGO_CAU;
    cau.alt = "Comissão de Assuntos Urbanos da Câmara Municipal do Rio de Janeiro";
    const texto = document.createElement("p");
    texto.className = "nt-rodape__texto";
    texto.append(RODAPE, document.createElement("br"), RODAPE_CASA);
    const num = document.createElement("p");
    num.className = "nt-rodape__num";
    num.textContent = String(i + 1);
    rodape.append(pd, cau, texto, num);
    pagina.append(rodape);
  });
}

/** Espera as fontes (e as imagens) do relatório carregarem, para medir já com a letra certa. */
async function esperarRecursos(raiz: HTMLElement) {
  void raiz.offsetHeight; // força o cálculo de estilo: é ele que dispara o download das fontes usadas
  const imagens = Array.from(raiz.querySelectorAll("img")).map((img) => (img.complete ? null : img.decode().catch(() => undefined)));
  await Promise.all([document.fonts?.ready, ...imagens]);
}

/** A última folha tem pouco conteúdo? (medida com a folha ainda na mesa de medição) */
function ultimaFolhaCurta(folhas: Folha[]): boolean {
  const ultima = folhas.at(-1);
  const fim = ultima?.conteudo.lastElementChild;
  if (folhas.length < 2 || !ultima || !fim) return false;
  const area = ultima.conteudo.getBoundingClientRect();
  return fim.getBoundingClientRect().bottom - area.top < area.height * FOLHA_CURTA;
}

/**
 * Monta as folhas A4 do relatório a partir do modelo (<template> com um <article data-nt>).
 * Devolve as folhas prontas, soltas (quem chama as coloca na janela ou na cópia de impressão).
 */
export async function montarPaginas(modelo: HTMLTemplateElement, emissao: string): Promise<HTMLElement[]> {
  const artigo = modelo.content.querySelector<HTMLElement>("[data-nt]");
  if (!artigo) return [];

  // Mesa de medição: fora da tela e sem zoom, com o mesmo CSS das folhas (.nt-pagina define fonte e tamanho).
  const mesa = document.createElement("div");
  mesa.setAttribute("aria-hidden", "true");
  mesa.style.cssText = "position:absolute;left:-10000px;top:0;width:210mm;visibility:hidden;pointer-events:none;zoom:1";
  document.body.append(mesa);

  /** Uma montagem completa (do zero, com uma cópia nova do artigo): as folhas ficam na mesa. */
  const montar = async (compacta: boolean): Promise<Folha[]> => {
    const raiz = artigo.cloneNode(true) as HTMLElement;
    preencherEmissao(raiz, emissao);
    const palco = document.createElement("div");
    palco.className = compacta ? "nt-pagina nt-pagina--compacta" : "nt-pagina";
    palco.style.cssText = "height:auto;overflow:visible;margin:0";
    palco.append(raiz);
    mesa.append(palco);
    await esperarRecursos(palco);
    // Os blocos saem do palco e vão para as folhas, que também ficam na mesa enquanto se mede.
    const folhas = paginar(raiz, mesa, compacta);
    palco.remove();
    return folhas;
  };

  try {
    let folhas = await montar(false);
    if (ultimaFolhaCurta(folhas)) {
      const compactas = await montar(true);
      // Só vale se tirar alguma folha; senão fica a versão normal.
      if (compactas.length < folhas.length) {
        folhas.forEach((f) => f.pagina.remove());
        folhas = compactas;
      }
    }
    decorar(folhas, artigo.dataset.cabecalho ?? "");
    return folhas.map((f) => f.pagina);
  } finally {
    mesa.remove();
  }
}

/** Largura de uma folha A4 na tela, em px CSS (210 mm a 96 dpi). */
export const LARGURA_FOLHA_PX = (210 / 25.4) * 96;
