// Movimento por horário de uma linha: média de embarques registrados no Jaé em cada hora, por tipo
// de dia, no mesmo gráfico de barras do painel, com "Ver dados" e "Baixar CSV". Embarque não é
// lotação: o texto nunca fala em ônibus cheio. Os números chegam prontos do robô (landing.py).
import { useState } from 'react';
import { LayoutGroup } from 'motion/react';
import CartaoR from '../graficos/CartaoR';
import Barras from '../graficos/Barras';
import Segmentos from './Segmentos';
import { TIPOS_DIA, numero, periodoBR } from '../../lib/landing-comum.js';

const PLURAL = { dia_util: ['dia útil', 'dias úteis'], sabado: ['sábado', 'sábados'], domingo: ['domingo', 'domingos'] };

export default function MovimentoLinha({ linha, movimento, periodo }) {
  const tipos = TIPOS_DIA.filter(t => Array.isArray(movimento?.[t.chave]));
  const [tipo, setTipo] = useState(tipos[0]?.chave);
  if (!tipos.length) return null;
  const atual = tipos.find(t => t.chave === tipo) ?? tipos[0];
  const valores = movimento[atual.chave];
  const dias = periodo?.dias?.[atual.chave];
  const porDia = valores.reduce((s, v) => s + v, 0);
  const pico = valores.indexOf(Math.max(...valores));
  const descricao =
    `Média de embarques por hora em ${dias ?? '—'} ${PLURAL[atual.chave][dias === 1 ? 0 : 1]}, ` +
    `${periodoBR(periodo)}: cerca de ${numero(porDia)} por dia, com mais embarques às ${pico}h. ` +
    'Conta quem passou o cartão ou o celular no validador; não mostra se o ônibus estava cheio.';
  return (
    <CartaoR
      titulo={`Embarques por hora na linha ${linha} (${atual.rotulo.toLowerCase()})`}
      descricao={descricao}
      tabela={{
        colunas: ['Hora', 'Embarques por hora (média)'],
        linhas: valores.map((v, h) => [`${h}h`, numero(v, 1)])
      }}
    >
      {tipos.length > 1 && (
        <LayoutGroup id={`movimento-${linha}`}>
          <Segmentos
            nome="tipo-dia"
            rotulo="Tipo de dia"
            opcoes={tipos.map(t => ({ valor: t.chave, rotulo: t.rotulo }))}
            valor={atual.chave}
            aoMudar={setTipo}
          />
        </LayoutGroup>
      )}
      <Barras key={atual.chave} rotulos={valores.map((_, h) => `${h}h`)} series={[{ nome: 'Embarques', valores }]} rotulosTopo altura={250} />
    </CartaoR>
  );
}
