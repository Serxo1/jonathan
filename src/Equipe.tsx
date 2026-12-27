import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { HStack, Layout, LayoutContent, LayoutFooter, LayoutHeader, StackItem, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { List, ListItem } from '@astryxdesign/core/List';
import { Markdown } from '@astryxdesign/core/Markdown';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Heading, Text } from '@astryxdesign/core/Text';
import { useRef, useState } from 'react';
import type { McpEncontrado, Retrato, SkillEncontrada } from '../core/tipos.ts';
import type { Pedir, Sistema } from './App.tsx';
import { Avatar } from './Avatar.tsx';
import { Logo } from './Logo.tsx';
import { Setup } from './Setup.tsx';
import { api, GRUPOS, horario } from './util.ts';

export function Equipe({ retrato, sistema, pedir, atualizar }: { retrato: Retrato; sistema: Sistema | null; pedir: Pedir; atualizar: () => Promise<boolean> }) {
  return (
    <Layout
      height="fill" contentWidth={960}
      header={
        <LayoutHeader hasDivider padding={3}>
          <HStack hAlign="between" vAlign="center">
            <Text color="secondary">Quem trabalha no projeto, com que modelos e quanta cota resta.</Text>
            <Button label="Atualizar" clickAction={async () => { await atualizar(); }} />
          </HStack>
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={4}>
          <VStack gap={8}>
            {sistema?.provedores.filter((p) => p.problema).map((p) => <Banner key={p.id} status="error" title={p.nome} description={p.problema} />)}
            <VStack gap={3}>
              <Heading level={4} accessibilityLevel={2}>Agentes deste projeto</Heading>
              <Text color="secondary">Cada agente é um arquivo Markdown em .jonathan/agentes. Edite, apague ou crie outros.</Text>
              <List hasDividers edge="flush">
                {retrato.agentes.map((a) => (
                  <ListItem key={a.arquivo} label={a.nome} startContent={<Avatar nome={a.nome} humor="feliz" tamanho={36} />} description={<Text type="supporting" color="secondary">{a.descricao}</Text>}
                    endContent={<Button size="sm" label="Mostrar arquivo" onClick={() => void pedir(api.mostrarAgente(retrato.workspace.id, a.nome))} />} />
                ))}
              </List>
            </VStack>
            {/* A chave zera os diálogos abertos ao trocar de projeto. */}
            <SobMedida key={retrato.workspace.id} retrato={retrato} pedir={pedir} />
            <VStack gap={3}>
              <Heading level={4} accessibilityLevel={2}>Cota restante</Heading>
              {sistema?.cotas.length ? sistema.cotas.map((c) => {
                const esgotada = (c.esgotadaAte ?? 0) > Date.now();
                if (!esgotada && c.restante === undefined) return null;
                return (
                  <HStack key={c.grupo} gap={3} vAlign="center">
                    <Logo de={c.grupo === 'agy-gemini' ? 'gemini' : 'claude'} tamanho={24} />
                    <StackItem size="fill">
                      {esgotada ? <Text>{GRUPOS[c.grupo] ?? c.grupo}: esgotada, libera {horario(c.esgotadaAte!)}</Text>
                        : <ProgressBar label={GRUPOS[c.grupo] ?? c.grupo} value={Math.round(c.restante! * 100)} hasValueLabel variant={c.restante! < 0.15 ? 'warning' : 'accent'} />}
                    </StackItem>
                  </HStack>
                );
              }) : null}
              {sistema && !sistema.cotas.some((c) => c.grupo === 'claude') ? <Text type="supporting" color="secondary">A cota do Claude aparece depois do primeiro uso nesta sessão.</Text> : null}
            </VStack>
            <Setup sistema={sistema} pedir={pedir} />
          </VStack>
        </LayoutContent>
      }
    />
  );
}

/** Caracteres que não aparecem na tela mas que o agente lê: podem esconder instruções. */
const INVISIVEIS = /[\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\u{E0000}-\u{E007F}]/u;
const paginaSegura = (url?: string): url is string => !!url && URL.canParse(url) && new URL(url).protocol === 'https:';

function SobMedida({ retrato, pedir }: { retrato: Retrato; pedir: Pedir }) {
  const id = retrato.workspace.id;
  const proposta = retrato.estado.propostaEquipe;
  const [lendo, setLendo] = useState<{ skill: SkillEncontrada; texto?: string } | null>(null);
  const [remover, setRemover] = useState<string | null>(null);
  // Uma leitura que chega depois de o diálogo fechar, ou de outra ser pedida, é descartada.
  const pedido = useRef('');
  const instalada = (skill: string) => retrato.skills.some((s) => s.origem === skill);

  const fechar = () => { pedido.current = ''; setLendo(null); };
  const ler = (skill: SkillEncontrada) => {
    pedido.current = skill.id;
    setLendo({ skill });
    void pedir(api.lerSkill(id, skill.id).then((texto) => { if (pedido.current === skill.id) setLendo({ skill, texto }); }))
      .then((ok) => { if (!ok && pedido.current === skill.id) fechar(); });
  };

  return (
    <VStack gap={6}>
      <VStack gap={3}>
        <Heading level={4} accessibilityLevel={2}>Sob medida para este projeto</Heading>
        <Text color="secondary">Sugere agentes para o que este projeto tem de específico e procura, em catálogos públicos, skills (guias de instruções prontos) e servidores MCP (programas que ligam um agente a outros serviços). A busca envia só nomes de tecnologias.</Text>
        <HStack gap={3} vAlign="center" wrap="wrap">
          <Button label={proposta ? 'Propor de novo' : 'Propor equipe'} variant="primary" isDisabled={retrato.equipePensando} onClick={() => void pedir(api.proporEquipe(id))} />
          {retrato.equipePensando ? (
            <HStack gap={2} vAlign="center"><Spinner size="sm" aria-label="Trabalhando" /><Text color="secondary">Analisando o projeto e procurando nos catálogos</Text></HStack>
          ) : proposta ? <Text type="supporting" color="secondary">{`Última sugestão: ${horario(Date.parse(proposta.em))}.`}</Text> : null}
        </HStack>
      </VStack>

      {proposta ? (
        <VStack gap={3}>
          <Heading level={5} accessibilityLevel={3}>Agentes sugeridos</Heading>
          {proposta.agentes.length ? proposta.agentes.map((a) => (
            <Card key={a.nome}>
              <VStack gap={2}>
                <HStack gap={3} hAlign="between" vAlign="center">
                  <Text weight="semibold">{a.nome}</Text>
                  {retrato.agentes.some((x) => x.nome === a.nome)
                    ? <Text type="supporting" color="secondary">Já está na equipe</Text>
                    : <Button size="sm" label="Criar agente" clickAction={async () => { await pedir(api.criarAgente(id, a.nome)); }} />}
                </HStack>
                <Text>{a.descricao}</Text>
                <Text type="supporting" color="secondary">{`Por que: ${a.motivo}`}</Text>
                <Collapsible defaultIsOpen={false} trigger={<Text type="label">Ver as instruções</Text>}>
                  <Markdown density="compact" headingLevelStart={5}>{a.instrucoes}</Markdown>
                </Collapsible>
              </VStack>
            </Card>
          )) : <Text color="secondary">Nenhum agente novo: a equipe atual dá conta.</Text>}

          <Heading level={5} accessibilityLevel={3}>Skills encontradas</Heading>
          {proposta.skills.length ? (
            <List hasDividers edge="flush">
              {proposta.skills.map((s) => (
                <ListItem key={s.id} align="start" label={s.nome}
                  description={
                    <VStack gap={1}>
                      <Text type="supporting">{s.motivo}</Text>
                      <HStack gap={3} vAlign="center" wrap="wrap">
                        <Text type="supporting" color="secondary" hasTabularNumbers>{`${s.oficial ? 'Oficial, ' : ''}de ${s.origem}${s.instalacoes ? `, ${s.instalacoes.toLocaleString('pt-BR')} instalações` : ''}`}</Text>
                        {paginaSegura(s.url) ? <Link href={s.url} type="supporting" isExternalLink newTabLabel="(abre no navegador)">Ver a fonte</Link> : null}
                        {instalada(s.id) ? <Text type="supporting" color="secondary">Instalada</Text> : null}
                      </HStack>
                    </VStack>
                  }
                  endContent={<Button size="sm" label="Ler" onClick={() => ler(s)} />} />
              ))}
            </List>
          ) : <Text color="secondary">Nenhuma skill que valha a pena para este projeto agora.</Text>}

          <Heading level={5} accessibilityLevel={3}>Servidores MCP encontrados</Heading>
          {proposta.mcps.length ? (
            <VStack gap={3}>
              <Text color="secondary">Só para sua informação: o Jonathan não conecta esses servidores, e os agentes daqui rodam sem eles. O trecho serve se você quiser usar um deles por conta própria, por exemplo no arquivo .mcp.json do Claude Code. Eles são feitos por terceiros: confira antes.</Text>
              {proposta.mcps.map((m) => <CartaoMcp key={m.nome} m={m} pedir={pedir} />)}
            </VStack>
          ) : <Text color="secondary">Nenhum servidor que valha a pena para este projeto agora.</Text>}
        </VStack>
      ) : null}

      <VStack gap={3}>
        <Heading level={5} accessibilityLevel={3}>Skills instaladas</Heading>
        {retrato.skills.length ? (
          <List hasDividers edge="flush">
            {retrato.skills.map((s) => (
              <ListItem key={s.nome} label={s.nome}
                description={<Text type="supporting" color="secondary">{`${s.descricao || 'Sem descrição.'} ${s.origem === 'local' ? 'Criada neste computador.' : `Veio de ${s.origem}.`}`}</Text>}
                endContent={<Button size="sm" label="Remover" onClick={() => setRemover(s.nome)} />} />
            ))}
          </List>
        ) : <Text color="secondary">Nenhuma skill instalada neste projeto.</Text>}
      </VStack>

      <AlertDialog
        isOpen={remover !== null} onOpenChange={(aberto) => { if (!aberto) setRemover(null); }}
        title={`Remover a skill ${remover ?? ''}?`} description="O arquivo SKILL.md dela é apagado do projeto."
        cancelLabel="Cancelar" actionLabel="Remover"
        onAction={() => { const nome = remover!; setRemover(null); void pedir(api.removerSkill(id, nome)); }}
      />

      <Dialog isOpen={lendo !== null} onOpenChange={(aberto) => { if (!aberto) fechar(); }} width={760} maxHeight="85dvh">
        {lendo ? (
          <Layout
            header={<DialogHeader title={lendo.skill.nome} subtitle={`De ${lendo.skill.origem}`} onOpenChange={fechar} />}
            content={
              <LayoutContent>
                <VStack gap={3}>
                  <Banner status="warning" title="Instruções escritas por terceiros" description="Uma skill é um conjunto de instruções que o agente vai seguir. Leia tudo antes de instalar e desista se algo pedir o que você não quer." />
                  {lendo.texto === undefined ? <Spinner aria-label="Baixando a skill" label="Baixando o SKILL.md" /> : (
                    <>
                      {INVISIVEIS.test(lendo.texto.replace(/^\uFEFF/, '')) ? <Banner status="error" title="Este arquivo tem caracteres invisíveis" description="Eles podem esconder instruções. Na dúvida, não instale." /> : null}
                      {/* Texto cru de propósito: formatado, comentários e outros trechos ficariam escondidos. */}
                      <CodeBlock code={lendo.texto} title="SKILL.md" language="markdown" isWrapped width="100%" hasCopyButton={false} />
                    </>
                  )}
                </VStack>
              </LayoutContent>
            }
            footer={
              <LayoutFooter hasDivider>
                <HStack gap={2} hAlign="end">
                  <Button label="Fechar" onClick={fechar} />
                  <Button
                    label={instalada(lendo.skill.id) ? 'Instalada' : 'Instalar'} variant="primary"
                    isDisabled={lendo.texto === undefined || instalada(lendo.skill.id)}
                    clickAction={async () => { if (await pedir(api.instalarSkill(id, lendo.skill.id))) fechar(); }}
                  />
                </HStack>
              </LayoutFooter>
            }
          />
        ) : null}
      </Dialog>
    </VStack>
  );
}

const EXECUTORES: Record<string, (pacote: string) => [string, string[]]> = {
  npm: (p) => ['npx', ['-y', p]],
  pypi: (p) => ['uvx', [p]],
  oci: (p) => ['docker', ['run', '-i', '--rm', p]],
};

/** Trecho no formato do .mcp.json. Sem forma conhecida de rodar o pacote, não há trecho. */
function trechoMcp(m: McpEncontrado): string | null {
  const nome = m.nome.split('/').at(-1) || m.nome;
  let servidor: object;
  if (m.tipo === 'remoto') servidor = { type: 'http', url: m.endereco };
  else {
    const corte = m.endereco.indexOf(':');
    const registro = m.endereco.slice(0, corte);
    const pacote = m.endereco.slice(corte + 1);
    if (corte < 0 || !Object.hasOwn(EXECUTORES, registro) || !pacote || pacote.startsWith('-')) return null;
    const [command, args] = EXECUTORES[registro](pacote);
    servidor = { command, args };
  }
  return JSON.stringify({ mcpServers: { [nome]: servidor } }, null, 2);
}

function CartaoMcp({ m, pedir }: { m: McpEncontrado; pedir: Pedir }) {
  const [copiado, setCopiado] = useState(false);
  const trecho = trechoMcp(m);
  return (
    <Card>
      <VStack gap={2}>
        <Text weight="semibold">{m.nome}</Text>
        <Text>{m.descricao || 'Sem descrição.'}</Text>
        <Text type="supporting" color="secondary">{`Por que apareceu: ${m.motivo}`}</Text>
        <Text type="supporting" color="secondary" wordBreak="break-all">{`${m.tipo === 'remoto' ? 'Roda na internet, em' : 'Roda no seu computador, pacote'} ${m.endereco}`}</Text>
        {paginaSegura(m.site) ? <Link href={m.site} type="supporting" isExternalLink newTabLabel="(abre no navegador)">Site do servidor</Link> : null}
        {trecho ? (
          <VStack gap={2}>
            <CodeBlock code={trecho} language="json" isWrapped width="100%" hasCopyButton={false} />
            <HStack gap={3} vAlign="center">
              <Button size="sm" label={copiado ? 'Copiado' : 'Copiar trecho'} onClick={() => void pedir(navigator.clipboard.writeText(trecho).then(() => setCopiado(true)))} />
              <Text type="supporting" color="secondary">Ele pode pedir uma chave de acesso; veja a documentação.</Text>
            </HStack>
          </VStack>
        ) : null}
      </VStack>
    </Card>
  );
}
