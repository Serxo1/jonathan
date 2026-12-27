import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack, Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import type { Memoria as Nota, Retrato, Trava } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { api } from './util.ts';

const TIPOS = { fato: 'Fato', armadilha: 'Armadilha', preferencia: 'Preferência' } as const;

export function Memoria({ retrato, pedir }: { retrato: Retrato; pedir: Pedir }) {
  const id = retrato.workspace.id;
  const { memorias, travas } = retrato;
  const novas = memorias.filter((m) => !m.aceita);
  const valendo = memorias.filter((m) => m.aceita);
  return (
    <Layout
      height="fill" contentWidth={860}
      content={
        <LayoutContent padding={4}>
          <VStack gap={8}>
            {novas.length ? (
              <VStack gap={3}>
                <HStack gap={2} vAlign="center"><Heading level={4} accessibilityLevel={2}>Esperando você</Heading><Badge variant="warning" label={novas.length} /></HStack>
                <Text color="secondary">Foi o que os agentes acharam que vale lembrar. Só passa a valer depois do seu aceite, para que um texto malicioso não vire uma ordem permanente.</Text>
                {novas.map((m) => <CartaoNota key={m.alcance + m.id} m={m} id={id} pedir={pedir} />)}
              </VStack>
            ) : null}
            <VStack gap={3}>
              <Heading level={4} accessibilityLevel={2}>O que os agentes já sabem</Heading>
              <Text color="secondary">Vale para qualquer IA. Cada agente recebe só o que combina com a tarefa dele.</Text>
              {valendo.length ? valendo.map((m) => <CartaoNota key={m.alcance + m.id} m={m} id={id} pedir={pedir} />)
                : <EmptyState isCompact title="Nada anotado ainda" description="Quando um agente descobrir algo que os próximos precisam saber, aparece aqui." />}
            </VStack>
            <VStack gap={3}>
              <Heading level={4} accessibilityLevel={2}>Travas</Heading>
              <Text color="secondary">Regras que acusam, no código, um erro que já aconteceu. Cada uma foi testada: pegou a versão com o erro e aprovou a corrigida. As aceitas rodam em toda tarefa e não gastam cota.</Text>
              {travas.length ? travas.map((t) => <CartaoTrava key={t.id} t={t} id={id} pedir={pedir} />)
                : <EmptyState isCompact title="Nenhuma trava ainda" description="Quando o revisor pegar um erro e ele for corrigido, o app tenta criar uma regra para ele não voltar." />}
            </VStack>
          </VStack>
        </LayoutContent>
      }
    />
  );
}

function CartaoNota({ m, id, pedir }: { m: Nota; id: string; pedir: Pedir }) {
  return (
    <Card padding={3}>
      <VStack gap={2}>
        <Text>{m.texto}</Text>
        {m.porque ? <Text type="supporting" color="secondary">{m.porque}</Text> : null}
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Token size="sm" label={TIPOS[m.tipo]} color={m.tipo === 'armadilha' ? 'orange' : m.tipo === 'preferencia' ? 'purple' : 'default'} />
          <Token size="sm" label={m.alcance === 'pessoal' ? 'Todos os projetos' : 'Este projeto'} />
          <Text type="supporting" color="secondary">{[m.origem, m.em].filter(Boolean).join(', ')}</Text>
        </HStack>
        <HStack gap={2}>
          {!m.aceita ? <Button size="sm" variant="primary" label="Aceitar" onClick={() => void pedir(api.aceitarMemoria(id, m.alcance, m.id))} /> : null}
          <Button size="sm" variant={m.aceita ? 'ghost' : 'secondary'} label={m.aceita ? 'Esquecer' : 'Recusar'} onClick={() => void pedir(api.removerMemoria(id, m.alcance, m.id))} />
        </HStack>
      </VStack>
    </Card>
  );
}

function CartaoTrava({ t, id, pedir }: { t: Trava; id: string; pedir: Pedir }) {
  return (
    <Card padding={3}>
      <VStack gap={2}>
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text weight="medium">{t.id}</Text>
          <Token size="sm" label={t.linguagem} />
          <Token size="sm" label={t.aceita ? 'Valendo' : 'Esperando você'} color={t.aceita ? 'green' : 'orange'} />
        </HStack>
        <Text>{t.mensagem}</Text>
        <Collapsible defaultIsOpen={false} trigger={<Text type="supporting">Ver a regra</Text>}>
          <CodeBlock code={t.regra} title={`.jonathan/travas/${t.id}.yml`} hasLanguageLabel={false} width="100%" size="sm" />
        </Collapsible>
        <HStack gap={2}>
          {!t.aceita ? <Button size="sm" variant="primary" label="Aceitar" onClick={() => void pedir(api.aceitarTrava(id, t.id))} /> : null}
          <Button size="sm" variant={t.aceita ? 'ghost' : 'secondary'} label={t.aceita ? 'Remover' : 'Recusar'} onClick={() => void pedir(api.removerTrava(id, t.id))} />
        </HStack>
      </VStack>
    </Card>
  );
}
