// Cenário: molduras, fundos e blocos de página de venda. Ideias e proporções do Magic UI (licença MIT, em LICENCAS.txt), no quadro parado mais bonito de cada um.
import type { ReactNode } from 'react';
import { cn, Icone } from './base.tsx';

/** Grade de recursos com tamanhos diferentes. Cada BentoCard diz quantas colunas ocupa pela className. */
export const BentoGrid = ({ className, children }: { className?: string; children: ReactNode }) => <div data-nome="Grade de recursos" className={cn('grid w-full auto-rows-[14rem] grid-cols-3 gap-4', className)}>{children}</div>;
export function BentoCard({ titulo, texto, icone, fundo, className, children }: { titulo: string; texto?: string; icone?: string; fundo?: ReactNode; className?: string; children?: ReactNode }) {
  return <div data-nome={titulo} className={cn('relative flex flex-col justify-end overflow-hidden rounded-xl border border-border bg-card p-6', className)}>{fundo && <div data-nome="Fundo" className="absolute inset-0">{fundo}</div>}{children && <div className="relative flex min-h-0 flex-1 flex-col">{children}</div>}<div className="relative flex flex-col gap-3">{icone && <Icone nome={icone} tamanho={28} className="text-primary" />}<div className="flex flex-col gap-1"><p className="text-xl leading-tight font-semibold">{titulo}</p>{texto && <p className="text-[15px] text-muted-foreground">{texto}</p>}</div></div></div>;
}
/** Telefone com uma tela de verdade dentro. A altura segue a largura. */
export function Iphone({ largura = 280, className, children }: { largura?: number; className?: string; children: ReactNode }) {
  const b = largura * 0.035;
  return <div data-nome="Telefone" className={cn('relative shrink-0 bg-[#111214] shadow-2xl', className)} style={{ width: largura, height: largura * 2.05, borderRadius: largura * 0.165, padding: b }}><div data-nome="Tela do telefone" className="relative h-full w-full overflow-hidden bg-background" style={{ borderRadius: largura * 0.135 }}>{children}<span data-nome="Câmera" className="absolute rounded-full bg-[#111214]" style={{ width: largura * 0.28, height: largura * 0.075, top: largura * 0.03, left: largura * 0.325 }} /></div></div>;
}
/** Janela de navegador com a tela do produto dentro. */
export function Browser({ endereco, className, children }: { endereco: string; className?: string; children: ReactNode }) {
  return <div data-nome="Navegador" className={cn('flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl', className)}><div data-nome="Barra do navegador" className="flex h-11 shrink-0 items-center justify-between border-b border-border px-4"><span className="flex w-13 gap-2">{['#ff5f57', '#febc2e', '#28c840'].map((c) => <span key={c} className="size-3 rounded-full" style={{ background: c }} />)}</span><span className="flex h-7 w-1/2 items-center justify-center gap-1.5 rounded-md bg-secondary text-[13px] text-muted-foreground"><Icone nome="lock" tamanho={12} />{endereco}</span><span className="w-13" /></div><div data-nome="Página" className="relative min-h-0 flex-1 overflow-hidden">{children}</div></div>;
}
/** Luzes de cor desfocadas, atrás do conteúdo. Ponha dentro de uma caixa relative e overflow-hidden. */
export function Aurora({ cores, forca = 0.5, className }: { cores: string[]; forca?: number; className?: string }) {
  const lugares = ['-top-[30%] -left-[10%] h-[80%] w-[60%]', '-top-[10%] -right-[15%] h-[70%] w-[55%]', '-bottom-[35%] left-[20%] h-[75%] w-[65%]'];
  return <div data-nome="Aurora" className={cn('absolute inset-0 overflow-hidden', className)}>{cores.slice(0, 3).map((c, i) => <div key={i} data-nome="Luz" className={cn('absolute rounded-full blur-[70px]', lugares[i])} style={{ background: c, opacity: forca }} />)}</div>;
}
/** Malha de pontos que some para as beiras. */
export function DotPattern({ largura, altura, passo = 24, cor = 'var(--texto)', className }: { largura: number; altura: number; passo?: number; cor?: string; className?: string }) {
  const p = Math.max(passo, Math.sqrt((largura * altura) / 900)), c = Math.floor(largura / p), l = Math.floor(altura / p);
  return <svg data-nome="Malha de pontos" width={largura} height={altura} className={cn('absolute inset-0', className)}>{Array.from({ length: c * l }, (_, i) => { const x = (i % c) + 0.5, y = Math.floor(i / c) + 0.5, d = Math.hypot(x / c - 0.5, y / l - 0.5) * 2; return d < 1 ? <circle key={i} cx={x * p} cy={y * p} r={1.2} fill={cor} fillOpacity={Math.round((1 - d) * 35) / 100} /> : null; })}</svg>;
}
export function GridPattern({ largura, altura, passo = 48, cor = 'var(--fio)', className }: { largura: number; altura: number; passo?: number; cor?: string; className?: string }) {
  const v = Array.from({ length: Math.floor(largura / passo) + 1 }, (_, i) => `M${i * passo + 0.5} 0V${altura}`), h = Array.from({ length: Math.floor(altura / passo) + 1 }, (_, i) => `M0 ${i * passo + 0.5}H${largura}`);
  return <svg data-nome="Malha" width={largura} height={altura} fill="none" className={cn('absolute inset-0', className)}><path d={[...v, ...h].join('')} stroke={cor} strokeWidth={1} /></svg>;
}
/** Texto com gradiente. Só em uma palavra ou frase curta. */
export const GradientText = ({ de, ate, className, children }: { de: string; ate: string; className?: string; children: ReactNode }) => <span data-nome="Texto com gradiente" className={cn('bg-clip-text text-transparent', className)} style={{ backgroundImage: `linear-gradient(90deg, ${de}, ${ate})` }}>{children}</span>;
export const Kbd = ({ className, children }: { className?: string; children: ReactNode }) => <span data-nome="Tecla" className={cn('inline-flex h-6 min-w-6 items-center justify-center rounded-[5px] border border-border bg-secondary px-1.5 text-xs font-medium text-muted-foreground', className)}>{children}</span>;
export function Rating({ nota, tamanho = 18, cor = '#e8a317', className }: { nota: number; tamanho?: number; cor?: string; className?: string }) {
  return <span data-nome={`Nota ${nota}`} className={cn('flex gap-0.5', className)}>{[1, 2, 3, 4, 5].map((i) => <svg key={i} width={tamanho} height={tamanho} viewBox="0 0 24 24"><path d="M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55L2.48 9.42l6.58-.96z" fill={i <= Math.round(nota) ? cor : 'var(--fio)'} /></svg>)}</span>;
}
