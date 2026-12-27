import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { HStack, Layout, LayoutContent, LayoutHeader, VStack } from '@astryxdesign/core/Layout';
import { List, ListItem } from '@astryxdesign/core/List';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { Selector } from '@astryxdesign/core/Selector';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Switch } from '@astryxdesign/core/Switch';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Toolbar } from '@astryxdesign/core/Toolbar';
import { useEffect, useState } from 'react';
import type { ConfigProjeto, Retrato, Verificacao } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { api } from './util.ts';

// Os mesmos limites que o motor aplica ao salvar.
const MAXIMO_VERIFICACOES = 20;

/** Mudanças ainda não salvas, por projeto. Ficam fora do componente para sobreviver à troca de tela. */
const rascunhos = new Map<string, ConfigProjeto>();

export function Codigo({ retrato, pedir }: { retrato: Retrato; pedir: Pedir }) {
  const id = retrato.workspace.id;
  const { git } = retrato;
  const [rascunho, setRascunho] = useState(() => ({ id, config: rascunhos.get(id) }));
  const [sugestoes, setSugestoes] = useState<Verificacao[] | null>(null);
  // Se a tela for reaproveitada para outro projeto, o rascunho do anterior não vale.
  const proprio = rascunho.id === id ? rascunho.config : rascunhos.get(id);
  const config = proprio ?? retrato.config;
  const mudou = proprio !== undefined && JSON.stringify(proprio) !== JSON.stringify(retrato.config);

  const mudar = (novo: Partial<ConfigProjeto>) => {
    const proximo = { ...config, ...novo };
    rascunhos.set(id, proximo);
    setRascunho({ id, config: proximo });
  };
  const descartar = () => { rascunhos.delete(id); setRascunho({ id, config: undefined }); };
  const mudarItem = (alvo: string, novo: Partial<Verificacao>) =>
    mudar({ verificacoes: config.verificacoes.map((v) => (v.id === alvo ? { ...v, ...novo } : v)) });

  const buscar = () => {
    setSugestoes(null);
    void pedir(api.sugerirVerificacoes(id).then(setSugestoes)).then((ok) => { if (!ok) setSugestoes([]); });
  };
  useEffect(buscar, [id]);

  const novas = (sugestoes ?? []).filter((s) => !config.verificacoes.some((v) => v.id === s.id || v.comando.trim() === s.comando.trim()));
  const cheio = config.verificacoes.length >= MAXIMO_VERIFICACOES;
  const incompleta = config.verificacoes.some((v) => !v.nome.trim() || !v.comando.trim());

  return (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider padding={3}>
          <Toolbar
            label="Ações de código e verificações" gap={2}
            startContent={<Text color="secondary">{mudou ? 'Há mudanças não salvas.' : 'Como o código é feito, testado e entregue.'}</Text>}
            endContent={
              <HStack gap={2} vAlign="center">
                {mudou ? <Button label="Desfazer" variant="ghost" onClick={descartar} /> : null}
                <Button label="Salvar" variant="primary" isDisabled={!mudou || incompleta}
                  clickAction={async () => { if (await pedir(api.configurar(id, config))) descartar(); }} />
              </HStack>
            }
          />
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={4}>
          <VStack gap={6} maxWidth={760}>
            <VStack gap={3}>
              <Heading level={4} accessibilityLevel={2}>Git (o histórico do código)</Heading>
              {!git.usa ? (
                <VStack gap={3}>
                  <Text>Esta pasta ainda não usa Git, o programa que guarda o histórico do código. Com ele, cada agente trabalha em uma cópia separada e nada muda na sua pasta até você aceitar.</Text>
                  <Text color="secondary">Criar o repositório registra os arquivos atuais como ponto de partida, só neste Mac. Nada é enviado para a internet.</Text>
                  <HStack><Button label="Criar repositório Git" clickAction={async () => { await pedir(api.iniciarGit(id)); }} /></HStack>
                </VStack>
              ) : (
                <VStack gap={3}>
                  {!git.temCommits ? <Banner status="warning" title="O repositório ainda não tem nenhum commit" description="Commit é um ponto salvo no histórico. Faça o primeiro para os agentes terem de onde começar." /> : null}
                  <MetadataList>
                    <MetadataListItem label="Branch atual">{git.branch ?? 'Nenhuma'}</MetadataListItem>
                    <MetadataListItem label="Sua pasta">{git.limpo === undefined ? 'Não deu para conferir' : git.limpo ? 'Tudo salvo em commit' : 'Há mudanças sem commit, que os agentes não enxergam'}</MetadataListItem>
                    <MetadataListItem label="GitHub">{git.github ?? 'Não conectado'}</MetadataListItem>
                  </MetadataList>
                </VStack>
              )}
            </VStack>

            <VStack gap={3}>
              <Heading level={4} accessibilityLevel={2}>Como os agentes trabalham</Heading>
              <Selector label="Autonomia" width={360} value={config.autonomia} onChange={(v) => mudar({ autonomia: v === 'autonomo' ? 'autonomo' : 'acompanhar' })}
                options={[{ value: 'autonomo', label: 'Trabalhar sozinho' }, { value: 'acompanhar', label: 'Eu aprovo cada passo' }]} />
              <Selector label="Quando um plano passa em tudo" width={360} value={config.aoTerminar} onChange={(v) => mudar({ aoTerminar: v === 'pr' || v === 'esperar' ? v : 'juntar' })}
                options={[{ value: 'juntar', label: 'Juntar na minha branch' }, { value: 'pr', label: 'Abrir um PR no GitHub' }, { value: 'esperar', label: 'Esperar por mim' }]} />
              <Text type="supporting" color="secondary">Vale só quando ele trabalha sozinho. Abrir PR envia o código ao GitHub sem perguntar antes.</Text>
              <Switch label="Testar na tela" description="Depois de mexer em algo visível, um agente abre o projeto em um navegador isolado, usa como uma pessoa usaria e tira fotos. Os testes que passam ficam guardados e rodam de novo sem gastar cota."
                value={config.testarNaTela} onChange={(testarNaTela) => mudar({ testarNaTela })} />
              <TextInput label="Comando para abrir o projeto" isOptional description="Ex.: npm run dev. Vazio, o app descobre sozinho." width={360} value={config.comandoServidor} onChange={(comandoServidor) => mudar({ comandoServidor })} />
              <Switch label="Uma pasta separada por tarefa" description="Vários agentes escrevem código ao mesmo tempo sem atrapalhar uns aos outros. Precisa de Git. Desligado, rodam um de cada vez na sua própria pasta."
                value={config.usarGit} onChange={(usarGit) => mudar({ usarGit })} />
              <Switch label="Revisão automática" description="Outro agente lê o código antes de juntar. Gasta um pouco mais da sua cota."
                value={config.revisarCodigo} onChange={(revisarCodigo) => mudar({ revisarCodigo })} />
              <Switch label="Sugerir travas" description="Quando o revisor pega um erro e ele é corrigido, o app tenta criar uma regra para ele não voltar. Trabalhando sozinho, ela já vale se passar na prova; senão, você decide."
                value={config.sugerirTravas} onChange={(sugerirTravas) => mudar({ sugerirTravas })} />
              <Switch label="Economizar minutos do GitHub Actions" description="Pede ao GitHub para não rodar os workflows no envio do plano quando tudo já passou aqui. Se o repositório exige esses workflows para aceitar o PR, ele fica travado: deixe desligado ou exija o status jonathan/verificacoes."
                value={config.economizarActions} onChange={(economizarActions) => mudar({ economizarActions })} />
              <NumberInput label="Máximo de rodadas" description="Quantas vezes o agente tenta corrigir antes de pedir a sua ajuda." width={240}
                min={1} max={10} isIntegerOnly hasNumberSteppers value={config.maxRodadas} onChange={(maxRodadas) => mudar({ maxRodadas })} />
            </VStack>

            <VStack gap={3}>
              <Heading level={4} accessibilityLevel={2}>Verificações</Heading>
              <Text color="secondary">Comandos (como testes) que o app roda para conferir o trabalho dos agentes. Eles rodam neste Mac, isolados do resto e sem internet, a não ser que você permita, e evitam pagar minutos de CI (testes na nuvem) enquanto os agentes ainda estão ajustando.</Text>
              {config.verificacoes.map((v, i) => (
                <Card key={v.id} padding={3}>
                  <VStack gap={3}>
                    <TextInput label="Nome" value={v.nome} onChange={(nome) => mudarItem(v.id, { nome: nome.slice(0, 80) })}
                      status={v.nome.trim() ? undefined : { type: 'error', message: 'Dê um nome.' }} />
                    <TextArea label="Comando" rows={2} value={v.comando} onChange={(comando) => mudarItem(v.id, { comando: comando.slice(0, 1000) })}
                      status={v.comando.trim() ? undefined : { type: 'error', message: 'Escreva o comando.' }} />
                    <Switch label="Permitir internet" description="Só para o que precisa baixar algo." value={v.rede} onChange={(rede) => mudarItem(v.id, { rede })} />
                    <Switch label="É um passo de preparação" description="Roda antes de o agente começar (ex.: instalar dependências)." value={v.preparo} onChange={(preparo) => mudarItem(v.id, { preparo })} />
                    <HStack gap={3} vAlign="end" hAlign="between">
                      <NumberInput label="Tempo limite" units="min" width={160} min={1} max={60} isIntegerOnly value={v.limiteMin} onChange={(limiteMin) => mudarItem(v.id, { limiteMin })} />
                      <Button label="Remover" aria-label={`Remover verificação ${v.nome || i + 1}`} variant="ghost" onClick={() => mudar({ verificacoes: config.verificacoes.filter((x) => x.id !== v.id) })} />
                    </HStack>
                  </VStack>
                </Card>
              ))}
              {!config.verificacoes.length ? <Text type="supporting" color="secondary">Nenhuma verificação ainda. Sem elas, o trabalho é juntado sem ser testado.</Text> : null}
              <HStack gap={2} vAlign="center">
                <Button label="Escrever um comando" isDisabled={cheio}
                  onClick={() => mudar({ verificacoes: [...config.verificacoes, { id: `v-${Date.now().toString(36)}`, nome: '', comando: '', rede: false, preparo: false, limiteMin: 10 }] })} />
                {cheio ? <Text type="supporting" color="secondary">O limite é de {MAXIMO_VERIFICACOES} verificações.</Text> : null}
              </HStack>
            </VStack>

            {retrato.roteiros.length ? (
              <VStack gap={2}>
                <Heading level={4} accessibilityLevel={2}>Testes na tela guardados</Heading>
                <Text color="secondary">Rodam de novo a cada plano que mexe na tela, sem gastar cota. Remova um se ele não fizer mais sentido.</Text>
                <List hasDividers>
                  {retrato.roteiros.map((r) => <ListItem key={r.id} label={r.titulo} endContent={<Button size="sm" variant="ghost" label="Remover" aria-label={`Remover ${r.titulo}`} onClick={() => void pedir(api.removerRoteiro(retrato.workspace.id, r.id))} />} />)}
                </List>
              </VStack>
            ) : null}

            <VStack gap={2}>
              <Heading level={4} accessibilityLevel={2}>Sugestões para este projeto</Heading>
              <Text color="secondary">Tiradas dos arquivos do projeto. Leia o comando antes de adicionar, principalmente se o projeto não é seu.</Text>
              {sugestoes === null ? <Spinner label="Procurando" /> : novas.length ? (
                <List hasDividers>
                  {novas.map((s) => (
                    <ListItem key={s.id} label={s.nome}
                      description={<Text type="supporting" color="secondary" wordBreak="break-all">{s.comando}{s.rede ? ' (usa internet)' : ''}{s.preparo ? ' (preparação)' : ''}</Text>}
                      endContent={<Button size="sm" label="Adicionar" aria-label={`Adicionar ${s.nome}`} isDisabled={cheio} onClick={() => mudar({ verificacoes: [...config.verificacoes, s] })} />} />
                  ))}
                </List>
              ) : <Text type="supporting" color="secondary">Nenhuma sugestão nova.</Text>}
              <HStack><Button label="Procurar de novo" size="sm" variant="ghost" isDisabled={sugestoes === null} onClick={buscar} /></HStack>
              {mudou ? <Banner status="info" title="Lembre de salvar" description="O que você mudou só vale depois de clicar em Salvar, no alto da tela." /> : null}
            </VStack>
          </VStack>
        </LayoutContent>
      }
    />
  );
}
