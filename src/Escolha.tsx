import { Card } from '@astryxdesign/core/Card';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { List, ListItem } from '@astryxdesign/core/List';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';

export interface Opcao { rotulo: string; linha?: string; recomendada?: boolean; escolher: () => void }

/** Uma pergunta e suas respostas, uma por linha. */
export function Escolha({ titulo, porque, opcoes }: { titulo: string; porque?: string; opcoes: Opcao[] }) {
  return (
    <Card padding={4}>
      <VStack gap={3}>
        <VStack gap={1}>
          <Heading level={4} accessibilityLevel={3}>{titulo}</Heading>
          {porque ? <Text type="supporting" color="secondary">{porque}</Text> : null}
        </VStack>
        <List density="balanced" edge="outset">
          {opcoes.map((o, i) => (
            <ListItem
              key={o.rotulo} onClick={o.escolher} align="center"
              startContent={<Token label={String.fromCharCode(65 + i)} />}
              label={<HStack gap={2} vAlign="center"><Text>{o.rotulo}</Text>{o.recomendada ? <Token size="sm" color="cyan" label="Recomendado" /> : null}</HStack>}
              description={o.linha ? <Text type="supporting" color="secondary">{o.linha}</Text> : undefined}
            />
          ))}
        </List>
      </VStack>
    </Card>
  );
}
