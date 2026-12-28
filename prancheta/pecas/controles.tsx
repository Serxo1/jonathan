// Controles e blocos. Nomes, partes e proporções do shadcn/ui (licença MIT, em LICENCAS.txt), refeitos para uma tela parada: sem estado, foco nem dependências.
import type { ComponentProps, HTMLAttributes, ReactNode } from 'react';
import { cn, Icone } from './base.tsx';

type P = HTMLAttributes<HTMLElement> & { children?: ReactNode };
const parte = (nome: string, base: string, Tag: 'div' | 'p' | 'h3' | 'span' | 'tr' | 'td' | 'th' | 'thead' | 'tbody' | 'label' | 'nav' = 'div') =>
  function Parte({ className, ...p }: P & { colSpan?: number }) { return <Tag data-nome={nome} className={cn(base, className)} {...p} />; };

const VARIANTES = {
  default: 'bg-primary text-primary-foreground', secondary: 'bg-secondary text-secondary-foreground', outline: 'border border-border bg-card text-foreground',
  ghost: 'text-foreground', link: 'px-0 text-primary underline underline-offset-4', destructive: 'bg-destructive text-white',
};
const TAMANHOS = { sm: 'h-9 gap-1.5 px-3 text-sm', default: 'h-11 gap-2 px-5 text-[15px]', lg: 'h-13 gap-2.5 px-7 text-base', icon: 'size-11 px-0' };
const rotulo = (c: ReactNode): string => (typeof c === 'string' ? c : Array.isArray(c) ? c.map(rotulo).join(' ') : '').replace(/\s+/g, ' ').trim();

export function Button({ variant = 'default', size = 'default', className, children, ...p }: Omit<ComponentProps<'button'>, 'size'> & { variant?: keyof typeof VARIANTES; size?: keyof typeof TAMANHOS }) {
  return <button data-nome={`Botão ${rotulo(children)}`.trim()} className={cn('inline-flex shrink-0 items-center justify-center rounded-md font-semibold whitespace-nowrap', VARIANTES[variant], TAMANHOS[size], className)} {...p}>{children}</button>;
}
const SELOS = { default: 'bg-primary text-primary-foreground', secondary: 'bg-secondary text-secondary-foreground', outline: 'border border-border text-foreground', destructive: 'bg-destructive/12 text-destructive', success: 'bg-success/12 text-success', warning: 'bg-warning/14 text-warning' };
export function Badge({ variant = 'default', className, ...p }: P & { variant?: keyof typeof SELOS }) {
  return <span data-nome="Selo" className={cn('inline-flex w-fit shrink-0 items-center gap-1 rounded-sm px-2 py-0.5 text-sm font-semibold whitespace-nowrap', SELOS[variant], className)} {...p} />;
}

export const Card = parte('Cartão', 'flex flex-col gap-5 rounded-xl border border-border bg-card p-6 text-card-foreground');
export const CardHeader = parte('Cabeçalho do cartão', 'flex flex-col gap-1.5');
export const CardTitle = parte('Título do cartão', 'text-lg leading-tight font-semibold', 'h3');
export const CardDescription = parte('Apoio do cartão', 'text-sm text-muted-foreground', 'p');
export const CardContent = parte('Conteúdo do cartão', 'flex flex-col');
export const CardFooter = parte('Rodapé do cartão', 'flex items-center gap-3');

export function Table({ className, ...p }: P) { return <table data-nome="Tabela" className={cn('w-full border-collapse text-left text-[15px]', className)} {...p} />; }
export const TableHeader = parte('Cabeçalho da tabela', '', 'thead');
export const TableBody = parte('Linhas', '', 'tbody');
export const TableRow = parte('Linha', 'border-b border-border', 'tr');
export const TableHead = parte('Coluna', 'h-10 px-3 text-sm font-medium text-muted-foreground', 'th');
export const TableCell = parte('Célula', 'h-13 px-3 align-middle', 'td');

export const Label = parte('Rótulo', 'text-sm font-medium', 'label');
/** Campo com valor, dica, erro e foco desenhados. */
export function Input({ value, placeholder, icone, sufixo, foco, erro, className }: { value?: string; placeholder?: string; icone?: string; sufixo?: ReactNode; foco?: boolean; erro?: boolean; className?: string }) {
  return (
    <div data-nome="Campo" className={cn('flex h-11 w-full items-center gap-2.5 rounded-md border border-input bg-card px-3.5 text-[15px]', foco && 'border-primary ring-3 ring-primary/20', erro && 'border-destructive', className)}>
      {icone && <Icone nome={icone} tamanho={18} className="text-muted-foreground" />}
      <span className={cn('flex-1 truncate', !value && 'text-muted-foreground')}>{value ?? placeholder}</span>{sufixo}
    </div>
  );
}
export const Select = (p: Omit<Parameters<typeof Input>[0], 'sufixo'>) => <Input {...p} sufixo={<Icone nome="chevron-down" tamanho={18} className="text-muted-foreground" />} />;
export function Field({ label, ajuda, erro, className, children }: { label: string; ajuda?: string; erro?: string; className?: string; children: ReactNode }) {
  return <div data-nome={`Campo ${label}`} className={cn('flex flex-col gap-2', className)}><Label>{label}</Label>{children}{erro ? <p className="text-[13px] text-destructive">{erro}</p> : ajuda && <p className="text-[13px] text-muted-foreground">{ajuda}</p>}</div>;
}
export const Checkbox = ({ checked, className }: { checked?: boolean; className?: string }) => <span data-nome="Caixa de marcar" className={cn('flex size-5 shrink-0 items-center justify-center rounded-[5px] border-[1.5px]', checked ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/60 bg-card', className)}>{checked && <Icone nome="check" tamanho={14} />}</span>;
export const Radio = ({ checked, className }: { checked?: boolean; className?: string }) => <span data-nome="Opção" className={cn('flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px]', checked ? 'border-primary' : 'border-muted-foreground/60', className)}>{checked && <span className="size-2.5 rounded-full bg-primary" />}</span>;
export const Switch = ({ checked, className }: { checked?: boolean; className?: string }) => <span data-nome="Chave" className={cn('flex h-6 w-11 shrink-0 items-center rounded-full p-0.5', checked ? 'justify-end bg-primary' : 'justify-start bg-muted-foreground/40', className)}><span className="size-5 rounded-full bg-white shadow-sm" /></span>;

/** Abas ou controle segmentado. */
export function Tabs({ itens, ativo = 0, variante = 'segmentado', className }: { itens: ReactNode[]; ativo?: number; variante?: 'segmentado' | 'linha'; className?: string }) {
  const seg = variante === 'segmentado';
  return <div data-nome="Abas" className={cn('flex w-fit', seg ? 'gap-1 rounded-md bg-secondary p-1' : 'gap-6 border-b border-border', className)}>{itens.map((x, i) => <span key={i} data-nome="Aba" className={cn('flex items-center justify-center gap-2 text-[15px] font-medium whitespace-nowrap', seg ? 'h-9 rounded-sm px-4' : 'h-11 border-b-2 border-transparent', i === ativo ? (seg ? 'bg-card text-foreground shadow-sm' : 'border-primary text-foreground') : 'text-muted-foreground')}>{x}</span>)}</div>;
}
export function Avatar({ nome, foto, tamanho = 40, className }: { nome: string; foto?: ReactNode; tamanho?: number; className?: string }) {
  const iniciais = nome.split(/\s+/).filter((x) => x && !/^(d[aeo]s?|e)$/i.test(x)).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
  return <span data-nome={`Avatar ${nome}`} style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.38 }} className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary leading-none font-semibold text-secondary-foreground', className)}>{foto ?? iniciais}</span>;
}
export const Separator = ({ vertical, className }: { vertical?: boolean; className?: string }) => <div data-nome="Fio" className={cn('shrink-0 bg-border', vertical ? 'w-px self-stretch' : 'h-px w-full', className)} />;
export function Alert({ icone = 'info', variant = 'default', titulo, className, children }: { icone?: string; variant?: 'default' | 'destructive' | 'success' | 'warning'; titulo: string; className?: string; children?: ReactNode }) {
  const c = { default: 'bg-secondary text-foreground', destructive: 'bg-destructive/10 text-destructive', success: 'bg-success/10 text-success', warning: 'bg-warning/12 text-warning' }[variant];
  return <div data-nome="Aviso" className={cn('flex items-start gap-3 rounded-lg p-4', c, className)}><Icone nome={icone} /><div className="flex flex-1 flex-col gap-0.5"><p className="text-[15px] font-semibold">{titulo}</p>{children && <div className="text-sm text-foreground">{children}</div>}</div></div>;
}
/** Lista de perguntas ou grupos, com um aberto. */
export function Accordion({ itens, aberto = 0, className }: { itens: { titulo: string; texto: ReactNode }[]; aberto?: number; className?: string }) {
  return <div data-nome="Lista que abre" className={cn('flex flex-col', className)}>{itens.map((x, i) => <div key={i} data-nome={x.titulo} className="flex flex-col gap-2 border-b border-border py-4"><div className="flex items-center justify-between gap-4"><p className="text-base font-semibold">{x.titulo}</p><Icone nome={i === aberto ? 'minus' : 'plus'} className="text-muted-foreground" /></div>{i === aberto && <div className="text-[15px] leading-relaxed text-muted-foreground">{x.texto}</div>}</div>)}</div>;
}
/** Etapas de um caminho, com a atual marcada. */
export function Stepper({ etapas, atual, className }: { etapas: string[]; atual: number; className?: string }) {
  return <div data-nome="Etapas" className={cn('flex w-full items-center gap-3', className)}>{etapas.map((e, i) => <div key={e} className={cn('flex items-center gap-3', i < etapas.length - 1 && 'flex-1')}><span className={cn('flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold', i <= atual ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground')}>{i < atual ? <Icone nome="check" tamanho={15} /> : i + 1}</span><span className={cn('text-sm whitespace-nowrap', i === atual ? 'font-semibold' : 'text-muted-foreground')}>{e}</span>{i < etapas.length - 1 && <span className={cn('h-0.5 min-w-4 flex-1 rounded-full', i < atual ? 'bg-primary' : 'bg-border')} />}</div>)}</div>;
}
/** Barra de baixo do celular. */
export function TabBar({ itens, ativo = 0, className }: { itens: { icone: string; nome: string; aviso?: number }[]; ativo?: number; className?: string }) {
  return <nav data-nome="Barra de navegação" className={cn('flex w-full items-start justify-around border-t border-border bg-card px-2 pt-2 pb-6', className)}>{itens.map((x, i) => <span key={x.nome} data-nome={`Aba ${x.nome}`} className={cn('relative flex h-11 min-w-14 flex-col items-center justify-center gap-0.5 text-xs font-medium', i === ativo ? 'text-primary' : 'text-muted-foreground')}><Icone nome={x.icone} tamanho={23} />{x.nome}{x.aviso ? <span className="absolute -top-1 left-1/2 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-bold text-white">{x.aviso}</span> : null}</span>)}</nav>;
}
export function SideNav({ marca, itens, ativo = 0, rodape, className }: { marca: ReactNode; itens: { icone: string; nome: string; conta?: ReactNode }[]; ativo?: number; rodape?: ReactNode; className?: string }) {
  return <aside data-nome="Menu lateral" className={cn('flex h-full w-60 shrink-0 flex-col gap-6 border-r border-border bg-card p-4', className)}><div className="flex h-10 items-center px-2">{marca}</div><nav data-nome="Navegação" className="flex flex-1 flex-col gap-1">{itens.map((x, i) => <span key={x.nome} data-nome={`Link ${x.nome}`} className={cn('flex h-10 items-center gap-3 rounded-md px-3 text-[15px] font-medium', i === ativo ? 'bg-secondary text-foreground' : 'text-muted-foreground')}><Icone nome={x.icone} tamanho={19} /><span className="flex-1">{x.nome}</span>{x.conta != null && <span className="text-sm tabular-nums">{x.conta}</span>}</span>)}</nav>{rodape}</aside>;
}
