import { Button } from '@astryxdesign/core/Button';
import { ClickableCard } from '@astryxdesign/core/ClickableCard';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { useEffect, useState } from 'react';
import type { Mensagem, Retrato, VersaoDesenho } from '../core/tipos.ts';
import type { IrPara } from './App.tsx';
import { Logo } from './Logo.tsx';
import { api } from './util.ts';

/** O que a conversa mostra de um desenho: o andamento de quem começou agora, ou as versões que ficaram prontas. */
export function NaConversa({ m, retrato, irPara }: { m: Mensagem; retrato: Retrato; irPara: IrPara }) {
  const d = retrato.estado.desenhos?.find((x) => x.id === m.desenho);
  if (!d) return null;
  const abrir = (versao?: string) => irPara('prancheta', versao ? `${d.id}/${versao}` : d.id);
  if (m.noticia === 'prontas') return (
    <HStack gap={2} wrap="wrap">
      {d.versoes.filter((v) => v.telas.length).map((v) => <Miniatura key={v.id} projeto={retrato.workspace.id} desenho={d.id} v={v} abrir={() => abrir(v.id)} />)}
    </HStack>
  );
  const vivo = d.estado === 'criando' || d.versoes.some((v) => v.estado === 'desenhando');
  // Só a mensagem mais nova sobre este desenho acompanha o andamento; as antigas ficam como histórico.
  const ultima = retrato.estado.mensagens.findLast((x) => x.desenho === d.id)?.id === m.id;
  if (!vivo || !ultima) return m.noticia || !ultima ? null : <HStack><Button size="sm" label="Abrir na prancheta" onClick={() => abrir()} /></HStack>;
  const fazendo = d.versoes.filter((v) => v.estado === 'desenhando');
  return (
    <HStack gap={3} vAlign="center" wrap="wrap">
      <HStack gap={2} vAlign="center"><Spinner size="sm" aria-label="Trabalhando" /><Text type="supporting" color="secondary">{fazendo.length ? fazendo.map((v) => `${v.nome}: ${(v.passo ?? 'desenhando').toLowerCase()}`).join('. ') : d.passo ?? 'Começando'}</Text></HStack>
      <Button size="sm" variant="ghost" label="Ver ao vivo" onClick={() => abrir()} />
    </HStack>
  );
}

function Miniatura({ projeto, desenho, v, abrir }: { projeto: string; desenho: string; v: VersaoDesenho; abrir: () => void }) {
  const [foto, setFoto] = useState<string | null>(null);
  useEffect(() => { let vale = true; api.fotoDoDesenho(projeto, desenho, v.id).then((f) => { if (vale) setFoto(f); }, () => {}); return () => { vale = false; }; }, [projeto, desenho, v.id, v.rev, v.foto]);
  return (
    <ClickableCard label={`Abrir ${v.nome} na prancheta`} onClick={abrir} padding={2} width={232}>
      <VStack gap={2}>
        {foto ? <img src={foto} alt="" style={{ width: '100%', aspectRatio: '8 / 5', objectFit: 'cover', borderRadius: 'var(--radius-inner)', display: 'block' }} /> : <VStack style={{ aspectRatio: '8 / 5' }} />}
        <HStack hAlign="between" vAlign="center" gap={2}>
          <HStack gap={1.5} vAlign="center" style={{ minWidth: 0 }}>{v.familia ? <Logo de={v.familia} tamanho={14} /> : null}<Text type="supporting" maxLines={1}>{v.nome}</Text></HStack>
          {v.nota !== undefined ? <Text type="supporting" color={v.indicada ? 'accent' : 'secondary'} hasTabularNumbers>{v.nota.toLocaleString('pt-BR')}</Text> : null}
        </HStack>
      </VStack>
    </ClickableCard>
  );
}
