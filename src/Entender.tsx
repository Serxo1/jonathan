import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Heading, Text } from '@astryxdesign/core/Text';
import type { Ideia, Mensagem, ResumoProjeto, Retrato } from '../core/tipos.ts';
import type { Pedir } from './App.tsx';
import { Lista } from './Conversa.tsx';
import { api } from './util.ts';

const CAMPOS: (keyof ResumoProjeto)[] = ['nome', 'problema', 'publico', 'proposta', 'escopoMvp', 'foraDoEscopo', 'hipoteses', 'criteriosDeSucesso', 'restricoes'];
const mesmoResumo = (a: ResumoProjeto, b?: ResumoProjeto) => !!b && CAMPOS.every((c) => JSON.stringify(a[c]) === JSON.stringify(b[c]));

export function Ideias({ ideias }: { ideias: Ideia[] }) {
  return (
    <Grid columns={{ minWidth: 220 }} gap={3}>
      {ideias.map((i) => (
        <Card key={i.titulo}>
          <VStack gap={2}>
            <Heading level={5}>{i.titulo}</Heading>
            <Text>{i.descricao}</Text>
            {i.risco ? <Text type="supporting" color="secondary">{`Risco: ${i.risco}`}</Text> : null}
          </VStack>
        </Card>
      ))}
    </Grid>
  );
}

export function CartaoResumo({ m, retrato, pedir, ultimo }: { m: Mensagem; retrato: Retrato; pedir: Pedir; ultimo: boolean }) {
  const r = m.resumo!;
  const id = retrato.workspace.id;
  const aceito = mesmoResumo(r, retrato.estado.resumo);
  const listas: [string, string[]][] = [
    ['O que entra na primeira versão (MVP)', r.escopoMvp], ['O que fica de fora', r.foraDoEscopo],
    ['Hipóteses a testar, a mais arriscada primeiro', r.hipoteses], ['Como saber se deu certo', r.criteriosDeSucesso], ['Restrições', r.restricoes],
  ];
  return (
    <Card>
      <VStack gap={3}>
        <VStack gap={1}>
          <Text type="supporting" color="secondary">Resumo do projeto</Text>
          <Heading level={4}>{r.nome}</Heading>
        </VStack>
        {([['Problema', r.problema], ['Para quem', r.publico], ['Proposta', r.proposta]] as const).map(([titulo, texto]) => texto ? (
          <VStack key={titulo} gap={1}><Text type="label">{titulo}</Text><Text>{texto}</Text></VStack>
        ) : null)}
        {listas.map(([titulo, itens]) => itens.length ? <Lista key={titulo} titulo={titulo} itens={itens} /> : null)}
        {aceito ? (
          <HStack gap={3} vAlign="center" wrap="wrap">
            <Text color="secondary">Resumo aceito, gravado em .jonathan/projeto.md.</Text>
            <Button size="sm" variant="ghost" label="Mostrar arquivo" onClick={() => void pedir(api.mostrarArquivo(id, 'projeto'))} />
          </HStack>
        ) : ultimo ? (
          <HStack gap={3} vAlign="center" wrap="wrap">
            <Button label="Está bom, planejar" variant="primary" isDisabled={retrato.arquitetoPensando} onClick={() => void pedir(api.aceitarResumo(id, m.id))} />
            <Text type="supporting" color="secondary">Para mudar algo, é só responder na conversa.</Text>
          </HStack>
        ) : <Text type="supporting" color="secondary">Há um resumo mais novo abaixo.</Text>}
      </VStack>
    </Card>
  );
}
