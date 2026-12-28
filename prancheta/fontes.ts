import { fontAxes, fontManager, sfntFont } from '@open-pencil/core/text';
import interItalica from '@open-pencil/core/assets/InterVariable-Italic.ttf?url';
import inter from '@open-pencil/core/assets/InterVariable.ttf?url';
import { FONTES, fonte } from '../core/material.ts';

const arquivos = {
  ...import.meta.glob<string>('../node_modules/@fontsource-variable/{schibsted-grotesk,hanken-grotesk,public-sans,atkinson-hyperlegible-next,onest,wix-madefor-text,mona-sans,bricolage-grotesque,big-shoulders,unbounded,gabarito,bodoni-moda,literata,brygada-1918,besley,martian-mono,spline-sans-mono,shantell-sans}/files/*-latin-wght-*.woff2', { query: '?url', import: 'default', eager: true }),
  ...import.meta.glob<string>('../node_modules/@fontsource/{young-serif,gloock}/files/*-latin-400-normal.woff2', { query: '?url', import: 'default', eager: true }),
};
const ESTILOS = ['Thin', 'ExtraLight', 'Light', 'Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold', 'Black'];
const deLatin = (caminho: string) => !/-latin-ext-/.test(caminho);
const enderecos = (pacote: string) => Object.entries(arquivos).filter(([c]) => c.includes(`/${pacote}/`) && deLatin(c));

/** Precisa terminar antes do primeiro desenho: o editor troca, sem avisar, uma fonte que não conhece pela Inter. */
export async function carregarFontes() {
  await Promise.all(FONTES.filter((f) => f.pacote).map(async (f) => {
    const lista = enderecos(f.pacote);
    if (!lista.length) throw new Error(`Falta o arquivo da fonte ${f.nome}.`);
    for (const [caminho, url] of lista) {
      const italico = caminho.includes('italic');
      const dados = await sfntFont(await (await fetch(url)).arrayBuffer());
      const eixo = fontAxes(dados)?.find((a) => a.tag === 'wght');
      for (const [i, e] of ESTILOS.entries()) {
        const peso = (i + 1) * 100;
        if (eixo ? peso >= eixo.min && peso <= eixo.max : peso === 400) await fontManager.markLoaded(f.nome, italico ? (e === 'Regular' ? 'Italic' : `${e} Italic`) : e, dados);
      }
    }
  }));
}

/** O que o editor não reclama: fonte que não existe, peso fora do que ela tem, itálico que ela não tem. */
export function problemaDaFonte(nome: string, peso: number, italico: boolean): string | null {
  const f = fonte(nome);
  if (!f) return `a fonte "${nome}" não existe aqui`;
  if (peso < f.pesos[0] || peso > f.pesos[1]) return `a fonte ${nome} não tem o peso ${peso} (vai de ${f.pesos[0]} a ${f.pesos[1]})`;
  return italico && !f.italico ? `a fonte ${nome} não tem itálico` : null;
}
/** As fontes citadas em uma página, embutidas nela: medir com uma e desenhar com outra corta texto. */
export async function fontesDoHtml(html: string): Promise<string> {
  const usadas = FONTES.filter((f) => new RegExp(`(?<![\\w-])${f.nome}(?![\\w-])`).test(html));
  const regras = await Promise.all(usadas.flatMap((f) => (f.pacote ? enderecos(f.pacote) : [['inter', inter], ['inter-italic', interItalica]] as const).map(async ([caminho, url]) => {
    const italico = caminho.includes('italic');
    if (italico && !/font-style:\s*italic/.test(html)) return '';
    const b = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return `@font-face{font-family:"${f.nome}";font-style:${italico ? 'italic' : 'normal'};font-weight:${f.pesos[0]} ${f.pesos[1]};src:url(data:font/woff2;base64,${btoa(s)})}`;
  })));
  return regras.filter(Boolean).join('');
}
