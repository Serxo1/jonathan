// Dados com forma. Desenhados aqui, em SVG simples, para virarem camadas que a pessoa edita.
import type { ReactNode } from 'react';
import { cn } from './base.tsx';

const n = (v: number) => Math.round(v * 100) / 100;
const caminho = (v: number[], w: number, h: number, max: number, min: number, suave: boolean) => {
  const p = v.map((y, i) => [n((i / Math.max(1, v.length - 1)) * w), n(h - ((y - min) / (max - min || 1)) * h)] as const);
  return p.map(([x, y], i) => { if (!i) return `M${x} ${y}`; if (!suave) return `L${x} ${y}`; const [a, b] = p[i - 1]!, m = n((a + x) / 2); return `C${m} ${b} ${m} ${y} ${x} ${y}`; }).join(' ');
};
/** Linha ou área, com eixo e rótulos. `destaque` marca um ponto com o valor escrito. */
export function LineChart({ series, rotulos, largura, altura, area = true, suave = true, marcas = 3, formato = String, destaque, className }: { series: { valores: number[]; cor?: string; tracejada?: boolean }[]; rotulos: string[]; largura: number; altura: number; area?: boolean; suave?: boolean; marcas?: number; formato?: (v: number) => string; destaque?: number; className?: string }) {
  const todos = series.flatMap((s) => s.valores), topo = Math.max(...todos), passo = 10 ** Math.floor(Math.log10(topo / marcas || 1)), degrau = Math.ceil(topo / marcas / passo) * passo, max = degrau * marcas;
  const esq = Math.max(...Array.from({ length: marcas + 1 }, (_, i) => formato(degrau * i).length)) * 7 + 12, w = largura - esq, h = altura - 28, d = destaque !== undefined ? series[0]?.valores[destaque] : undefined;
  return (
    <div data-nome="Gráfico de linha" className={cn('relative shrink-0', className)} style={{ width: largura, height: altura }}>
      {Array.from({ length: marcas + 1 }, (_, i) => <div key={i} data-nome="Marca" className="absolute right-0 left-0 flex items-center gap-2" style={{ top: n((h / marcas) * i) - 8, height: 16 }}><span style={{ width: esq - 8 }} className="shrink-0 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">{formato(degrau * (marcas - i))}</span><span className="h-px flex-1 bg-border" /></div>)}
      <svg data-nome="Linhas" className="absolute top-0" style={{ left: esq }} width={w} height={h} viewBox={`0 0 ${w} ${h}`} fill="none">
        {series.map((s, i) => { const c = caminho(s.valores, w, h, max, 0, suave), cor = s.cor ?? 'var(--destaque)'; return <g key={i}>{area && !i && <path d={`${c} L${w} ${h} L0 ${h} Z`} fill={cor} fillOpacity={0.12} />}<path d={c} stroke={cor} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={s.tracejada ? '5 5' : undefined} /></g>; })}
        {d !== undefined && <circle cx={n((destaque! / (rotulos.length - 1)) * w)} cy={n(h - (d / max) * h)} r={5} fill="var(--destaque)" stroke="var(--superficie)" strokeWidth={2.5} />}
      </svg>
      {d !== undefined && <span data-nome="Valor em destaque" className="absolute rounded-sm bg-foreground px-2 py-1 text-xs font-semibold whitespace-nowrap text-background tabular-nums" style={{ left: Math.min(largura - 90, esq + (destaque! / (rotulos.length - 1)) * w + 8), top: Math.max(0, h - (d / max) * h - 32) }}>{formato(d)}</span>}
      <div data-nome="Rótulos" className="absolute right-0 bottom-0 flex justify-between text-xs text-muted-foreground" style={{ left: esq }}>{rotulos.map((r, i) => <span key={i}>{r}</span>)}</div>
    </div>
  );
}
/** Colunas. A de `ativo` fica na cor de destaque; sem `ativo`, todas ficam. */
export function BarChart({ dados, altura, ativo, formato = String, valores = true, className }: { dados: { nome: string; valor: number; cor?: string }[]; altura: number; ativo?: number; formato?: (v: number) => string; valores?: boolean; className?: string }) {
  const max = Math.max(...dados.map((d) => d.valor), 1), util = altura - 24 - (valores ? 22 : 0);
  return <div data-nome="Gráfico de colunas" className={cn('flex w-full items-end gap-2.5', className)} style={{ height: altura }}>{dados.map((d, i) => <div key={i} data-nome={d.nome} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">{valores && <span className="h-4 text-xs leading-4 font-semibold whitespace-nowrap tabular-nums">{d.valor ? formato(d.valor) : ''}</span>}<div data-nome="Coluna" className={cn('w-full rounded-t-sm', ativo === undefined || ativo === i ? 'bg-primary' : 'bg-primary/25')} style={{ height: Math.max(3, n((d.valor / max) * util)), ...(d.cor && { background: d.cor }) }} /><span className={cn('h-4 text-xs leading-4 whitespace-nowrap', ativo === i ? 'font-semibold' : 'text-muted-foreground')}>{d.nome}</span></div>)}</div>;
}
/** Barras deitadas em ordem: para comparar nomes compridos. */
export function BarList({ dados, formato = String, className }: { dados: { nome: ReactNode; valor: number; cor?: string }[]; formato?: (v: number) => string; className?: string }) {
  const max = Math.max(...dados.map((d) => d.valor), 1);
  return <div data-nome="Barras" className={cn('flex w-full flex-col gap-3', className)}>{dados.map((d, i) => <div key={i} data-nome="Barra" className="flex flex-col gap-1.5"><div className="flex justify-between gap-4 text-sm"><span className="font-medium">{d.nome}</span><span className="tabular-nums">{formato(d.valor)}</span></div><div className="h-2 w-full rounded-full bg-secondary"><div className="h-2 rounded-full bg-primary" style={{ width: `${n((d.valor / max) * 100)}%`, ...(d.cor && { background: d.cor }) }} /></div></div>)}</div>;
}
const arco = (r: number, de: number, ate: number, c: number) => { const p = (a: number) => [n(c + r * Math.sin(a * 2 * Math.PI)), n(c - r * Math.cos(a * 2 * Math.PI))]; const [x1, y1] = p(de), [x2, y2] = p(Math.min(ate, de + 0.9999)); return `M${x1} ${y1} A${r} ${r} 0 ${ate - de > 0.5 ? 1 : 0} 1 ${x2} ${y2}`; };
/** Rosca com o total no meio. */
export function DonutChart({ dados, tamanho = 180, grossura = 22, className, children }: { dados: { valor: number; cor: string; nome?: string }[]; tamanho?: number; grossura?: number; className?: string; children?: ReactNode }) {
  const total = dados.reduce((s, d) => s + d.valor, 0) || 1, r = (tamanho - grossura) / 2;
  let a = 0;
  return <div data-nome="Rosca" className={cn('relative shrink-0', className)} style={{ width: tamanho, height: tamanho }}><svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} fill="none" className="absolute inset-0">{dados.map((d, i) => { const de = a; a += d.valor / total; return <path key={i} d={arco(r, de + 0.004, a - 0.004, tamanho / 2)} stroke={d.cor} strokeWidth={grossura} />; })}</svg><div data-nome="Total" className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div></div>;
}
/** Meta em arco. `valor` de 0 a 1. */
export function Gauge({ valor, tamanho = 160, grossura = 14, cor = 'var(--destaque)', className, children }: { valor: number; tamanho?: number; grossura?: number; cor?: string; className?: string; children?: ReactNode }) {
  const r = (tamanho - grossura) / 2, c = tamanho / 2, v = Math.min(1, Math.max(0.005, valor));
  return <div data-nome="Meta" className={cn('relative shrink-0', className)} style={{ width: tamanho, height: tamanho }}><svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} fill="none" className="absolute inset-0"><path d={arco(r, 0, 1, c)} stroke="var(--apoio)" strokeWidth={grossura} /><path d={arco(r, 0, v, c)} stroke={cor} strokeWidth={grossura} strokeLinecap="round" /></svg><div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div></div>;
}
export function Sparkline({ valores, largura = 96, altura = 32, cor = 'var(--destaque)', className }: { valores: number[]; largura?: number; altura?: number; cor?: string; className?: string }) {
  return <svg data-nome="Tendência" width={largura} height={altura} viewBox={`-2 -2 ${largura + 4} ${altura + 4}`} fill="none" className={cn('shrink-0', className)}><path d={caminho(valores, largura, altura, Math.max(...valores), Math.min(...valores), true)} stroke={cor} strokeWidth={2} strokeLinecap="round" /></svg>;
}
export const Progress = ({ valor, className, cor }: { valor: number; className?: string; cor?: string }) => <div data-nome="Progresso" className={cn('h-2 w-full shrink-0 overflow-hidden rounded-full bg-secondary', className)}><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, valor * 100))}%`, ...(cor && { background: cor }) }} /></div>;
/** Grade em que cada ponto é uma unidade: torna uma quantidade visível. */
export function DotGrid({ total, cheios, colunas = 10, tamanho = 10, espaco = 5, cor = 'var(--destaque)', vazio = 'var(--fio)', className }: { total: number; cheios: number; colunas?: number; tamanho?: number; espaco?: number; cor?: string; vazio?: string; className?: string }) {
  const q = Math.min(400, total), linhas = Math.ceil(q / colunas), p = tamanho + espaco;
  return <svg data-nome="Grade de pontos" width={colunas * p - espaco} height={linhas * p - espaco} className={cn('shrink-0', className)}>{Array.from({ length: q }, (_, i) => <circle key={i} cx={(i % colunas) * p + tamanho / 2} cy={Math.floor(i / colunas) * p + tamanho / 2} r={tamanho / 2} fill={i < cheios ? cor : vazio} />)}</svg>;
}
/** Faixa com trechos e um trecho certo: luz, temperatura, tamanho, faixa de preço. */
export function Scale({ trechos, className }: { trechos: { nome: string; apoio?: string; peso?: number; cor?: string; ativo?: boolean }[]; className?: string }) {
  return <div data-nome="Escala" className={cn('flex w-full gap-1', className)}>{trechos.map((t, i) => <div key={i} data-nome={t.nome} className="flex flex-col gap-1.5" style={{ flex: t.peso ?? 1 }}><div className={cn('h-2.5 rounded-full', t.ativo ? 'bg-primary' : 'bg-border')} style={t.cor ? { background: t.cor } : undefined} /><span className={cn('text-sm leading-tight', t.ativo ? 'font-semibold text-primary' : '')}>{t.nome}</span>{t.apoio && <span className="text-[13px] leading-tight text-muted-foreground">{t.apoio}</span>}</div>)}</div>;
}
/** Momentos em ordem, com o que já passou marcado. */
export function Timeline({ itens, className }: { itens: { quando: ReactNode; titulo: ReactNode; apoio?: ReactNode; estado?: 'feito' | 'agora' | 'depois' }[]; className?: string }) {
  return <div data-nome="Linha do tempo" className={cn('flex flex-col', className)}>{itens.map((x, i) => <div key={i} data-nome="Momento" className="flex gap-4"><span className="w-14 shrink-0 text-right text-[15px] font-semibold tabular-nums">{x.quando}</span><div className="flex w-3 shrink-0 flex-col items-center gap-1 pt-1.5"><span className={cn('size-3 shrink-0 rounded-full', x.estado === 'feito' ? 'bg-muted-foreground/50' : x.estado === 'agora' ? 'bg-primary' : 'border-2 border-primary bg-card')} />{i < itens.length - 1 && <span className="w-0.5 flex-1 bg-border" />}</div><div className="flex flex-1 flex-col gap-0.5 pb-5"><div className={cn('text-[15px] font-semibold', x.estado === 'feito' && 'text-muted-foreground')}>{x.titulo}</div>{x.apoio && <div className="text-sm text-muted-foreground">{x.apoio}</div>}</div></div>)}</div>;
}
