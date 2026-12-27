import { Button } from '@astryxdesign/core/Button';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Popover } from '@astryxdesign/core/Popover';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import type { Sistema } from './App.tsx';
import { Logo } from './Logo.tsx';

/** As assinaturas em uma linha. O detalhe abre ao clicar. */
export function Conexoes({ sistema, recolhido, verEquipe }: { sistema: Sistema | null; recolhido: boolean; verEquipe: () => void }) {
  const lista = sistema?.provedores ?? [];
  const problemas = lista.filter((p) => p.problema).length;
  const resumo = !sistema ? 'Verificando conexões' : problemas ? `${problemas} de ${lista.length} conexões com problema` : 'Tudo conectado';
  return (
    <Popover
      label="Conexões" placement="above" width={300}
      content={
        <VStack gap={4}>
          {lista.map((p) => (
            <HStack key={p.id} gap={3} vAlign="start">
              <Logo de={p.id === 'agy' ? 'antigravity' : 'claude'} tamanho={20} />
              <VStack gap={0.5}>
                <Text weight="medium">{p.nome}</Text>
                <HStack gap={2} vAlign="center"><StatusDot variant={p.problema ? 'error' : 'success'} label="" /><Text type="supporting" color="secondary">{p.problema ?? `Conectado, versão ${p.versao}`}</Text></HStack>
              </VStack>
            </HStack>
          ))}
          <Button size="sm" label="Ver cotas e modelos" onClick={verEquipe} />
        </VStack>
      }>
      <Button
        variant="ghost" size="sm" label={`Conexões: ${resumo}`} isIconOnly={recolhido}
        icon={recolhido ? <StatusDot variant={!sistema ? 'neutral' : problemas ? 'error' : 'success'} label="" /> : undefined}>
        {recolhido ? undefined : (
          <HStack gap={3} vAlign="center">
            {lista.map((p) => <HStack key={p.id} gap={1.5} vAlign="center"><Logo de={p.id === 'agy' ? 'antigravity' : 'claude'} /><StatusDot variant={p.problema ? 'error' : 'success'} label="" /></HStack>)}
            <Text type="supporting" color="secondary">{problemas ? 'Ver problema' : sistema ? 'Conectado' : 'Verificando'}</Text>
          </HStack>
        )}
      </Button>
    </Popover>
  );
}
