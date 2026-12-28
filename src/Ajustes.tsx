import { Dialog } from '@astryxdesign/core/Dialog';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { SideNav, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { Heading, Text } from '@astryxdesign/core/Text';
import { BookOpenIcon, CodeBracketIcon, ComputerDesktopIcon, KeyIcon, SparklesIcon, UsersIcon } from '@heroicons/react/24/outline';
import { useId } from 'react';
import type { Retrato } from '../core/tipos.ts';
import type { Pedir, Sistema } from './App.tsx';
import { Codigo } from './Codigo.tsx';
import { Cofre } from './Cofre.tsx';
import { Equipe } from './Equipe.tsx';
import { Maquinas } from './Maquinas.tsx';
import { Memoria } from './Memoria.tsx';
import { dosAjustes, Ponto } from './Sinal.tsx';

export const ABAS = {
  projeto: ['Código e testes', CodeBracketIcon], cofre: ['Cofre', KeyIcon], equipe: ['Equipe e skills', UsersIcon], memoria: ['Memória e travas', BookOpenIcon],
  modelos: ['Modelos e cota', SparklesIcon], maquinas: ['Máquinas', ComputerDesktopIcon],
} as const;
export type Aba = keyof typeof ABAS;
/** Separadas por quem é afetado: mexer em um projeto não pode parecer que vale para todos, nem o contrário. */
const GRUPOS: [string, Aba[]][] = [['Este projeto', ['projeto', 'cofre', 'equipe', 'memoria']], ['Todos os projetos', ['modelos', 'maquinas']]];

/** Os ajustes abrem por cima da conversa, que continua onde estava. */
export function Ajustes({ aba, alvo, setAba, fechar, retrato, sistema, pedir, atualizar }: { aba: Aba; alvo?: string; setAba: (a: Aba) => void; fechar: () => void; retrato: Retrato; sistema: Sistema | null; pedir: Pedir; atualizar: () => Promise<boolean> }) {
  const titulo = useId();
  const sinais = dosAjustes(retrato, sistema);
  return (
    <Dialog isOpen onOpenChange={(v) => { if (!v) fechar(); }} width={1120} maxHeight="min(800px, calc(100dvh - 2rem))" padding={0} aria-labelledby={titulo}>
      {/* Uma altura só para todas as páginas: a janela não pula ao trocar de uma para outra. */}
      <HStack style={{ height: 'min(800px, calc(100dvh - 2rem))' }}>
        <SideNav style={{ width: 232, flexShrink: 0, borderInlineEnd: '1px solid var(--color-border)' }} header={<VStack padding={3}><Text type="label" as="h1" id={titulo}>Ajustes</Text></VStack>}>
          {GRUPOS.map(([nome, abas]) => (
            <SideNavSection key={nome} title={nome === 'Este projeto' ? retrato.workspace.nome : nome}>
              {abas.map((a) => <SideNavItem key={a} label={ABAS[a][0]} icon={ABAS[a][1]} isSelected={a === aba} endContent={<Ponto s={sinais[a]} />} onClick={() => setAba(a)} />)}
            </SideNavSection>
          ))}
        </SideNav>
        <StackItem size="fill" style={{ minWidth: 0 }}>
          <VStack height="100%">
            <HStack vAlign="center" hAlign="between" paddingInline={4} paddingBlock={3}>
              <Heading level={3} accessibilityLevel={2}>{ABAS[aba][0]}</Heading>
              <IconButton size="sm" variant="ghost" label="Fechar ajustes" tooltip="Fechar (Esc)" icon={<Icon icon="close" size="sm" />} onClick={fechar} />
            </HStack>
            <StackItem size="fill" style={{ minHeight: 0 }}>
              {aba === 'projeto' ? <Codigo key={retrato.workspace.id} retrato={retrato} pedir={pedir} />
                : aba === 'memoria' ? <Memoria retrato={retrato} pedir={pedir} />
                : aba === 'cofre' ? <Cofre key={`${retrato.workspace.id}/${alvo ?? ''}`} retrato={retrato} pedir={pedir} alvo={alvo} />
                : aba === 'maquinas' ? <Maquinas pedir={pedir} />
                : <Equipe parte={aba} retrato={retrato} sistema={sistema} pedir={pedir} atualizar={atualizar} />}
            </StackItem>
          </VStack>
        </StackItem>
      </HStack>
    </Dialog>
  );
}
