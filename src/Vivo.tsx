import { Card } from '@astryxdesign/core/Card';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { useSyncExternalStore } from 'react';
import type { AoVivo } from '../core/tipos.ts';
import { api } from './util.ts';

const agora = new Map<string, AoVivo>();
const ouvintes = new Set<() => void>();
// Um só ouvinte para o app todo: vários cartões podem mostrar a mesma tarefa.
api.aoVivo((v) => { const k = `${v.projeto}/${v.tarefa}`; if (v.imagem) agora.set(k, v); else agora.delete(k); ouvintes.forEach((f) => f()); });
const assinar = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };

/** A página que o agente está usando, enquanto ele usa. Some quando o teste acaba; as fotos ficam na tarefa. */
export function Vivo({ projeto, tarefa }: { projeto: string; tarefa: string }) {
  const v = useSyncExternalStore(assinar, () => agora.get(`${projeto}/${tarefa}`));
  if (!v) return null;
  return (
    <Card padding={2}>
      <VStack gap={2}>
        <HStack gap={2} vAlign="center"><StatusDot variant="error" label="Ao vivo" isPulsing /><Text type="supporting" maxLines={1}>{`Ao vivo: ${v.titulo}`}</Text></HStack>
        <img src={v.imagem} alt={`Página que o agente está testando. ${v.passo}`} style={{ width: '100%', maxHeight: 360, objectFit: 'contain', borderRadius: 'var(--radius-inner)' }} />
        <Text type="supporting" color="secondary" maxLines={1}>{v.passo}</Text>
      </VStack>
    </Card>
  );
}
