import lucide from '@iconify-json/lucide/icons.json';
import type { HTMLAttributes, SVGAttributes } from 'react';
import { twMerge } from 'tailwind-merge';

type Attr = HTMLAttributes<HTMLElement>;
export const cn = (...c: (string | false | null | undefined)[]) => twMerge(c.filter(Boolean).join(' '));
const desenhos = lucide.icons as Record<string, { body: string }>, apelidos = ((lucide as { aliases?: Record<string, { parent: string }> }).aliases ?? {});

export function Icone({ nome, tamanho = 20, className, ...p }: SVGAttributes<SVGSVGElement> & { nome: string; tamanho?: number }) {
  const body = (desenhos[nome] ?? desenhos[apelidos[nome]?.parent ?? ''])?.body;
  if (!body) throw new Error(`O ícone "${nome}" não existe no Lucide.`);
  return <svg data-nome={`Ícone ${nome}`} width={tamanho} height={tamanho} viewBox="0 0 24 24" className={cn('shrink-0', className)} {...p} dangerouslySetInnerHTML={{ __html: body }} />;
}
/** `nome` é um dos nomes da lista de fotos. O recorte segue o tamanho da caixa; `foco` diz que ponto fica à vista. */
export function Foto({ nome, foco = '50% 50%', className, style, ...p }: Attr & { nome: string; foco?: string }) {
  return <img data-nome={`Foto ${nome}`} src={`foto:${nome}`} alt="" className={cn('block object-cover', className)} style={{ ...style, objectPosition: foco }} {...p} />;
}
