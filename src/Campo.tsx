import { ChatComposer, ChatComposerInput, ChatSendButton, type ChatComposerTrigger } from '@astryxdesign/core/Chat';
import { DropdownMenu, DropdownMenuDivider, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@astryxdesign/core/DropdownMenu';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Token } from '@astryxdesign/core/Token';
import { createStaticSource } from '@astryxdesign/core/Typeahead';
import { CpuChipIcon, HandRaisedIcon, PaperClipIcon, PlusIcon, SparklesIcon } from '@heroicons/react/24/outline';
import { useMemo, useRef, useState } from 'react';
import type { Autonomia, Retrato, Ritmo } from '../core/tipos.ts';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { acharChave } from '../core/chaves.ts';
import type { IrPara, Pedir } from './App.tsx';
import { AvisoChave } from './AvisoChave.tsx';
import { api, useAnexos, useRascunho } from './util.ts';

export const COMANDOS = [
  { id: 'pensar', label: 'pensar', oque: 'Dar forma a uma ideia', texto: 'Quero pensar melhor antes de construir: ' },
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
export function Campo({ retrato, pedir, enviar, irPara, dica }: { dica?: string; retrato: Retrato; pedir: Pedir; enviar: (texto: string, anexos: string[], assim?: boolean) => Promise<boolean>; irPara: IrPara }) {
  const { workspace, arquitetoPensando, config, maquina } = retrato;
  const [rascunho, setRascunho] = useRascunho(workspace.id);
  const [anexos, setAnexos] = useAnexos(workspace.id);
  const arquivo = useRef<HTMLInputElement>(null);
  /** O envio parou porque o texto parece ter uma chave. */
  const [segurado, setSegurado] = useState(false);
  const [arquivos, setArquivos] = useState<{ f: File }[]>([]);

  const anexarUm = (f: File, assim = false) => pedir(f.arrayBuffer().then((b) => api.anexar(workspace.id, f.name, new Uint8Array(b), assim)).then((a) => setAnexos((v) => [...v, a])));
  const anexar = async (lista: File[]) => {
    for (const f of lista) {
      const texto = /\.(txt|md|csv|json|log)$/i.test(f.name) ? await f.text() : '';
      if (texto && acharChave(texto)) setArquivos((v) => [...v.filter((x) => x.f.name !== f.name), { f }]);
      else await anexarUm(f);
    }
  };
  const mandar = (texto: string, assim = false) => {
    if (!texto.trim() || arquitetoPensando) return;
    if (!assim && acharChave(texto)) { setSegurado(true); setTimeout(() => setRascunho(texto)); return; } // o campo se limpa sozinho logo depois de enviar
    setSegurado(false);
    const levados = anexos;
    setRascunho('');
    setAnexos(() => []);
    void enviar(texto.trim(), levados, assim).then((ok) => { if (!ok) { setRascunho(texto); setAnexos(() => levados); } });
  };
  const barra = useMemo<ChatComposerTrigger[]>(() => [{
    character: '/', menuLabel: 'Comandos', emptySearchText: 'Nenhum comando com esse nome',
    searchSource: createStaticSource(COMANDOS.map((c) => ({ id: c.id, label: c.label })), { keywords: (i) => [COMANDOS.find((c) => c.id === i.id)!.oque] }),
    renderItem: (i) => `/${i.label}: ${COMANDOS.find((c) => c.id === i.id)!.oque}`,
    onSelect: (i) => COMANDOS.find((c) => c.id === i.id)!.texto,
  }], []);

  return (
    <VStack gap={1.5} width="100%" maxWidth={820} style={{ marginInline: 'auto' }}>
      <input ref={arquivo} type="file" multiple hidden aria-hidden tabIndex={-1} accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.txt,.md,.csv,.json,.log"
        onChange={(e) => { void anexar([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {segurado ? <AvisoChave texto={rascunho} enviar={() => mandar(rascunho, true)} trocar={setRascunho} irPara={irPara} /> : null}
      {arquivos.map((a) => (
        <Banner key={a.f.name} status="warning" title={`${a.f.name} parece ter uma chave ou senha`} description="Não anexei. Os agentes leem o arquivo inteiro: tire a chave dele antes."
          endContent={<HStack gap={2}><Button size="sm" variant="ghost" label="Não tem, anexar" onClick={() => { setArquivos((v) => v.filter((x) => x !== a)); void anexarUm(a.f, true); }} /><Button size="sm" label="Não anexar" onClick={() => setArquivos((v) => v.filter((x) => x !== a))} /></HStack>} />
      ))}
      <ChatComposer
        className="campo" density="compact"
        value={rascunho} onChange={setRascunho} onSubmit={(t) => mandar(t)}
        isStopShown={arquitetoPensando} onStop={() => void pedir(api.pararConversa(workspace.id))}
        placeholder={dica ?? 'Peça algo ou digite / para ver os comandos'}
        drawer={anexos.length ? <HStack gap={2} wrap="wrap" paddingBlock={2}>{anexos.map((a) => <Token key={a} label={nomeDoAnexo(a)} onRemove={() => setAnexos((v) => v.filter((x) => x !== a))} />)}</HStack> : undefined}
        sendButton={<></>}
        input={
          <HStack gap={1} vAlign="end">
            <DropdownMenu button={{ label: 'Anexar ou usar um comando', isIconOnly: true, size: 'sm', variant: 'ghost', icon: <Icon icon={PlusIcon} size="sm" /> }} hasChevron={false} placement="above" menuWidth={300} menuMaxHeight={440}>
              <DropdownMenuItem icon={PaperClipIcon} label="Anexar arquivo ou imagem" description="Também dá para colar ou arrastar" onClick={() => arquivo.current?.click()} />
              <DropdownMenuDivider />
              {COMANDOS.map((c) => <DropdownMenuItem key={c.id} label={`/${c.label}`} description={c.oque} onClick={() => setRascunho(rascunho.trim() ? `${rascunho}\n${c.texto}` : c.texto)} />)}
            </DropdownMenu>
            <StackItem size="fill" style={{ minWidth: 0, alignSelf: 'center' }}>
              {/* Sem o bloqueio, Enter durante uma resposta limparia o texto sem enviar. */}
              <ChatComposerInput triggers={barra} onFiles={(l) => void anexar(l)} onKeyDown={(e) => { if (arquitetoPensando && e.key === 'Enter' && !e.shiftKey) e.preventDefault(); }} />
            </StackItem>
            <ChatSendButton />
          </HStack>
        }
      />
      <HStack gap={1} vAlign="center" hAlign="between">
        <DropdownMenu button={{ label: MODOS[config.autonomia][0], size: 'sm', variant: 'ghost', tooltip: 'Quanto o Jonathan decide sem perguntar', icon: <Icon icon={config.autonomia === 'autonomo' ? SparklesIcon : HandRaisedIcon} size="sm" /> }} placement="above" menuWidth={320}>
          <DropdownMenuRadioGroup label="Autonomia" value={config.autonomia} onChange={(v) => void pedir(api.escolherModo(workspace.id, v === 'autonomo' ? 'autonomo' : 'acompanhar'))}>
            {(['autonomo', 'acompanhar'] as const).map((m) => <DropdownMenuRadioItem key={m} value={m} label={MODOS[m][0]} description={MODOS[m][1]} />)}
          </DropdownMenuRadioGroup>
        </DropdownMenu>
        {maquina ? (
          <DropdownMenu button={{ label: dica ? RITMOS[maquina.ritmo][0] : `Uso do Mac: ${RITMOS[maquina.ritmo][0].toLowerCase()}`, size: 'sm', variant: 'ghost', tooltip: 'Quanto do computador os agentes podem ocupar', icon: <Icon icon={CpuChipIcon} size="sm" /> }} placement="above" alignment="end" menuWidth={300}>
            <DropdownMenuRadioGroup label="Uso do computador" value={maquina.ritmo} onChange={(v) => void pedir(api.definirRitmo(v as Ritmo))}>
              {(['leve', 'equilibrado', 'maximo'] as const).map((r) => <DropdownMenuRadioItem key={r} value={r} label={RITMOS[r][0]} description={RITMOS[r][1]} />)}
            </DropdownMenuRadioGroup>
          </DropdownMenu>
        ) : null}
      </HStack>
    </VStack>
  );
}
/** Tira a pasta e o código que evita nomes repetidos. */
export const nomeDoAnexo = (caminho: string) => caminho.split('/').at(-1)!.replace(/^[0-9a-f]{8}-/, '');
