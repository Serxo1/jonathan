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
import type { Diagnostico, Mensagem, Retrato } from '../core/tipos.ts';
import type { IrPara, Pedir } from './App.tsx';
import { Andamento } from './Andamento.tsx';
import { CartaoDecisao } from './Decisoes.tsx';
import { Avatar } from './Avatar.tsx';
import { Campo, nomeDoAnexo } from './Campo.tsx';
import { Escolha } from './Escolha.tsx';
import { NomeModelo } from './Logo.tsx';
import { CartaoResumo, Ideias } from './Entender.tsx';
import { comIdeias, Perguntas, PerguntasFeitas } from './Perguntas.tsx';
import { useState, type RefObject } from 'react';
import { ehAparte, type Vista } from '../core/ordens.ts';
import { NaConversa } from './Desenhos.tsx';
import type { AcoesDaMesa } from './Prancheta.tsx';
import { acharChave } from '../core/chaves.ts';
import { AvisoChave } from './AvisoChave.tsx';
import { api, chamadas, FASES } from './util.ts';

/** Quem pede para pensar a ideia fala com o facilitador, em qualquer modo ou momento. */
const PARA_PENSAR = ['Tenho uma ideia, mas ainda está solta.', 'Quero pensar melhor antes de construir:'];
const SUGESTOES = [
  'Tenho uma ideia, mas ainda está solta. Me ajude a dar forma a ela.',
  'Analise este projeto e diga em que fase ele está.',
  'O que eu deveria melhorar primeiro aqui?',
];

export function Conversa({ retrato, pedir, irPara, vista, mesa }: { retrato: Retrato; pedir: Pedir; irPara: IrPara; /** O desenho aberto ao lado. */ vista?: Vista; mesa?: RefObject<AcoesDaMesa | null> }) {
  const { workspace, estado, arquitetoPensando } = retrato;
  const pensa = retrato.quemPensa ?? 'arquiteto';
  const atividade = retrato.atividades.arquiteto ?? [];
  const ultima = estado.mensagens.at(-1)?.id;

  const ultimoResumo = estado.mensagens.findLast((m) => m.resumo)?.id;
  const enviar = async (texto: string, anexos: string[] = [], assim = false) => {
    await mesa?.current?.gravar(); // o agente precisa ver o que a pessoa acabou de mexer
    const foi = await pedir(api.conversar(workspace.id, texto, anexos, PARA_PENSAR.some((p) => texto.startsWith(p)) ? 'facilitador' : undefined, assim, vista));
    if (foi && vista?.pedaco) mesa?.current?.soltar(); // o próximo pedido pode ser sobre outra coisa
    return foi;
  };
  // Uma notícia da prancheta não esconde a pergunta que está esperando resposta.
  const aberta = estado.mensagens.findLast((m) => !ehAparte(m));
  /** Respostas às perguntas que pararam porque parecem ter uma chave. */
  const [resposta, setResposta] = useState({ de: '', texto: '' });
  const responder = async (texto: string) => { if (acharChave(texto)) { setResposta({ de: aberta?.id ?? '', texto }); return false; } setResposta({ de: '', texto: '' }); return enviar(texto); };
  const perguntas = (aberta?.autor === 'arquiteto' || aberta?.autor === 'facilitador') && !arquitetoPensando ? comIdeias(aberta.perguntas, aberta.ideias) : [];

  return (
    <VStack height="100%">
      <ChatLayout
        style={{ flex: 1, minHeight: 0 }}
        composer={
          <VStack gap={2}>
            {!estado.modoEscolhido && !retrato.paraConferir.length && !perguntas.length ? (
              <VStack width="100%" maxWidth={820} style={{ marginInline: 'auto' }}>
                <Escolha titulo="Como você quer trabalhar neste projeto?"
                  opcoes={[
                    { rotulo: 'Trabalhar sozinho', linha: 'Você pede; ele planeja, constrói, testa e junta na sua branch. Só chama se travar, ou se envolver dinheiro, publicação ou dados de pessoas. Use em pastas suas ou de quem você confia.', escolher: () => void pedir(api.escolherModo(workspace.id, 'autonomo')) },
                    { rotulo: 'Eu aprovo cada passo', linha: 'Ele espera seu ok em cada decisão, plano e entrega. Dá para trocar quando quiser, embaixo do campo de texto.', escolher: () => void pedir(api.escolherModo(workspace.id, 'acompanhar')) },
                  ]} />
              </VStack>
            ) : perguntas.length ? (
              <VStack width="100%" maxWidth={820} style={{ marginInline: 'auto' }}><Perguntas key={aberta!.id} id={aberta!.id} perguntas={perguntas} enviar={responder} /></VStack>
            ) : null}
            {estado.conduz && !arquitetoPensando ? (
              <HStack gap={2} vAlign="center" hAlign="center">
                <Text type="supporting" color="secondary">Ainda dando forma à ideia.</Text>
                <Button size="sm" variant="ghost" label="Ir direto ao plano" onClick={() => void pedir(api.conversar(workspace.id, 'Pode ir direto ao plano com o que já conversamos. Assuma o que faltar e me diga o que assumiu.', [], 'arquiteto'))} />
              </HStack>
            ) : null}
            {resposta.texto && resposta.de === aberta?.id ? <VStack width="100%" maxWidth={820} style={{ marginInline: 'auto' }}><AvisoChave texto={resposta.texto} enviar={() => { const { texto } = resposta; setResposta({ de: '', texto: '' }); void enviar(texto, [], true); }} /></VStack> : null}
            <FaltaChave retrato={retrato} pedir={pedir} irPara={irPara} />
            {vista?.pedaco ? <HStack width="100%" maxWidth={820} style={{ marginInline: 'auto' }}><Token label={`Só em: ${vista.pedaco.nome}`} onRemove={() => mesa?.current?.soltar()} /></HStack> : null}
            <Campo dica={vista ? 'Peça uma mudança ou converse' : undefined} retrato={retrato} pedir={pedir} enviar={enviar} irPara={irPara} />
          </VStack>
        }
        emptyState={
          <EmptyState
            title="O que vamos construir?"
            description="Peça do seu jeito, vago ou detalhado. Eu chamo quem for preciso: para pensar a ideia, planejar, construir e testar."
            actions={<VStack gap={2}>{SUGESTOES.map((s) => <Button key={s} label={s} onClick={() => void enviar(s)} />)}</VStack>}
          />
        }>
        {estado.mensagens.length ? (
          <ChatMessageList isStreaming={arquitetoPensando} style={{ width: '100%', maxWidth: 820, marginInline: 'auto' }}>
            {estado.mensagens.map((m) => m.autor === 'app' ? (
              <VStack key={m.id} gap={3}>
                <ChatSystemMessage>{m.texto.split(/\n| Olhe o projeto como está| O app rodou no conjunto/)[0]}</ChatSystemMessage>
                {m.plano?.criadas ? <Andamento plano={m.plano} retrato={retrato} pedir={pedir} irPara={irPara} /> : m.plano?.estado === 'proposto' ? <CartaoPlano m={m} aoAprovar={() => void pedir(api.aprovarPlano(workspace.id, m.id))} /> : null}
              </VStack>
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
              <ChatMessage key={m.id} sender="assistant" name={m.autor === 'facilitador' ? 'Facilitador' : 'Arquiteto'} avatar={<Avatar nome={m.autor} humor={m.erro ? 'duvida' : m.id === ultima ? 'feliz' : 'esperando'} familia={m.familia} tamanho={32} />}>
                {m.erro ? (
                  <Banner status="warning" title={m.texto} />
                ) : (
                  <ChatMessageBubble variant="ghost" width="100%" metadata={m.modelo ? <ChatMessageMetadata footer={<NomeModelo id={m.modelo} provedor={m.provedor} />} /> : undefined}>
                    <VStack gap={4}>
                      <Markdown density="compact" headingLevelStart={3}>{m.texto}</Markdown>
                      {m.diagnostico ? <CartaoDiagnostico d={m.diagnostico} /> : null}
                      {m.artefatos?.length ? <HStack gap={3} vAlign="center"><Text color="secondary">{m.artefatos.length === 1 ? 'Fiz uma peça para você ver.' : `Fiz ${m.artefatos.length} peças para você ver.`}</Text><Button size="sm" label="Ver artefatos" onClick={() => irPara('artefatos')} /></HStack> : null}
                      {m.desenho ? <NaConversa m={m} retrato={retrato} irPara={irPara} /> : null}
                      {m.arquiteturaMudou ? <HStack gap={3} vAlign="center"><Text color="secondary">Atualizei o desenho do sistema.</Text><Button size="sm" label="Ver arquitetura" onClick={() => irPara('arquitetura')} /></HStack> : null}
                      {m.perguntas?.length && m.id !== ultima ? <PerguntasFeitas perguntas={m.perguntas} /> : null}
                      {m.ideias?.length ? <Ideias ideias={m.ideias} /> : null}
                      {m.resumo ? <CartaoResumo m={m} retrato={retrato} pedir={pedir} ultimo={m.id === ultimoResumo} /> : null}
                      {m.decisoes?.map((d, i) => (
                        <CartaoDecisao key={d.titulo} d={d} aoDecidir={(aceita) => void pedir(api.decidir(workspace.id, m.id, i, aceita))} />
                      ))}
                      {m.plano?.criadas ? <Andamento plano={m.plano} retrato={retrato} pedir={pedir} irPara={irPara} /> : m.plano ? <CartaoPlano m={m} aoAprovar={() => void pedir(api.aprovarPlano(workspace.id, m.id))} /> : null}
                    </VStack>
                  </ChatMessageBubble>
                )}
              </ChatMessage>
            ))}
            {arquitetoPensando ? (
              <ChatMessage sender="assistant" name={pensa === 'facilitador' ? 'Facilitador' : 'Arquiteto'} avatar={<Avatar nome={pensa === 'prancheta' ? 'arquiteto' : pensa} humor="trabalhando" tamanho={32} />}>
                <HStack gap={2} vAlign="center"><Spinner size="sm" aria-label="Trabalhando" /><Text color="secondary">{pensa === 'facilitador' ? 'Pensando na sua ideia' : pensa === 'prancheta' ? 'Entendendo o pedido' : 'Lendo o projeto e pesquisando'}</Text></HStack>
                {atividade.length ? <ChatToolCalls calls={chamadas(atividade, true)} /> : null}
              </ChatMessage>
            ) : null}
          </ChatMessageList>
        ) : null}
      </ChatLayout>
    </VStack>
  );
}

/** Fica acima do campo, fora do histórico: uma conversa nova não pode esconder o que está travando uma tarefa. */
function FaltaChave({ retrato, pedir, irPara }: { retrato: Retrato; pedir: Pedir; irPara: IrPara }) {
  const abertos = (retrato.estado.pedidosCofre ?? []).filter((p) => p.estado === 'aberto');
  const p = abertos[0];
  // Guardada por outro projeto ou com o app fechado: nada volta a gastar cota sem a pessoa pedir.
  if (!p && retrato.estado.missao?.esperaCofre && retrato.config.autonomia === 'autonomo' && !retrato.arquitetoPensando && !retrato.fazendo) return (
    <VStack width="100%" maxWidth={820} style={{ marginInline: 'auto' }}>
      <Banner status="info" title="A chave que faltava já está no cofre" description="O plano pode começar." endContent={<Button size="sm" variant="primary" label="Continuar" onClick={() => void pedir(api.pausar(retrato.workspace.id, false))} />} />
    </VStack>
  );
  if (!p) return null;
  const resto = abertos.length - 1;
  return (
    <VStack width="100%" maxWidth={820} style={{ marginInline: 'auto' }}>
      <Banner status="warning" title={`Preciso da chave: ${p.servico}`}
        description={[p.paraQue, p.tarefas.length ? `${p.tarefas.join(', ')} espera por ela.` : '', resto ? `Depois ${resto === 1 ? 'falta mais 1' : `faltam mais ${resto}`}.` : ''].filter(Boolean).join(' ')}
        endContent={
          <HStack gap={2}>
            <Button size="sm" variant="ghost" label="Seguir sem" tooltip="Uso um substituto falso nos testes. Dá para adicionar depois, em Ajustes, Cofre." onClick={() => void pedir(api.recusarPedido(retrato.workspace.id, p.id))} />
            <Button size="sm" variant="primary" label="Adicionar no cofre" onClick={() => irPara('ajustes', `cofre/${p.id}`)} />
          </HStack>
        } />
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
        {plano.equipe?.length ? (
          <VStack gap={2}>
            <Text type="label">{plano.estado === 'aprovado' ? 'Entraram na equipe deste projeto' : 'Entram na equipe deste projeto'}</Text>
            {plano.equipe.map((a) => (
              <Collapsible key={a.nome} defaultIsOpen={false} trigger={<HStack gap={2} vAlign="center"><Avatar nome={a.nome} humor="feliz" tamanho={28} /><VStack><Text weight="medium">{a.nome}</Text><Text type="supporting" color="secondary">{a.descricao}</Text></VStack></HStack>}>
                <Markdown density="compact" headingLevelStart={5}>{a.instrucoes}</Markdown>
              </Collapsible>
            ))}
          </VStack>
        ) : null}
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
