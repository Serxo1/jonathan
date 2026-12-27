import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { HStack, Layout, LayoutContent, VStack } from '@astryxdesign/core/Layout';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { useEffect, useState } from 'react';
import type { ArquivoAlterado, Diferenca } from '../core/tipos.ts';
import { api } from './util.ts';

export type AlvoDiferenca = { tarefa: string } | { plano: string };

// O CodeBlock desenha todas as linhas de uma vez: sem estes limites uma diferença grande congela a janela.
const LINHAS_POR_VEZ = 400;
const ARQUIVOS_POR_VEZ = 100;
const COLUNAS_MAXIMAS = 2000;

export interface Trecho { situacao?: 'novo' | 'apagado'; linhas: string[] }

const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\' };
/** O git põe entre aspas, com escapes em octal, os caminhos fora do ASCII. */
function semAspas(caminho: string): string {
  if (!caminho.startsWith('"')) return caminho;
  const bytes: number[] = [];
  const codificar = new TextEncoder();
  for (const [, octal, escape, resto] of caminho.slice(1, -1).matchAll(/\\([0-7]{3})|\\(.)|([^\\]+)/g)) {
    if (octal) bytes.push(parseInt(octal, 8));
    else bytes.push(...codificar.encode(resto ?? ESCAPES[escape!] ?? escape));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/** Separa o texto unificado por arquivo. Conta com --no-renames: os dois lados têm o mesmo caminho. */
export function separar(texto: string): Map<string, Trecho> {
  const trechos = new Map<string, Trecho>();
  for (const pedaco of texto.split(/^diff --git /m).slice(1)) {
    const linhas = pedaco.split('\n');
    if (linhas.at(-1) === '') linhas.pop();
    const cabecalho = linhas.shift() ?? '';
    const caminho = semAspas(cabecalho.slice(0, (cabecalho.length - 1) / 2)).slice(2);
    const inicio = linhas.findIndex((l) => l.startsWith('@@'));
    const meta = inicio < 0 ? linhas : linhas.slice(0, inicio);
    const trecho = trechos.get(caminho) ?? { linhas: [] };
    // Troca de tipo (arquivo que vira atalho) vem em dois pedaços, um apagando e outro criando.
    if (!trechos.has(caminho)) {
      if (meta.some((l) => l.startsWith('new file mode'))) trecho.situacao = 'novo';
      else if (meta.some((l) => l.startsWith('deleted file mode'))) trecho.situacao = 'apagado';
    } else delete trecho.situacao;
    if (inicio >= 0) {
      trecho.linhas = trecho.linhas.concat(linhas.slice(inicio).map((l) => (l.length > COLUNAS_MAXIMAS ? `${l.slice(0, COLUNAS_MAXIMAS)} […linha cortada]` : l)));
    }
    trechos.set(caminho, trecho);
  }
  return trechos;
}

export function DialogoDiferenca({ id, alvo, titulo, aberto, fechar }: { id: string; alvo: AlvoDiferenca; titulo: string; aberto: boolean; fechar: () => void }) {
  // Quem chama costuma montar o alvo na hora; a chave evita pedir de novo a cada redesenho.
  const chave = JSON.stringify(alvo);
  const [lido, setLido] = useState<{ diferenca: Diferenca; trechos: Map<string, Trecho> } | null>(null);
  const [erro, setErro] = useState('');
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    setLido(null);
    setErro('');
    if (!aberto) return;
    let atual = true;
    api.verDiferenca(id, JSON.parse(chave) as AlvoDiferenca).then(
      (diferenca) => { if (atual) setLido({ diferenca, trechos: separar(diferenca.texto) }); },
      (e: Error) => { if (atual) setErro(e.message); },
    );
    return () => { atual = false; };
  }, [id, chave, aberto, tentativa]);

  return (
    <Dialog isOpen={aberto} onOpenChange={(v) => { if (!v) fechar(); }} width={960} maxHeight="85dvh">
      <Layout
        header={<DialogHeader title={titulo} subtitle="Linhas com + foram adicionadas; linhas com - foram removidas." onOpenChange={fechar} hasDivider />}
        content={
          <LayoutContent>
            {erro ? (
              <Banner status="error" title="Não consegui ler as mudanças" description={erro} endContent={<Button label="Tentar de novo" onClick={() => setTentativa((n) => n + 1)} />} />
            ) : !lido ? (
              <VStack hAlign="center" padding={6}><Spinner size="lg" label="Lendo as mudanças" /></VStack>
            ) : (
              <Arquivos key={chave} diferenca={lido.diferenca} trechos={lido.trechos} />
            )}
          </LayoutContent>
        }
      />
    </Dialog>
  );
}

export function Arquivos({ diferenca, trechos }: { diferenca: Diferenca; trechos: Map<string, Trecho> }) {
  const [limite, setLimite] = useState(ARQUIVOS_POR_VEZ);
  const { arquivos, cortado } = diferenca;
  if (!arquivos.length) return <EmptyState title="Nenhuma mudança" description="Não há arquivos diferentes para mostrar." />;
  const soma = (campo: 'mais' | 'menos') => arquivos.reduce((n, a) => n + a[campo], 0);
  return (
    <VStack gap={4}>
      {cortado ? <Banner status="warning" title="A diferença é grande demais e foi cortada" description="A lista de arquivos está completa, mas o conteúdo de parte deles não aparece aqui. Abra a branch no seu editor para ver tudo." /> : null}
      <Text color="secondary">{arquivos.length === 1 ? '1 arquivo alterado' : `${arquivos.length} arquivos alterados`}. Linhas: {soma('mais')} a mais e {soma('menos')} a menos.</Text>
      {arquivos.slice(0, limite).map((a, i) => <Arquivo key={a.caminho} arquivo={a} trecho={trechos.get(a.caminho)} cortado={cortado} aberto={i === 0} />)}
      {arquivos.length > limite ? <HStack><Button label={`Mostrar mais arquivos (faltam ${arquivos.length - limite})`} onClick={() => setLimite((n) => n + ARQUIVOS_POR_VEZ)} /></HStack> : null}
    </VStack>
  );
}

function Arquivo({ arquivo, trecho, cortado, aberto }: { arquivo: ArquivoAlterado; trecho?: Trecho; cortado: boolean; aberto: boolean }) {
  const [abriu, setAbriu] = useState(aberto);
  const [limite, setLimite] = useState(LINHAS_POR_VEZ);
  const linhas = trecho?.linhas ?? [];
  return (
    <Collapsible
      isOpen={abriu} onOpenChange={setAbriu} chevronPosition="start"
      trigger={
        <HStack gap={2} vAlign="center" wrap="wrap">
          <Text weight="medium" wordBreak="break-all">{arquivo.caminho}</Text>
          <Text type="supporting" color="secondary">+{arquivo.mais} -{arquivo.menos}</Text>
          {trecho?.situacao ? <Token size="sm" label={trecho.situacao === 'novo' ? 'arquivo novo' : 'arquivo apagado'} /> : null}
        </HStack>
      }>
      {/* Fechado não desenha nada, para a lista abrir rápido. */}
      {!abriu ? null : linhas.length ? (
        <VStack gap={2}>
          <CodeBlock code={linhas.slice(0, limite).join('\n')} isDiff isWrapped width="100%" size="sm" hasLanguageLabel={false} />
          {linhas.length > limite ? <HStack><Button size="sm" label={`Mostrar mais linhas (faltam ${linhas.length - limite})`} onClick={() => setLimite((n) => n + LINHAS_POR_VEZ)} /></HStack> : null}
        </VStack>
      ) : (
        <Text type="supporting" color="secondary">
          {!trecho && cortado ? 'O conteúdo deste arquivo ficou de fora do corte.' : 'Não há linhas de texto para mostrar (arquivo binário, vazio ou só com mudança de permissão).'}
        </Text>
      )}
    </Collapsible>
  );
}
