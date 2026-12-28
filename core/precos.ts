// Quanto o mesmo trabalho custaria pela API. A assinatura não cobra isto: serve para comparar e para ter noção de tamanho. Sem nada do Node.
import type { Gasto } from './tipos.ts';

export interface Uso { entrada: number; cacheLido: number; cacheEscrito: number; saida: number; /** Quando a própria CLI informa. */ usd?: number }
interface Preco { entrada: number; cache: number; saida: number }

/** Dólares por milhão de tokens, nível padrão. A saída inclui o raciocínio. Conferido em 27/12/2026 nas páginas de preço do Google e da Anthropic. */
const PRECOS: [RegExp, Preco][] = [
  [/^gemini-4-neon/, { entrada: 3, cache: 0.15, saida: 15 }],
  [/^gemini-4-carbon/, { entrada: 4, cache: 0.2, saida: 20 }],
  [/^gemini-(4-hydrogen|helium)/, { entrada: 1.5, cache: 0.075, saida: 7.5 }],
  [/^claude-opus-5-[56]/, { entrada: 4, cache: 0.2, saida: 20 }],
  [/^claude-sonnet-5-[56]/, { entrada: 2, cache: 0.1, saida: 10 }],
];

const inteiro = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : 0);

export function gastoDe(modelo: string, u: Uso): Gasto {
  const [entrada, cacheLido, cacheEscrito, saida] = [u.entrada, u.cacheLido, u.cacheEscrito, u.saida].map(inteiro);
  const g = { entrada: entrada + cacheEscrito, cache: cacheLido, saida };
  if (typeof u.usd === 'number' && Number.isFinite(u.usd) && u.usd >= 0) return { ...g, usd: u.usd };
  const p = PRECOS.find(([r]) => r.test(modelo))?.[1];
  if (!p) return { ...g, usd: 0, semPreco: g.entrada + g.cache + g.saida };
  return { ...g, usd: (entrada * p.entrada + cacheEscrito * p.entrada * 1.25 + cacheLido * p.cache + saida * p.saida) / 1e6 };
}

export function somar(...gastos: (Gasto | undefined)[]): Gasto | undefined {
  const l = gastos.filter((g): g is Gasto => !!g);
  if (!l.length) return undefined;
  const t = (k: 'entrada' | 'cache' | 'saida' | 'usd') => l.reduce((s, g) => s + g[k], 0);
  const semPreco = l.reduce((s, g) => s + (g.semPreco ?? 0), 0);
  return { entrada: t('entrada'), cache: t('cache'), saida: t('saida'), usd: t('usd'), ...(semPreco && { semPreco }) };
}
export const tokensDe = (g: Gasto) => g.entrada + g.cache + g.saida;
