// Menu do painel. Cada item é uma aba (página). `pronta: false` mostra o selo "em construção".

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
        href: "/",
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
    ],
  },
  {
    titulo: "Uso",
    abas: [
      {
        rotulo: "Mapa de calor",
        href: "/mapa-de-calor/",
        resumo: "Onde as pessoas embarcam, com filtro de datas, bairro, região e AP.",
        pronta: false,
      },
      {
        rotulo: "Demanda e horários de pico",
        href: "/demanda/",
        resumo: "Quantos embarques cada linha tem e em que horas do dia.",
        pronta: false,
      },
      {
        rotulo: "Gratuidade e integração",
        href: "/gratuidade-e-integracao/",
        resumo: "Quais linhas têm mais gratuidades e onde as pessoas mais fazem baldeação.",
        pronta: false,
      },
      {
        rotulo: "BRT",
        href: "/brt/",
        resumo: "Embarques em cada estação do BRT, nos horários de pico.",
        pronta: false,
      },
    ],
  },
  {
    titulo: "Dinheiro e fiscalização",
    abas: [
      {
        rotulo: "Subsídio",
        href: "/subsidio/",
        resumo: "Quanto a Prefeitura paga a cada linha e quanto foi descontado.",
        pronta: false,
      },
      {
        rotulo: "Fiscalização",
        href: "/fiscalizacao/",
        resumo: "Multas aplicadas às linhas e ônibus lacrados por consórcio.",
        pronta: false,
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
    ],
  },
];

export const todasAsAbas: Aba[] = grupos.flatMap((g) => g.abas);

export function abaAtual(caminho: string): Aba | undefined {
  const normalizado = caminho.endsWith("/") ? caminho : `${caminho}/`;
  return todasAsAbas.find((a) => a.href === normalizado || (a.href === "/" && normalizado === "/"));
}
