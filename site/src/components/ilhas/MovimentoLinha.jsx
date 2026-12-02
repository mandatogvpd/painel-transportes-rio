// Movimento por horário: média de embarques registrados no Jaé em cada hora, por tipo de dia, no
// mesmo gráfico de barras do painel (com a linha de trajetória e o pico e o vale marcados), com
// "Ver dados" e "Baixar CSV". Serve para uma linha (página da linha) e para a cidade inteira
// (página inicial). Embarque não é lotação: o texto nunca fala em ônibus cheio. Os números chegam
// prontos do robô (landing.py).
import { useState } from 'react';
import { LayoutGroup } from 'motion/react';
import CartaoR from '../graficos/CartaoR';
import Barras from '../graficos/Barras';
import Segmentos from './Segmentos';
import { TIPOS_DIA, numero, periodoBR } from '../../lib/landing-comum.js';

const PLURAL = { dia_util: ['dia útil', 'dias úteis'], sabado: ['sábado', 'sábados'], domingo: ['domingo', 'domingos'] };
const NUM = { dia_util: 'Num dia útil', sabado: 'Num sábado', domingo: 'Num domingo ou feriado' };

/**
 * linha: código da linha (página da linha) ou vazio (cidade inteira).
 * onde: como o título nomeia o recorte, ex.: "na linha 323" ou "nos ônibus da cidade".
 */
export default function MovimentoLinha({ linha = '', onde, movimento, periodo }) {
  const tipos = TIPOS_DIA.filter(t => Array.isArray(movimento?.[t.chave]));
  const [tipo, setTipo] = useState(tipos[0]?.chave);
  if (!tipos.length) return null;
  const atual = tipos.find(t => t.chave === tipo) ?? tipos[0];
  const valores = movimento[atual.chave];
  const dias = periodo?.dias?.[atual.chave];
  const porDia = valores.reduce((s, v) => s + v, 0);
  const pico = valores.indexOf(Math.max(...valores));
  const lugar = onde ?? `na linha ${linha}`;
  const descricao =
    `${NUM[atual.chave]}, são em média ${numero(porDia)} embarques ${lugar}. ` +
    `A hora com mais gente entrando é ${pico === 1 ? 'a 1h' : `às ${pico}h`}. ` +
    `Média de ${dias ?? '—'} ${PLURAL[atual.chave][dias === 1 ? 0 : 1]}, ${periodoBR(periodo)}. ` +
    'Conta quem passou o cartão ou o celular na catraca; não diz se o ônibus estava lotado.';
  return (
    <CartaoR
      titulo={`A que horas mais gente embarca ${lugar}`}
      descricao={descricao}
      tabela={{
        colunas: ['Hora', 'Embarques por hora (média)'],
        linhas: valores.map((v, h) => [`${h}h`, numero(v, 1)])
      }}
    >
      {tipos.length > 1 && (
        <LayoutGroup id={`movimento-${linha || 'cidade'}`}>
          <Segmentos
            nome={`tipo-dia-${linha || 'cidade'}`}
            rotulo="Tipo de dia"
            opcoes={tipos.map(t => ({ valor: t.chave, rotulo: t.rotulo }))}
            valor={atual.chave}
            aoMudar={setTipo}
          />
        </LayoutGroup>
      )}
      <Barras key={atual.chave} rotulos={valores.map((_, h) => `${h}h`)} series={[{ nome: 'Embarques por hora', valores }]} formato="inteiro" altura={260} />
    </CartaoR>
  );
}
