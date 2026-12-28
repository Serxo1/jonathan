import { Grid } from '@astryxdesign/core/Grid';
import { Card } from '@astryxdesign/core/Card';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { List, ListItem } from '@astryxdesign/core/List';
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList';
import { Spinner } from '@astryxdesign/core/Spinner';
import { pixel, proportional, Table } from '@astryxdesign/core/Table';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { useEffect, useState } from 'react';
import { TIPOS_TAREFA, type AvaliacaoModelo, type EstadoSetup, type ModeloDisponivel, type OpcaoModelo, type TabelaModelos, type TipoTarefa } from '../core/tipos.ts';
import type { Pedir, Sistema } from './App.tsx';
import { Logo, NomeModelo } from './Logo.tsx';
import { api, nomeModelo, TIPOS } from './util.ts';

const ETAPAS: Partial<Record<EstadoSetup['fase'], string>> = {
  descobrindo: 'Procurando os modelos',
  pesquisando: 'Pesquisando na web',
  testando: 'Testando na prática',
};
const ESFORCOS = { low: 'baixo', medium: 'médio', high: 'alto' } as const;

/** O bastante para cada cabeçalho caber em uma linha. */
const LARGURAS: Record<TipoTarefa, number> = { arquitetura: 104, implementacao: 78, interface: 84, revisao: 82, pesquisa: 90, escrita: 76, simples: 80 };
/** As CLIs põem o esforço no fim do nome: "Gemini Neon (Medium)". */
function separar(nome: string): { nome: string; esforco?: string } {
  const m = /^(.*\S)\s*\((low|medium|high)\)$/i.exec(nome);
  return m ? { nome: m[1]!, esforco: ESFORCOS[m[2]!.toLowerCase() as keyof typeof ESFORCOS] } : { nome };
}

const numero = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
/** Só o que muda quem faz a tarefa: a ordem, o modelo e o esforço. */
const assinatura = (opcoes: OpcaoModelo[]) => opcoes.map((o) => `${o.provedor}/${o.modelo}/${o.esforco ?? ''}`).join(' ');
const paginaWeb = (url: string) => URL.canParse(url) && ['https:', 'http:'].includes(new URL(url).protocol);

export function Setup({ sistema, pedir }: { sistema: Sistema | null; pedir: Pedir }) {
  const [aoVivo, setAoVivo] = useState<EstadoSetup | null>(null);
  const [comTeste, setComTeste] = useState(false);
  // Depois de aplicar, `sistema` fica velho até a tela reler; esta cópia vale só enquanto ele não muda.
  const [relida, setRelida] = useState<{ de: Sistema | null; tabela: TabelaModelos } | null>(null);
  useEffect(() => api.aoMudarSetup(setAoVivo), []);

  const setup = aoVivo ?? sistema?.setup;
  const tabela = relida && relida.de === sistema ? relida.tabela : sistema?.tabela;
  const rodando = !!setup && setup.fase in ETAPAS;

  const opcoes = (lista: OpcaoModelo[]) => (
    <VStack gap={1}>
      {lista.map((o, i) => (
        <HStack key={o.provedor + o.modelo + i} gap={1.5} vAlign="center" wrap="wrap">
          <Text type="supporting" color="secondary" hasTabularNumbers>{`${i + 1}.`}</Text>
          <NomeModelo id={sistema?.versoes[o.modelo] ?? o.modelo} familia={o.familia} provedor={o.provedor} />
          {o.esforco ? <Text type="supporting" color="secondary">{`esforço ${ESFORCOS[o.esforco]}`}</Text> : null}
        </HStack>
      ))}
      {!lista.length ? <Text color="secondary">nenhum</Text> : null}
    </VStack>
  );

  const aplicar = () => void pedir(api.aplicarProposta().then(() => api.sistema()).then((s) => setRelida({ de: sistema, tabela: s.tabela })));

  return (
    <VStack gap={8}>
      <VStack gap={3}>
        <HStack hAlign="between" vAlign="center">
          <Heading level={4} accessibilityLevel={2}>Modelo por tipo de tarefa</Heading>
          <Button size="sm" label="Mostrar arquivo" onClick={() => void pedir(api.mostrarModelos())} />
        </HStack>
        <Text color="secondary">Se a cota acabar ou o modelo falhar, a tarefa passa para o próximo da lista. Revisões preferem um modelo diferente de quem escreveu.</Text>
        {tabela ? (
          <Table idKey="id" verticalAlign="top" data={TIPOS_TAREFA.map((t) => ({ id: t, lista: tabela[t] }))} columns={[
            { key: 'id', header: 'Tarefa', width: pixel(140), renderCell: (l) => TIPOS[l.id] },
            { key: 'lista', header: 'Modelos, na ordem em que são tentados', renderCell: (l) => opcoes(l.lista) },
          ]} />
        ) : <Text color="secondary">Carregando a tabela.</Text>}
      </VStack>

      <VStack gap={3}>
        <Heading level={4} accessibilityLevel={2}>Avaliar meus modelos</Heading>
        <Text color="secondary">Descobre os modelos das suas assinaturas, pesquisa sobre eles e propõe uma tabela nova. Nada muda sem você aplicar. A pesquisa já usa um pouco da sua cota.</Text>
        <RadioList label="Como avaliar" value={comTeste ? 'teste' : 'pesquisa'} onChange={(v: string | null) => setComTeste(v === 'teste')} isDisabled={rodando}>
          <RadioListItem value="pesquisa" label="Só pesquisar" description="Consulta a web sobre cada modelo." />
          <RadioListItem value="teste" label="Pesquisar e testar na prática" description="Além da pesquisa, cada modelo responde a perguntas curtas e desenha a mesma tela, que outros avaliam sem saber de quem é. Gasta cota de todos os modelos." />
        </RadioList>
        {rodando ? (
          <HStack gap={3} vAlign="center" wrap="wrap">
            <Spinner size="sm" aria-label="Avaliando" />
            <VStack gap={0.5}>
              <Text weight="medium">{ETAPAS[setup!.fase]}</Text>
              <Text type="supporting" color="secondary" maxLines={2}>{setup!.detalhe}</Text>
            </VStack>
            <Button size="sm" label="Parar" onClick={() => void pedir(api.pararAvaliacao())} />
          </HStack>
        ) : (
          <HStack gap={3} vAlign="center" wrap="wrap">
            <Button label="Avaliar meus modelos" variant="primary" isDisabled={!sistema} onClick={() => void pedir(api.avaliarModelos(comTeste))} />
            {setup?.em ? <Text type="supporting" color="secondary">{`Última avaliação em ${new Date(setup.em).toLocaleDateString('pt-BR')}.`}</Text> : null}
          </HStack>
        )}
        {setup?.fase === 'erro' ? <Banner status="error" title="A avaliação não terminou" description={setup.detalhe} />
          : !rodando && setup?.detalhe ? <Text type="supporting" color="secondary">{setup.detalhe}</Text> : null}
      </VStack>

      {setup?.avaliacoes.length ? <Resultados avaliacoes={setup.avaliacoes} modelos={setup.modelos} versoes={sistema?.versoes ?? {}} /> : null}

      {setup?.proposta && tabela ? (
        <Proposta atual={tabela} proposta={setup.proposta} opcoes={opcoes} isDisabled={rodando} aoAplicar={aplicar} />
      ) : null}
    </VStack>
  );
}

function Proposta({ atual, proposta, opcoes, isDisabled, aoAplicar }: {
  atual: TabelaModelos; proposta: TabelaModelos; opcoes: (l: OpcaoModelo[]) => React.ReactNode; isDisabled: boolean; aoAplicar: () => void;
}) {
  const linhas = TIPOS_TAREFA.map((t) => ({ id: t, hoje: atual[t], nova: proposta[t], muda: assinatura(atual[t]) !== assinatura(proposta[t]) }));
  const mudancas = linhas.filter((l) => l.muda).length;
  return (
    <VStack gap={3}>
      <Heading level={4} accessibilityLevel={2}>Tabela proposta</Heading>
      <Text color="secondary">{mudancas === 0 ? 'A proposta é igual à tabela em uso.' : mudancas === 1 ? '1 tipo de tarefa muda.' : `${mudancas} tipos de tarefa mudam.`}</Text>
      <Table idKey="id" verticalAlign="top" data={linhas} columns={[
        { key: 'id', header: 'Tarefa', width: pixel(140), renderCell: (l) => TIPOS[l.id] },
        { key: 'hoje', header: 'Hoje', renderCell: (l) => opcoes(l.hoje) },
        { key: 'nova', header: 'Proposta', renderCell: (l) => opcoes(l.nova) },
        { key: 'muda', header: 'Situação', width: pixel(100), renderCell: (l) => (l.muda ? <Token size="sm" color="blue" label="Muda" /> : <Text type="supporting" color="secondary">Igual</Text>) },
      ]} />
      {mudancas ? <HStack><Button label="Aplicar" variant="primary" isDisabled={isDisabled} onClick={aoAplicar} /></HStack> : null}
    </VStack>
  );
}

function Resultados({ avaliacoes, modelos, versoes }: { avaliacoes: AvaliacaoModelo[]; modelos: ModeloDisponivel[]; versoes: Record<string, string> }) {
  const linhas = avaliacoes.map((a) => {
    const m = modelos.find((x) => x.provedor === a.provedor && x.modelo === a.modelo);
    const versao = a.provedor === 'claude' ? versoes[a.modelo] : undefined;
    return { ...a, id: `${a.provedor}/${a.modelo}`, ...separar(versao ? nomeModelo(versao) : m?.nome ?? a.modelo), versao, familia: m?.familia ?? (a.modelo.startsWith('gemini') ? 'gemini' as const : 'claude' as const) };
  });
  type Linha = (typeof linhas)[number];
  /** Em Interface, a nota de quem viu a tela vale mais do que a da pesquisa. */
  const nota = (l: Linha, t: TipoTarefa) => (t === 'interface' ? l.visual?.nota : undefined) ?? l.notas[t];
  const maiores = Object.fromEntries(TIPOS_TAREFA.map((t) => [t, Math.max(...linhas.map((l) => nota(l, t) ?? -1))])) as Record<TipoTarefa, number>;
  const modelo = (l: Linha) => (
    <HStack gap={2} vAlign="center">
      <Logo de={l.familia} />
      <VStack>
        <Text weight="medium">{l.nome}</Text>
        {l.esforco || l.provedor === 'agy' ? (
          <Text type="supporting" color="secondary">{[l.esforco && `esforço ${l.esforco}`, l.provedor === 'agy' && 'via Antigravity'].filter(Boolean).join(', ')}</Text>
        ) : null}
      </VStack>
    </HStack>
  );

  return (
    <VStack gap={3}>
      <Heading level={4} accessibilityLevel={2}>Resultado por modelo</Heading>
      <Text color="secondary">Notas de 0 a 10, com a maior de cada coluna em negrito. A cota mostra quanto o modelo gasta, de 1 (quase nada) a 5 (muito).</Text>
      <Table idKey="id" density="compact" data={linhas} columns={[
        { key: 'nome', header: 'Modelo', width: proportional(1, { minWidth: 215 }), renderCell: modelo },
        ...TIPOS_TAREFA.map((t) => ({
          key: t, header: t === 'implementacao' ? 'Código' : TIPOS[t], align: 'end' as const, width: pixel(LARGURAS[t]),
          renderCell: (l: Linha) => <Text hasTabularNumbers weight={linhas.length > 1 && nota(l, t) === maiores[t] ? 'bold' : 'normal'}>{nota(l, t) === undefined ? '–' : numero(nota(l, t)!)}</Text>,
        })),
        { key: 'custo', header: 'Cota', align: 'end', width: pixel(74), renderCell: (l) => <Text hasTabularNumbers>{`${numero(l.custo)} de 5`}</Text> },
        ...(linhas.some((l) => l.teste) ? [{ key: 'teste', header: 'Teste prático', width: pixel(170), renderCell: (l: Linha) => <Text hasTabularNumbers>{l.teste ? `${l.teste.acertos} de ${l.teste.total} em ${l.teste.segundos} s` : 'Sem teste'}</Text> }] : []),
      ]} />
      <ProvaVisual linhas={linhas.filter((l) => l.visual).sort((a, b) => b.visual!.nota - a.visual!.nota)} />
      <List hasDividers edge="flush" header={<Text type="label">O que a pesquisa achou</Text>}>
        {linhas.map((l) => (
          <ListItem key={l.id} label={modelo(l)} description={
            <VStack gap={1}>
              {l.versao ? <Text type="supporting" color="secondary">{`Versão avaliada: ${l.versao}`}</Text> : null}
              <Text type="supporting">{l.resumo || 'Sem resumo.'}</Text>
              <HStack gap={3} wrap="wrap">
                {l.fontes.filter(paginaWeb).map((f) => <Link key={f} href={f} type="supporting" isExternalLink newTabLabel="(abre no navegador)">{new URL(f).hostname}</Link>)}
              </HStack>
            </VStack>
          } />
        ))}
      </List>
    </VStack>
  );
}

/** As telas da prova, da maior nota para a menor: a pessoa pode discordar dos juízes. */
function ProvaVisual({ linhas }: { linhas: { id: string; nome: string; visual?: { nota: number; comentario: string } }[] }) {
  if (!linhas.length) return null;
  return (
    <VStack gap={3}>
      <Text type="label">A mesma tela, feita por cada modelo</Text>
      <Text type="supporting" color="secondary">O pedido foi a agenda do dia de uma clínica veterinária. Os juízes viram as fotos sem saber de quem eram.</Text>
      <Grid columns={{ minWidth: 300 }} gap={3}>{linhas.map((l) => <FotoDaProva key={l.id} {...l} />)}</Grid>
    </VStack>
  );
}
function FotoDaProva({ id, nome, visual }: { id: string; nome: string; visual?: { nota: number; comentario: string } }) {
  const [qual, setQual] = useState<'computador' | 'celular'>('computador');
  const [foto, setFoto] = useState<string | null>(null);
  useEffect(() => { let vale = true; void api.provaVisual(id, qual).then((f) => { if (vale) setFoto(f); }, () => {}); return () => { vale = false; }; }, [id, qual]);
  return (
    <Card padding={3}>
      <VStack gap={2}>
        <HStack gap={2} vAlign="center" hAlign="between"><Text weight="medium">{nome}</Text><Text hasTabularNumbers weight="semibold">{numero(visual!.nota)}</Text></HStack>
        {foto ? <img src={foto} alt={`Tela feita por ${nome}, no ${qual}`} style={{ width: '100%', height: 200, objectFit: qual === 'celular' ? 'contain' : 'cover', objectPosition: 'top', borderRadius: 'var(--radius-element)' }} /> : null}
        <SegmentedControl label="Tamanho" size="sm" value={qual} onChange={(v) => setQual(v === 'celular' ? 'celular' : 'computador')}><SegmentedControlItem value="computador" label="Computador" /><SegmentedControlItem value="celular" label="Celular" /></SegmentedControl>
        <Text type="supporting" color="secondary">{visual!.comentario}</Text>
      </VStack>
    </Card>
  );
}
