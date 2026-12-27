import { Banner } from '@astryxdesign/core/Banner';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { Thumbnail } from '@astryxdesign/core/Thumbnail';
import { useState } from 'react';
import type { Passo, ResultadoRoteiro } from '../core/tipos.ts';

function descrever(p: Passo): string {
  switch (p.acao) {
    case 'abrir': return `Abriu a página ${p.caminho}`;
    case 'clicar': return `Clicou em ${p.alvo}`;
    case 'escrever': return `Escreveu no campo ${p.alvo}`;
    case 'escolher': return `Escolheu ${p.texto} em ${p.alvo}`;
    case 'tecla': return `Apertou a tecla ${p.texto}`;
    case 'esperar': return `Esperou aparecer ${p.alvo}`;
    case 'conferir': return `Conferiu que ${p.espera === 'ausente' ? 'não ' : ''}aparece ${p.alvo}`;
    case 'conferirTexto': return `Conferiu que ${p.alvo} mostra “${p.texto}”`;
    case 'recarregar': return 'Recarregou a página';
    case 'tamanho': return `Mudou o tamanho da tela para ${p.largura} × ${p.altura}`;
    case 'foto': return `Tirou a foto “${p.nome}”`;
  }
}

/** O que a IA fez no navegador para conferir a tela, com o que deu certo, o que falhou e as fotos. */
export function TesteNaTela({ projeto, resultados, existentes }: { projeto: string; resultados: ResultadoRoteiro[]; existentes: Set<string> }) {
  const [aberta, setAberta] = useState<{ src: string; nome: string } | null>(null);
  return (
    <VStack gap={2}>
      <Text type="label">Testes na tela</Text>
      {resultados.map((r, n) => (
        <Collapsible key={`${n}-${r.id}`} defaultIsOpen={!r.ok}
          trigger={
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Icon icon={r.ok ? 'success' : 'error'} color={r.ok ? 'success' : 'error'} size="sm" />
              <Text>{r.titulo}</Text>
              <Text type="supporting" color="secondary">{r.ok ? 'passou' : 'falhou'}</Text>
            </HStack>
          }>
          <VStack gap={2}>
            {r.passos.map((p, i) => p.ok ? (
              <HStack key={i} gap={2} vAlign="center">
                <Icon icon="check" color="success" size="sm" label="Deu certo" />
                <Text type="supporting" wordBreak="break-word">{descrever(p.passo)}</Text>
              </HStack>
            ) : <Banner key={i} status="error" title={`Falhou: ${descrever(p.passo)}`} description={p.detalhe || 'O navegador não disse o motivo.'} />)}
            {!r.ok && r.passos.every((p) => p.ok) ? <Banner status="error" title="Os passos foram feitos, mas o teste falhou" description={r.erros.length ? 'Veja abaixo o que a página registrou.' : 'O teste foi interrompido antes do fim.'} /> : null}
            {r.erros.length ? (
              <VStack gap={1}>
                <Text type="label">Erros e avisos da página</Text>
                {r.erros.map((e, i) => <Text key={i} type="supporting" color="secondary" wordBreak="break-word">{e}</Text>)}
              </VStack>
            ) : null}
            {r.fotos.length ? (
              <HStack gap={2} wrap="wrap">
                {r.fotos.some((id) => !existentes.has(id)) ? <Text type="supporting" color="secondary">As fotos mais antigas já foram apagadas para poupar espaço.</Text> : null}
                {r.fotos.filter((id) => existentes.has(id)).map((id, i) => {
                  // Um id de projeto só com números seria lido como endereço IP; o app espera o sufixo `.p` nesse caso.
                  const src = `artefato://${encodeURIComponent(projeto)}${/^\d+$/.test(projeto) ? '.p' : ''}/${encodeURIComponent(id)}`;
                  // O Thumbnail junta label e alt no nome falado; por isso um não repete o outro.
                  return <Thumbnail key={id} src={src} label={`Foto ${i + 1}`} alt={`tela do teste ${r.titulo}`} htmlLoading="lazy"
                    onClick={() => setAberta({ src, nome: `Foto ${i + 1} do teste ${r.titulo}` })} />;
                })}
              </HStack>
            ) : null}
          </VStack>
        </Collapsible>
      ))}
      {aberta ? (
        <Dialog isOpen onOpenChange={(v) => { if (!v) setAberta(null); }} width="80vw" maxHeight="90dvh" padding={4}>
          <VStack gap={3}>
            <DialogHeader title={aberta.nome} onOpenChange={() => setAberta(null)} />
            <img src={aberta.src} alt={aberta.nome} style={{ maxWidth: '100%', alignSelf: 'center' }} />
          </VStack>
        </Dialog>
      ) : null}
    </VStack>
  );
}
