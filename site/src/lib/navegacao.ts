// Menu do painel. Cada item é uma aba (página). `pronta: false` mostra o selo "em construção".
// A página inicial do site ("/") é a landing "Como está a sua linha?", fora deste menu; a visão
// geral do painel fica em /painel/.
import fs from "node:fs";
import path from "node:path";

export interface Aba {
  rotulo: string;
  href: string;
  resumo: string;
  pronta: boolean;
}

export interface Grupo {
  titulo: string;
  abas: Aba[];
}

export const grupos: Grupo[] = [
  {
    titulo: "Início",
    abas: [
      {
        rotulo: "Visão geral",
        href: "/painel/",
        resumo: "Os principais números e o que mudou no último período.",
        pronta: true,
      },
    ],
  },
  {
    titulo: "Qualidade",
    abas: [
      {
        rotulo: "Nota das linhas (IQT)",
        href: "/qualidade/",
        resumo: "A nota trimestral de cada linha de ônibus, com as sete notas que a compõem.",
        pronta: true,
      },
      {
        rotulo: "IQT por consórcio e empresa",
        href: "/consorcios/",
        resumo: "A nota de cada consórcio e de cada empresa de ônibus, calculada pela SMTR a cada trimestre.",
        pronta: true,
      },
      {
        rotulo: "Rankings",
        href: "/rankings/",
        resumo: "Os 10 piores e os 10 melhores serviços na nota geral e em cada indicador.",
        pronta: true,
      },
      {
        rotulo: "Comparar",
        href: "/comparar/",
        resumo: "Coloque até 3 consórcios ou empresas lado a lado e compare a nota oficial de cada trimestre.",
        pronta: true,
      },
    ],
  },
  {
    titulo: "Passageiros",
    abas: [
      {
        rotulo: "Mapa ao vivo",
        href: "/mapa/",
        resumo: "Onde estão os ônibus e os BRTs agora, com a nota e o ar-condicionado de cada linha.",
        pronta: true,
      },
      {
        rotulo: "Mapa de calor",
        href: "/mapa-de-calor/",
        resumo: "Onde as pessoas embarcam na cidade, por horário do dia.",
        pronta: true,
      },
      {
        rotulo: "Demanda e horários de pico",
        href: "/demanda/",
        resumo: "Quantos embarques cada linha tem e em que horas do dia.",
        pronta: true,
      },
      {
        rotulo: "Gratuidade e integração",
        href: "/gratuidade-e-integracao/",
        resumo: "Quais linhas têm mais gratuidades e onde as pessoas mais fazem baldeação.",
        pronta: true,
      },
      {
        rotulo: "BRT",
        href: "/brt/",
        resumo: "Embarques em cada estação do BRT, nos horários de pico.",
        pronta: true,
      },
    ],
  },
  {
    titulo: "Dinheiro e fiscalização",
    abas: [
      {
        rotulo: "Subsídio",
        href: "/subsidio/",
        resumo: "Quanto foi apurado de subsídio para cada linha, a quilometragem rodada e as glosas.",
        pronta: true,
      },
      {
        rotulo: "Fiscalização",
        href: "/fiscalizacao/",
        resumo: "Multas aplicadas às linhas e ônibus lacrados por consórcio.",
        pronta: true,
      },
    ],
  },
  {
    titulo: "Entenda os dados",
    abas: [
      {
        rotulo: "Glossário",
        href: "/glossario/",
        resumo: "O que significa cada sigla e cada termo, em linguagem simples.",
        pronta: true,
      },
      {
        rotulo: "Sobre os dados",
        href: "/sobre-os-dados/",
        resumo: "De onde vêm os dados, quando são atualizados e seus limites.",
        pronta: true,
      },
      {
        rotulo: "Como calculamos",
        href: "/como-calculamos/",
        resumo: "Como a página “Como está a sua linha?” calcula cada número e os rankings.",
        pronta: true,
      },
      {
        rotulo: "Política de Privacidade",
        href: "/privacidade/",
        resumo: "O que o site guarda sobre você (quase nada), o cadastro opcional e como pedir a exclusão.",
        pronta: true,
      },
      {
        rotulo: "Termos de Uso",
        href: "/termos/",
        resumo: "Regras simples de uso, a licença dos dados abertos e os limites das informações.",
        pronta: true,
      },
    ],
  },
];

// USO INTERNO: a aba da frota só entra no menu quando os dados internos existem neste computador
// (nunca no build da publicação, que roda no GitHub sem eles).
if (fs.existsSync(path.resolve(process.cwd(), "public", "dados", "interno", "frota.json"))) {
  grupos
    .find((g) => g.titulo === "Dinheiro e fiscalização")
    ?.abas.push({
      rotulo: "Frota (uso interno)",
      href: "/frota/",
      resumo: "Cada ônibus pela placa: cadastro, autuações, lacres e viagens. Só no computador do gabinete.",
      pronta: true,
    });
}

export const todasAsAbas: Aba[] = grupos.flatMap((g) => g.abas);

export function abaAtual(caminho: string): Aba | undefined {
  const normalizado = caminho.endsWith("/") ? caminho : `${caminho}/`;
  return todasAsAbas.find((a) => a.href === normalizado);
}
