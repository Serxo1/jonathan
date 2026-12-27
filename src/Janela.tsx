import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { HStack } from '@astryxdesign/core/Layout';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import type { ComponentProps } from 'react';

/** Retângulo com uma faixa: o mesmo desenho que o macOS usa para mostrar e esconder painéis. */
export function IconePainel({ lado, ...p }: { lado: 'esquerda' | 'direita' } & ComponentProps<'svg'>) {
  const x = lado === 'esquerda' ? 9 : 15;
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} {...p}><rect x="3" y="4.5" width="18" height="15" rx="3" /><path d={`M${x} 4.5v15`} /></svg>;
}
const Lateral = (p: ComponentProps<'svg'>) => <IconePainel lado="esquerda" {...p} />;

export interface Navegacao { lateral: boolean; alternar: () => void; voltar?: () => void; avancar?: () => void }

/** Largura que os botões do macOS e estes controles ocupam no alto da janela. */
export const ESPACO_CONTROLES = 176;

/** Ao lado dos botões de fechar e minimizar, sempre no mesmo lugar, com ou sem a lateral. */
export function Controles({ lateral, alternar, voltar, avancar }: Navegacao) {
  return (
    <HStack gap={0.5} vAlign="center" className="controles">
      <IconButton size="sm" variant="ghost" label={lateral ? 'Esconder menu' : 'Mostrar menu'} tooltip={lateral ? 'Esconder menu (⌘B)' : 'Mostrar menu (⌘B)'} icon={<Icon icon={Lateral} size="sm" />} onClick={alternar} />
      <IconButton size="sm" variant="ghost" label="Voltar" tooltip="Voltar" isDisabled={!voltar} icon={<Icon icon={ChevronLeftIcon} size="sm" />} onClick={voltar} />
      <IconButton size="sm" variant="ghost" label="Avançar" tooltip="Avançar" isDisabled={!avancar} icon={<Icon icon={ChevronRightIcon} size="sm" />} onClick={avancar} />
    </HStack>
  );
}
