import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { ChatToolCalls } from '@astryxdesign/core/Chat';
import { ClickableCard } from '@astryxdesign/core/ClickableCard';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack, Layout, LayoutContent, LayoutHeader, LayoutPanel, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { Markdown } from '@astryxdesign/core/Markdown';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Selector } from '@astryxdesign/core/Selector';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Token } from '@astryxdesign/core/Token';
import { Toolbar } from '@astryxdesign/core/Toolbar';
import { useState } from 'react';
import type { Ciclo, Etapa, PlanoEmCurso, Problema, ResultadoVerificacao, Retrato, StatusTarefa, Tarefa } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { Lista } from './Conversa.tsx';
import { DialogoDiferenca, type AlvoDiferenca } from './Diferenca.tsx';
import { NomeModelo } from './Logo.tsx';
import { Avatar, type Humor } from './Avatar.tsx';
import { Cursores, equipeDa, presentes, responsavel } from './Cursores.tsx';
import { TesteNaTela } from './TesteNaTela.tsx';
import { Vivo } from './Vivo.tsx';
import { acharChave } from '../core/chaves.ts';
import { tokensDe } from '../core/precos.ts';
import { ComGasto, dolares, tokens } from './Gasto.tsx';
import { AvisoChave } from './AvisoChave.tsx';
import { api, chamadas, entregas, horario, nomeModelo, STATUS, TIPOS, useRascunho } from './util.ts';

const COLUNAS: { nome: string; status: StatusTarefa[]; vazio: string }[] = [
  { nome: 'Na fila', status: ['aguardando'], vazio: 'Nada esperando' },
  { nome: 'Rodando', status: ['rodando'], vazio: 'Nenhum agente trabalhando' },
  { nome: 'Precisa de você', status: ['atencao'], vazio: 'Nada travado' },
  { nome: 'Encerradas', status: ['concluida', 'cancelada'], vazio: 'Nada encerrado ainda' },
];

const ETAPAS: Record<Etapa, { agora: string; passo: string }> = {
  preparar: { agora: 'Preparando', passo: 'Preparação' },
  implementar: { agora: 'Implementando', passo: 'Implementação' },
  verificar: { agora: 'Verificando', passo: 'Verificação' },
  testar: { agora: 'Testando na tela', passo: 'Teste na tela' },
  revisar: { agora: 'Revisando', passo: 'Revisão' },
  integrar: { agora: 'Integrando', passo: 'Integração' },
  pessoa: { agora: 'Esperando você', passo: 'Sua decisão' },
  fim: { agora: 'Ciclo concluído', passo: 'Fim' },
};
const GRAVIDADES: Record<Problema['gravidade'], { nome: string; ordem: number }> = {
  alta: { nome: 'Alta', ordem: 0 }, media: { nome: 'Média', ordem: 1 }, baixa: { nome: 'Baixa', ordem: 2 },
};

/** Em que passo do ciclo a tarefa está; nada para tarefa sem ciclo ou já encerrada. */
export function passo(t: Tarefa): string | null {
  if (!t.ciclo || t.status === 'concluida' || t.status === 'cancelada') return null;
  const nome = ETAPAS[t.status === 'atencao' ? 'pessoa' : t.ciclo.etapa].agora;
  return `${nome}, rodada ${t.ciclo.rodada}`;
}

function duracao(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 1) return 'menos de 1 s';
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

const planoEncerrado = (p: PlanoEmCurso) => p.estado === 'entregue' || p.estado === 'descartado';

/** Dependência cancelada, direta ou não, que impede a tarefa de começar. */
function cancelada(t: Tarefa, todas: Tarefa[]): string | null {
  for (const id of t.dependeDe) {
    const d = todas.find((x) => x.id === id);
    if (!d || d.status === 'concluida') continue;
    const achada = d.status === 'cancelada' ? d.id : cancelada(d, todas);
    if (achada) return achada;
  }
  return null;
}

const HUMOR: Record<StatusTarefa, Humor> = { aguardando: 'esperando', rodando: 'trabalhando', atencao: 'duvida', concluida: 'feliz', cancelada: 'esperando' };
/** As fotos de quem trabalha na tarefa, lado a lado. Só acende a de quem está com ela agora; ninguém troca de lugar. */
export function Rosto({ t, tamanho }: { t: Tarefa; tamanho: number }) {
  const equipe = equipeDa(t);
  const alguem = equipe.some((p) => p.ativo);
  return (
    <HStack vAlign="center" style={{ flexShrink: 0 }}>
      {equipe.map((p, i) => (
        <span key={p.nome} data-pessoa={p.nome} style={{ display: 'inline-flex', marginInlineStart: i ? -tamanho * 0.28 : 0, zIndex: p.ativo ? 1 : 0, position: 'relative', opacity: alguem && !p.ativo ? 0.45 : 1, transform: p.ativo && equipe.length > 1 ? 'scale(1.08)' : undefined, transition: 'opacity 400ms ease, transform 400ms ease' }}>
          <Avatar nome={p.nome} familia={p.familia} humor={p.ativo ? (t.naFila ? 'esperando' : 'trabalhando') : i === 0 && !alguem ? HUMOR[t.status] : 'esperando'} tamanho={tamanho} rotulo={i === 0 ? `${p.nome}, ${STATUS[t.status].nome.toLowerCase()}` : p.nome} />
        </span>
      ))}
    </HStack>
  );
}

/** Tarefas ainda na fila que nunca começariam sem esta. */
function dependentes(id: string, todas: Tarefa[], vistas = new Set<string>()): string[] {
  for (const t of todas) if (t.dependeDe.includes(id) && !vistas.has(t.id) && t.status === 'aguardando') { vistas.add(t.id); dependentes(t.id, todas, vistas); }
  return [...vistas];
}

export function espera(t: Tarefa, todas: Tarefa[]): string | null {
  if (t.status !== 'aguardando') return null;
  if ((t.liberaEm ?? 0) > Date.now()) return `Espera a cota voltar, ${horario(t.liberaEm!)}`;
  const parada = cancelada(t, todas);
  if (parada) return `Travada: ${parada} foi cancelada`;
  const faltam = t.dependeDe.filter((d) => todas.find((x) => x.id === d)?.status !== 'concluida');
  return faltam.length ? `Espera ${faltam.join(', ')}` : 'Pronta para começar';
}

export function Quadro({ retrato, pedir, abrir, irAoArquiteto }: { retrato: Retrato; pedir: Pedir; /** Tarefa que já entra aberta. */ abrir?: string; irAoArquiteto: () => void }) {
  const { workspace, estado } = retrato;
  const [setor, setSetor] = useState('todos');
  const [aberta, setAberta] = useState<string | null>(abrir ?? null);
  const setores = [...new Set(estado.tarefas.map((t) => t.setor))].sort();
  const visiveis = estado.tarefas.filter((t) => setor === 'todos' || t.setor === setor);
  const selecionada = estado.tarefas.find((t) => t.id === aberta);
  const [diferenca, setDiferenca] = useState<{ alvo: AlvoDiferenca; titulo: string } | null>(null);
  const [entrega, setEntrega] = useState<string | null>(() => entregas.get(workspace.id) ?? null);
  const fecharEntrega = () => { entregas.delete(workspace.id); setEntrega(null); };
  const planos = (estado.planos ?? []).filter((p) => !planoEncerrado(p));
  const verMudancas = (alvo: AlvoDiferenca, titulo: string) => setDiferenca({ alvo, titulo });

  if (!estado.tarefas.length) {
    return (
      <VStack height="100%" vAlign="center" hAlign="center">
        <EmptyState title="O quadro está vazio" description="Quando você aprovar um plano, as tarefas aparecem aqui."
          actions={<Button label="Voltar à conversa" variant="primary" onClick={irAoArquiteto} />} />
      </VStack>
    );
  }
  return (
    <>
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider padding={3}>
          <Toolbar
            label="Ações do quadro" gap={2}
            startContent={
                <Selector label="Setor" isLabelHidden width={180} value={setor} onChange={(v) => setSetor(v ?? 'todos')}
                  options={[{ value: 'todos', label: 'Todos os setores' }, ...setores.map((s) => ({ value: s, label: s }))]} />
            }
            endContent={
              <HStack gap={2}>
                <Button label={estado.pausado ? 'Continuar fila' : 'Pausar fila'} variant={estado.pausado ? 'primary' : 'secondary'}
                  onClick={() => void pedir(api.pausar(workspace.id, !estado.pausado))} />
              </HStack>
            }
          />
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={4}>
          <VStack gap={4} height="100%">
            {estado.pausado ? <Banner status="info" title="Fila pausada" description="O que já está rodando continua. Nenhuma tarefa nova começa até você continuar." /> : null}
            {retrato.config.usarGit && retrato.git.usa && retrato.git.limpo === false ? (
              <Banner status="warning" title="Os agentes não enxergam suas mudanças sem commit"
                description="Commit é um ponto salvo no histórico do Git. O que você mudou depois do último ainda não chega às tarefas que usam uma pasta separada." />
            ) : null}
            {entrega !== null ? (
              <Banner status="success" title="Plano entregue" isDismissable onDismiss={fecharEntrega}
                description={/^https:\/\//.test(entrega) ? <Link href={entrega} isExternalLink newTabLabel="(abre no navegador)">{entrega}</Link> : entrega || undefined} />
            ) : null}
            {planos.length ? (
              <VStack gap={2} style={{ maxHeight: '30%', overflowY: 'auto', flexShrink: 0 }}>
                {planos.map((p) => <Faixa key={p.id} p={p} retrato={retrato} pedir={pedir} verMudancas={verMudancas} aoEntregar={setEntrega} />)}
              </VStack>
            ) : null}
            <HStack gap={3} vAlign="stretch" style={{ flex: 1, minHeight: 0, position: 'relative' }}>
              {COLUNAS.map((c) => {
                const tarefas = visiveis.filter((t) => c.status.includes(t.status));
                return (
                  <Card key={c.nome} variant="muted" padding={3} style={{ flex: '1 0 220px', minWidth: 0, overflowY: 'auto' }}>
                    <VStack gap={3}>
                      <HStack gap={2} vAlign="center"><Heading level={5} accessibilityLevel={2}>{c.nome}</Heading><Badge label={tarefas.length} /></HStack>
                      {tarefas.length ? tarefas.map((t) => (
                        <ClickableCard key={t.id} data-tarefa={t.id} label={`Abrir ${t.id}: ${t.titulo}`} padding={3} onClick={() => setAberta(t.id)}>
                          <VStack gap={2}>
                            <HStack gap={2} vAlign="center" hAlign="between">
                              <Rosto t={t} tamanho={26} />
                              <Token size="sm" label={t.setor} />
                            </HStack>
                            <Text type="supporting" color="secondary" maxLines={1}>{t.id}, {t.agente}</Text>
                            <Text weight="medium" maxLines={3}>{t.titulo}</Text>
                            {t.resgatando ? <Text type="supporting">O arquiteto está procurando uma saída</Text> : t.naFila ? <Text type="supporting">Esperando vaga no computador</Text> : passo(t) ? <Text type="supporting">{passo(t)}</Text> : null}
                            {t.status !== 'aguardando' && responsavel(t).modelo
                              ? <NomeModelo id={responsavel(t).modelo!} familia={responsavel(t).familia} provedor={responsavel(t).provedor} />
                              : <Text type="supporting" color="secondary" maxLines={2}>{espera(t, estado.tarefas) ?? STATUS[t.status].nome}</Text>}
                          </VStack>
                        </ClickableCard>
                      )) : <Text type="supporting" color="secondary">{c.vazio}</Text>}
                    </VStack>
                  </Card>
                );
              })}
              <Cursores quem={presentes(retrato)} />
            </HStack>
          </VStack>
        </LayoutContent>
      }
      end={selecionada ? (
        <LayoutPanel hasDivider width={420} padding={4} label={`Detalhes de ${selecionada.id}`} role="complementary">
          <Detalhe key={selecionada.id} t={selecionada} retrato={retrato} pedir={pedir} verMudancas={verMudancas} fechar={() => setAberta(null)} />
        </LayoutPanel>
      ) : undefined}
    />
    {diferenca ? <DialogoDiferenca id={workspace.id} alvo={diferenca.alvo} titulo={diferenca.titulo} aberto fechar={() => setDiferenca(null)} /> : null}
    </>
  );
}

type VerMudancas = (alvo: AlvoDiferenca, titulo: string) => void;

/** Resumo de um plano em curso e o que dá para fazer com o trabalho dele. */
export function Faixa({ p, semTitulo, retrato, pedir, verMudancas, aoEntregar }: { p: PlanoEmCurso; semTitulo?: boolean; retrato: Retrato; pedir: Pedir; verMudancas: VerMudancas; aoEntregar: (texto: string) => void }) {
  const id = retrato.workspace.id;
  const { github } = retrato.git;
  const [confirmar, setConfirmar] = useState<'pr' | 'juntar' | 'descartar' | null>(null);
  const [pedindo, setPedindo] = useState(false);
  const ocupado = pedindo || !!p.entregando;
  const falhas = (p.verificacoes ?? []).filter((v) => !v.ok);
  const tarefas = retrato.estado.tarefas.filter((t) => t.plano === p.id && t.status !== 'cancelada');
  const feitas = tarefas.filter((t) => t.status === 'concluida').length;
  const pronto = p.estado === 'pronto';

  const fazer = async (acao: () => Promise<unknown>) => {
    setPedindo(true);
    await pedir(acao());
    setPedindo(false);
  };
  const entregar = (como: 'juntar' | 'pr') => fazer(() => api.entregarPlano(id, p.id, como).then((r) => { entregas.set(id, r); aoEntregar(r); }));

  return (
    <Card padding={3}>
      <VStack gap={2}>
        <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
          {semTitulo ? null : <Text weight="medium" maxLines={2}>{p.id}: {p.objetivo}</Text>}
          <Text type="supporting" color="secondary">{p.entregando ? 'Entregando' : p.verificando ? 'Conferindo o conjunto' : pronto ? 'Pronto para você entregar' : 'Em andamento'}, {feitas} de {tarefas.length} {tarefas.length === 1 ? 'tarefa' : 'tarefas'}</Text>
        </HStack>
        <ProgressBar label={`Progresso do plano ${p.id}`} isLabelHidden value={feitas} max={Math.max(1, tarefas.length)} variant={pronto ? 'success' : 'accent'} />
        {p.problema ? <Banner status="warning" title={p.problema} /> : null}
        {p.verificando || !p.verificacoes?.length ? null : falhas.length ? <Verificacoes lista={falhas} />
          : <Text type="supporting" color="secondary">Conjunto conferido: {p.verificacoes.map((v) => v.nome).join(', ')}</Text>}
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Button size="sm" label="Ver mudanças" onClick={() => verMudancas({ plano: p.id }, `Mudanças do plano ${p.id}`)} />
          {pronto ? <Button size="sm" variant="primary" label={`Juntar na branch ${p.base}`} isDisabled={ocupado} onClick={() => (falhas.length ? setConfirmar('juntar') : void entregar('juntar'))} /> : null}
          {pronto && github ? <Button size="sm" label="Abrir PR no GitHub" tooltip="PR (pull request) é um pedido para revisar e juntar o código" isDisabled={ocupado} onClick={() => setConfirmar('pr')} /> : null}
          <Button size="sm" variant="ghost" label="Descartar" isDisabled={ocupado} onClick={() => setConfirmar('descartar')} />
          {p.pr && /^https:\/\//.test(p.pr) ? <Link href={p.pr} isExternalLink newTabLabel="(abre no navegador)">Ver PR</Link> : null}
        </HStack>
      </VStack>
      <AlertDialog
        isOpen={confirmar === 'pr'} onOpenChange={(v) => { if (!v) setConfirmar(null); }}
        title="Enviar para o GitHub?" actionLabel="Enviar e abrir PR" cancelLabel="Cancelar" actionVariant="primary"
        description={`A branch ${p.branch} será enviada ao GitHub, no repositório ${github}, e um pull request (pedido de revisão) para ${p.base} será aberto. Quem tem acesso ao repositório poderá ver o código.${retrato.config.economizarActions ? ' O GitHub não vai rodar os workflows neste envio.' : ''}`}
        onAction={() => { setConfirmar(null); void entregar('pr'); }}
      />
      <AlertDialog
        isOpen={confirmar === 'juntar'} onOpenChange={(v) => { if (!v) setConfirmar(null); }}
        title="Juntar mesmo com falhas?" actionLabel="Juntar assim mesmo" cancelLabel="Cancelar"
        description={`O conjunto ainda falha em: ${falhas.map((f) => f.nome).join(', ')}. O código vai para a sua branch ${p.base} como está.`}
        onAction={() => { setConfirmar(null); void entregar('juntar'); }}
      />
      <AlertDialog
        isOpen={confirmar === 'descartar'} onOpenChange={(v) => { if (!v) setConfirmar(null); }}
        title={`Descartar o plano ${p.id}?`} actionLabel="Descartar o trabalho" cancelLabel="Cancelar"
        description={`O trabalho dos agentes neste plano, na branch ${p.branch}, será perdido e não dá para recuperar pelo app. A sua branch ${p.base} não muda.`}
        onAction={() => { setConfirmar(null); void fazer(() => api.descartarPlano(id, p.id)); }}
      />
    </Card>
  );
}

function Verificacoes({ lista }: { lista: ResultadoVerificacao[] }) {
  const motivos = { tempo: 'passou do limite de tempo', cancelado: 'cancelada', falha: 'não conseguiu rodar' };
  return (
    <VStack gap={2}>
      <Text type="label">Verificações</Text>
      {lista.map((v) => (
        <Collapsible key={v.id} defaultIsOpen={false}
          trigger={
            <HStack gap={2} vAlign="center" wrap="wrap">
              <StatusDot variant={v.ok ? 'success' : 'error'} label={v.ok ? 'Passou' : 'Falhou'} />
              <Text>{v.nome}</Text>
              <Text type="supporting" color="secondary">{v.ok ? 'passou' : v.motivo ? `falhou: ${motivos[v.motivo]}` : 'falhou'}, {duracao(v.duracaoMs)}</Text>
            </HStack>
          }>
          {v.saida.trim()
            ? <CodeBlock code={v.saida} title="Saída do comando" hasLanguageLabel={false} isWrapped width="100%" maxHeight={280} size="sm" />
            : <Text type="supporting" color="secondary">O comando não escreveu nada.</Text>}
        </Collapsible>
      ))}
    </VStack>
  );
}

function DoCiclo({ t, ciclo, projeto, fotos }: { t: Tarefa; ciclo: Ciclo; projeto: string; fotos: Set<string> }) {
  const { parecer } = ciclo;
  const problemas = [...(parecer?.problemas ?? [])].sort((a, b) => GRAVIDADES[a.gravidade].ordem - GRAVIDADES[b.gravidade].ordem);
  // Mesma regra do ciclo: um problema grave reprova, mesmo que o revisor diga que aprovou.
  const aprovado = parecer?.aprovado && !problemas.some((p) => p.gravidade === 'alta');
  return (
    <VStack gap={3}>
      {passo(t) ? <Text weight="medium">{passo(t)}</Text> : null}
      {ciclo.verificacoes.length ? <Verificacoes lista={ciclo.verificacoes} /> : null}
      <Vivo tarefa={t.id} projeto={projeto} />
      {ciclo.roteiros?.length ? <TesteNaTela projeto={projeto} resultados={ciclo.roteiros} existentes={fotos} /> : null}
      {parecer ? (
        <VStack gap={2}>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <StatusDot variant={aprovado ? 'success' : 'warning'} label={aprovado ? 'Aprovado' : 'Não aprovado'} />
            <Text type="label">{aprovado ? 'Revisão: aprovado' : 'Revisão: não aprovado'}</Text>
            {parecer.modelo ? <NomeModelo id={parecer.modelo} familia={parecer.familia} provedor={parecer.provedor} /> : null}
          </HStack>
          {parecer.visual !== undefined ? (
            <HStack gap={2} vAlign="center"><StatusDot variant={parecer.visual >= 7 ? 'success' : 'warning'} label="" /><Text weight="medium">{`Visual: nota ${parecer.visual.toLocaleString('pt-BR')}`}</Text>{parecer.visualFraco ? <Text type="supporting" color="secondary">Abaixo do mínimo, mas já tinha voltado o bastante. Peça um ajuste se quiser.</Text> : null}</HStack>
          ) : parecer.semVisual ? <Text type="supporting" color="secondary">{`Ninguém avaliou o visual desta vez: ${parecer.semVisual}.`}</Text> : null}
          <Text>{parecer.resumo}</Text>
          {problemas.map((p, i) => (
            <VStack key={i} gap={1}>
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Token size="sm" color={p.gravidade === 'alta' ? 'red' : p.gravidade === 'media' ? 'orange' : 'default'} label={`Gravidade ${GRAVIDADES[p.gravidade].nome.toLowerCase()}`} />
                <Text type="supporting" color="secondary" wordBreak="break-all">{p.arquivo}{p.linha ? `, linha ${p.linha}` : ''}</Text>
              </HStack>
              <Text>{p.descricao}</Text>
              {p.correcao ? <Text type="supporting" color="secondary">Como corrigir: {p.correcao}</Text> : null}
            </VStack>
          ))}
        </VStack>
      ) : null}
      {ciclo.historico.length ? (
        <Collapsible defaultIsOpen={false} trigger={<Text type="label">Histórico das rodadas</Text>}>
          <VStack gap={1}>
            {ciclo.historico.map((h, i) => (
              <Text key={i} type="supporting" color="secondary">Rodada {h.rodada}, {ETAPAS[h.etapa].passo.toLowerCase()}: {h.desfecho} ({horario(Date.parse(h.em))})</Text>
            ))}
          </VStack>
        </Collapsible>
      ) : null}
    </VStack>
  );
}

function Detalhe({ t, retrato, pedir, verMudancas, fechar }: { t: Tarefa; retrato: Retrato; pedir: Pedir; verMudancas: VerMudancas; fechar: () => void }) {
  const id = retrato.workspace.id;
  const [orientacao, setOrientacao] = useRascunho(`${id}/${t.id}`);
  const atividade = retrato.atividades[t.id] ?? [];
  const [segurada, setSegurada] = useState(false);
  const refazer = (assim = false) => { setSegurada(false); void pedir(api.tentarDeNovo(id, t.id, orientacao, assim)).then((ok) => { if (ok) setOrientacao(''); }); };
  const parada = (t.status === 'atencao' && !t.esperaCofre) || t.status === 'cancelada';
  const plano = retrato.estado.planos?.find((p) => p.id === t.plano);
  const noCiclo = t.status === 'atencao' && t.ciclo?.etapa === 'pessoa';
  const [cancelando, setCancelando] = useState(false);
  const perde = t.editaArquivos && !!t.plano && !!(t.iniciada || t.ciclo);
  const dependem = dependentes(t.id, retrato.estado.tarefas);
  return (
    <VStack gap={4}>
      <HStack gap={2} vAlign="center" hAlign="between">
        <HStack gap={3} vAlign="center"><Rosto t={t} tamanho={40} /><Text color="secondary">{t.id}, {t.agente}, {STATUS[t.status].nome.toLowerCase()}</Text></HStack>
        <Button label="Fechar" size="sm" variant="ghost" onClick={fechar} />
      </HStack>
      <Heading level={3} accessibilityLevel={2}>{t.titulo}</Heading>
      {t.motivo ? <Banner status={t.status === 'atencao' ? 'warning' : 'info'} title={noCiclo ? 'Precisa da sua decisão' : t.motivo} description={noCiclo ? t.motivo : undefined} /> : null}
      {t.esperaCofre ? <Text color="secondary">Volta a andar sozinha quando você guardar a chave. O pedido está na conversa, acima do campo de texto; lá também dá para seguir sem ela.</Text> : null}
      {t.resultado ? <Markdown density="compact" headingLevelStart={3}>{t.resultado.resumo}</Markdown> : null}
      {t.resultado?.pendencias.length ? <Lista titulo="Falta você fazer" itens={t.resultado.pendencias} /> : null}
      {t.resultado?.entregas.length ? <Lista titulo="Entregas" itens={t.resultado.entregas} /> : null}
      {t.arquivos.length ? <Lista titulo="Arquivos alterados" itens={t.arquivos.map((a) => `\`${a}\``)} /> : null}
      {atividade.length ? <ChatToolCalls calls={chamadas(atividade, t.status === 'rodando')} /> : null}
      {parada ? (
        <VStack gap={2}>
          <TextArea label="Orientação para o agente" isOptional value={orientacao} onChange={setOrientacao} placeholder="O que ele deve fazer diferente?" />
          {segurada ? <AvisoChave texto={orientacao} enviar={() => refazer(true)} trocar={setOrientacao} /> : null}
          <HStack gap={2}>
            <Button label="Tentar de novo" variant="primary" onClick={() => { if (acharChave(orientacao)) setSegurada(true); else refazer(); }} />
            {t.status === 'atencao' && (t.resultado || noCiclo) ? <Button label="Aceitar assim" onClick={() => void pedir(api.aceitarAssim(id, t.id))} /> : null}
          </HStack>
          {noCiclo ? <Text type="supporting" color="secondary">"Aceitar assim" junta o trabalho ao plano como está, mesmo com o que ficou pendente.</Text> : null}
        </VStack>
      ) : null}
      {t.ciclo ? <DoCiclo t={t} ciclo={t.ciclo} projeto={id} fotos={new Set(retrato.artefatos.map((a) => a.id))} /> : null}
      {t.pasta || t.temDiferenca
        ? <HStack><Button label="Ver mudanças" onClick={() => verMudancas({ tarefa: t.id }, `Mudanças de ${t.id}: ${t.titulo}`)} /></HStack> : null}
      {plano?.pr && /^https:\/\//.test(plano.pr) ? <Link href={plano.pr} isExternalLink newTabLabel="(abre no navegador)">Ver o PR deste plano</Link> : null}
      <VStack gap={1}><Text type="label">Descrição</Text><Markdown density="compact" headingLevelStart={3}>{t.descricao}</Markdown></VStack>
      {t.criterios.length ? <Lista titulo="Critérios de aceite" itens={t.criterios} /> : null}
      <MetadataList>
        <MetadataListItem label="Agente">{t.agente}</MetadataListItem>
        {t.modelo ? <MetadataListItem label="Modelo"><NomeModelo id={t.modelo} familia={t.familia} provedor={t.provedor} /></MetadataListItem> : null}
        <MetadataListItem label="Tipo">{TIPOS[t.tipo]}</MetadataListItem>
        {t.gasto ? <MetadataListItem label="Gasto"><ComGasto gasto={t.gasto}><Text hasTabularNumbers>{`${tokens(tokensDe(t.gasto))}, ${dolares(t.gasto.usd)} pela API`}</Text></ComGasto></MetadataListItem> : null}
        <MetadataListItem label="Acesso">{t.editaArquivos ? 'Lê e altera arquivos' : 'Só leitura'}</MetadataListItem>
        {t.dependeDe.length ? <MetadataListItem label="Depende de">{t.dependeDe.join(', ')}</MetadataListItem> : null}
        {t.tentativas.map((x, i) => <MetadataListItem key={i} label={nomeModelo(x.modelo)}>{x.desfecho}</MetadataListItem>)}
      </MetadataList>
      {t.status === 'rodando' || t.status === 'aguardando' || t.status === 'atencao'
        ? <HStack><Button label="Cancelar tarefa" variant="destructive" onClick={() => (perde || dependem.length ? setCancelando(true) : void pedir(api.cancelar(id, t.id)))} /></HStack> : null}
      <AlertDialog
        isOpen={cancelando} onOpenChange={setCancelando}
        title={`Cancelar ${t.id}?`} actionLabel="Cancelar a tarefa" cancelLabel="Voltar"
        description={[perde ? 'O que os agentes já fizeram nesta tarefa será apagado.' : '', dependem.length ? `${dependem.join(', ')} ${dependem.length === 1 ? 'depende' : 'dependem'} dela e também ${dependem.length === 1 ? 'será cancelada' : 'serão canceladas'}.` : ''].filter(Boolean).join(' ')}
        onAction={() => { setCancelando(false); void pedir(api.cancelar(id, t.id)); }}
      />
    </VStack>
  );
}
