import { Icon } from '@astryxdesign/core/Icon';
import { HStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import type { Retrato } from '../core/tipos.ts';

const NOMES = ['Entender', 'Planejar', 'Construir', 'Entregar'];

/** Em que ponto o pedido atual está. 4 quer dizer que tudo foi entregue. */
export function etapa({ estado, quemPensa, arquitetoPensando }: Retrato): { em: number; contagem?: string } {
  if (quemPensa === 'facilitador' || estado.conduz || !estado.mensagens.length) return { em: 0 };
  const ultimo = estado.mensagens.findLast((m) => m.plano && m.plano.estado !== 'substituido')?.plano;
  if (!ultimo?.criadas) return { em: ultimo || estado.diagnostico || estado.resumo ? 1 : 0 };
  const tarefas = estado.tarefas.filter((t) => ultimo.criadas!.includes(t.id));
  const abertas = tarefas.filter((t) => t.status !== 'concluida' && t.status !== 'cancelada').length;
  if (abertas) return { em: 2, contagem: `${tarefas.length - abertas} de ${tarefas.length}` };
  const curso = estado.planos?.find((p) => p.id === tarefas.find((t) => t.plano)?.plano);
  if (curso?.estado === 'andamento' || curso?.estado === 'pronto') return { em: 3 };
  // Um pedido novo, ou um plano jogado fora, volta a planejar.
  return { em: arquitetoPensando || curso?.estado === 'descartado' || tarefas.every((t) => t.status === 'cancelada') ? 1 : 4 };
}

export function Etapas({ retrato, compacto }: { retrato: Retrato; compacto?: boolean }) {
  const { em, contagem } = etapa(retrato);
  return (
    <HStack gap={compacto ? 1 : 2} vAlign="center" wrap={compacto ? 'wrap' : undefined} role="img" aria-label={em > 3 ? 'Tudo entregue' : `Etapa atual: ${NOMES[em]}${contagem ? `, ${contagem}` : ''}`} className="etapas">
      {NOMES.map((n, i) => (
        <HStack key={n} gap={1} vAlign="center">
          {i < em ? <Icon icon="check" size="xsm" color="success" /> : null}
          <Text type="supporting" color={i === em ? 'accent' : 'secondary'} weight={i === em ? 'semibold' : 'normal'}>{n}{i === em && contagem ? ` ${contagem}` : ''}</Text>
          {i < NOMES.length - 1 ? <Icon icon="chevronRight" size="xsm" color="secondary" /> : null}
        </HStack>
      ))}
    </HStack>
  );
}
