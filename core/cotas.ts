// Limites de uso das assinaturas. Sem nada do Node: a janela também usa.
import type { EstadoCota, JanelaCota } from './tipos.ts';

/** Depois da renovação, a leitura antiga não vale mais: a janela recomeça do zero. */
export const usadoAgora = (j: JanelaCota, agora = Date.now()) => ((j.renovaEm ?? Infinity) <= agora ? 0 : j.usado);
export const restanteDe = (janelas: JanelaCota[], agora = Date.now()) => (janelas.length ? Math.max(0, 1 - Math.max(...janelas.map((j) => usadoAgora(j, agora)))) : undefined);

const ORDEM = ['5h', 'semanal'];
export const ordenar = (l: JanelaCota[]) => [...l].sort((a, b) => ((ORDEM.indexOf(a.id) + 1) || 9) - ((ORDEM.indexOf(b.id) + 1) || 9));
const fracao = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : undefined);

/** `unifiedWindows` do Claude. Os planos têm janelas diferentes: só aparece a que vier. */
export function janelasDoClaude(janelas: unknown): JanelaCota[] {
  if (!janelas || typeof janelas !== 'object') return [];
  return ordenar(Object.entries(janelas).flatMap(([chave, j]: [string, any]) => {
    const usado = fracao(j?.utilization);
    if (usado === undefined) return [];
    const so = /^seven_day_(.+)$/.exec(chave)?.[1];
    const id = chave === 'five_hour' ? '5h' : chave === 'seven_day' ? 'semanal' : chave;
    return [{ id, usado, ...(so && { nome: `Semanal, só ${so[0].toUpperCase()}${so.slice(1)}` }), ...(Number.isFinite(j.resetsAt) && { renovaEm: j.resetsAt * 1000 }) }];
  }));
}
/** `buckets` do Antigravity. */
export function janelasDoAgy(baldes: any[]): JanelaCota[] {
  return ordenar(baldes.flatMap((b) => {
    const resta = fracao(b?.remaining_fraction);
    if (resta === undefined) return [];
    const renovaEm = Date.parse(b.reset_time);
    const id = b.window === 'weekly' ? 'semanal' : String(b.window ?? b.id ?? 'limite').slice(0, 40);
    return [{ id, usado: 1 - resta, ...(id !== '5h' && id !== 'semanal' && typeof b.name === 'string' && { nome: b.name.slice(0, 60) }), ...(Number.isFinite(renovaEm) && { renovaEm }) }];
  }));
}

/** O que foi guardado na última vez. Um arquivo estranho vira lista vazia. */
export function cotasGuardadas(lido: unknown, agora = Date.now()): EstadoCota[] {
  if (!Array.isArray(lido)) return [];
  return lido.flatMap((c: any): EstadoCota[] => {
    if (typeof c?.grupo !== 'string' || !Array.isArray(c.janelas)) return [];
    const janelas = c.janelas.filter((j: any): j is JanelaCota => typeof j?.id === 'string' && fracao(j.usado) !== undefined && (j.renovaEm === undefined || Number.isFinite(j.renovaEm)) && (j.nome === undefined || typeof j.nome === 'string'));
    return janelas.length ? [{ grupo: c.grupo, janelas, restante: restanteDe(janelas, agora), ...(Number.isFinite(c.esgotadaAte) && c.esgotadaAte > agora && { esgotadaAte: c.esgotadaAte }) }] : [];
  });
}
