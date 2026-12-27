import { ChatComposer, ChatComposerInput, type ChatComposerTrigger } from '@astryxdesign/core/Chat';
import { DropdownMenu, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@astryxdesign/core/DropdownMenu';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { HStack } from '@astryxdesign/core/Layout';
import { Token } from '@astryxdesign/core/Token';
import { createStaticSource } from '@astryxdesign/core/Typeahead';
import { CommandLineIcon, CpuChipIcon, HandRaisedIcon, PaperClipIcon, SparklesIcon } from '@heroicons/react/24/outline';
import { useMemo, useRef } from 'react';
import type { Autonomia, Retrato, Ritmo } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { api, useAnexos, useRascunho } from './util.ts';

export const COMANDOS = [
  { id: 'fase', label: 'analisar', oque: 'Em que fase o projeto está', texto: 'Analise este projeto e diga em que fase ele está.' },
  { id: 'proximo', label: 'próximo', oque: 'O próximo passo mais importante', texto: 'Qual é o próximo passo mais importante deste projeto? Monte o plano.' },
  { id: 'corrigir', label: 'corrigir', oque: 'Encontrar e corrigir um problema', texto: 'Encontre a causa deste problema e planeje a correção: ' },
  { id: 'testar', label: 'testar', oque: 'Cobrir o que ainda não tem teste', texto: 'Veja o que é importante e ainda não tem teste, e planeje os testes.' },
  { id: 'arquitetura', label: 'arquitetura', oque: 'Atualizar o desenho do sistema', texto: 'Atualize o desenho do sistema com cada tecnologia e o porquê.' },
  { id: 'custo', label: 'custo', oque: 'Quanto custa manter no ar', texto: 'Quanto custa manter este projeto no ar hoje e com dez vezes mais uso?' },
];
const RITMOS: Record<Ritmo, [string, string]> = {
  leve: ['Leve', 'Poucos agentes. Sobra computador para você.'], equilibrado: ['Equilibrado', 'Abre agentes enquanto houver folga.'], maximo: ['Máximo', 'Usa quase tudo o que o computador aguenta.'],
};
const MODOS: Record<Autonomia, [string, string]> = {
  autonomo: ['Sozinho', 'Planeja, constrói, testa e entrega. Só chama se travar.'], acompanhar: ['Eu aprovo', 'Espera seu ok em cada decisão, plano e entrega.'],
};

/** Onde a pessoa escreve. Os controles que mudam o que acontece ao enviar ficam aqui, perto do botão. */
export function Campo({ retrato, pedir, enviar }: { retrato: Retrato; pedir: Pedir; enviar: (texto: string, anexos: string[]) => Promise<boolean> }) {
  const { workspace, arquitetoPensando, config, maquina } = retrato;
  const [rascunho, setRascunho] = useRascunho(workspace.id);
  const [anexos, setAnexos] = useAnexos(workspace.id);
  const arquivo = useRef<HTMLInputElement>(null);

  const anexar = async (lista: File[]) => {
    for (const f of lista) await pedir(f.arrayBuffer().then((b) => api.anexar(workspace.id, f.name, new Uint8Array(b))).then((a) => setAnexos((v) => [...v, a])));
  };
  const mandar = (texto: string) => {
    if (!texto.trim() || arquitetoPensando) return;
    const levados = anexos;
    setRascunho('');
    setAnexos(() => []);
    void enviar(texto.trim(), levados).then((ok) => { if (!ok) { setRascunho(texto); setAnexos(() => levados); } });
  };
  const barra = useMemo<ChatComposerTrigger[]>(() => [{
    character: '/', menuLabel: 'Comandos', emptySearchText: 'Nenhum comando com esse nome',
    searchSource: createStaticSource(COMANDOS.map((c) => ({ id: c.id, label: c.label })), { keywords: (i) => [COMANDOS.find((c) => c.id === i.id)!.oque] }),
    renderItem: (i) => `/${i.label}: ${COMANDOS.find((c) => c.id === i.id)!.oque}`,
    onSelect: (i) => COMANDOS.find((c) => c.id === i.id)!.texto,
  }], []);

  return (
    <ChatComposer
      value={rascunho} onChange={setRascunho} onSubmit={mandar}
      isStopShown={arquitetoPensando} onStop={() => void pedir(api.pararConversa(workspace.id))}
      placeholder="Descreva o que você quer construir ou decidir"
      drawer={anexos.length ? <HStack gap={2} wrap="wrap">{anexos.map((a) => <Token key={a} label={nomeDoAnexo(a)} onRemove={() => setAnexos((v) => v.filter((x) => x !== a))} />)}</HStack> : undefined}
      // Sem isto, Enter durante uma resposta limparia o texto sem enviar.
      input={<ChatComposerInput triggers={barra} onFiles={(l) => void anexar(l)} onKeyDown={(e) => { if (arquitetoPensando && e.key === 'Enter' && !e.shiftKey) e.preventDefault(); }} />}
      footerActions={
        <HStack gap={1} vAlign="center" wrap="wrap">
          <input ref={arquivo} type="file" multiple hidden aria-hidden tabIndex={-1} accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.txt,.md,.csv,.json,.log"
            onChange={(e) => { void anexar([...(e.target.files ?? [])]); e.target.value = ''; }} />
          <IconButton size="sm" variant="ghost" label="Anexar arquivo ou imagem" tooltip="Anexar arquivo ou imagem. Também dá para colar ou arrastar." icon={<Icon icon={PaperClipIcon} size="sm" />} onClick={() => arquivo.current?.click()} />
          <DropdownMenu button={{ label: 'Comandos', isIconOnly: true, size: 'sm', variant: 'ghost', tooltip: 'Comandos. Também dá para digitar /', icon: <Icon icon={CommandLineIcon} size="sm" /> }} hasChevron={false} placement="above" menuWidth={280}>
            {COMANDOS.map((c) => <DropdownMenuItem key={c.id} label={`/${c.label}`} description={c.oque} onClick={() => setRascunho(rascunho.trim() ? `${rascunho}\n${c.texto}` : c.texto)} />)}
          </DropdownMenu>
          <DropdownMenu button={{ label: MODOS[config.autonomia][0], size: 'sm', variant: 'ghost', tooltip: 'Quanto o Jonathan decide sem perguntar', icon: <Icon icon={config.autonomia === 'autonomo' ? SparklesIcon : HandRaisedIcon} size="sm" /> }} placement="above" menuWidth={300}>
            <DropdownMenuRadioGroup label="Autonomia" value={config.autonomia} onChange={(v) => void pedir(api.escolherModo(workspace.id, v === 'autonomo' ? 'autonomo' : 'acompanhar'))}>
              {(['autonomo', 'acompanhar'] as const).map((m) => <DropdownMenuRadioItem key={m} value={m} label={MODOS[m][0]} description={MODOS[m][1]} />)}
            </DropdownMenuRadioGroup>
          </DropdownMenu>
          {maquina ? (
            <DropdownMenu button={{ label: RITMOS[maquina.ritmo][0], size: 'sm', variant: 'ghost', tooltip: 'Quanto do computador os agentes podem ocupar', icon: <Icon icon={CpuChipIcon} size="sm" /> }} placement="above" menuWidth={300}>
              <DropdownMenuRadioGroup label="Uso do computador" value={maquina.ritmo} onChange={(v) => void pedir(api.definirRitmo(v as Ritmo))}>
                {(['leve', 'equilibrado', 'maximo'] as const).map((r) => <DropdownMenuRadioItem key={r} value={r} label={RITMOS[r][0]} description={RITMOS[r][1]} />)}
              </DropdownMenuRadioGroup>
            </DropdownMenu>
          ) : null}
        </HStack>
      }
    />
  );
}
/** Tira a pasta e o código que evita nomes repetidos. */
export const nomeDoAnexo = (caminho: string) => caminho.split('/').at(-1)!.replace(/^[0-9a-f]{8}-/, '');
