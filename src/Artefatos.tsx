import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { AspectRatio } from '@astryxdesign/core/AspectRatio';
import { Button } from '@astryxdesign/core/Button';
import { ClickableCard } from '@astryxdesign/core/ClickableCard';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack, Layout, LayoutContent, LayoutHeader, VStack } from '@astryxdesign/core/Layout';
import { Markdown } from '@astryxdesign/core/Markdown';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { Thumbnail } from '@astryxdesign/core/Thumbnail';
import { Token } from '@astryxdesign/core/Token';
import { useEffect, useState } from 'react';
import type { Artefato, Retrato, Tarefa } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { Avatar } from './Avatar.tsx';
import { api, horario } from './util.ts';

const TIPOS = {
  pagina: { nome: 'Página', filtro: 'Páginas', cor: 'blue' },
  documento: { nome: 'Documento', filtro: 'Documentos', cor: 'green' },
  imagem: { nome: 'Imagem', filtro: 'Imagens', cor: 'purple' },
  diagrama: { nome: 'Diagrama', filtro: 'Diagramas', cor: 'orange' },
} as const;

/** Um id de projeto só com números seria lido como endereço IP; o `.p` evita isso (electron/protocolo.ts o retira). */
export const verArtefatoUrl = (projeto: string, id: string) => `artefato://${/^\d+$/.test(projeto) ? `${projeto}.p` : projeto}/${id}`;

export function Artefatos({ retrato, pedir }: { retrato: Retrato; pedir: Pedir }) {
  const projeto = retrato.workspace.id;
  const [filtro, setFiltro] = useState('todos');
  const [aberto, setAberto] = useState<string | null>(null);
  const lista = retrato.artefatos.filter((a) => filtro === 'todos' || a.tipo === filtro);
  const escolhido = retrato.artefatos.find((a) => a.id === aberto);
  return (
    <>
      <Layout
        height="fill" contentWidth={1100}
        header={
          <LayoutHeader hasDivider padding={3}>
            <HStack gap={4} vAlign="center" justify="between" wrap="wrap">
              <Text color="secondary">Páginas, documentos, diagramas e as fotos dos testes.</Text>
              <SegmentedControl label="Filtrar por tipo" size="sm" value={filtro} onChange={setFiltro}>
                <SegmentedControlItem value="todos" label="Todos" />
                {Object.entries(TIPOS).map(([v, t]) => <SegmentedControlItem key={v} value={v} label={t.filtro} />)}
              </SegmentedControl>
            </HStack>
          </LayoutHeader>
        }
        content={
          <LayoutContent padding={4}>
            {lista.length ? (
              <Grid columns={{ minWidth: 240 }} gap={3} align="start">
                {lista.map((a) => (
                  <ClickableCard key={a.id} label={`Abrir ${a.titulo}`} padding={3} onClick={() => setAberto(a.id)}>
                    <VStack gap={2}>
                      {a.tipo === 'imagem' ? (
                        <AspectRatio ratio={16 / 10} fit="cover"><img src={verArtefatoUrl(projeto, a.id)} alt="" loading="lazy" /></AspectRatio>
                      ) : null}
                      <HStack><Token size="sm" label={TIPOS[a.tipo].nome} color={TIPOS[a.tipo].cor} /></HStack>
                      <Text weight="medium">{a.titulo}</Text>
                      <Autoria a={a} tarefas={retrato.estado.tarefas} />
                    </VStack>
                  </ClickableCard>
                ))}
              </Grid>
            ) : retrato.artefatos.length ? (
              <EmptyState title="Nada deste tipo" description="Escolha outro filtro para ver o resto." />
            ) : (
              <EmptyState title="Nenhum artefato ainda" description="Aqui aparecem as coisas feitas para olhar: fotos dos testes no navegador, relatórios, páginas e diagramas que os agentes criarem." />
            )}
          </LayoutContent>
        }
      />
      {escolhido ? <Visor key={escolhido.id} a={escolhido} projeto={projeto} tarefas={retrato.estado.tarefas} pedir={pedir} fechar={() => setAberto(null)} /> : null}
    </>
  );
}

function Autoria({ a, tarefas }: { a: Artefato; tarefas: Tarefa[] }) {
  const tarefa = tarefas.find((t) => t.id === a.tarefa);
  return (
    <HStack gap={2} vAlign="center">
      <Avatar nome={a.autor} tamanho={24} />
      <VStack style={{ minWidth: 0 }}>
        <Text type="supporting" color="secondary">{a.autor || 'Autor desconhecido'}, {horario(Date.parse(a.em))}</Text>
        {a.tarefa ? <Text type="supporting" color="secondary" maxLines={1}>{tarefa ? `${a.tarefa}: ${tarefa.titulo}` : a.tarefa}</Text> : null}
      </VStack>
    </HStack>
  );
}

function Visor({ a, projeto, tarefas, pedir, fechar }: { a: Artefato; projeto: string; tarefas: Tarefa[]; pedir: Pedir; fechar: () => void }) {
  const [apagando, setApagando] = useState(false);
  return (
    <>
      <Dialog isOpen onOpenChange={(v) => { if (!v) fechar(); }} width="92vw" maxHeight="90dvh">
        <Layout
          header={<DialogHeader title={a.titulo} subtitle={TIPOS[a.tipo].nome} onOpenChange={fechar} hasDivider />}
          content={
            <LayoutContent>
              <VStack gap={3}>
                <HStack gap={3} vAlign="center" justify="between" wrap="wrap">
                  <Autoria a={a} tarefas={tarefas} />
                  <HStack gap={2}>
                    <Button size="sm" label="Mostrar arquivo" onClick={() => void pedir(api.mostrarArtefato(projeto, a.id))} />
                    <Button size="sm" variant="ghost" label="Apagar" onClick={() => setApagando(true)} />
                  </HStack>
                </HStack>
                <Conteudo a={a} projeto={projeto} pedir={pedir} />
              </VStack>
            </LayoutContent>
          }
        />
      </Dialog>
      <AlertDialog
        isOpen={apagando} onOpenChange={setApagando} title="Apagar este artefato?" description={`"${a.titulo}" será apagado do projeto. Não dá para desfazer.`}
        cancelLabel="Manter" actionLabel="Apagar" onAction={() => { setApagando(false); void pedir(api.removerArtefato(projeto, a.id)).then((ok) => { if (ok) fechar(); }); }}
      />
    </>
  );
}

function Conteudo({ a, projeto, pedir }: { a: Artefato; projeto: string; pedir: Pedir }) {
  // Páginas rodam script, mas numa origem isolada e sem rede (electron/protocolo.ts).
  if (a.tipo === 'pagina') {
    return <iframe title={a.titulo} sandbox="allow-scripts" src={verArtefatoUrl(projeto, a.id)} style={{ width: '100%', height: '65dvh', border: 'none', background: 'white' }} />;
  }
  if (a.tipo === 'imagem') return <Imagem src={verArtefatoUrl(projeto, a.id)} alt={a.titulo} />;
  return <Texto a={a} projeto={projeto} pedir={pedir} />;
}

/** Imagem remota num texto de IA poderia levar dados na URL: mostra só a descrição. */
const SemImagem = ({ alt }: { alt: string }) => <Text color="secondary">[imagem: {alt || 'sem descrição'}]</Text>;

function Texto({ a, projeto, pedir }: { a: Artefato; projeto: string; pedir: Pedir }) {
  const [texto, setTexto] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => { void pedir(api.lerArtefato(projeto, a.id).then(setTexto)).then((ok) => setFalhou(!ok)); }, [projeto, a.id, pedir]);
  if (falhou) return <Text color="secondary">Não consegui ler este artefato.</Text>;
  if (texto === null) return <VStack hAlign="center" padding={6}><Spinner size="lg" label="Abrindo" /></VStack>;
  return a.tipo === 'documento'
    ? <Markdown headingLevelStart={3} components={{ image: SemImagem }}>{texto}</Markdown>
    : <CodeBlock code={texto} title="Diagrama em Mermaid" width="100%" hasLanguageLabel={false} />;
}

function Imagem({ src, alt }: { src: string; alt: string }) {
  const [real, setReal] = useState(false);
  return (
    <VStack gap={2}>
      <HStack><Button size="sm" variant="ghost" label={real ? 'Ajustar à janela' : 'Ver em tamanho real'} onClick={() => setReal(!real)} /></HStack>
      <VStack isScrollable height="60dvh" hAlign="start">
        <img src={src} alt={alt} style={real ? { maxWidth: 'none', flexShrink: 0 } : { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
      </VStack>
    </VStack>
  );
}

/** Miniaturas das fotos de um roteiro, para o quadro. Clicar amplia. */
export function Fotos({ projeto, ids }: { projeto: string; ids: string[] }) {
  const [aberta, setAberta] = useState<number | null>(null);
  if (!ids.length) return null;
  return (
    <>
      <HStack gap={2} wrap="wrap">
        {ids.map((id, i) => <Thumbnail key={id} src={verArtefatoUrl(projeto, id)} alt="" label={`Foto ${i + 1}`} htmlLoading="lazy" onClick={() => setAberta(i)} />)}
      </HStack>
      {aberta !== null && ids[aberta] ? (
        <Dialog isOpen onOpenChange={(v) => { if (!v) setAberta(null); }} width="92vw" maxHeight="90dvh">
          <Layout
            header={<DialogHeader title={`Foto ${aberta + 1} de ${ids.length}`} onOpenChange={() => setAberta(null)} hasDivider />}
            content={<LayoutContent><Imagem key={ids[aberta]} src={verArtefatoUrl(projeto, ids[aberta])} alt={`Foto ${aberta + 1}`} /></LayoutContent>}
          />
        </Dialog>
      ) : null}
    </>
  );
}
