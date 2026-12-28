import { HoverCard } from '@astryxdesign/core/HoverCard';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import type { ReactNode } from 'react';
import { somar } from '../core/precos.ts';
import type { Estado, Gasto } from '../core/tipos.ts';

export const dolares = (n: number) => (n > 0 && n < 0.01 ? 'menos de US$ 0,01' : `US$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export const tokens = (n: number) => `${n.toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })} tokens`;

/** Tudo o que o projeto já usou: as tarefas e a conversa com o arquiteto e o facilitador. */
export const gastoDoProjeto = (e: Estado) => somar(e.gastoConversa, ...e.tarefas.map((t) => t.gasto));

function Parcela({ nome, valor }: { nome: string; valor: string }) {
  return <HStack gap={4} hAlign="between"><Text type="supporting" color="secondary">{nome}</Text><Text type="supporting" hasTabularNumbers>{valor}</Text></HStack>;
}

/** O valor em uma linha. Ao passar o mouse, de onde ele vem. */
export function ComGasto({ gasto, estado, children }: { gasto: Gasto; /** Para separar a conversa das tarefas. */ estado?: Estado; children: ReactNode }) {
  const tarefas = estado && somar(...estado.tarefas.map((t) => t.gasto));
  return (
    <HoverCard placement="above" delay={150} hasHoverIndication={false} label="De onde vem este valor" content={
      <VStack gap={3} style={{ width: 250 }}>
        {estado ? (
          <VStack gap={1}>
            <Parcela nome="Conversa e planejamento" valor={dolares(estado.gastoConversa?.usd ?? 0)} />
            <Parcela nome={`Tarefas (${estado.tarefas.filter((t) => t.gasto).length})`} valor={dolares(tarefas?.usd ?? 0)} />
          </VStack>
        ) : null}
        <VStack gap={1}>
          <Parcela nome="Lido" valor={tokens(gasto.entrada)} />
          <Parcela nome="Lido de novo, mais barato" valor={tokens(gasto.cache)} />
          <Parcela nome="Escrito" valor={tokens(gasto.saida)} />
        </VStack>
        <Text type="supporting" color="secondary">Você não paga isto: já está na sua assinatura. É quanto custaria pela API.</Text>
        {gasto.semPreco ? <Text type="supporting" color="secondary">{`${tokens(gasto.semPreco)} de um modelo sem preço conhecido ficaram fora do valor.`}</Text> : null}
        {estado?.gastoDesde ? <Text type="supporting" color="secondary">{`Contado desde ${new Date(estado.gastoDesde).toLocaleDateString('pt-BR')}.`}</Text> : null}
      </VStack>
    }>{children}</HoverCard>
  );
}
