import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Divider } from '@astryxdesign/core/Divider';
import { DropdownMenu, DropdownMenuDivider, DropdownMenuItem } from '@astryxdesign/core/DropdownMenu';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { ArrowsPointingInIcon, ArrowsPointingOutIcon, PaintBrushIcon, TrashIcon } from '@heroicons/react/24/outline';
import { useToast } from '@astryxdesign/core/Toast';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { lugar, TELAS, type Acoes, type Aviso, type CursorNaPrancheta, type DaPrancheta, type Pedaco } from '../core/prancheta.ts';
import type { Vista } from '../core/ordens.ts';
import type { Desenho, Retrato, VersaoDesenho } from '../core/tipos.ts';
import type { IrPara, Pedir } from './App.tsx';
import { NomeModelo } from './Logo.tsx';
import { api, nomeModelo } from './util.ts';

const ORIGEM = 'prancheta://app';
/** O canvas não entende os tokens do tema: cada versão tem uma cor fixa, legível nos dois fundos. */
const CORES = ['#C2673F', '#2F6FDE', '#8250DF'];
const trabalhando = (d: Desenho) => d.estado === 'criando' || d.versoes.some((v) => v.estado === 'desenhando');

/** Conversa com a página isolada. Só aceita o que vem dela, e trata tudo como dado. */
function usePagina(aoAvisar: (a: Aviso) => void) {
  const quadro = useRef<HTMLIFrameElement>(null);
  const espera = useRef(new Map<number, { ok: (v: any) => void; nao: (e: Error) => void }>());
  const n = useRef(0);
  const ouvinte = useRef(aoAvisar);
  ouvinte.current = aoAvisar;
  useEffect(() => {
    const ouvir = (e: MessageEvent<DaPrancheta>) => {
      if (e.origin !== ORIGEM || e.source !== quadro.current?.contentWindow || !e.data || typeof e.data !== 'object') return;
      if ('aviso' in e.data) return ouvinte.current(e.data.aviso);
      const p = espera.current.get(e.data.n);
      espera.current.delete(e.data.n);
      if (e.data.erro !== undefined) p?.nao(new Error(String(e.data.erro))); else p?.ok(e.data.valor);
    };
    window.addEventListener('message', ouvir);
    return () => window.removeEventListener('message', ouvir);
  }, []);
  const chamar = useCallback(<K extends keyof Acoes>(acao: K, ...args: Parameters<Acoes[K]>) => new Promise<Awaited<ReturnType<Acoes[K]>>>((ok, nao) => {
    espera.current.set(++n.current, { ok, nao });
    quadro.current?.contentWindow?.postMessage({ n: n.current, acao, args }, ORIGEM);
  }), []);
  return { quadro, chamar };
}

/** O painel ao lado da conversa. Quem pede, comenta e aprova em palavras é a conversa; aqui a pessoa vê e mexe com a mão. */
export function Prancheta({ abrir, trocar, vez, ...p }: Comum & { abrir?: string; /** Muda a cada pedido para abrir, mesmo que seja o mesmo. */ vez: number; trocar: (id: string) => void }) {
  const desenhos = p.retrato.estado.desenhos ?? [];
  const [idDesenho, versao] = abrir?.split('/') ?? [];
  const d = desenhos.find((x) => x.id === idDesenho) ?? desenhos.at(-1);
  const temDesenho = !!d;
  useEffect(() => { if (!temDesenho) p.aoVer(undefined); }, [temDesenho]);
  if (d) return <Mesa key={`${p.retrato.workspace.id}/${d.id}`} d={d} desenhos={desenhos} trocar={trocar} foco={versao} vez={vez} {...p} />;
  return (
    <VStack height="100%">
      <HStack hAlign="end" padding={2}><Janela {...p} /></HStack>
      <StackItem size="fill"><VStack height="100%" vAlign="center" hAlign="center" padding={6}><EmptyState icon={<Icon icon={PaintBrushIcon} size="lg" color="secondary" />} title="Nenhum desenho ainda" description="Peça na conversa a tela que você quer ver. Por exemplo: desenhe a tela inicial." /></VStack></StackItem>
    </VStack>
  );
}

export interface AcoesDaMesa { gravar(): Promise<void>; soltar(): void }
interface Comum {
  retrato: Retrato; pedir: Pedir; irPara: IrPara; cheia: boolean; alternarCheia?: () => void; fechar: () => void;
  /** O que a pessoa está olhando, para a conversa entender "aqui" e "este botão". */
  aoVer: (v: Vista | undefined) => void;
  /** A conversa grava o que a pessoa acabou de mexer antes de enviar, e solta o pedaço selecionado. */
  mesa: RefObject<AcoesDaMesa | null>;
}
function Janela({ cheia, alternarCheia, fechar }: Pick<Comum, 'cheia' | 'alternarCheia' | 'fechar'>) {
  return (
    <HStack gap={1}>
      {alternarCheia ? <IconButton size="sm" variant="ghost" aria-pressed={cheia} label={cheia ? 'Diminuir a prancheta' : 'Prancheta em tela cheia'} tooltip={cheia ? 'Diminuir' : 'Tela cheia, com a conversa ao lado'} icon={<Icon icon={cheia ? ArrowsPointingInIcon : ArrowsPointingOutIcon} size="sm" />} onClick={alternarCheia} /> : null}
      <IconButton size="sm" variant="ghost" label="Fechar a prancheta" tooltip="Fechar" icon={<Icon icon="close" size="sm" />} onClick={fechar} />
    </HStack>
  );
}

function Mesa({ d, desenhos, trocar, retrato, pedir, irPara, aoVer, mesa, foco: pedido, vez, ...janela }: { d: Desenho; desenhos: Desenho[]; trocar: (id: string) => void; foco?: string; vez: number } & Comum) {
  const id = retrato.workspace.id;
  const [pronta, setPronta] = useState(false);
  const [falha, setFalha] = useState('');
  const [pedaco, setPedaco] = useState<Pedaco | null>(null);
  const [foco, setFoco] = useState<string>();
  const [apagando, setApagando] = useState(false);
  const avisar = useToast();
  const salvando = useRef<Promise<unknown>>(Promise.resolve());
  const { quadro, chamar } = usePagina((a) => {
    if (a.tipo === 'pronto') setPronta(true);
    else if (a.tipo === 'falhou') setFalha('O editor não abriu neste computador.');
    else if (a.tipo === 'mudou') { const vai = api.editarDesenho(id, d.id, String(a.tela), String(a.jsx)); salvando.current = Promise.allSettled([salvando.current, vai]); void pedir(vai); }
    else if (a.tipo === 'dica') avisar({ type: 'info', body: String(a.texto).slice(0, 200) });
    else if (a.tipo === 'selecao') { setPedaco(a.pedaco); if (a.pedaco) setFoco(a.pedaco.tela.split('/')[0]); }
  });

  /** Só age depois que a última mudança feita à mão chegou ao app. */
  const gravar = async () => {
    if (pronta && !falha) { await Promise.race([chamar('descarregar'), new Promise((r) => setTimeout(r, 6_000))]).catch(() => {}); await salvando.current; }
  };
  const depois = async <T,>(fazer: () => T | Promise<T>): Promise<T> => { await gravar(); return fazer(); };
  useEffect(() => { mesa.current = { gravar, soltar: () => { setPedaco(null); void chamar('soltar').catch(() => {}); } }; return () => { mesa.current = null; }; });

  // ---------- desenhos ----------
  const revisoes = JSON.stringify(d.versoes.map((v) => [v.id, v.rev]));
  const vistas = useRef<Map<string, number> | null>(null);
  const fila = useRef(Promise.resolve());
  useEffect(() => {
    if (!pronta) return;
    const agora = new Map<string, number>(JSON.parse(revisoes));
    fila.current = fila.current.then(async () => {
      const antes = vistas.current;
      vistas.current = agora;
      await chamar('carregar', await api.telasDoDesenho(id, d.id), matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro');
      // O que mudou enquanto a pessoa olha aparece peça por peça, com o cursor de quem fez.
      if (antes) for (const [i, v] of d.versoes.entries()) if (v.rev > (antes.get(v.id) ?? 0)) await Promise.all(v.telas.map((t, k) => chamar('revelar', `${v.id}/${t}`, { ...cursor(v, i), id: `${v.id}${k ? `-${t}` : ''}` })));
    }).catch((e: Error) => setFalha(`Não consegui mostrar um desenho: ${e.message}`));
  }, [pronta, revisoes]);

  const quantas = d.versoes.length;
  useEffect(() => {
    if (!pronta || !quantas) return;
    const fim = lugar(quantas - 1, 'celular');
    // Dois quadros depois: o espaço novo já foi medido pelo editor.
    fila.current = fila.current.then(() => new Promise((r) => setTimeout(r, 120))).then(() => chamar('enquadrar', [], { width: fim.x + TELAS.celular[0], height: fim.y + TELAS.celular[1] })).catch(() => {});
  }, [pronta, quantas, janela.cheia]);

  // ---------- cursores ----------
  const ativos = JSON.stringify(d.versoes.map((v, i) => (v.estado === 'desenhando' && v.passo !== 'Esperando a vez' ? cursor(v, i) : null)).filter(Boolean));
  useEffect(() => { if (pronta) { fila.current = fila.current.then(() => chamar('cursores', JSON.parse(ativos))).catch(() => {}); } }, [pronta, ativos, revisoes]);

  const escolher = (v: string) => { setFoco(v); setPedaco(null); void chamar('enquadrar', [`${v}/computador`, `${v}/celular`]).catch(() => {}); };
  useEffect(() => { if (pedido && pronta) { setFoco(pedido); fila.current = fila.current.then(() => chamar('enquadrar', [`${pedido}/computador`, `${pedido}/celular`])).catch(() => {}); } }, [pedido, vez, pronta]);
  const melhor = d.versoes.find((v) => v.id === d.escolhida) ?? d.versoes.find((v) => v.indicada) ?? d.versoes.find((v) => v.telas.length);
  const v = d.versoes.find((x) => x.id === foco) ?? melhor;
  const tarefa = retrato.estado.tarefas.findLast((t) => t.desenho === d.id);
  const construindo = !!tarefa && tarefa.status !== 'concluida' && tarefa.status !== 'cancelada';
  const [aprovando, setAprovando] = useState(false);
  const doFoco = pedaco && v && pedaco.caminho.length && pedaco.tela.startsWith(`${v.id}/`) ? pedaco : undefined;
  const chaveVista = JSON.stringify([d.id, v?.id, doFoco]);
  useEffect(() => { aoVer({ desenho: d.id, ...(v && { versao: v.id }), ...(doFoco && { pedaco: doFoco }) }); }, [chaveVista]);
  useEffect(() => () => aoVer(undefined), []);
  const ocupada = v?.estado === 'desenhando';
  const espera = v?.passo === 'Esperando a vez' && retrato.maquina?.freio;
  const situacao = d.passo && !d.versoes.some((x) => x.estado === 'desenhando') ? d.passo
    : ocupada ? (espera ? `Esperando a vez: ${espera.toLowerCase()}` : v?.passo)
    : v?.problema ?? (v?.avisos?.length ? `Falta acertar: ${v.avisos[0]}` : v?.comentario);

  return (
    <VStack height="100%" style={{ minHeight: 0 }}>
      <VStack gap={2} padding={2} paddingInline={3}>
        <HStack hAlign="between" vAlign="center" gap={2}>
          <DropdownMenu button={{ label: d.titulo, variant: 'ghost', size: 'sm' }} menuWidth={280}>
            {[...desenhos].reverse().slice(0, 12).map((x) => <DropdownMenuItem key={x.id} icon={PaintBrushIcon} label={x.titulo} description={x.estado === 'aprovado' ? 'Aprovado' : trabalhando(x) ? 'Desenhando' : undefined} onClick={() => void depois(() => trocar(x.id))} />)}
            <DropdownMenuDivider />
            <DropdownMenuItem icon={TrashIcon} label="Apagar este desenho" isDisabled={trabalhando(d) || construindo} onClick={() => setApagando(true)} />
          </DropdownMenu>
          <HStack gap={1} vAlign="center">
            {trabalhando(d) ? <Button size="sm" variant="ghost" label="Parar" onClick={() => void pedir(api.pararDesenho(id, d.id))} /> : null}
            {v?.temAnterior && !ocupada ? <Button size="sm" variant="ghost" label="Desfazer mudança" tooltip="Troca pelo desenho de antes da última mudança. Clique outra vez para voltar." onClick={() => void depois(() => pedir(api.voltarDesenho(id, d.id, v.id)))} /> : null}
            {v?.estado === 'falhou' ? <Button size="sm" label="Tentar de novo" onClick={() => void pedir(api.refazerDesenho(id, d.id, v.id))} /> : null}
            {construindo ? <Button size="sm" label="Ver construção" onClick={() => irPara('quadro', tarefa.id)} />
              : v?.telas.length ? <Button size="sm" variant="primary" label="Aprovar e construir" isLoading={aprovando} isDisabled={ocupada} onClick={() => { setAprovando(true); void depois(() => pedir(api.aprovarDesenho(id, d.id, v.id))).finally(() => setAprovando(false)); }} /> : null}
            <Janela {...janela} />
          </HStack>
        </HStack>
        {d.versoes.length > 1 && v ? (
          <SegmentedControl label="Versão" size="sm" layout="fill" value={v.id} onChange={escolher}>
            {d.versoes.map((x) => <SegmentedControlItem key={x.id} value={x.id} label={`${x.nome}${x.nota !== undefined ? `, ${x.nota.toLocaleString('pt-BR')}` : ''}${x.id === d.escolhida ? ' (aprovada)' : ''}`} />)}
          </SegmentedControl>
        ) : null}
        {v ? (
          <HStack gap={3} vAlign="center" style={{ minWidth: 0 }}>
            {v.modelo ? <HStack style={{ flexShrink: 0, whiteSpace: 'nowrap' }}><NomeModelo id={v.modelo} familia={v.familia} provedor={v.provedor} /></HStack> : null}
            {situacao ? <HStack gap={2} vAlign="center" style={{ minWidth: 0 }}>{ocupada ? <Spinner size="sm" aria-label="Trabalhando" /> : null}<Text type="supporting" color="secondary" maxLines={1}>{situacao}</Text></HStack> : null}
          </HStack>
        ) : null}
      </VStack>
      <Divider />
      <StackItem size="fill" style={{ minHeight: 0, position: 'relative' }}>
        {/* A página tem origem própria e não abre janelas nem navega: o desenho das IAs é código e roda lá dentro. */}
        <iframe ref={quadro} title="Prancheta de design" src={`${ORIGEM}/index.html`} sandbox="allow-scripts allow-same-origin" style={{ width: '100%', height: '100%', border: 0, display: 'block' }} />
        {falha ? <VStack padding={3} style={{ position: 'absolute', insetInline: 0, top: 0 }}><Banner status="error" title={falha} isDismissable onDismiss={() => setFalha('')} /></VStack> : null}
        {!d.versoes.length ? (
          <VStack vAlign="center" hAlign="center" padding={6} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            {d.problema ? <Text color="secondary">{d.problema}</Text> : <HStack gap={2} vAlign="center"><Spinner size="sm" aria-label="Trabalhando" /><Text color="secondary">{d.passo ?? 'Começando'}</Text></HStack>}
          </VStack>
        ) : null}
      </StackItem>
      <AlertDialog isOpen={apagando} onOpenChange={setApagando} title={`Apagar "${d.titulo}"?`} description="As versões e as mudanças deste desenho somem e não voltam." actionLabel="Apagar" cancelLabel="Manter"
        onAction={() => { setApagando(false); void pedir(api.removerDesenho(id, d.id)); }} />
    </VStack>
  );
}

function cursor(v: VersaoDesenho, i: number): CursorNaPrancheta {
  const base = { id: v.id, nome: v.modelo ? nomeModelo(v.modelo) : v.nome, cor: CORES[i % CORES.length]! };
  const [width, height] = TELAS.computador;
  return v.telas.length ? { ...base, tela: `${v.id}/${v.telas[0]}`, x: 0.72, y: 0.4 } : { ...base, contorno: { ...lugar(i, 'computador'), width, height }, x: 0.4, y: 0.4 };
}
