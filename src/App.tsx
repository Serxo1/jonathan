import { AppShell } from '@astryxdesign/core/AppShell';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { SideNav, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { useToast } from '@astryxdesign/core/Toast';
import { Cog6ToothIcon, Squares2X2Icon, FolderIcon, FolderPlusIcon, PlusIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Api } from '../core/api.ts';
import type { Retrato, Workspace } from '../core/tipos.ts';
import { Arquitetura } from './Arquitetura.tsx';
import { Artefatos } from './Artefatos.tsx';
import { ABAS, Ajustes, type Aba } from './Ajustes.tsx';
import { Conexoes } from './Conexoes.tsx';
import { Conversa } from './Conversa.tsx';
import { Decisoes } from './Decisoes.tsx';
import { Geral } from './Geral.tsx';
import { Controles, type Navegacao } from './Janela.tsx';
import { Painel } from './Painel.tsx';
import { Prancheta, type AcoesDaMesa } from './Prancheta.tsx';
import { ResizeHandle, useResizable } from '@astryxdesign/core/Resizable';
import type { Vista } from '../core/ordens.ts';
import { Quadro } from './Quadro.tsx';
import { doProjeto, dosAjustes, maisUrgente, Ponto, useVisto } from './Sinal.tsx';
import { Topo } from './Topo.tsx';
import { api, useLargura, usePreferencia } from './util.ts';

export type Tela = 'geral' | 'conversa' | 'quadro' | 'arquitetura' | 'decisoes' | 'artefatos' | 'prancheta' | 'ajustes';
/** `alvo`: a tarefa a abrir no quadro ou a página dos ajustes, que abrem por cima da conversa. */
export type IrPara = (t: Tela, alvo?: string) => void;
const TITULOS: Record<Exclude<Tela, 'ajustes' | 'prancheta'>, string> = { geral: '', conversa: '', quadro: 'Quadro', arquitetura: 'Arquitetura', decisoes: 'Decisões', artefatos: 'Artefatos' };
export type Sistema = Awaited<ReturnType<Api['sistema']>>;
/** Executa um pedido ao motor e mostra o erro, se houver. */
export type Pedir = (acao: Promise<unknown>) => Promise<boolean>;

export function App() {
  const avisar = useToast();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [atual, setAtual] = useState<string | null>(null);
  const [retratos, setRetratos] = useState<Record<string, Retrato>>({});
  const [passos, setPassos] = useState<{ lista: { tela: Exclude<Tela, 'ajustes' | 'prancheta'>; alvo?: string }[]; em: number }>({ lista: [{ tela: 'conversa' }], em: 0 });
  const { tela, alvo } = passos.lista[passos.em]!;
  const [ajustes, setAjustes] = useState<Aba | null>(null);
  const [alvoAjustes, setAlvoAjustes] = useState<string>();
  /** `cofre/<pedido>` abre a página já no que falta. */
  const abrirAjustes = (a = '') => { const [aba = '', resto] = a.split('/'); setAlvoAjustes(resto); setAjustes(aba in ABAS ? aba as Aba : 'projeto'); };
  const irPara: IrPara = (t, a) => t === 'ajustes' ? abrirAjustes(a) : t === 'prancheta' ? abrirPrancheta(a) : setPassos((p) => (p.lista[p.em]!.tela === t && p.lista[p.em]!.alvo === a ? p : { lista: [...p.lista.slice(0, p.em + 1), { tela: t, alvo: a }].slice(-50), em: Math.min(p.em + 1, 49) }));
  /** A prancheta mora ao lado da conversa: é por ela que a pessoa dá as ordens. */
  const [prancheta, setPrancheta] = useState<{ projeto: string; desenho?: string; cheia: boolean; vez: number } | null>(null);
  const [vista, setVista] = useState<Vista>();
  const mesa = useRef<AcoesDaMesa>(null);
  /** Sem dizer qual, abre o último e fica nele: um desenho novo não troca o que a pessoa está vendo. */
  const abrirPrancheta = (desenho?: string, projeto = atual) => {
    if (!projeto) return;
    const ultimo = retratos[projeto]?.estado.desenhos?.at(-1)?.id;
    setPrancheta((p) => { const antes = p?.projeto === projeto ? p : undefined; return { projeto, cheia: antes?.cheia ?? false, desenho: desenho ?? antes?.desenho ?? ultimo, vez: (p?.vez ?? 0) + 1 }; });
    setPassos((p) => (p.lista[p.em]!.tela === 'conversa' ? p : { lista: [...p.lista.slice(0, p.em + 1), { tela: 'conversa' as const }].slice(-50), em: Math.min(p.em + 1, 49) }));
  };
  const aoLado = useResizable({ defaultSize: 480, minSize: 340, maxSize: 900, autoSaveId: 'conversa-ao-lado' });
  const naCheia = useResizable({ defaultSize: 360, minSize: 300, maxSize: 560, autoSaveId: 'conversa-na-cheia' });
  const [lateral, setLateral] = usePreferencia('lateral', true);
  const larga = useLargura(1100); // abaixo disto o resumo espremeria a conversa
  const [painel, setPainel] = usePreferencia('painel', window.innerWidth >= 1240);
  const [sistema, setSistema] = useState<Sistema | null>(null);

  const pedir: Pedir = useCallback(async (acao) => {
    try { await acao; return true; } catch (e) {
      avisar({ type: 'error', body: (e as Error).message });
      return false;
    }
  }, [avisar]);
  const guardar = (r: Retrato) => setRetratos((v) => ({ ...v, [r.workspace.id]: r }));
  const lerSistema = useCallback(() => pedir(api.sistema().then(setSistema)), [pedir]);

  const abrir = (id: string) => {
    setAtual(id);
    void pedir(api.abrir(id).then(guardar));
  };
  const novo = () => pedir(api.escolherPasta().then(async (w) => {
    if (!w) return;
    setWorkspaces(await api.listar());
    setPassos({ lista: [{ tela: 'conversa' }], em: 0 }); // o histórico de um projeto não vale em outro
    abrir(w.id);
  }));

  const esquecer = (w: Workspace) => pedir(api.esquecer(w.id).then((l) => {
    setWorkspaces(l);
    if (w.id === atual) setAtual(null);
  }));

  useEffect(() => {
    void pedir(api.listar().then((l) => {
      setWorkspaces(l);
      if (l[0]) abrir(l[0].id);
      // Os outros também, para a lateral mostrar o que há neles. Uma pasta que sumiu só avisa quando for aberta.
      for (const w of l.slice(1, 20)) api.abrir(w.id).then(guardar, () => {});
    }));
    void lerSistema();
    const parar = [api.aoMudar(guardar), api.aoMudarSetup((setup) => setSistema((v) => v && { ...v, setup })), api.aoMudarCotas((cotas) => setSistema((v) => v && { ...v, cotas }))];
    return () => parar.forEach((f) => f());
  }, []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') { e.preventDefault(); setLateral((v) => !v); } };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  // As cotas mudam a cada uso, então a tela relê ao ser aberta.
  useEffect(() => { if (ajustes === 'modelos') void lerSistema(); }, [ajustes, lerSistema]);

  const retrato = atual ? retratos[atual] : undefined;
  const irAoProjeto = (w: Workspace) => { if (w.id === atual) return irPara('conversa'); abrir(w.id); setPassos({ lista: [{ tela: 'geral' }, { tela: 'conversa' }], em: 1 }); };
  const sinais = retrato ? dosAjustes(retrato, sistema) : null;
  useVisto(tela === 'geral' ? undefined : retrato); // na visão geral a pessoa ainda não viu o conteúdo
  const novaConversa = async () => { if (atual && await pedir(api.novaConversa(atual))) avisar({ type: 'info', body: 'Conversa guardada em .jonathan/conversas. Decisões, memória e quadro continuam valendo.' }); };

  const mesaAberta = tela === 'conversa' && prancheta?.projeto === atual && !!retrato;
  const fecharPrancheta = () => { void Promise.resolve(mesa.current?.gravar()).finally(() => { setPrancheta(null); setVista(undefined); }); };
  // Quando um desenho fica pronto, o painel abre sozinho. Se a pessoa está em outro lugar, só avisa.
  const agora = useRef(atual); // o aviso pode ser clicado bem depois
  agora.current = atual;
  // O primeiro desenho do projeto aparece com o painel já aberto e vazio.
  const primeiro = mesaAberta && !prancheta!.desenho ? retrato!.estado.desenhos?.at(-1)?.id : undefined;
  useEffect(() => { if (primeiro) abrirPrancheta(primeiro); }, [primeiro]);
  const lidas = useRef(new Map<string, Set<string>>());
  useEffect(() => {
    for (const r of Object.values(retratos)) {
      const id = r.workspace.id, antes = lidas.current.get(id);
      lidas.current.set(id, new Set(r.estado.mensagens.map((m) => m.id)));
      const nova = antes && r.estado.mensagens.findLast((m) => m.abre && !antes.has(m.id));
      if (!nova) continue;
      const aqui = id === atual && tela === 'conversa';
      const mesmo = mesaAberta && prancheta?.desenho?.split('/')[0] === nova.desenho;
      // Um pedido da pessoa ou um desenho que terminou abre o painel. Uma mudança pequena em outro desenho só avisa.
      if (aqui && (!mesaAberta || mesmo || nova.noticia !== 'mudou')) { if (!mesmo) void Promise.resolve(mesa.current?.gravar()).finally(() => abrirPrancheta(nova.desenho, id)); continue; }
      const titulo = r.estado.desenhos?.find((d) => d.id === nova.desenho)?.titulo ?? 'O desenho';
      avisar({ type: 'info', body: `${titulo}${id === atual ? '' : `, em ${r.workspace.nome}`}: ${nova.noticia === 'rascunho' ? 'primeira versão na prancheta' : nova.noticia === 'prontas' ? 'desenhos prontos' : 'desenho atualizado'}.`, endContent: <Button size="sm" label="Ver" onClick={() => { if (id !== agora.current) abrir(id); abrirPrancheta(nova.desenho, id); }} /> });
    }
  }, [retratos]);

  const podeRecomecar = !!retrato?.estado.mensagens.length && !retrato.arquitetoPensando && !retrato.fazendo;
  // Nas outras telas o conteúdo precisa da largura toda.
  const cheia = mesaAberta && (prancheta!.cheia || !larga);
  const conversa = larga && tela === 'conversa' && !mesaAberta;
  const navegacao: Navegacao = {
    lateral, alternar: () => setLateral((v) => !v),
    voltar: passos.em > 0 ? () => setPassos((p) => ({ ...p, em: p.em - 1 })) : undefined,
    avancar: passos.em < passos.lista.length - 1 ? () => setPassos((p) => ({ ...p, em: p.em + 1 })) : undefined,
  };

  return (
    <>
    <AppShell
      contentPadding={0} hiddenRegions={lateral && !cheia ? [] : ['sideNav']}
      sideNav={
        <SideNav
          resizable={{ defaultWidth: 256, minWidth: 220, maxWidth: 360 }}
          header={<HStack className="arrastar" height={32} />}
          footer={
            <VStack gap={1}>
              <SideNavItem label="Ajustes" endContent={<Ponto s={sinais && maisUrgente(Object.values(sinais))} />} icon={Cog6ToothIcon} isSelected={!!ajustes} isDisabled={!retrato} onClick={() => irPara('ajustes', 'projeto')} />
              <Conexoes sistema={sistema} verEquipe={() => { if (retrato) irPara('ajustes', 'modelos'); }} />
            </VStack>
          }>
          <SideNavSection title="Começar" isHeaderHidden>
            {workspaces.length ? <SideNavItem label="Visão geral" icon={Squares2X2Icon} isSelected={tela === 'geral'} onClick={() => irPara('geral')} /> : null}
            <SideNavItem label="Nova conversa" icon={PlusIcon} isDisabled={!podeRecomecar || tela === 'geral'} onClick={() => { irPara('conversa'); void novaConversa(); }} />
            <SideNavItem label="Abrir projeto" icon={FolderPlusIcon} onClick={() => void novo()} />
          </SideNavSection>
          {workspaces.length ? (
            <SideNavSection title="Projetos">
              {workspaces.map((w) => (
                <SideNavItem key={w.id} label={w.nome} icon={FolderIcon} isSelected={w.id === atual && tela !== 'geral'} onClick={() => irAoProjeto(w)}
                  endContent={<Ponto s={doProjeto(retratos[w.id])} />}
                  actions={w.id !== atual ? undefined : <IconButton size="sm" variant="ghost" label={`Tirar ${w.nome} da lista`} tooltip="Tirar da lista (não apaga nada)" icon={<Icon icon={XMarkIcon} size="sm" />} onClick={() => void esquecer(w)} />} />
              ))}
            </SideNavSection>
          ) : null}
        </SideNav>
      }>
      {tela === 'geral' && workspaces.length ? (
        <VStack height="100%"><HStack className="arrastar" height={44} style={{ flexShrink: 0 }} /><StackItem size="fill" style={{ minHeight: 0 }}><Geral lista={workspaces} retratos={retratos} abrir={irAoProjeto} novo={() => void novo()} /></StackItem></VStack>
      ) : !retrato ? (
        <VStack height="100%" vAlign="center" hAlign="center" className="arrastar">
          <EmptyState
            icon={<Icon icon={FolderPlusIcon} size="lg" color="secondary" />}
            title="Comece por um projeto"
            description="Escolha uma pasta vazia para uma ideia nova, ou a pasta de um projeto que já existe."
            actions={<Button label="Escolher pasta" variant="primary" onClick={() => void novo()} />}
          />
        </VStack>
      ) : (
        <VStack height="100%">
          <Topo titulo={TITULOS[tela]} voltar={() => irPara('conversa')} verQuadro={() => irPara('quadro')} verPrancheta={() => (mesaAberta ? fecharPrancheta() : abrirPrancheta())} prancheta={mesaAberta} retrato={retrato} pedir={pedir} editores={sistema?.editores ?? []}
            semLateral={!lateral || cheia} painel={conversa ? painel : undefined} alternarPainel={() => setPainel((v) => !v)} />
          {retrato.problema ? <Banner container="section" status="error" title={retrato.problema} /> : null}
          {retrato.paraConferir.length ? (
            <Banner
              container="section" status="warning" title="Confira as instruções deste projeto"
              description={`Vieram com a pasta ou mudaram desde a última vez, em .jonathan: ${retrato.paraConferir.slice(0, 6).join(', ')}${retrato.paraConferir.length > 6 ? ` e mais ${retrato.paraConferir.length - 6}` : ''}. As IAs vão seguir esses textos: leia antes de aceitar, principalmente se o projeto não é seu. Nada roda até lá.`}
              endContent={
                <HStack gap={2}>
                  <Button label="Abrir a pasta" onClick={() => void pedir(api.mostrarArquivo(retrato.workspace.id, 'pasta'))} />
                  <Button label="Aceitar" variant="primary" onClick={() => void pedir(api.aceitarEquipe(retrato.workspace.id))} />
                </HStack>
              }
            />
          ) : null}
          <HStack style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          <StackItem size="fill" style={{ minHeight: 0, minWidth: 0 }}>
            {tela === 'conversa' ? (
              // A conversa e a prancheta ficam no mesmo lugar da árvore nos dois tamanhos: trocar não recarrega o editor.
              <HStack height="100%" style={{ minHeight: 0 }}>
                <VStack height="100%" width={mesaAberta ? (cheia ? naCheia : aoLado).size : '100%'} style={{ flexShrink: 0, minWidth: 0, maxWidth: mesaAberta ? 'calc(100% - 400px)' : undefined }}>
                  <Conversa key={retrato.workspace.id} retrato={retrato} pedir={pedir} irPara={irPara} {...(mesaAberta && { vista, mesa })} />
                </VStack>
                {mesaAberta ? (
                  <>
                    <ResizeHandle hasDivider resizable={cheia ? naCheia : aoLado} label="Largura da conversa" />
                    <StackItem size="fill" style={{ minWidth: 0 }}>
                      <Prancheta key={retrato.workspace.id} abrir={prancheta!.desenho} vez={prancheta!.vez} trocar={(desenho) => abrirPrancheta(desenho)} retrato={retrato} pedir={pedir} irPara={irPara} aoVer={setVista} mesa={mesa}
                        cheia={cheia} alternarCheia={larga ? () => setPrancheta((p) => p && { ...p, cheia: !p.cheia }) : undefined} fechar={fecharPrancheta} />
                    </StackItem>
                  </>
                ) : null}
              </HStack>
            )
              : tela === 'quadro' ? <Quadro key={`${retrato.workspace.id}/${alvo}`} abrir={alvo} retrato={retrato} pedir={pedir} irAoArquiteto={() => irPara('conversa')} />
              : tela === 'arquitetura' ? <Arquitetura key={retrato.workspace.id} retrato={retrato} pedir={pedir} irAoArquiteto={() => irPara('conversa')} />
              : tela === 'artefatos' ? <Artefatos key={retrato.workspace.id} retrato={retrato} pedir={pedir} />
              : <Decisoes retrato={retrato} />}
          </StackItem>
          {painel && conversa ? <Painel retrato={retrato} pedir={pedir} irPara={irPara} /> : null}
          </HStack>
        </VStack>
      )}
    </AppShell>
    {ajustes && retrato ? <Ajustes aba={ajustes} alvo={alvoAjustes} setAba={(a) => { setAlvoAjustes(undefined); setAjustes(a); }} fechar={() => setAjustes(null)} retrato={retrato} sistema={sistema} pedir={pedir} atualizar={lerSistema} /> : null}
    {/* Depois do restante: o Electron aplica as áreas de arrastar na ordem do documento. */}
    <Controles {...navegacao} />
    </>
  );
}
