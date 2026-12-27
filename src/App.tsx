import { AppShell } from '@astryxdesign/core/AppShell';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { SideNav, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { useToast } from '@astryxdesign/core/Toast';
import { BookOpenIcon, PhotoIcon, ChatBubbleLeftRightIcon, CodeBracketIcon, CubeTransparentIcon, FolderPlusIcon, LightBulbIcon, PlusIcon, ScaleIcon, UsersIcon, ViewColumnsIcon } from '@heroicons/react/24/outline';
import { useCallback, useEffect, useState } from 'react';
import type { Api } from '../core/api.ts';
import type { Retrato, Workspace } from '../core/tipos.ts';
import { Arquiteto } from './Arquiteto.tsx';
import { Arquitetura } from './Arquitetura.tsx';
import { Artefatos } from './Artefatos.tsx';
import { Brainstorm } from './Brainstorm.tsx';
import { Codigo } from './Codigo.tsx';
import { Conexoes } from './Conexoes.tsx';
import { Decisoes } from './Decisoes.tsx';
import { Equipe } from './Equipe.tsx';
import { Memoria } from './Memoria.tsx';
import { Controles, type Navegacao } from './Janela.tsx';
import { Painel } from './Painel.tsx';
import { Projetos } from './Projetos.tsx';
import { Quadro } from './Quadro.tsx';
import { Topo } from './Topo.tsx';
import { api, somarAoRascunho, useLargura, usePreferencia } from './util.ts';

export type Tela = 'brainstorm' | 'arquiteto' | 'quadro' | 'arquitetura' | 'decisoes' | 'artefatos' | 'memoria' | 'codigo' | 'equipe';
export type Sistema = Awaited<ReturnType<Api['sistema']>>;
/** Executa um pedido ao motor e mostra o erro, se houver. */
export type Pedir = (acao: Promise<unknown>) => Promise<boolean>;

export function App() {
  const avisar = useToast();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [atual, setAtual] = useState<string | null>(null);
  const [retratos, setRetratos] = useState<Record<string, Retrato>>({});
  const [passos, setPassos] = useState<{ lista: Tela[]; em: number }>({ lista: ['arquiteto'], em: 0 });
  const tela = passos.lista[passos.em]!;
  const setTela = (t: Tela) => setPassos((p) => (p.lista[p.em] === t ? p : { lista: [...p.lista.slice(0, p.em + 1), t].slice(-50), em: Math.min(p.em + 1, 49) }));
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
    setTela('arquiteto');
    abrir(w.id);
  }));

  const esquecer = (w: Workspace) => pedir(api.esquecer(w.id).then((l) => {
    setWorkspaces(l);
    if (w.id === atual) setAtual(null);
  }));

  useEffect(() => {
    void pedir(api.listar().then((l) => { setWorkspaces(l); if (l[0]) abrir(l[0].id); }));
    void lerSistema();
    return api.aoMudar(guardar);
  }, []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') { e.preventDefault(); setLateral((v) => !v); } };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  // As cotas mudam a cada uso, então a tela relê ao ser aberta.
  useEffect(() => { if (tela === 'equipe') void lerSistema(); }, [tela, lerSistema]);

  const retrato = atual ? retratos[atual] : undefined;
  // Quantas coisas esperam a pessoa em cada tela.
  const avisos: Partial<Record<Tela, number>> = {
    quadro: (retrato?.estado.tarefas.filter((t) => t.status === 'atencao').length ?? 0) + (retrato?.estado.planos?.filter((p) => p.estado === 'pronto').length ?? 0),
    memoria: (retrato?.memorias.filter((m) => !m.aceita).length ?? 0) + (retrato?.travas.filter((t) => !t.aceita).length ?? 0),
  };
  const levarAoArquiteto = (texto?: string) => { if (texto && atual) somarAoRascunho(atual, texto); setTela('arquiteto'); };
  const grupos: [string, [Tela, string, typeof FolderPlusIcon][]][] = [
    ['Fluxo', [['brainstorm', 'Brainstorm', LightBulbIcon], ['arquiteto', 'Arquiteto', ChatBubbleLeftRightIcon], ['quadro', 'Quadro', ViewColumnsIcon]]],
    ['Contexto', [['arquitetura', 'Arquitetura', CubeTransparentIcon], ['decisoes', 'Decisões', ScaleIcon], ['artefatos', 'Artefatos', PhotoIcon], ['memoria', 'Memória e travas', BookOpenIcon]]],
    ['Execução', [['codigo', 'Código e verificações', CodeBracketIcon], ['equipe', 'Equipe e modelos', UsersIcon]]],
  ];
  const titulo = grupos.flatMap(([, l]) => l).find(([id]) => id === tela)![1];
  const novaConversa = async () => { if (atual && await pedir(api.novaConversa(atual))) avisar({ type: 'info', body: 'Conversa guardada em .jonathan/conversas. Decisões, memória e quadro continuam valendo.' }); };

  const podeRecomecar = !!retrato?.estado.mensagens.length && !retrato.arquitetoPensando && !retrato.fazendo;
  // Nas outras telas o conteúdo precisa da largura toda.
  const conversa = larga && (tela === 'arquiteto' || tela === 'brainstorm');
  const navegacao: Navegacao = {
    lateral, alternar: () => setLateral((v) => !v),
    voltar: passos.em > 0 ? () => setPassos((p) => ({ ...p, em: p.em - 1 })) : undefined,
    avancar: passos.em < passos.lista.length - 1 ? () => setPassos((p) => ({ ...p, em: p.em + 1 })) : undefined,
  };

  return (
    <>
    <AppShell
      contentPadding={0} hiddenRegions={lateral ? [] : ['sideNav']}
      sideNav={
        <SideNav
          resizable={{ defaultWidth: 256, minWidth: 220, maxWidth: 360 }}
          header={<HStack className="arrastar" height={32} />}
          topContent={<Projetos lista={workspaces} atual={workspaces.find((w) => w.id === atual)} abrir={abrir} novo={() => void novo()} esquecer={(w) => void esquecer(w)} />}
          footer={<Conexoes sistema={sistema} verEquipe={() => { if (retrato) setTela('equipe'); }} />}>
          {retrato ? (
            <SideNavSection title="Começar" isHeaderHidden>
              <SideNavItem label="Nova conversa" icon={PlusIcon} isDisabled={!podeRecomecar} onClick={() => { setTela('arquiteto'); void novaConversa(); }} />
            </SideNavSection>
          ) : null}
          {retrato ? grupos.map(([nome, itens]) => (
            <SideNavSection key={nome} title={nome}>
              {itens.map(([id, label, icon]) => (
                <SideNavItem
                  key={id} label={label} icon={icon} isSelected={tela === id} onClick={() => setTela(id)}
                  endContent={avisos[id] ? <Badge variant="warning" label={avisos[id]} /> : undefined}
                />
              ))}
            </SideNavSection>
          )) : <SideNavSection title="Projetos" isHeaderHidden><SideNavItem label="Abrir projeto" icon={FolderPlusIcon} onClick={() => void novo()} /></SideNavSection>}
        </SideNav>
      }>
      {!retrato ? (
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
          <Topo titulo={titulo} retrato={retrato} pedir={pedir} editores={sistema?.editores ?? []}
            semLateral={!lateral} painel={conversa ? painel : undefined} alternarPainel={() => setPainel((v) => !v)} />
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
            {tela === 'arquiteto' ? <Arquiteto key={retrato.workspace.id} retrato={retrato} pedir={pedir} irAoQuadro={() => setTela('quadro')} verArtefatos={() => setTela('artefatos')} verArquitetura={() => setTela('arquitetura')} />
              : tela === 'quadro' ? <Quadro key={retrato.workspace.id} retrato={retrato} pedir={pedir} irAoArquiteto={() => setTela('arquiteto')} />
              : tela === 'brainstorm' ? <Brainstorm key={retrato.workspace.id} retrato={retrato} pedir={pedir} irAoArquiteto={levarAoArquiteto} />
              : tela === 'arquitetura' ? <Arquitetura key={retrato.workspace.id} retrato={retrato} pedir={pedir} irAoArquiteto={() => setTela('arquiteto')} />
              : tela === 'artefatos' ? <Artefatos key={retrato.workspace.id} retrato={retrato} pedir={pedir} />
              : tela === 'memoria' ? <Memoria retrato={retrato} pedir={pedir} />
              : tela === 'codigo' ? <Codigo key={retrato.workspace.id} retrato={retrato} pedir={pedir} />
              : tela === 'decisoes' ? <Decisoes retrato={retrato} />
              : <Equipe retrato={retrato} sistema={sistema} pedir={pedir} atualizar={lerSistema} />}
          </StackItem>
          {painel && conversa ? <Painel retrato={retrato} pedir={pedir} irPara={setTela} /> : null}
          </HStack>
        </VStack>
      )}
    </AppShell>
    {/* Depois do restante: o Electron aplica as áreas de arrastar na ordem do documento. */}
    <Controles {...navegacao} />
    </>
  );
}
