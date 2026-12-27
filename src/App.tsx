import { AppShell } from '@astryxdesign/core/AppShell';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, StackItem, VStack } from '@astryxdesign/core/Layout';
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { useToast } from '@astryxdesign/core/Toast';
import { BookOpenIcon, PhotoIcon, ChatBubbleLeftRightIcon, CodeBracketIcon, CubeTransparentIcon, FolderPlusIcon, LightBulbIcon, ScaleIcon, UsersIcon, ViewColumnsIcon } from '@heroicons/react/24/outline';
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
import marca from './logos/jonathan.png';
import { Projetos } from './Projetos.tsx';
import { Quadro } from './Quadro.tsx';
import { Topo } from './Topo.tsx';
import { api, somarAoRascunho } from './util.ts';

type Tela = 'brainstorm' | 'arquiteto' | 'quadro' | 'arquitetura' | 'decisoes' | 'artefatos' | 'memoria' | 'codigo' | 'equipe';
export type Sistema = Awaited<ReturnType<Api['sistema']>>;
/** Executa um pedido ao motor e mostra o erro, se houver. */
export type Pedir = (acao: Promise<unknown>) => Promise<boolean>;

export function App() {
  const avisar = useToast();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [atual, setAtual] = useState<string | null>(null);
  const [retratos, setRetratos] = useState<Record<string, Retrato>>({});
  const [tela, setTela] = useState<Tela>('arquiteto');
  const [recolhido, setRecolhido] = useState(false);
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

  return (
    <AppShell
      contentPadding={0}
      sideNav={
        <SideNav
          collapsible={{ buttonLabel: 'Recolher menu', isCollapsed: recolhido, onCollapsedChange: setRecolhido }}
          resizable={{ defaultWidth: 248, minWidth: 200, maxWidth: 360 }}
          header={<SideNavHeading heading="Jonathan" icon={<img src={marca} alt="" width={28} height={28} />} />}
          topContent={<Projetos lista={workspaces} atual={workspaces.find((w) => w.id === atual)} recolhido={recolhido} abrir={abrir} novo={() => void novo()} esquecer={(w) => void esquecer(w)} />}
          footer={<Conexoes sistema={sistema} recolhido={recolhido} verEquipe={() => { if (retrato) setTela('equipe'); }} />}>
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
        <VStack height="100%" vAlign="center" hAlign="center">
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
            novaConversa={tela === 'arquiteto' && retrato.estado.mensagens.length && !retrato.arquitetoPensando ? () => void novaConversa() : undefined} />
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
          {!retrato.estado.modoEscolhido && !retrato.paraConferir.length ? (
            <Banner
              container="section" status="info" title="Como você quer trabalhar neste projeto?"
              description="Sozinho: você faz o pedido, e o app planeja, constrói, testa e junta na sua branch. Outra IA confere cada passo no seu lugar, e ele só chama se travar ou se envolver dinheiro, publicação ou dados de pessoas. Use em pastas suas ou de quem você confia. Você pode mudar depois em Código e verificações."
              endContent={
                <HStack gap={2}>
                  <Button label="Quero acompanhar" onClick={() => void pedir(api.escolherModo(retrato.workspace.id, 'acompanhar'))} />
                  <Button label="Trabalhar sozinho" variant="primary" onClick={() => void pedir(api.escolherModo(retrato.workspace.id, 'autonomo'))} />
                </HStack>
              }
            />
          ) : null}
          <StackItem size="fill" style={{ minHeight: 0 }}>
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
        </VStack>
      )}
    </AppShell>
  );
}
