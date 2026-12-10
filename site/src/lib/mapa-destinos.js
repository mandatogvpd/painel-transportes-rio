// "Como chegar": os lugares que mais gente procura no Rio. Coordenadas de referência (entrada principal ou ponto de acesso),
// conferidas no mapa aberto; servem só para centralizar o mapa e achar as linhas e estações mais perto (o painel não traça rota
// de porta a porta). Peças puras, testadas em tests/mapa-destinos.test.mjs.
export const DESTINOS = [
  { id: "maracana", nome: "Maracanã", nota: "Estádio do Maracanã", lat: -22.9121, lon: -43.2302 },
  { id: "galeao", nome: "Aeroporto do Galeão", nota: "Aeroporto Internacional Tom Jobim (Galeão)", lat: -22.81, lon: -43.2506 },
  { id: "santos-dumont", nome: "Aeroporto Santos Dumont", nota: "Aeroporto Santos Dumont, no Centro", lat: -22.9105, lon: -43.1631 },
  { id: "novo-rio", nome: "Rodoviária Novo Rio", nota: "Rodoviária Novo Rio, em Santo Cristo", lat: -22.896, lon: -43.2096 },
  { id: "cristo", nome: "Cristo Redentor", nota: "Trem do Corcovado, no Cosme Velho (subida para o Cristo)", lat: -22.9406, lon: -43.1888 },
  { id: "pao-de-acucar", nome: "Pão de Açúcar", nota: "Bondinho do Pão de Açúcar, na Praia Vermelha (Urca)", lat: -22.9519, lon: -43.1654 },
  { id: "engenhao", nome: "Engenhão", nota: "Estádio Nilton Santos (Engenhão), no Engenho de Dentro", lat: -22.8935, lon: -43.2923 },
  { id: "sao-januario", nome: "São Januário", nota: "Estádio de São Januário, em Vasco da Gama", lat: -22.8905, lon: -43.2271 },
  { id: "sambodromo", nome: "Sambódromo", nota: "Sambódromo (Passarela do Samba), no Centro", lat: -22.9114, lon: -43.1966 },
  { id: "uerj", nome: "UERJ", nota: "Universidade do Estado do Rio de Janeiro, no Maracanã", lat: -22.9117, lon: -43.2362 },
  { id: "ufrj", nome: "UFRJ (Fundão)", nota: "Cidade Universitária da UFRJ, na Ilha do Fundão", lat: -22.8587, lon: -43.2309 },
  { id: "copacabana", nome: "Praia de Copacabana", nota: "Praia de Copacabana (Posto 4)", lat: -22.9711, lon: -43.1822 },
  { id: "ipanema", nome: "Praia de Ipanema", nota: "Praia de Ipanema (Posto 9)", lat: -22.9867, lon: -43.2036 },
  { id: "lapa", nome: "Lapa", nota: "Arcos da Lapa, no Centro", lat: -22.9133, lon: -43.1797 },
  { id: "museu-do-amanha", nome: "Museu do Amanhã / Praça Mauá", nota: "Museu do Amanhã, na Praça Mauá", lat: -22.8944, lon: -43.1799 },
  { id: "quinta", nome: "Quinta da Boa Vista", nota: "Parque e Museu Nacional, em São Cristóvão", lat: -22.9059, lon: -43.2243 },
  { id: "jardim-botanico", nome: "Jardim Botânico", nota: "Jardim Botânico do Rio (entrada da Rua Jardim Botânico)", lat: -22.9675, lon: -43.2247 },
];

const sem = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Filtra por nome ou descrição (sem acento). */
export function filtrarDestinos(texto, lista = DESTINOS) {
  const t = sem(texto).trim();
  return t ? lista.filter((d) => sem(d.nome).includes(t) || sem(d.nota).includes(t)) : lista;
}

/** Estações (metrô, trem, VLT, barcas, BRT) mais perto de um lugar: [{ nome, modo, metros }] até `limiteM`. `estacoes`: de indexarEstacoes. */
export function estacoesPerto(estacoes, lat, lon, distancia, { limiteM = 1200, max = 4 } = {}) {
  const vistos = new Set();
  return (estacoes ?? [])
    .map((e) => ({ nome: e.nome, modo: e.modo, centro: e.centro, metros: distancia(lat, lon, e.centro[1], e.centro[0]) }))
    .filter((e) => e.metros <= limiteM)
    .sort((a, b) => a.metros - b.metros)
    .filter((e) => {
      const k = `${e.modo}|${e.nome}`;
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    })
    .slice(0, max);
}
