import { StatusDot } from '@astryxdesign/core/StatusDot';
import { useEffect, useState } from 'react';
import type { Retrato } from '../core/tipos.ts';
import type { Aba } from './Ajustes.tsx';
import type { Sistema } from './App.tsx';
import { situacao } from './Topo.tsx';

export type Sinal = { cor: 'pendente' | 'rodando' | 'terminou'; texto: string };
const CORES = { pendente: 'warning', rodando: 'accent', terminou: 'success' } as const;

/** Amarelo: precisa de você. Ciano pulsando: rodando. Verde: terminou e você ainda não viu. */
export function Ponto({ s }: { s?: Sinal | null }) {
  return s ? <StatusDot variant={CORES[s.cor]} label={s.texto} tooltip={s.texto} isPulsing={s.cor === 'rodando'} /> : null;
}

/** O que mudou por último no projeto. Enquanto for igual ao que a pessoa viu, não há novidade. */
const marca = (r: Retrato) => `${r.estado.mensagens.at(-1)?.id ?? ''}/${r.estado.planos?.filter((p) => p.estado === 'entregue').length ?? 0}/${r.estado.tarefas.filter((t) => t.status === 'concluida').length}`;
const chave = (id: string) => `visto:${id}`;

export function doProjeto(r?: Retrato): Sinal | null {
  if (!r) return null;
  const s = situacao(r);
  if (s.vivo) return { cor: 'rodando', texto: s.texto };
  if (s.cor === 'warning' || s.cor === 'error' || r.paraConferir.length) return { cor: 'pendente', texto: r.paraConferir.length ? 'Há instruções para conferir' : s.texto };
  const visto = localStorage.getItem(chave(r.workspace.id));
  return visto !== null && visto !== marca(r) ? { cor: 'terminou', texto: 'Terminou desde a última vez que você viu' } : null;
}

/** Guarda que a pessoa viu o projeto: só conta com ele aberto e a janela em foco. */
export function useVisto(r?: Retrato) {
  const [, redesenhar] = useState(0);
  const atual = r && marca(r);
  useEffect(() => {
    if (!r) return;
    const ver = () => { if (document.hasFocus() && localStorage.getItem(chave(r.workspace.id)) !== atual) { localStorage.setItem(chave(r.workspace.id), atual!); redesenhar((n) => n + 1); } };
    ver();
    window.addEventListener('focus', ver);
    return () => window.removeEventListener('focus', ver);
  }, [r?.workspace.id, atual]);
}

export function dosAjustes(r: Retrato, sistema: Sistema | null): Partial<Record<Aba, Sinal>> {
  const notas = r.memorias.filter((m) => !m.aceita).length + r.travas.filter((t) => !t.aceita).length;
  const fase = sistema?.setup.fase;
  const chaves = (r.estado.pedidosCofre ?? []).filter((p) => p.estado === 'aberto').length;
  return {
    ...(r.equipePensando && { equipe: { cor: 'rodando', texto: 'Procurando agentes e skills' } as const }),
    ...(chaves && { cofre: { cor: 'pendente', texto: chaves === 1 ? 'Falta 1 chave' : `Faltam ${chaves} chaves` } as const }),
    ...(notas && { memoria: { cor: 'pendente', texto: notas === 1 ? '1 anotação espera seu ok' : `${notas} anotações esperam seu ok` } as const }),
    ...((fase === 'descobrindo' || fase === 'pesquisando' || fase === 'testando') && { modelos: { cor: 'rodando', texto: 'Avaliando os modelos' } as const }),
  };
}
/** O mais urgente de todos, para o item que leva até eles. */
export const maisUrgente = (l: (Sinal | undefined)[]): Sinal | null => l.find((s) => s?.cor === 'pendente') ?? l.find((s) => s?.cor === 'rodando') ?? null;
