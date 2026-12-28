import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { useState } from 'react';
import type { Ideia, Pergunta } from '../core/tipos.ts';

const OUTRA = ' outra'; // o espaço evita bater com uma opção escrita pela IA
interface Resposta { opcao: string; outra: string }
interface Andamento { passo: number; respostas: Resposta[]; fechado: boolean }

/** Fica fora do componente para a pessoa poder trocar de tela no meio. */
const andamentos = new Map<string, Andamento>();
const final = (r?: Resposta) => (r?.opcao === OUTRA ? r.outra.trim() : r?.opcao ?? '');

/** Escolher entre as ideias também é uma pergunta, e vem primeiro porque muda as outras. */
export const comIdeias = (perguntas: Pergunta[] = [], ideias: Ideia[] = []): Pergunta[] =>
  (ideias.length > 1 ? [{ pergunta: 'Qual caminho você quer seguir?', porque: 'Os detalhes de cada um estão na conversa, logo acima.', opcoes: ideias.map((i) => i.titulo) }, ...perguntas] : perguntas);

/** Uma pergunta por vez, com a resposta marcada. Tudo vai de uma vez no fim. */
export function Perguntas({ id, perguntas, enviar }: { id: string; perguntas: Pergunta[]; enviar: (texto: string) => Promise<boolean> }) {
  const [a, setA] = useState<Andamento>(() => andamentos.get(id) ?? { passo: 0, respostas: [], fechado: false });
  const [enviando, setEnviando] = useState(false);
  const mudar = (novo: Partial<Andamento>) => { const n = { ...a, ...novo }; andamentos.set(id, n); setA(n); };

  const p = perguntas[a.passo]!;
  const atual = a.respostas[a.passo] ?? { opcao: '', outra: '' };
  const responder = (r: Partial<Resposta>) => { const respostas = [...a.respostas]; respostas[a.passo] = { ...atual, ...r }; mudar({ respostas }); };
  const ultima = a.passo === perguntas.length - 1;
  const respondida = !!final(atual);
  const alguma = perguntas.some((_, i) => final(a.respostas[i]));

  const mandar = async () => {
    setEnviando(true);
    await enviar(perguntas.flatMap((x, i) => (final(a.respostas[i]) ? [`${x.pergunta}\n${final(a.respostas[i])}`] : [])).join('\n\n'));
    setEnviando(false);
  };
  const seguir = () => { if (!ultima) mudar({ passo: a.passo + 1 }); else if (alguma) void mandar(); };

  if (a.fechado) {
    return (
      <Card padding={2}>
        <HStack gap={3} vAlign="center" hAlign="between">
          <Text color="secondary">{perguntas.length === 1 ? 'Há uma pergunta esperando sua resposta.' : `Há ${perguntas.length} perguntas esperando sua resposta.`}</Text>
          <Button size="sm" label="Responder" onClick={() => mudar({ fechado: false })} />
        </HStack>
      </Card>
    );
  }
  return (
    <Card padding={4}>
      <VStack gap={3}>
        <HStack gap={2} vAlign="center" hAlign="between">
          <Text type="supporting" color="secondary" role="status">{`Pergunta ${a.passo + 1} de ${perguntas.length}`}</Text>
          <IconButton size="sm" variant="ghost" label="Responder depois" tooltip="Responder depois" icon={<Icon icon={XMarkIcon} size="sm" />} onClick={() => mudar({ fechado: true })} />
        </HStack>
        <VStack gap={3} style={{ maxHeight: '42vh', overflowY: 'auto' }}>
          <VStack gap={1}>
            <Heading level={4} accessibilityLevel={3}>{p.pergunta}</Heading>
            {p.porque ? <Text type="supporting" color="secondary">{p.porque}</Text> : null}
          </VStack>
          <RadioList key={a.passo} label={p.pergunta} isLabelHidden value={atual.opcao} onChange={(v: string) => responder({ opcao: v })} width="100%">
            {[...new Set(p.opcoes)].map((o) => <RadioListItem key={o} value={o} label={o} />)}
            <RadioListItem value={OUTRA} label="Outra resposta" />
          </RadioList>
          {atual.opcao === OUTRA ? <TextInput label="Sua resposta" isLabelHidden hasAutoFocus width="100%" placeholder="Escreva do seu jeito" value={atual.outra} onChange={(outra) => responder({ outra })} onEnter={() => { if (respondida) seguir(); }} /> : null}
        </VStack>
        <HStack gap={2} vAlign="center">
          {a.passo > 0 ? <Button variant="ghost" label="Voltar" onClick={() => mudar({ passo: a.passo - 1 })} /> : null}
          <StackItem size="fill"><span /></StackItem>
          {!respondida && !ultima ? <Button variant="ghost" label="Pular" onClick={seguir} /> : null}
          <Button variant="primary" label={ultima ? 'Enviar' : 'Próximo'} isLoading={enviando} isDisabled={ultima ? !alguma : !respondida} onClick={seguir} />
        </HStack>
      </VStack>
    </Card>
  );
}

/** Nas mensagens antigas a pergunta fica só como registro; a resposta está na mensagem seguinte. */
export function PerguntasFeitas({ perguntas }: { perguntas: Pergunta[] }) {
  return <VStack gap={1}>{perguntas.map((p) => <Text key={p.pergunta} color="secondary">{p.pergunta}</Text>)}</VStack>;
}
