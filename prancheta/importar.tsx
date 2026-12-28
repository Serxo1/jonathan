// O agente escreve React com Tailwind e as peças do acervo; aqui isso vira página, a página é medida e cada elemento vira camada editável.
import { sceneGraphFromStyledHTML } from '@open-pencil/core/io/formats/html/layers';
import { layerBlur, linearGradient, sceneNodeToJSX } from '@open-pencil/design-jsx';
import { compileTailwindCSS } from '@open-pencil/dom-css';
import { browserHTMLToDesignDocument } from '@open-pencil/dom-css/browser';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server.browser';
import { transform } from 'sucrase';
import tailwind from 'tailwindcss/index.css?raw';
import { fonte } from '../core/material.ts';
import { fontesDoHtml } from './fontes.ts';
import * as pecas from './pecas/index.ts';
import temaCss from './tema.css?raw';

type Livre = any;
export interface Tema { fundo: string; superficie: string; texto: string; fraco: string; destaque: string; sobreDestaque: string; apoio: string; fio: string; erro?: string; certo?: string; atencao?: string; raio?: number; titulo?: string; corpo?: string; mono?: string }

const CORES = ['fundo', 'superficie', 'texto', 'fraco', 'destaque', 'sobreDestaque', 'apoio', 'fio', 'erro', 'certo', 'atencao'] as const;
const PADRAO: Tema = { fundo: '#ffffff', superficie: '#ffffff', texto: '#171717', fraco: '#5f5f5f', destaque: '#171717', sobreDestaque: '#ffffff', apoio: '#f3f3f3', fio: '#dedede', erro: '#b3261e', certo: '#1a7f45', atencao: '#9a5b00', raio: 10, titulo: 'Inter', corpo: 'Inter', mono: 'Spline Sans Mono' };

function montar(codigo: string, tela: 'Computador' | 'Celular'): { elemento: React.ReactElement; tema: Tema } {
  const js = transform(codigo.replace(/^\s*import\s.*$/gm, '').replace(/^\s*export\s+(default\s+)?/gm, ''), { transforms: ['jsx', 'typescript'], jsxRuntime: 'classic', production: true }).code;
  const nomes = Object.keys(pecas);
  const f = new Function('React', ...nomes, `'use strict';\n${js}\n;return { tema: typeof tema === 'object' ? tema : {}, Tela: typeof ${tela} === 'function' ? ${tela} : null };`);
  const { tema, Tela } = f(React, ...nomes.map((n) => (pecas as Livre)[n])) as { tema: Partial<Tema>; Tela: React.FC | null };
  if (!Tela) throw new Error(`Falta a função ${tela} no código.`);
  const t: Tema = { ...PADRAO, ...tema };
  for (const c of CORES) if (typeof t[c] !== 'string' || !/^#[0-9a-f]{3,8}$/i.test(t[c]!)) throw new Error(`No tema, "${c}" precisa ser uma cor em hexadecimal.`);
  for (const l of ['titulo', 'corpo', 'mono'] as const) if (!fonte(t[l]!)) throw new Error(`No tema, a fonte "${t[l]}" não existe aqui.`);
  return { elemento: <Tela />, tema: t };
}
const variaveis = (t: Tema) => [
  ...CORES.map((c) => `--${c === 'sobreDestaque' ? 'sobre-destaque' : c}:${t[c]}`), `--raio:${Math.min(40, Math.max(0, Number(t.raio) || 0))}px`,
  `--letra-titulo:"${t.titulo}"`, `--letra-corpo:"${t.corpo}"`, `--letra-mono:"${t.mono}"`,
].join(';');

const PAPEIS: Record<string, string> = { button: 'Botão', input: 'Campo', textarea: 'Campo', label: 'Rótulo', table: 'Tabela', thead: 'Cabeçalho da tabela', tbody: 'Linhas', tr: 'Linha', td: 'Célula', th: 'Coluna', h1: 'Título', h2: 'Título', h3: 'Título', h4: 'Título', p: 'Texto', a: 'Link', svg: 'Desenho', img: 'Foto', header: 'Cabeçalho', nav: 'Navegação', main: 'Conteúdo', aside: 'Lateral', section: 'Seção', footer: 'Rodapé', ul: 'Lista', ol: 'Lista', li: 'Item', form: 'Formulário', article: 'Bloco', figure: 'Figura' };
/** Nomes que uma pessoa entende, e o que o conversor não traz sozinho: desfoque e letra com gradiente. */
type Achada = { hash: string; proporcao: number };
const ajustar = (fotos: Map<string, Achada>, emColuna: string[], soltos: string[]) => (graph: Livre, origens: Map<string, Livre>) => {
  const tinta = document.createElement('canvas').getContext('2d')!;
  for (const [id, el] of origens) {
    const no = graph.getNode(id);
    if (!no) continue;
    const s = { ...el.computedStyle, ...el.inlineStyle } as Record<string, string>;
    const nome = el.attrs['data-nome'] ?? el.attrs['aria-label'] ?? PAPEIS[el.tagName.toLowerCase()] ?? 'Caixa';
    if (no.type !== 'TEXT') graph.updateNode(id, { name: `${String(nome).slice(0, 80)}${el.attrs['data-anima'] ? ` [movimento: ${String(el.attrs['data-anima']).replace(/[[\]"]/g, '').slice(0, 160)}]` : ''}` });
    if (el.attrs['data-coluna']) emColuna.push(id);
    if (el.attrs['data-solto']) soltos.push(id);
    if (el.tagName.toLowerCase() === 'svg') {
      // O conversor perde o tracejado. As formas saem na mesma ordem em que foram escritas.
      const formas: Livre[] = [], tracos: Livre[] = [];
      const lerEl = (e: Livre) => { for (const f of e.children ?? []) if (f.tagName) { if (/^(path|line|circle|rect|polyline|polygon|ellipse)$/.test(f.tagName)) formas.push(f); lerEl(f); } };
      const lerNo = (i: string) => { for (const f of graph.getNode(i).childIds) { const n = graph.getNode(f); if (n.childIds.length) lerNo(f); else tracos.push(n); } };
      lerEl(el); lerNo(id);
      if (formas.length === tracos.length) formas.forEach((f, k) => { const t = String(f.attrs['stroke-dasharray'] ?? '').split(/[\s,]+/).map(Number).filter((x) => x > 0); if (t.length) graph.updateNode(tracos[k].id, { dashPattern: t }); });
    }
    const foto = el.tagName.toLowerCase() === 'img' && fotos.get(String(el.attrs['data-nome'] ?? '').replace(/^Foto /, ''));
    if (foto) {
      const fills = [{ type: 'IMAGE', imageHash: foto.hash, imageScaleMode: s['object-fit'] === 'contain' ? 'FIT' : 'FILL', color: { r: 0, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }];
      const [fx = 50, fy = 50] = (s['object-position'] ?? '').split(' ').map(parseFloat).filter(Number.isFinite);
      if (s['object-fit'] === 'contain' || (fx === 50 && fy === 50)) graph.updateNode(id, { fills });
      else {
        // Foco fora do centro: a foto inteira, maior que a moldura e deslocada. A pessoa pode arrastar.
        const w = Math.max(no.width, no.height * foto.proporcao), h = w / foto.proporcao;
        graph.updateNode(id, { fills: [], clipsContent: true, layoutMode: 'NONE' });
        graph.createNode('RECTANGLE', id, { name: 'Imagem', x: ((no.width - w) * fx) / 100, y: ((no.height - h) * fy) / 100, width: w, height: h, fills });
      }
    }
    const blur = Number(/(?:^|\s)blur\(([\d.]+)px\)/.exec(s['filter'] ?? '')?.[1]);
    if (blur > 0) graph.updateNode(id, { effects: [...no.effects, layerBlur(blur * 2)] });
    const cores = /^linear-gradient\((.*)\)$/s.exec(s['background-image'] ?? '')?.[1]?.match(/(rgba?\([^)]*\)|oklch\([^)]*\)|oklab\([^)]*\)|#[0-9a-f]{3,8})/gi);
    if (`${s['background-clip'] ?? ''} ${s['-webkit-background-clip'] ?? ''}`.includes('text') && cores && cores.length > 1) {
      const hex = cores.map((c) => { tinta.fillStyle = c; return tinta.fillStyle as string; });
      const pintar = (i: string) => { const n = graph.getNode(i); if (n.type === 'TEXT') graph.updateNode(i, { fills: [linearGradient(hex.map((c, k) => [c, k / (hex.length - 1)]) as Livre)] }); for (const f of n.childIds) pintar(f); };
      pintar(id);
    }
  }
};

const raiz0 = (graph: Livre): string => graph.getPages()[0]!.childIds[0]!;
export async function importar(codigo: string, tela: 'Computador' | 'Celular', largura: number, altura: number, fotos: Record<string, string>, bytes: (hash: string) => Promise<string | null>): Promise<{ jsx: string; avisos: string[] }> {
  const { elemento, tema } = montar(codigo, tela);
  const avisos: string[] = [];
  let html = renderToStaticMarkup(<main data-nome={tela} style={{ width: largura, height: altura, position: 'relative', overflow: 'hidden' }} className="bg-background text-foreground font-sans">{elemento}</main>);
  const achadas = new Map<string, Achada>();
  for (const n of new Set([...html.matchAll(/src="foto:([^"]*)"/g)].map((m) => m[1]!))) {
    const dados = Object.hasOwn(fotos, n) ? await bytes(fotos[n]!) : null;
    if (dados) { const i = new Image(); i.src = dados; await i.decode(); achadas.set(n, { hash: fotos[n]!, proporcao: i.naturalWidth / i.naturalHeight }); }
    else avisos.push(`A foto "${n}" não existe. Use só os nomes da lista.`);
    html = html.replaceAll(`src="foto:${n}"`, `src="${dados ?? 'data:,'}"`);
  }
  const classes = [...new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1]!.replace(/&amp;/g, '&').replace(/&gt;/g, '>').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').split(/\s+/)).filter(Boolean))];
  // Com margem ou sem flex, a caixa vira posições fixas: a próxima mudança embolaria tudo.
  const margens = classes.filter((c) => /^-?(m|mx|my|mt|mb|ml|mr|ms|me|space-[xy])-/.test(c));
  if (margens.length) avisos.push(`Troque as margens por gap e padding (${margens.slice(0, 6).join(', ')}): com margem, a pessoa não consegue editar o desenho.`);
  if (/<(select|textarea|video|canvas|iframe)\b|<input\b/.test(html)) avisos.push('Controles nativos não aparecem direito. Use as peças prontas: Input, Select, Checkbox, Radio, Switch.');
  if (/fill="url\(|stroke="url\(/.test(html)) avisos.push('Gradiente dentro de SVG não aparece. Use cor chapada, ou gradiente de fundo em uma caixa.');
  if (/<img[^>]+src="(?!foto:|data:)/.test(html)) avisos.push('Imagem de fora não aparece. Use a peça Foto.');
  const css = await compileTailwindCSS(classes, { css: temaCss, loadStylesheet: async () => tailwind } as Livre);
  if (/mask-image:(?!\s*none)|clip-path:|repeating-(linear|radial)/.test(css.replace(/--[\w-]+:[^;]+;/g, ''))) avisos.push('Máscara, recorte e listras repetidas não aparecem na prancheta. Troque por outra solução.');
  const letras = (await fontesDoHtml(`${tema.titulo} ${tema.corpo} ${tema.mono} ${html} font-style: italic`));
  const todo = `${letras}\n${css}\n:root{${variaveis(tema)}} body{margin:0;-webkit-font-smoothing:antialiased} img{max-width:none} .bg-clip-text{display:inline-block} .tabular-nums{font-variant-numeric:normal!important}`;
  // Uma cópia escondida só para saber se o conteúdo coube: depois de cortado, ninguém percebe o que faltou.
  const quadro = document.createElement('iframe');
  quadro.sandbox.add('allow-same-origin');
  quadro.style.cssText = `position:fixed;left:-9999px;width:${largura}px;height:${altura}px;border:0`;
  document.body.append(quadro);
  try {
    const d = quadro.contentDocument!;
    d.open(); d.write(`<!doctype html><style>${todo}</style>${html}`); d.close();
    await d.fonts.ready;
    const m = d.querySelector('main')!;
    if (m.scrollHeight > altura + 2) avisos.push(`O conteúdo passa ${m.scrollHeight - altura} da altura da tela (${altura}). Tire ou aperte alguma coisa.`);
    const estiloDe = (e: Element) => d.defaultView!.getComputedStyle(e);
    const largo = (e: Element) => { const r = d.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
    // Reticências: a camada guarda o texto inteiro, então ele é encurtado aqui, onde dá para medir.
    for (const e of m.querySelectorAll<HTMLElement>('*')) {
      const s = estiloDe(e), linhas = Number(s.webkitLineClamp) || 0;
      if ((s.textOverflow !== 'ellipsis' && !linhas) || e.children.length || !e.textContent?.trim()) continue;
      const passa = () => (linhas ? e.scrollHeight > e.clientHeight + 1 : e.scrollWidth > e.clientWidth);
      if (!passa()) continue;
      const inteiro = e.textContent;
      let a = 0, b = inteiro.length;
      while (a < b) { const meio = (a + b + 1) >> 1; e.textContent = `${inteiro.slice(0, meio).trimEnd()}…`; if (passa()) b = meio - 1; else a = meio; }
      e.textContent = `${inteiro.slice(0, a).trimEnd()}…`;
    }
    for (const e of m.querySelectorAll<HTMLElement>('*')) {
      if (!e.textContent?.trim() || [...e.children].some((f) => !/^(BR|SPAN|STRONG|B|EM|I|SMALL|A)$/.test(f.tagName))) continue;
      const s = estiloDe(e);
      if (/flex|grid|contents/.test(s.display)) continue;
      const caixa = e.getBoundingClientRect(), texto = largo(e);
      // Título em caixa justa: arredondar um pixel para menos criaria uma linha a mais. Fica com a largura do próprio texto.
      const linhas = Math.round(texto.height / (parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.2));
      if (caixa.width - texto.width < 2 && linhas === e.querySelectorAll('br').length + 1) e.dataset.solto = '1';
      // Números tabulares são um pouco mais largos: só onde há folga até a beira de quem os contém.
      if (e.closest('.tabular-nums')) {
        let dono: Element | null = e;
        while (dono && dono !== m && !/[1-9]/.test(estiloDe(dono).borderTopWidth) && /rgba\(0, 0, 0, 0\)|transparent/.test(estiloDe(dono).backgroundColor)) dono = dono.parentElement;
        const fora = dono?.getBoundingClientRect();
        if (!fora || fora.width - texto.width > texto.width * 0.12 + 16) e.dataset.coluna = '1';
      }
    }
    // O conversor trata <span> e <p> como letra solta e ignora a largura deles, o que desfaz a linha inteira. Em <div>, ele respeita.
    const textos = [...m.querySelectorAll<HTMLElement>('span,p,strong,b,em,small,a,label,time,h1,h2,h3,h4')].filter((e) => {
      if (!e.textContent?.trim() || !/flex|grid/.test(d.defaultView!.getComputedStyle(e.parentElement!).display) || /flex|grid/.test(d.defaultView!.getComputedStyle(e).display)) return false;
      const r = d.createRange(); r.selectNodeContents(e);
      return e.getBoundingClientRect().width - r.getBoundingClientRect().width > 1;
    });
    for (const e of textos) {
      const caixa = d.createElement('div'), tag = e.tagName.toLowerCase();
      for (const a of e.attributes) caixa.setAttribute(a.name, a.value);
      if (!e.dataset.nome && PAPEIS[tag]) caixa.dataset.nome = PAPEIS[tag];
      if (tag === 'strong' || tag === 'b') caixa.style.fontWeight ||= '700';
      caixa.append(...e.childNodes);
      e.replaceWith(caixa);
    }
    html = m.outerHTML;
    if (m.scrollWidth > largura + 2) avisos.push(`O conteúdo passa ${m.scrollWidth - largura} da largura da tela (${largura}).`);
  } finally { quadro.remove(); }
  const medido = await browserHTMLToDesignDocument(html, { cssText: todo, compute: { layout: true, viewport: { width: largura, height: altura } } } as Livre);
  const emColuna: string[] = [], soltos: string[] = [];
  const graph: Livre = await sceneGraphFromStyledHTML(medido, { createComponents: ajustar(achadas, emColuna, soltos) } as Livre);
  // Números tabulares só no fim: a página foi medida sem eles, e mudar a largura no meio desfaria o flex. Na Schibsted até a vírgula ficaria larga.
  const alinhar = (id: string) => { const n = graph.getNode(id); if (n?.type === 'TEXT' && n.fontFamily !== 'Schibsted Grotesk') graph.updateNode(id, { fontFeatures: [{ tag: 'tnum', enabled: true }] }); for (const f of n?.childIds ?? []) alinhar(f); };
  emColuna.forEach(alinhar);
  const soltar = (id: string) => { const n = graph.getNode(id); if (n?.type === 'TEXT') graph.updateNode(id, { textAutoResize: 'WIDTH_AND_HEIGHT', layoutAlignSelf: 'AUTO', layoutGrow: 0 }); for (const f of n?.childIds ?? []) soltar(f); };
  soltos.forEach(soltar);
  // Quem escreve a camada diz "esticar todos"; no navegador, quem tem tamanho próprio não estica. Só os que ocupam tudo ficam esticados.
  const naoEsticar = (id: string) => {
    const n = graph.getNode(id);
    if ((n.layoutMode === 'VERTICAL' || n.layoutMode === 'HORIZONTAL') && n.counterAxisAlign === 'STRETCH') {
      const coluna = n.layoutMode === 'VERTICAL', util = coluna ? n.width - n.paddingLeft - n.paddingRight : n.height - n.paddingTop - n.paddingBottom;
      const filhos = n.childIds.map((f: string) => graph.getNode(f)).filter((f: Livre) => f.layoutPositioning !== 'ABSOLUTE');
      const cheio = (f: Livre) => (coluna ? f.width : f.height) >= util - 1.5;
      if (filhos.some((f: Livre) => !cheio(f) && f.type !== 'TEXT')) {
        graph.updateNode(id, { counterAxisAlign: 'MIN' });
        for (const f of filhos) if (cheio(f) || (f.type === 'TEXT' && coluna && f.textAutoResize !== 'WIDTH_AND_HEIGHT')) graph.updateNode(f.id, { layoutAlignSelf: 'STRETCH' });
      }
    }
    for (const f of n.childIds) naoEsticar(f);
  };
  naoEsticar(raiz0(graph));
  const pagina = graph.getPages()[0]!;
  let raiz = pagina.childIds[0]!;
  // O conversor pode embrulhar a tela no body.
  while (graph.getNode(raiz).name !== tela && graph.getNode(raiz).childIds.length === 1) raiz = graph.getNode(raiz).childIds[0]!;
  const soltas: string[] = [];
  const andar = (id: string) => {
    const n = graph.getNode(id), fluxo = n.childIds.filter((f: string) => graph.getNode(f).layoutPositioning !== 'ABSOLUTE');
    if (n.type === 'FRAME' && fluxo.length > 1 && (n.layoutMode ?? 'NONE') === 'NONE' && !/^(Ícone|Desenho|Linhas|Malha|Grade de pontos|Tendência)/.test(n.name)) soltas.push(n.name);
    for (const f of n.childIds) andar(f);
  };
  andar(raiz);
  if (soltas.length) avisos.push(`Estas partes ficaram com posição fixa e ruins de editar: ${[...new Set(soltas)].slice(0, 6).join(', ')}. Monte-as com flex ou grid e gap.`);
  return { jsx: sceneNodeToJSX(raiz, graph), avisos };
}
