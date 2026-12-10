// Gera public/dados/vivo/veiculos.json: a ficha técnica de cada carro (cartão "O carro" do mapa), SEM placa e SEM permissão.
// Fonte: cadastro de licenciamento da SMTR (rj-smtr.cadastro.veiculo_licenciamento_dia, dia mais recente) que o robô já baixa em
// dados-sensiveis/frota/frota.json. Este script lê só as colunas técnicas (id do carro, ano, carroceria, chassi, tecnologia,
// combustível, ar-condicionado, elevador, última vistoria) e descarta o resto; nada de pessoa nem de empresa vai para o site.
// Sem o arquivo de origem, não gera nada (o cartão mostra "sem ficha"). Campos que o cadastro não tem (lugares, USB, Wi-Fi) não existem aqui.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const origem = join(aqui, '..', '..', 'dados-sensiveis', 'frota', 'frota.json');
const destino = join(aqui, '..', 'public', 'dados', 'vivo', 'veiculos.json');

if (!existsSync(origem)) {
  console.log('veiculos.json: sem dados-sensiveis/frota/frota.json, nada a gerar.');
  process.exit(0);
}
const fonte = JSON.parse(readFileSync(origem, 'utf8'));
const c = Object.fromEntries(fonte.colunas.map((n, i) => [n, i]));
const tabelas = { carrocerias: [], chassis: [], tecnologias: [], combustiveis: [] };
const indice = (lista, valor) => {
  if (valor == null || valor === '') return -1;
  let i = lista.indexOf(valor);
  if (i < 0) i = lista.push(valor) - 1;
  return i;
};
const v = {};
let data = '';
for (const l of fonte.linhas) {
  if (l[c.modo] !== 'ONIBUS' || l[c.status] !== 'Licenciado') continue;
  data = l[c.data] > data ? l[c.data] : data;
  v[l[c.id_veiculo]] = [
    l[c.ano_fabricacao] ?? 0,
    indice(tabelas.carrocerias, l[c.carroceria]),
    indice(tabelas.chassis, l[c.nome_chassi]),
    indice(tabelas.tecnologias, l[c.tecnologia]),
    indice(tabelas.combustiveis, l[c.tipo_combustivel]),
    l[c.indicador_ar_condicionado] === true ? 1 : l[c.indicador_ar_condicionado] === false ? 0 : -1,
    l[c.indicador_elevador] === true ? 1 : l[c.indicador_elevador] === false ? 0 : -1,
    l[c.data_ultima_vistoria] ?? '',
  ];
}
mkdirSync(dirname(destino), { recursive: true });
writeFileSync(
  destino,
  `${JSON.stringify({
    fonte: 'SMTR, cadastro de licenciamento de veículos (rj-smtr.cadastro.veiculo_licenciamento_dia)',
    data,
    colunas: ['ano', 'carroceria', 'chassi', 'tecnologia', 'combustivel', 'ar', 'elevador', 'ultima_vistoria'],
    ...tabelas,
    v,
  })}\n`,
);
console.log(`veiculos.json: ${Object.keys(v).length} carros (cadastro de ${data}).`);
