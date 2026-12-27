import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { ChatLayout, ChatMessage, ChatMessageBubble, ChatMessageList, ChatMessageMetadata, ChatSystemMessage, ChatToolCalls } from '@astryxdesign/core/Chat';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Markdown } from '@astryxdesign/core/Markdown';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import type { Diagnostico, Mensagem, Pergunta, Retrato } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { CartaoDecisao } from './Decisoes.tsx';
import { Avatar } from './Avatar.tsx';
import { Campo, nomeDoAnexo } from './Campo.tsx';
import { Escolha } from './Escolha.tsx';
import { NomeModelo } from './Logo.tsx';
import { useState } from 'react';
import { api, chamadas, FASES, guardarRascunho, lerRascunho, responderNoTexto } from './util.ts';

const SUGESTOES = [
  'Analise este projeto e diga em que fase ele está.',
  'Tenho uma ideia nova e quero validar com um MVP.',
  'O que eu deveria melhorar primeiro aqui?',
];

export function Arquiteto({ retrato, pedir, irAoQuadro, verArquitetura, verArtefatos }: { retrato: Retrato; pedir: Pedir; irAoQuadro: () => void; verArquitetura: () => void; verArtefatos: () => void }) {
  const { workspace, estado, arquitetoPensando } = retrato;
  const [vez, setVez] = useState(0); // recria o campo quando o rascunho muda por fora
  const atividade = retrato.atividades.arquiteto ?? [];
  const ultima = estado.mensagens.at(-1)?.id;

  const enviar = (texto: string, anexos: string[] = []) => pedir(api.conversar(workspace.id, texto, anexos));
  // Uma pergunta só: a resposta já vai. Com várias, junta tudo para a pessoa enviar de uma vez.
  const responder = (p: Pergunta, opcao: string, sozinha: boolean) => {
    if (sozinha && !lerRascunho(workspace.id).trim()) void enviar(`${p.pergunta} ${opcao}`);
    else { guardarRascunho(workspace.id, responderNoTexto(lerRascunho(workspace.id), p.pergunta, opcao)); setVez((v) => v + 1); }
  };

  return (
    <VStack height="100%">
      <ChatLayout
        style={{ flex: 1, minHeight: 0 }}
        composer={
          <VStack gap={2}>
            {!estado.modoEscolhido && !retrato.paraConferir.length ? (
              <VStack width="100%" maxWidth={820} style={{ marginInline: 'auto' }}>
                <Escolha titulo="Como você quer trabalhar neste projeto?"
                  opcoes={[
                    { rotulo: 'Trabalhar sozinho', linha: 'Você pede; ele planeja, constrói, testa e junta na sua branch. Só chama se travar, ou se envolver dinheiro, publicação ou dados de pessoas. Use em pastas suas ou de quem você confia.', escolher: () => void pedir(api.escolherModo(workspace.id, 'autonomo')) },
                    { rotulo: 'Eu aprovo cada passo', linha: 'Ele espera seu ok em cada decisão, plano e entrega. Dá para trocar quando quiser, embaixo do campo de texto.', escolher: () => void pedir(api.escolherModo(workspace.id, 'acompanhar')) },
                  ]} />
              </VStack>
            ) : null}
            <Campo key={vez} retrato={retrato} pedir={pedir} enviar={enviar} />
          </VStack>
        }
        emptyState={
          <EmptyState
            title="O que vamos construir?"
            description="O arquiteto lê o projeto, entende a fase em que ele está e recomenda o próximo passo."
            actions={<VStack gap={2}>{SUGESTOES.map((s) => <Button key={s} label={s} onClick={() => void enviar(s)} />)}</VStack>}
          />
        }>
        {estado.mensagens.length ? (
          <ChatMessageList isStreaming={arquitetoPensando} style={{ width: '100%', maxWidth: 820, marginInline: 'auto' }}>
            {estado.mensagens.map((m) => m.autor === 'app' ? (
              <ChatSystemMessage key={m.id}>{m.texto.split('\n')[0]}</ChatSystemMessage>
            ) : m.autor === 'usuario' ? (
              <ChatMessage key={m.id} sender="user">
                <ChatMessageBubble>
                  <VStack gap={2}>
                    <Text style={{ whiteSpace: 'pre-wrap' }}>{m.texto}</Text>
                    {m.anexos?.length ? <HStack gap={2} wrap="wrap">{m.anexos.map((a) => <Token key={a} size="sm" label={nomeDoAnexo(a)} />)}</HStack> : null}
                  </VStack>
                </ChatMessageBubble>
              </ChatMessage>
            ) : (
              <ChatMessage key={m.id} sender="assistant" name="Arquiteto" avatar={<Avatar nome="arquiteto" humor={m.erro ? 'duvida' : m.id === ultima ? 'feliz' : 'esperando'} familia={m.familia} tamanho={32} />}>
                {m.erro ? (
                  <Banner status="warning" title={m.texto} />
                ) : (
                  <ChatMessageBubble variant="ghost" width="100%" metadata={m.modelo ? <ChatMessageMetadata footer={<NomeModelo id={m.modelo} provedor={m.provedor} />} /> : undefined}>
                    <VStack gap={4}>
                      <Markdown density="compact" headingLevelStart={3}>{m.texto}</Markdown>
                      {m.diagnostico ? <CartaoDiagnostico d={m.diagnostico} /> : null}
                      {m.artefatos?.length ? <HStack gap={3} vAlign="center"><Text color="secondary">{m.artefatos.length === 1 ? 'Fiz uma peça para você ver.' : `Fiz ${m.artefatos.length} peças para você ver.`}</Text><Button size="sm" label="Ver artefatos" onClick={verArtefatos} /></HStack> : null}
                      {m.arquiteturaMudou ? <HStack gap={3} vAlign="center"><Text color="secondary">Atualizei o desenho do sistema.</Text><Button size="sm" label="Ver arquitetura" onClick={verArquitetura} /></HStack> : null}
                      {m.perguntas?.map((p) => (
                        <Escolha key={p.pergunta} titulo={p.pergunta} porque={p.porque}
                          opcoes={m.id === ultima ? p.opcoes.map((o) => ({ rotulo: o, escolher: () => responder(p, o, m.perguntas!.length === 1) })) : []} />
                      ))}
                      {m.decisoes?.map((d, i) => (
                        <CartaoDecisao key={d.titulo} d={d} aoDecidir={(aceita) => void pedir(api.decidir(workspace.id, m.id, i, aceita))} />
                      ))}
                      {m.plano ? <CartaoPlano m={m} aoAprovar={() => void pedir(api.aprovarPlano(workspace.id, m.id)).then((ok) => { if (ok) irAoQuadro(); })} /> : null}
                    </VStack>
                  </ChatMessageBubble>
                )}
              </ChatMessage>
            ))}
            {arquitetoPensando ? (
              <ChatMessage sender="assistant" name="Arquiteto" avatar={<Avatar nome="arquiteto" humor="trabalhando" tamanho={32} />}>
                <HStack gap={2} vAlign="center"><Spinner size="sm" aria-label="Trabalhando" /><Text color="secondary">Lendo o projeto e pesquisando</Text></HStack>
                {atividade.length ? <ChatToolCalls calls={chamadas(atividade, true)} /> : null}
              </ChatMessage>
            ) : null}
          </ChatMessageList>
        ) : null}
      </ChatLayout>
    </VStack>
  );
}

function CartaoDiagnostico({ d }: { d: Diagnostico }) {
  return (
    <Card>
      <VStack gap={3}>
        <HStack gap={2} vAlign="center"><Heading level={4}>Fase do projeto</Heading><Token label={FASES[d.fase]} color="blue" /></HStack>
        <Text>{d.resumo}</Text>
        {d.evidencias.length ? <Lista titulo="O que indica isso" itens={d.evidencias} /> : null}
        {d.lacunas.length ? <Lista titulo="O que ainda não sei" itens={d.lacunas} /> : null}
      </VStack>
    </Card>
  );
}

export function Lista({ titulo, itens }: { titulo: string; itens: string[] }) {
  return (
    <VStack gap={1}>
      <Text type="label">{titulo}</Text>
      <Markdown density="compact">{itens.map((i) => `- ${i.replace(/\n+/g, ' ')}`).join('\n')}</Markdown>
    </VStack>
  );
}

function CartaoPlano({ m, aoAprovar }: { m: Mensagem; aoAprovar: () => void }) {
  const plano = m.plano!;
  const pendentes = m.decisoes?.filter((d) => d.estado === 'proposta').length ?? 0;
  const recusou = m.decisoes?.some((d) => d.estado === 'recusada');
  return (
    <Card>
      <VStack gap={3}>
        <HStack gap={2} vAlign="center"><Heading level={4}>Plano</Heading><Badge label={plano.tarefas.length} /></HStack>
        <Text>{plano.objetivo}</Text>
        {plano.tarefas.map((t) => (
          <Collapsible key={t.id} defaultIsOpen={false} trigger={
            <VStack gap={1}>
              <HStack gap={2} vAlign="center"><Text weight="medium">{t.id}. {t.titulo}</Text><Token size="sm" label={t.setor} /></HStack>
              <Text type="supporting" color="secondary">{`${t.agente}${t.editaArquivos ? ', altera arquivos' : ', só leitura'}${t.dependeDe.length ? `, depois de ${t.dependeDe.join(', ')}` : ''}`}</Text>
            </VStack>
          }>
            <VStack gap={3}>
              <Markdown density="compact" headingLevelStart={5}>{t.descricao}</Markdown>
              {t.criterios.length ? <Lista titulo="Critérios de aceite" itens={t.criterios} /> : null}
            </VStack>
          </Collapsible>
        ))}
        {plano.estado === 'proposto' ? <Text type="supporting" color="secondary">Abra cada tarefa para ler o que o agente vai receber.</Text> : null}
        {plano.estado === 'aprovado' ? <Text color="secondary">Plano aprovado. As tarefas estão no quadro.</Text>
          : plano.estado === 'substituido' ? <Text color="secondary">Substituído por um plano mais novo.</Text>
          : recusou ? <Text color="secondary">Você recusou uma decisão deste plano. Diga o que prefere para receber um plano novo.</Text>
          : (
            <HStack gap={3} vAlign="center">
              <Button label="Aprovar e executar" variant="primary" isDisabled={pendentes > 0} onClick={aoAprovar} />
              {pendentes ? <Text type="supporting" color="secondary">{pendentes === 1 ? 'Falta aceitar ou recusar 1 decisão.' : `Falta aceitar ou recusar ${pendentes} decisões.`}</Text> : null}
            </HStack>
          )}
      </VStack>
    </Card>
  );
}
