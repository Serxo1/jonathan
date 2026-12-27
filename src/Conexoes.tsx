import { Button } from '@astryxdesign/core/Button';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Popover } from '@astryxdesign/core/Popover';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { useState } from 'react';
import type { Sistema } from './App.tsx';
import { Logo } from './Logo.tsx';
import marca from './logos/jonathan.png';

/** As assinaturas em uma linha. O detalhe abre ao clicar. */
export function Conexoes({ sistema, verEquipe }: { sistema: Sistema | null; verEquipe: () => void }) {
  const [aberto, setAberto] = useState(false);
  const lista = sistema?.provedores ?? [];
  const problemas = lista.filter((p) => p.problema).length;
  const resumo = !sistema ? 'Verificando conexões' : problemas ? `${problemas} de ${lista.length} conexões com problema` : 'Tudo conectado';
  return (
    <Popover
      isOpen={aberto} onOpenChange={setAberto}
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
          <Button size="sm" label="Ver cotas e modelos" onClick={() => { setAberto(false); verEquipe(); }} />
        </VStack>
      }>
      <Button variant="ghost" label={`Conexões: ${resumo}`} style={{ width: '100%', containerType: 'inline-size' }}>
        <HStack gap={2} vAlign="center" style={{ width: '100cqi' }}>
          <img src={marca} alt="" width={24} height={24} />
          <StackItem size="fill" style={{ minWidth: 0, textAlign: 'start' }}><Text maxLines={1}>Jonathan <Text as="span" type="supporting" color="secondary">{problemas ? 'sem conexão' : sistema ? '' : 'verificando'}</Text></Text></StackItem>
          {problemas ? null : lista.map((p) => <Logo key={p.id} de={p.id === 'agy' ? 'antigravity' : 'claude'} />)}
          <StatusDot variant={!sistema ? 'neutral' : problemas ? 'error' : 'success'} label="" />
        </HStack>
      </Button>
    </Popover>
  );
}
