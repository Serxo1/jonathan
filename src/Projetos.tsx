import { Button } from '@astryxdesign/core/Button';
import { DropdownMenu, DropdownMenuDivider, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@astryxdesign/core/DropdownMenu';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, StackItem } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { ChevronUpDownIcon, FolderIcon, FolderPlusIcon, XMarkIcon } from '@heroicons/react/24/outline';
import type { Workspace } from '../core/tipos.ts';

/** Projeto aberto e a troca entre projetos. Tudo no menu abaixo pertence a ele. */
export function Projetos({ lista, atual, recolhido, abrir, novo, esquecer }: {
  lista: Workspace[]; atual?: Workspace; recolhido: boolean; abrir: (id: string) => void; novo: () => void; esquecer: (w: Workspace) => void;
}) {
  const nome = atual?.nome ?? 'Escolher projeto';
  return (
    <DropdownMenu
      menuWidth={232}
      renderTrigger={(p) => recolhido
        ? <Button {...p} label={nome} isIconOnly icon={<Icon icon={FolderIcon} size="sm" />} />
        : (
          <Button {...p} label={`Projeto: ${nome}`} style={{ width: '100%', containerType: 'inline-size' }}>
            <HStack gap={2} vAlign="center" style={{ width: '100cqi' }}>
              <Icon icon={FolderIcon} size="sm" />
              <StackItem size="fill" style={{ minWidth: 0, textAlign: 'start' }}><Text weight="medium" maxLines={1}>{nome}</Text></StackItem>
              <Icon icon={ChevronUpDownIcon} size="sm" color="secondary" />
            </HStack>
          </Button>
        )}>
      {lista.length ? (
        <DropdownMenuRadioGroup label="Projetos" value={atual?.id} onChange={abrir}>
          {lista.map((w) => <DropdownMenuRadioItem key={w.id} value={w.id} label={w.nome} />)}
        </DropdownMenuRadioGroup>
      ) : null}
      {lista.length ? <DropdownMenuDivider /> : null}
      <DropdownMenuItem icon={FolderPlusIcon} label="Abrir projeto" onClick={novo} />
      {atual ? <DropdownMenuItem icon={XMarkIcon} label="Tirar este da lista" description="Não apaga nada da pasta" onClick={() => esquecer(atual)} /> : null}
    </DropdownMenu>
  );
}
