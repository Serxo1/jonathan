import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { ChatComposer, ChatComposerInput, ChatSendButton, ChatLayout, ChatMessage, ChatMessageBubble, ChatMessageList, ChatMessageMetadata, ChatToolCalls } from '@astryxdesign/core/Chat';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Markdown } from '@astryxdesign/core/Markdown';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Heading, Text } from '@astryxdesign/core/Text';
import type { Ideia, MensagemBrainstorm, Pergunta, ResumoProjeto, Retrato } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { Lista } from './Arquiteto.tsx';
import { Avatar } from './Avatar.tsx';
import { Escolha } from './Escolha.tsx';
import { NomeModelo } from './Logo.tsx';
import { api, chamadas, useRascunho, responderNoTexto } from './util.ts';

const SUGESTOES = [
  'Tenho uma ideia, mas ainda está solta. Me ajude a dar forma a ela.',
  'Quero resolver um problema e não sei qual seria o produto.',
  'Me ajude a cortar o escopo até o menor teste possível.',
];

const PARA_O_ARQUITETO = 'Li o resumo aceito em .jonathan/projeto.md. Diagnostique a fase e recomende o necessário para validar este MVP.';

const CAMPOS: (keyof ResumoProjeto)[] = ['nome', 'problema', 'publico', 'proposta', 'escopoMvp', 'foraDoEscopo', 'hipoteses', 'criteriosDeSucesso', 'restricoes'];
const mesmoResumo = (a: ResumoProjeto, b?: ResumoProjeto) => !!b && CAMPOS.every((c) => JSON.stringify(a[c]) === JSON.stringify(b[c]));

export function Brainstorm({ retrato, pedir, irAoArquiteto }: { retrato: Retrato; pedir: Pedir; irAoArquiteto: (texto?: string) => void }) {
  const { workspace, estado, brainstormPensando } = retrato;
  const [rascunho, setRascunho] = useRascunho(`brainstorm:${workspace.id}`);
  const atividade = retrato.atividades.facilitador ?? retrato.atividades.brainstorm ?? [];
  const mensagens = estado.brainstorm ?? [];
  const ultima = mensagens.at(-1)?.id;
  const ultimoResumo = mensagens.findLast((m) => m.resumo)?.id;

  const enviar = (texto: string) => {
    if (!texto.trim() || brainstormPensando) return;
    setRascunho('');
    void pedir(api.brainstormar(workspace.id, texto.trim())).then((ok) => { if (!ok) setRascunho(texto); });
  };
  const anotar = (linha: string) => setRascunho(`${rascunho ? `${rascunho}\n` : ''}${linha}`);
  const responder = (p: Pergunta, opcao: string) => setRascunho(responderNoTexto(rascunho, p.pergunta, opcao));
  const escolher = (i: Ideia) => anotar(`Quero seguir pela ideia "${i.titulo}".`);

  return (
    <VStack height="100%">
      <ChatLayout
        style={{ flex: 1, minHeight: 0 }}
        composer={
          <VStack width="100%" maxWidth={820} style={{ marginInline: 'auto' }}>
            <ChatComposer
              className="campo" density="compact"
              value={rascunho} onChange={setRascunho} onSubmit={enviar}
              isStopShown={brainstormPensando} onStop={() => void pedir(api.pararBrainstorm(workspace.id))}
              placeholder="Conte a ideia, o problema ou a dúvida"
              sendButton={<></>}
              input={
                <HStack gap={1} vAlign="end" paddingInlineStart={2}>
                  <StackItem size="fill" style={{ minWidth: 0, alignSelf: 'center' }}>
                    {/* Sem o bloqueio, Enter durante uma resposta limparia o texto sem enviar. */}
                    <ChatComposerInput onKeyDown={(e) => { if (brainstormPensando && e.key === 'Enter' && !e.shiftKey) e.preventDefault(); }} />
                  </StackItem>
                  <ChatSendButton />
                </HStack>
              }
            />
          </VStack>
        }
        emptyState={
          <EmptyState
            title="Vamos pensar juntos"
            description="Aqui a ideia toma forma antes de virar código: perguntas, caminhos possíveis e, no fim, um resumo do projeto."
            actions={<VStack gap={2}>{SUGESTOES.map((s) => <Button key={s} label={s} onClick={() => enviar(s)} />)}</VStack>}
          />
        }>
        {mensagens.length ? (
          <ChatMessageList isStreaming={brainstormPensando} style={{ width: '100%', maxWidth: 820, marginInline: 'auto' }}>
            {mensagens.map((m) => m.autor === 'usuario' ? (
              <ChatMessage key={m.id} sender="user">
                <ChatMessageBubble><Text style={{ whiteSpace: 'pre-wrap' }}>{m.texto}</Text></ChatMessageBubble>
              </ChatMessage>
            ) : (
              <ChatMessage key={m.id} sender="assistant" name="Facilitador" avatar={<Avatar nome="facilitador" humor={m.erro ? 'duvida' : 'feliz'} familia={m.familia} tamanho={32} />}>
                {m.erro ? (
                  <Banner status="warning" title={m.texto} />
                ) : (
                  <ChatMessageBubble variant="ghost" width="100%" metadata={m.modelo ? <ChatMessageMetadata footer={<NomeModelo id={m.modelo} provedor={m.provedor} />} /> : undefined}>
                    <VStack gap={4}>
                      <Markdown density="compact" headingLevelStart={3}>{m.texto}</Markdown>
                      {m.ideias?.length ? <Ideias ideias={m.ideias} aoEscolher={escolher} /> : null}
                      {m.perguntas?.map((p) => (
                        <Escolha key={p.pergunta} titulo={p.pergunta} porque={p.porque} opcoes={m.id === ultima ? p.opcoes.map((o) => ({ rotulo: o, escolher: () => responder(p, o) })) : []} />
                      ))}
                      {m.resumo ? <CartaoResumo m={m} retrato={retrato} pedir={pedir} ultimo={m.id === ultimoResumo} irAoArquiteto={irAoArquiteto} /> : null}
                    </VStack>
                  </ChatMessageBubble>
                )}
              </ChatMessage>
            ))}
            {brainstormPensando ? (
              <ChatMessage sender="assistant" name="Facilitador" avatar={<Avatar nome="facilitador" humor="trabalhando" tamanho={32} />}>
                <HStack gap={2} vAlign="center"><Spinner size="sm" aria-label="Trabalhando" /><Text color="secondary">Pensando na resposta</Text></HStack>
                {atividade.length ? <ChatToolCalls calls={chamadas(atividade, true)} /> : null}
              </ChatMessage>
            ) : null}
          </ChatMessageList>
        ) : null}
      </ChatLayout>
    </VStack>
  );
}

function Ideias({ ideias, aoEscolher }: { ideias: Ideia[]; aoEscolher: (i: Ideia) => void }) {
  return (
    <Grid columns={{ minWidth: 220 }} gap={3}>
      {ideias.map((i) => (
        <Card key={i.titulo}>
          <VStack gap={2}>
            <Heading level={5}>{i.titulo}</Heading>
            <Text>{i.descricao}</Text>
            {i.risco ? <Text type="supporting" color="secondary">{`Risco: ${i.risco}`}</Text> : null}
            <HStack><Button size="sm" label="Usar no meu texto" onClick={() => aoEscolher(i)} /></HStack>
          </VStack>
        </Card>
      ))}
    </Grid>
  );
}

function CartaoResumo({ m, retrato, pedir, ultimo, irAoArquiteto }: {
  m: MensagemBrainstorm; retrato: Retrato; pedir: Pedir; ultimo: boolean; irAoArquiteto: (texto?: string) => void;
}) {
  const r = m.resumo!;
  const id = retrato.workspace.id;
  const aceito = mesmoResumo(r, retrato.estado.resumo);
  const listas: [string, string[]][] = [
    ['O que entra na primeira versão (MVP)', r.escopoMvp], ['O que fica de fora', r.foraDoEscopo],
    ['Hipóteses a testar, a mais arriscada primeiro', r.hipoteses], ['Como saber se deu certo', r.criteriosDeSucesso], ['Restrições', r.restricoes],
  ];
  return (
    <Card>
      <VStack gap={3}>
        <VStack gap={1}>
          <Text type="supporting" color="secondary">Resumo do projeto</Text>
          <Heading level={4}>{r.nome}</Heading>
        </VStack>
        {([['Problema', r.problema], ['Para quem', r.publico], ['Proposta', r.proposta]] as const).map(([titulo, texto]) => texto ? (
          <VStack key={titulo} gap={1}><Text type="label">{titulo}</Text><Text>{texto}</Text></VStack>
        ) : null)}
        {listas.map(([titulo, itens]) => itens.length ? <Lista key={titulo} titulo={titulo} itens={itens} /> : null)}
        {aceito ? (
          <VStack gap={2}>
            <HStack gap={3} vAlign="center" wrap="wrap">
              <Text weight="medium">Resumo em uso, gravado em .jonathan/projeto.md.</Text>
              <Button size="sm" variant="ghost" label="Mostrar arquivo" onClick={() => void pedir(api.mostrarArquivo(id, 'projeto'))} />
            </HStack>
            <Text type="supporting" color="secondary">Próximos passos</Text>
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Button label="Montar a equipe" variant="primary" isLoading={retrato.equipePensando} onClick={() => void pedir(api.proporEquipe(id))} />
              <Button label="Levar ao arquiteto" onClick={() => irAoArquiteto(PARA_O_ARQUITETO)} />
            </HStack>
            {retrato.equipePensando ? <Text type="supporting" color="secondary">Montando a sugestão. Ela aparece em Equipe e modelos.</Text>
              : retrato.estado.propostaEquipe ? <Text type="supporting" color="secondary">Há uma sugestão de equipe em Equipe e modelos.</Text> : null}
          </VStack>
        ) : ultimo ? (
          <HStack gap={3} vAlign="center" wrap="wrap">
            <Button label="Usar este resumo" variant="primary" isDisabled={retrato.brainstormPensando} clickAction={async () => { await pedir(api.aceitarResumo(id, m.id)); }} />
            <Text type="supporting" color="secondary">Para mudar algo, é só responder na conversa.</Text>
          </HStack>
        ) : <Text type="supporting" color="secondary">Há um resumo mais novo abaixo.</Text>}
      </VStack>
    </Card>
  );
}
