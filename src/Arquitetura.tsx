import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack, Layout, LayoutContent, LayoutHeader, LayoutPanel, VStack } from '@astryxdesign/core/Layout';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { Table } from '@astryxdesign/core/Table';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { Toolbar } from '@astryxdesign/core/Toolbar';
import { useId, useState, type CSSProperties } from 'react';
import { organizar, type Caixa, type Desenho } from '../core/arquitetura.ts';
import type { Arquitetura as Documento, Componente, Retrato } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { api } from './util.ts';

const TIPOS: Record<Componente['tipo'], string> = { interface: 'Interface', servico: 'Serviço', dados: 'Dados', fila: 'Fila', externo: 'Serviço externo', infra: 'Infraestrutura' };
const ESTADOS: Record<Componente['estado'], { nome: string; explica: string; cor: 'green' | 'blue' | 'gray' }> = {
  existe: { nome: 'Existe', explica: 'Já existe', cor: 'green' },
  proposto: { nome: 'Proposto', explica: 'Proposto para agora', cor: 'blue' },
  futuro: { nome: 'Futuro', explica: 'Só mais tarde', cor: 'gray' },
};
const CONTORNO: Record<Componente['estado'], CSSProperties> = {
  existe: { fill: 'var(--color-background-card)', stroke: 'var(--color-text-secondary)', strokeWidth: 1.5 },
  proposto: { fill: 'var(--color-background-card)', stroke: 'var(--color-accent)', strokeWidth: 1.5, strokeDasharray: '7 4' },
  futuro: { fill: 'var(--color-background-muted)', stroke: 'var(--color-text-secondary)', strokeWidth: 1.5, strokeDasharray: '2 4' },
};
/** Acima disto os rótulos se amontoam: só aparecem os da caixa escolhida. */
const MUITAS_LIGACOES = 14;

const letra = (tamanho: 'base' | 'sm' | 'xs', cor: 'primary' | 'secondary' = 'primary'): CSSProperties =>
  ({ fontSize: `var(--font-size-${tamanho})`, fill: `var(--color-text-${cor})`, fontFamily: 'var(--font-family-body)' });

function No({ c, caixa, escolhida, escolher }: { c: Componente; caixa: Caixa; escolhida: boolean; escolher: () => void }) {
  const [foco, setFoco] = useState(false);
  return (
    <g
      role="button" tabIndex={0} aria-pressed={escolhida} aria-label={`${c.nome}, ${TIPOS[c.tipo]}, ${ESTADOS[c.estado].explica.toLowerCase()}`}
      onClick={escolher} onFocus={() => setFoco(true)} onBlur={() => setFoco(false)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); escolher(); } }}
      style={{ cursor: 'pointer', outline: 'none' }}
    >
      <title>{[c.nome, c.tecnologia].filter(Boolean).join(': ')}</title>
      {escolhida || foco ? (
        <rect x={caixa.x - 4} y={caixa.y - 4} width={caixa.largura + 8} height={caixa.altura + 8}
          style={{ fill: 'none', stroke: 'var(--color-accent)', strokeWidth: escolhida ? 3 : 1.5, rx: 'var(--radius-container)' }} />
      ) : null}
      <rect x={caixa.x} y={caixa.y} width={caixa.largura} height={caixa.altura} style={{ ...CONTORNO[c.estado], rx: 'var(--radius-element)' }} />
      {/* O <svg> interno recorta o que passar da caixa (letras largas, outros alfabetos). */}
      <svg x={caixa.x + 10} y={caixa.y} width={caixa.largura - 20} height={caixa.altura}>
        <text y={17} style={letra('xs', 'secondary')}>{TIPOS[c.tipo]}</text>
        {caixa.linhasNome.map((l, i) => <text key={i} y={36 + 18 * i} style={{ ...letra('base'), fontWeight: 'var(--font-weight-semibold)' }}>{l}</text>)}
        <text y={36 + 18 * caixa.linhasNome.length} style={letra('sm', 'secondary')}>{caixa.tecnologia}</text>
      </svg>
    </g>
  );
}

function Diagrama({ d, porId, escolhida, escolher }: { d: Desenho; porId: Map<string, Componente>; escolhida?: string; escolher: (id: string) => void }) {
  const marca = useId();
  const destacado = (t: Desenho['tracos'][number]) => t.de === escolhida || t.para === escolhida;
  // As ligações da caixa escolhida são pintadas por último, por cima das outras.
  const tracos = [...d.tracos].sort((a, b) => Number(destacado(a)) - Number(destacado(b)));
  const cor = (d: boolean) => (d ? 'var(--color-accent)' : 'var(--color-text-secondary)');
  return (
    <svg width={d.largura} height={d.altura} viewBox={`0 0 ${d.largura} ${d.altura}`} role="group" aria-label="Diagrama da arquitetura" style={{ flexShrink: 0, margin: 'auto' }}>
      <defs>
        {[false, true].map((x) => (
          <marker key={String(x)} id={`${marca}${x}`} viewBox="0 0 8 8" refX={8} refY={4} markerWidth={8} markerHeight={8} orient="auto" markerUnits="userSpaceOnUse">
            <path d="M0,0 L8,4 L0,8 Z" style={{ fill: cor(x) }} />
          </marker>
        ))}
      </defs>
      {tracos.map((t, i) => (
        <polyline key={i} points={t.pontos.map((p) => p.join(',')).join(' ')} markerEnd={`url(#${marca}${destacado(t)})`}
          style={{ fill: 'none', stroke: cor(destacado(t)), strokeWidth: destacado(t) ? 2 : 1, opacity: escolhida && !destacado(t) ? 0.35 : 1 }}>
          <title>{`${porId.get(t.de)?.nome} → ${porId.get(t.para)?.nome}${t.rotulo ? `: ${t.rotulo}` : ''}`}</title>
        </polyline>
      ))}
      {d.caixas.map((caixa) => <No key={caixa.id} c={porId.get(caixa.id)!} caixa={caixa} escolhida={caixa.id === escolhida} escolher={() => escolher(caixa.id)} />)}
      {tracos.filter((t) => t.rotulo && (destacado(t) || d.tracos.length <= MUITAS_LIGACOES)).map((t, i) => (
        <text key={i} x={t.texto.x} y={t.texto.y} textAnchor={t.texto.ancora}
          style={{ ...letra('xs', destacado(t) ? 'primary' : 'secondary'), stroke: 'var(--color-background-surface)', strokeWidth: 3, paintOrder: 'stroke', pointerEvents: 'none' }}>
          {t.rotulo.length > 18 ? `${t.rotulo.slice(0, 17)}…` : t.rotulo}
        </text>
      ))}
    </svg>
  );
}

function Legenda() {
  return (
    <HStack gap={4} vAlign="center" wrap="wrap">
      {(Object.keys(ESTADOS) as Componente['estado'][]).map((e) => (
        <HStack key={e} gap={1.5} vAlign="center">
          <svg width={28} height={16} aria-hidden="true"><rect x={1} y={1} width={26} height={14} style={{ ...CONTORNO[e], rx: 'var(--radius-inner)' }} /></svg>
          <Text type="supporting" color="secondary">{ESTADOS[e].explica}</Text>
        </HStack>
      ))}
      <Text type="supporting" color="secondary">A seta vai de quem chama para quem recebe. Clique em uma caixa para ver o porquê.</Text>
    </HStack>
  );
}

function Detalhe({ c, doc, fechar }: { c: Componente; doc: Documento; fechar: () => void }) {
  const nome = (id: string) => doc.componentes.find((x) => x.id === id)?.nome ?? id;
  const ligacoes = doc.ligacoes.filter((l) => l.de === c.id || l.para === c.id);
  return (
    <VStack gap={4}>
      <HStack gap={2} vAlign="center" hAlign="between">
        <HStack gap={2} vAlign="center"><Token size="sm" color={ESTADOS[c.estado].cor} label={ESTADOS[c.estado].nome} /><Text type="supporting" color="secondary">{TIPOS[c.tipo]}</Text></HStack>
        <Button label="Fechar" size="sm" variant="ghost" onClick={fechar} />
      </HStack>
      <VStack gap={1}>
        <Heading level={3} accessibilityLevel={2}>{c.nome}</Heading>
        <Text color="secondary">{c.tecnologia}</Text>
      </VStack>
      <MetadataList label={{ position: 'top' }}>
        {c.responsabilidade ? <MetadataListItem label="O que faz">{c.responsabilidade}</MetadataListItem> : null}
        {c.porque ? <MetadataListItem label="Por que esta escolha">{c.porque}</MetadataListItem> : null}
        {c.alternativa ? <MetadataListItem label="Alternativa">{c.alternativa}</MetadataListItem> : null}
        {ligacoes.length ? (
          <MetadataListItem label="Ligações">
            <VStack gap={1}>
              {ligacoes.map((l, i) => <Text key={i}>{`${l.de === c.id ? `Chama ${nome(l.para)}` : `É chamado por ${nome(l.de)}`}${l.rotulo ? `: ${l.rotulo}` : ''}`}</Text>)}
            </VStack>
          </MetadataListItem>
        ) : null}
      </MetadataList>
    </VStack>
  );
}

export function Arquitetura({ retrato, pedir, irAoArquiteto }: { retrato: Retrato; pedir: Pedir; irAoArquiteto: () => void }) {
  const doc = retrato.estado.arquitetura;
  const [escolhida, setEscolhida] = useState<string>();

  if (!doc) {
    return (
      <VStack height="100%" vAlign="center" hAlign="center">
        <EmptyState title="Ainda não há desenho de arquitetura" description="Converse com o arquiteto. Ele desenha as partes do sistema e explica o porquê de cada tecnologia."
          actions={<Button label="Falar com o arquiteto" variant="primary" onClick={irAoArquiteto} />} />
      </VStack>
    );
  }
  const porId = new Map(doc.componentes.map((c) => [c.id, c]));
  const selecionado = escolhida ? porId.get(escolhida) : undefined;

  return (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider padding={3}>
          <Toolbar
            label="Ações da arquitetura" gap={2}
            startContent={<Text color="secondary">Cada tecnologia e o porquê dela, atualizado pelo arquiteto.</Text>}
            endContent={<Button label="Mostrar arquivo" onClick={() => void pedir(api.mostrarArquivo(retrato.workspace.id, 'arquitetura'))} />}
          />
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={4}>
          <VStack gap={5}>
            {doc.visao ? <Text>{doc.visao}</Text> : null}
            <VStack gap={2}>
              <Legenda />
              <Card padding={2} style={{ display: 'flex', overflow: 'auto', maxHeight: '70vh', flexShrink: 0 }}>
                <Diagrama d={organizar(doc)} porId={porId} escolhida={selecionado?.id} escolher={setEscolhida} />
              </Card>
            </VStack>
            <VStack gap={2}>
              <Heading level={4} accessibilityLevel={2}>Tecnologias</Heading>
              <Table<Componente & Record<string, unknown>>
                data={doc.componentes as (Componente & Record<string, unknown>)[]} idKey="id" verticalAlign="top"
                columns={[
                  { key: 'nome', header: 'Componente', renderCell: (c) => <Button label={c.nome} variant="ghost" size="sm" onClick={() => setEscolhida(c.id)} /> },
                  { key: 'tecnologia', header: 'Tecnologia' },
                  { key: 'porque', header: 'Por quê' },
                  { key: 'alternativa', header: 'Alternativa' },
                  { key: 'estado', header: 'Estado', renderCell: (c) => <Token size="sm" color={ESTADOS[c.estado].cor} label={ESTADOS[c.estado].nome} /> },
                ]}
              />
            </VStack>
            {doc.riscos.length ? (
              <VStack gap={2}>
                <Heading level={4} accessibilityLevel={2}>Riscos</Heading>
                <Table data={doc.riscos.map((r, i) => ({ ...r, i }))} idKey="i" verticalAlign="top" columns={[{ key: 'risco', header: 'O que pode dar errado' }, { key: 'mitigacao', header: 'O que fazer' }]} />
              </VStack>
            ) : null}
            {doc.evolucao.length ? (
              <VStack gap={2}>
                <Heading level={4} accessibilityLevel={2}>Quando mudar o desenho</Heading>
                <Table data={doc.evolucao.map((e, i) => ({ ...e, i }))} idKey="i" verticalAlign="top" columns={[{ key: 'sinal', header: 'Se isto acontecer' }, { key: 'mudanca', header: 'Faça esta mudança' }]} />
              </VStack>
            ) : null}
          </VStack>
        </LayoutContent>
      }
      end={selecionado ? (
        <LayoutPanel hasDivider width={360} padding={4} label={`Detalhes de ${selecionado.nome}`} role="complementary">
          <Detalhe c={selecionado} doc={doc} fechar={() => setEscolhida(undefined)} />
        </LayoutPanel>
      ) : undefined}
    />
  );
}
