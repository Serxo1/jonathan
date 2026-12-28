import { Button } from '@astryxdesign/core/Button';
import { ClickableCard } from '@astryxdesign/core/ClickableCard';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack, Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import type { Retrato, Workspace } from '../core/tipos.ts';
import { Avatar } from './Avatar.tsx';
import { responsavel } from './Cursores.tsx';
import { dolares, gastoDoProjeto } from './Gasto.tsx';
import { Etapas } from './Etapas.tsx';
import { doProjeto, Ponto } from './Sinal.tsx';
import { situacao } from './Topo.tsx';

const ORDEM = { pendente: 0, rodando: 1, terminou: 2 } as const;
const limpar = (t: string) => t.replace(/[#*`>_]|\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

/** Todos os projetos de uma vez, com o que espera a pessoa em primeiro lugar. */
export function Geral({ lista, retratos, abrir, novo }: { lista: Workspace[]; retratos: Record<string, Retrato>; abrir: (w: Workspace) => void; novo: () => void }) {
  const itens = lista.map((w) => ({ w, r: retratos[w.id], s: doProjeto(retratos[w.id]) }))
    .sort((a, b) => (a.s ? ORDEM[a.s.cor] : 3) - (b.s ? ORDEM[b.s.cor] : 3));
  const conta = (cor: keyof typeof ORDEM) => itens.filter((i) => i.s?.cor === cor).length;
  const partes = [conta('pendente') && `${conta('pendente')} esperando você`, conta('rodando') && `${conta('rodando')} trabalhando`, conta('terminou') && `${conta('terminou')} com novidade`].filter(Boolean);
  return (
    <Layout height="fill" contentWidth={1100} content={
      <LayoutContent padding={6}>
        <VStack gap={5}>
          <HStack vAlign="center" hAlign="between">
            <VStack gap={1}>
              <Heading level={2} accessibilityLevel={1}>Seus projetos</Heading>
              <Text color="secondary">{partes.join(', ') || 'Tudo tranquilo.'}</Text>
            </VStack>
            <Button label="Abrir projeto" onClick={novo} />
          </HStack>
          <Grid columns={{ minWidth: 340 }} gap={3}>
            {itens.map(({ w, r, s }) => {
              const ativos = r?.estado.tarefas.filter((t) => t.status === 'rodando' || t.resgatando) ?? [];
              const ultima = r?.estado.mensagens.findLast((m) => m.autor !== 'app' && !m.erro);
              return (
                <ClickableCard key={w.id} label={`Abrir ${w.nome}`} onClick={() => abrir(w)}>
                  <VStack gap={3}>
                    <HStack gap={2} vAlign="center" hAlign="between"><Text weight="semibold" maxLines={1}>{w.nome}</Text><Ponto s={s} /></HStack>
                    <Text type="supporting" color="secondary" maxLines={1}>{!r ? 'Não consegui ler esta pasta' : s?.texto ?? (r.estado.mensagens.length ? situacao(r).texto : 'Ainda sem conversa')}</Text>
                    {ultima ? <Text type="supporting" maxLines={2}>{limpar(ultima.texto).slice(0, 220)}</Text> : null}
                    {r?.estado.mensagens.length ? <Etapas compacto retrato={r} /> : null}
                    {r && gastoDoProjeto(r.estado) ? <Text type="supporting" color="secondary" hasTabularNumbers>{`${dolares(gastoDoProjeto(r.estado)!.usd)} pela API`}</Text> : null}
                    {ativos.length ? <HStack gap={1}>{ativos.slice(0, 6).map((t) => { const q = responsavel(t); return <Avatar key={t.id} nome={q.nome} familia={q.familia} humor="trabalhando" tamanho={24} rotulo={`${q.nome}: ${t.titulo}`} />; })}</HStack> : null}
                  </VStack>
                </ClickableCard>
              );
            })}
          </Grid>
        </VStack>
      </LayoutContent>
    } />
  );
}
