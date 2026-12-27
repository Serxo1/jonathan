import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack, Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import type { DecisaoProposta, Retrato } from '../core/tipos.ts';
import { ABORDAGENS } from './util.ts';

export function CartaoDecisao({ d, aoDecidir }: { d: DecisaoProposta; aoDecidir?: (aceita: boolean) => void }) {
  return (
    <Card>
      <VStack gap={3}>
        <VStack gap={1}>
          <Text type="supporting" color="secondary">{d.titulo}</Text>
          <HStack gap={2} vAlign="center" wrap="wrap"><Heading level={4}>{d.escolha}</Heading><Token size="sm" label={ABORDAGENS[d.abordagem]} /></HStack>
        </VStack>
        <Text>{d.motivo}</Text>
        <MetadataList>
          <MetadataListItem label="Para quê">{d.necessidade}</MetadataListItem>
          <MetadataListItem label="Custo">{d.custo}</MetadataListItem>
          <MetadataListItem label="Rever quando">{d.quandoRever}</MetadataListItem>
          {d.alternativas.map((a) => <MetadataListItem key={a.nome} label={a.nome}>{a.quando}</MetadataListItem>)}
        </MetadataList>
        {d.fontes.length ? (
          <HStack gap={3} wrap="wrap">
            {d.fontes.filter((f) => URL.canParse(f)).map((f) => <Link key={f} href={f} isExternalLink newTabLabel="(abre no navegador)">{new URL(f).hostname}</Link>)}
          </HStack>
        ) : null}
        {d.estado === 'proposta' && aoDecidir ? (
          <HStack gap={2}>
            <Button label="Aceitar" variant="primary" onClick={() => aoDecidir(true)} />
            <Button label="Recusar" onClick={() => aoDecidir(false)} />
          </HStack>
        ) : <Text type="supporting" color="secondary">{d.estado === 'aceita' ? `Aceita, em .jonathan/decisoes/${d.arquivo}` : d.estado === 'recusada' ? 'Recusada' : 'Esperando você na conversa'}</Text>}
      </VStack>
    </Card>
  );
}

export function Decisoes({ retrato }: { retrato: Retrato }) {
  const todas = retrato.estado.mensagens.flatMap((m) => m.decisoes ?? []).reverse();
  return (
    <Layout
      height="fill" contentWidth={820}
      content={
        <LayoutContent padding={4}>
          {todas.length ? <VStack gap={4}>{todas.map((d, i) => <CartaoDecisao key={i} d={d} />)}</VStack>
            : <EmptyState title="Nenhuma decisão ainda" description="Cada escolha de arquitetura fica registrada aqui, com o motivo e o sinal para rever." />}
        </LayoutContent>
      }
    />
  );
}
