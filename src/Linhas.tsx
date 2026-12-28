import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { Children, type ReactNode } from 'react';
import type { FolderIcon } from '@heroicons/react/24/outline';

/** Um assunto por cartão, uma opção por linha. */
export function Grupo({ titulo, fim, children }: { titulo?: string; fim?: ReactNode; children: ReactNode }) {
  return (
    <VStack gap={2}>
      {titulo ? <HStack vAlign="center" hAlign="between"><Text type="label">{titulo}</Text>{fim}</HStack> : null}
      <Card variant="muted" padding={0}>
        {Children.toArray(children).map((c, i) => <VStack key={i}>{i ? <Divider /> : null}{c}</VStack>)}
      </Card>
    </VStack>
  );
}

/** Nome e explicação à esquerda, controle à direita. O controle esconde o próprio rótulo, porque a linha já o mostra. */
export function Linha({ icone, inicio, nome, explica, children }: { icone?: typeof FolderIcon; inicio?: ReactNode; nome: ReactNode; explica?: ReactNode; children?: ReactNode }) {
  return (
    <HStack gap={3} vAlign="center" padding={3}>
      {inicio ?? (icone ? <Icon icon={icone} size="sm" color="secondary" /> : null)}
      <StackItem size="fill" style={{ minWidth: 0 }}>
        <VStack gap={0.5}>
          <Text>{nome}</Text>
          {explica ? <Text type="supporting" color="secondary">{explica}</Text> : null}
        </VStack>
      </StackItem>
      {children ? <HStack gap={2} vAlign="center" style={{ flexShrink: 0 }}>{children}</HStack> : null}
    </HStack>
  );
}
