import type { Familia } from '../core/tipos.ts';
import antigravity from './logos/antigravity.svg';
import claude from './logos/claude.svg';
import gemini from './logos/gemini.svg';

export type Humor = 'trabalhando' | 'esperando' | 'duvida' | 'feliz';

const LOGOS = { claude, gemini, antigravity };
const CORES = ['blue', 'purple', 'teal', 'orange', 'pink', 'green', 'cyan', 'red'] as const;

/** Número estável a partir do nome: o mesmo agente tem sempre a mesma cara, em qualquer projeto. */
function semente(texto: string): number {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return h >>> 0;
}
/** Cores da marca: ciano, violeta, dourado e verde para quem mais aparece. */
const FIXAS: Record<string, number> = { arquiteto: 6, implementador: 1, revisor: 3, testador: 5, pesquisador: 0, facilitador: 4 };
const PENTEADO: Record<string, number> = { arquiteto: 1, implementador: 0, revisor: 3, pesquisador: 2, facilitador: 4, testador: 2 };
export const corDe = (nome: string) => `var(--color-background-${CORES[FIXAS[nome] ?? semente(nome) % CORES.length]})`;
export const tintaDe = (nome: string) => `var(--color-text-${CORES[FIXAS[nome] ?? semente(nome) % CORES.length]})`;

const CABELOS = [
  'M8 17c0-8 5-12 12-12s12 4 12 12c-3-4-7-5-12-5s-9 1-12 5z',
  'M7 19C6 9 12 4 20 4s14 5 13 15c-2-5-4-8-8-8-5 0-6 3-10 3-3 0-6 1-8 5z',
  'M9 14c1-6 5-9 11-9s10 3 11 9l-4-3-3 3-4-4-4 4-3-3z',
  'M8 21c-3-10 3-17 12-17s15 7 12 17c-1-4-2-7-5-9-4 2-10 2-14 0-3 2-4 5-5 9z',
  'M14 7c-1-4 3-5 6-3 3-2 7-1 6 3 3 1 5 4 6 8-3-3-7-4-12-4s-9 1-12 4c1-4 3-7 6-8z',
];

/** Rosto desenhado por código. Sem `rotulo` é decorativo: o nome aparece em texto por perto. */
export function Avatar({ nome, humor = 'esperando', familia, tamanho = 28, rotulo }: { nome: string; humor?: Humor; familia?: Familia; tamanho?: number; rotulo?: string }) {
  const s = semente(nome);
  const tinta = tintaDe(nome);
  const oculos = nome === 'revisor' || (!(nome in FIXAS) && s % 3 === 0);
  const boca = { trabalhando: 'M17 27h6', esperando: 'M18 27h4', duvida: 'M18.5 27a1.5 1.7 0 1 0 3 0a1.5 1.7 0 1 0-3 0', feliz: 'M15.5 25.5c1.5 3 7.5 3 9 0' }[humor];
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 40 40" role={rotulo ? 'img' : undefined} aria-label={rotulo} aria-hidden={rotulo ? undefined : true} style={{ flexShrink: 0, overflow: 'visible' }}>
      <circle cx="20" cy="20" r="19" fill={corDe(nome)} stroke={tinta} strokeWidth="1.5" />
      <path d={CABELOS[PENTEADO[nome] ?? (s >>> 4) % CABELOS.length]} fill={tinta} />
      {humor === 'esperando' ? (
        <path d="M12.5 21c1 1.2 3 1.2 4 0M23.5 21c1 1.2 3 1.2 4 0" fill="none" stroke={tinta} strokeWidth="1.8" strokeLinecap="round" />
      ) : (
        <g className={humor === 'trabalhando' ? 'olhos-atentos' : undefined} fill={tinta}><circle cx="14.5" cy="20.5" r="1.9" /><circle cx="25.5" cy="20.5" r="1.9" /></g>
      )}
      {oculos ? <path d="M10 20.5a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M21 20.5a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M19 20.5h2" fill="none" stroke={tinta} strokeWidth="1.3" /> : null}
      <path d={boca} fill="none" stroke={tinta} strokeWidth="1.8" strokeLinecap="round" />
      {familia ? (
        <>
          <circle cx="33" cy="33" r="8" fill="var(--color-background-surface)" />
          <image href={LOGOS[familia]} x="27.5" y="27.5" width="11" height="11" />
        </>
      ) : null}
    </svg>
  );
}
