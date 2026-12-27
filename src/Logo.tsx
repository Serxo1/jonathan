import { HStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import type { Familia, IdProvedor } from '../core/tipos.ts';
import antigravity from './logos/antigravity.svg';
import claude from './logos/claude.svg';
import gemini from './logos/gemini.svg';
import { nomeModelo } from './util.ts';

const LOGOS = { claude, gemini, antigravity };

/** Sem `rotulo` é decorativa: o nome aparece em texto ao lado. */
export function Logo({ de, tamanho = 16, rotulo = '' }: { de: Familia | 'antigravity'; tamanho?: number; rotulo?: string }) {
  return <img src={LOGOS[de]} alt={rotulo} title={rotulo || undefined} width={tamanho} height={tamanho} style={{ flexShrink: 0 }} />;
}

/** Quem fez o modelo e, quando não veio direto da assinatura Claude, por onde ele foi usado. */
export function NomeModelo({ id, familia = id.startsWith('gemini') ? 'gemini' : 'claude', provedor }: { id: string; familia?: Familia; provedor?: IdProvedor }) {
  return (
    <HStack gap={1.5} vAlign="center">
      <Logo de={familia} />
      <Text type="supporting" color="secondary">{nomeModelo(id)}</Text>
      {provedor === 'agy' ? <Logo de="antigravity" tamanho={14} rotulo="via Antigravity" /> : null}
    </HStack>
  );
}
