import { createDefaultEditorState, createEditor } from '@open-pencil/core';
import { designJSXRenderer } from '@open-pencil/core/design-jsx';
import { createIconifyProvider } from '@open-pencil/core/icons';
import { renderNodesToHTML } from '@open-pencil/core/io/formats/html';
import { headlessRenderNodes } from '@open-pencil/core/io/formats/raster';
import { sceneNodeToJSX } from '@open-pencil/design-jsx';
import { SceneGraph } from '@open-pencil/scene-graph';
import { provideEditor } from '@open-pencil/vue';
import { CanvasRoot, CanvasSurface } from '@open-pencil/vue/canvas';
import { useEditorKeyboard } from '@open-pencil/vue/editor/keyboard';
import { setLocale } from '@open-pencil/vue/i18n';
import lucide from '@iconify-json/lucide/icons.json';
import { createApp, defineComponent, h, reactive, ref } from 'vue';
import type { Acoes, Aviso, CursorNaPrancheta, DaPrancheta, Medida, ParaPrancheta, TelaNaPrancheta } from '../core/prancheta.ts';
import { conferirTela } from './conferir.ts';
import { carregarFontes } from './fontes.ts';
import { importar } from './importar.tsx';
import './prancheta.css';

// O nome da janela sobrevive a uma recarga: um desenho não pode deixar recado para o próximo.
window.name = '';

/** O que estica o motor já desenhou por fora do seu tipo público. */
type Livre = any;

const icons = createIconifyProvider({
  fetchCollection: async (p: string) => (p === 'lucide' ? lucide : { prefix: p, icons: {} }),
  collections: async () => [], collectionIcons: async () => Object.keys(lucide.icons), search: async () => ({ icons: [], total: 0 }),
} as Livre);
const { renderJSX } = designJSXRenderer(icons);
const graph = new SceneGraph();
const pagina = graph.getPages()[0]!.id;
const editor: Livre = createEditor({ graph, icons, state: reactive(createDefaultEditorState(pagina)) as Livre });
editor.setHostRestrictions({ tools: new Set(['SELECT', 'HAND', 'RECTANGLE', 'ELLIPSE', 'TEXT']) });
setLocale('pt-BR');

const embutido = window.parent !== window;
const dizer = (m: DaPrancheta) => { if (embutido) window.parent.postMessage(m, '*'); }; // o app confere a origem; aqui não há segredo
const avisar = (aviso: Aviso) => dizer({ aviso });

// ---------- telas ----------

/** Tela do app → camada na prancheta e o JSX que ela tinha quando chegou ou foi avisada. */
const telas = new Map<string, { no: string; jsx: string; x: number; y: number; nome: string }>();
const exportar = (no: string) => sceneNodeToJSX(no, graph);
const noDe = (id: string): Livre => graph.getNode(id);
const cor = (hex: string) => { const n = parseInt(hex.slice(1), 16); return { r: (n >> 16 & 255) / 255, g: (n >> 8 & 255) / 255, b: (n & 255) / 255, a: 1 }; };
const base64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
const redesenhar = () => editor.requestRender();

/** As fotos ficam no app; o desenho guarda só o código de cada uma. */
async function bytesDaFoto(hash: string): Promise<Uint8Array | null> {
  const ja = graph.images.get(hash);
  if (ja) return ja;
  const r = await fetch(`./imagens/${hash}`).catch(() => null);
  if (!r?.ok) return null;
  const b = new Uint8Array(await r.arrayBuffer());
  graph.images.set(hash, b);
  return b;
}
async function buscarFotos(jsx: string): Promise<string[]> {
  const faltam = (await Promise.all([...new Set([...jsx.matchAll(/imageHash["']?\s*[:=]\s*["']([0-9a-f]{40})["']/g)].map((m) => m[1]!))].map(async (h) => ((await bytesDaFoto(h)) ? '' : h)))).filter(Boolean);
  return faltam.length ? ['Uma das fotos deste desenho não foi encontrada.'] : [];
}
async function desenhar(jsx: string, x = 0, y = 0): Promise<{ id: string; avisos: string[] }> {
  const semFoto = await buscarFotos(jsx);
  const feitos = await renderJSX(graph, jsx, { parentId: pagina, x, y } as Livre);
  if (feitos.length !== 1) {
    for (const f of feitos) graph.deleteNode(f.id);
    throw new Error(`O desenho precisa ter um só Frame na raiz; vieram ${feitos.length}.`);
  }
  const f = feitos[0] as Livre;
  return { id: f.id, avisos: [...semFoto, ...(f.warnings ?? []).map(String)].slice(0, 12) };
}
const descer = (raiz: string, caminho: number[]): string => caminho.reduce((id, i) => {
  const filho = noDe(id)?.childIds?.[i];
  if (!filho) throw new Error('Este pedaço não existe mais no desenho.');
  return filho;
}, raiz);
async function foto(no: string, escala = 1): Promise<string> {
  const png = await headlessRenderNodes(graph, pagina, [no], { scale: escala, format: 'PNG' });
  if (!png) throw new Error('O desenho saiu vazio.');
  return base64(png);
}
async function medida(no: string, avisos: string[]): Promise<Medida> {
  const n = noDe(no), c = conferirTela(graph, no);
  return { jsx: exportar(no), largura: Math.round(n.width), altura: Math.round(n.height), avisos: [...avisos, ...c.avisos], erros: c.erros, foto: await foto(no) };
}
/** Desenha à parte, usa e apaga: a janela oculta atende vários projetos. */
async function emprestar<T>(jsx: string, fazer: (no: string, avisos: string[]) => Promise<T>): Promise<T> {
  const { id, avisos } = await desenhar(jsx);
  try { return await fazer(id, avisos); } finally { if (graph.getNode(id)) graph.deleteNode(id); }
}

// ---------- cursores ----------

const vivos = new Map<string, { c: CursorNaPrancheta; x: number; y: number; ax: number; ay: number }>();
let animacao = 0;
function mexer() {
  animacao = 0;
  let falta = false;
  for (const v of vivos.values()) {
    v.x += (v.ax - v.x) * 0.14; v.y += (v.ay - v.y) * 0.14;
    if (Math.abs(v.ax - v.x) + Math.abs(v.ay - v.y) > 0.5) falta = true;
  }
  editor.state.presenceCursors = [...vivos.values()].map((v) => ({ id: v.c.id, kind: 'agent', name: v.c.nome, color: cor(v.c.cor), x: v.x, y: v.y, ...(v.c.contorno && { outline: [v.c.contorno] }) }));
  redesenhar();
  if (falta) animacao = requestAnimationFrame(mexer);
}
function apontar(c: CursorNaPrancheta, x: number, y: number) {
  const v = vivos.get(c.id);
  vivos.set(c.id, v ? { ...v, c, ax: x, ay: y } : { c, x, y, ax: x, ay: y });
  animacao ||= requestAnimationFrame(mexer);
}

// ---------- o que o app pede ----------

/** Trocas em andamento. Enquanto houver, o que está na tela não é o que deve ser guardado. */
let ocupada = 0;
const acoes: Acoes = {
  async carregar(lista: TelaNaPrancheta[], tema) {
    avisarMudancas(); // antes de trocar qualquer camada
    ocupada++;
    let trocou = false;
    try {
      editor.setPageColor(cor(tema === 'escuro' ? '#1b1b1d' : '#f2f2f0'));
      const querem = new Set(lista.map((t) => t.id));
      for (const [id, t] of telas) if (!querem.has(id)) { trocou = true; if (graph.getNode(t.no)) graph.deleteNode(t.no); telas.delete(id); }
      for (const t of lista) {
        const ja = telas.get(t.id);
        if (ja && (ja.jsx === t.jsx || recebidos.get(t.id) === t.jsx) && graph.getNode(ja.no)) { if (noDe(ja.no).x !== t.x || noDe(ja.no).y !== t.y) graph.updateNode(ja.no, { x: t.x, y: t.y } as Livre); continue; }
        trocou = true;
        const { id } = await desenhar(t.jsx, t.x, t.y);
        if (ja && graph.getNode(ja.no)) graph.deleteNode(ja.no);
        graph.updateNode(id, { name: t.nome } as Livre);
        // Como o editor escreve esta tela: comparar com o texto recebido acusaria mudança onde não houve.
        telas.set(t.id, { no: id, jsx: exportar(id), x: t.x, y: t.y, nome: t.nome });
      }
      for (const t of lista) recebidos.set(t.id, t.jsx);
      // Seleção e histórico apontariam para camadas que não existem mais.
      if (trocou) { editor.clearSelection(); editor.undo.clear(); }
      redesenhar();
    } finally { ocupada--; }
  },
  async revelar(tela, cursor) {
    const t = telas.get(tela);
    if (!t || !graph.getNode(t.no)) return;
    // As partes grandes aparecem uma a uma, com o cursor em cima de cada uma.
    const partes: string[] = [];
    for (const f of noDe(t.no).childIds ?? []) { const netos: string[] = noDe(f)?.childIds ?? []; partes.push(...(netos.length > 1 && netos.length <= 12 ? netos : [f])); }
    const lista = partes.slice(0, 28).filter((p) => noDe(p)?.visible !== false);
    avisarMudancas();
    ocupada++;
    try {
      for (const p of lista) graph.updateNode(p, { visible: false } as Livre);
      for (const p of lista) {
        if (!graph.getNode(p)) continue;
        let x = 0, y = 0;
        const n = noDe(p);
        for (let q = n; q && q.id !== pagina; q = noDe(q.parentId)) { x += q.x; y += q.y; }
        apontar({ ...cursor, contorno: undefined }, x + n.width * 0.7, y + n.height * 0.6);
        await pausa(90);
        graph.updateNode(p, { visible: true } as Livre);
        redesenhar();
      }
    } finally {
      for (const p of lista) if (graph.getNode(p)) graph.updateNode(p, { visible: true } as Livre);
      ocupada--;
      redesenhar();
    }
  },
  async cursores(lista) {
    const ids = new Set(lista.map((c) => c.id));
    for (const id of vivos.keys()) if (!ids.has(id)) vivos.delete(id);
    for (const c of lista) {
      const n = c.tela ? noDe(telas.get(c.tela)?.no ?? '') : null;
      const [bx, by, w, a] = c.contorno ? [c.contorno.x, c.contorno.y, c.contorno.width, c.contorno.height] : n ? [n.x, n.y, n.width, n.height] : [0, 0, 0, 0];
      apontar(c, bx + (c.x ?? 0.5) * w, by + (c.y ?? 0.5) * a);
    }
    if (!lista.length) { editor.state.presenceCursors = []; redesenhar(); }
  },
  async enquadrar(ids, area) {
    if (area) return editor.zoomToBounds(-60, -100, area.width + 60, area.height + 120);
    const nos = ids.map((i) => noDe(telas.get(i)?.no ?? '')).filter(Boolean);
    if (!nos.length) return void editor.zoomToFit();
    const x1 = Math.min(...nos.map((n) => n.x)), y1 = Math.min(...nos.map((n) => n.y)), x2 = Math.max(...nos.map((n) => n.x + n.width)), y2 = Math.max(...nos.map((n) => n.y + n.height));
    editor.zoomToBounds(x1 - 40, y1 - 60, x2 + 40, y2 + 40);
  },
  async soltar() { editor.clearSelection(); redesenhar(); },
  async descarregar() { while (ocupada) await pausa(60); await avisarMudancas(); },
  async importar(codigo, tela, largura, altura, fotos) {
    const { jsx, avisos } = await importar(codigo, tela, largura, altura, fotos, async (h) => { const b = await bytesDaFoto(h); return b && `data:image/${b[0] === 0x89 ? 'png' : b[0] === 0x52 ? 'webp' : 'jpeg'};base64,${base64(b)}`; });
    const m = await acoes.medir(jsx, largura, altura);
    return { ...m, avisos: [...avisos, ...m.avisos] };
  },
  medir: (jsx, largura, altura) => emprestar(jsx, async (no, avisos) => {
    const n = noDe(no);
    if (Math.abs(n.width - largura) > 1 || Math.abs(n.height - altura) > 1) avisos.push(`A tela saiu com ${Math.round(n.width)} por ${Math.round(n.height)}; precisa ter ${largura} por ${altura}.`);
    return medida(no, avisos);
  }),
  pedaco: (jsx, caminho) => emprestar(jsx, async (no) => { const p = descer(no, caminho); return { jsx: exportar(p), nome: noDe(p).name, foto: await foto(p, 2) }; }),
  trocarPedaco: (jsx, caminho, nome, novo) => emprestar(jsx, async (no) => {
    const p = descer(no, caminho);
    if (noDe(p).name !== nome) throw new Error('O desenho mudou enquanto o agente trabalhava neste pedaço.');
    const { parentId, x, y } = noDe(p);
    const indice = noDe(parentId).childIds.indexOf(p);
    await buscarFotos(novo);
    // Entra um igual no lugar: o resto da tela nem é tocado.
    const feitos = await renderJSX(graph, novo, { parentId, x, y } as Livre);
    if (feitos.length !== 1) throw new Error('O pedaço precisa ter um só elemento na raiz.');
    graph.insertChildAt(feitos[0]!.id, parentId, indice);
    graph.deleteNode(p);
    editor.computeLayout?.(no);
    return medida(no, ((feitos[0] as Livre).warnings ?? []).map(String).slice(0, 12));
  }),
  html: (jsx) => emprestar(jsx, async (no) => (await renderNodesToHTML(graph, [no])).html),
};

// ---------- o que a pessoa faz ----------

/** O último texto que o app mandou de cada tela. */
const recebidos = new Map<string, string>();
let espera: ReturnType<typeof setTimeout> | undefined;

/** Uma camada solta não faria parte de desenho nenhum: volta para a tela mais próxima. */
function recolherSoltas() {
  const donas = new Set([...telas.values()].map((t) => t.no));
  for (const id of [...noDe(pagina).childIds] as string[]) {
    const n = noDe(id);
    if (!n || donas.has(id)) continue;
    const longe = (r: Livre) => Math.hypot(Math.max(r.x - n.x - n.width, 0, n.x - r.x - r.width), Math.max(r.y - n.y - n.height, 0, n.y - r.y - r.height));
    const dona = [...donas].map(noDe).filter(Boolean).sort((a, b) => longe(a) - longe(b))[0];
    if (!dona) { graph.deleteNode(id); continue; }
    const x = Math.min(Math.max(n.x - dona.x, 0), Math.max(0, dona.width - n.width)), y = Math.min(Math.max(n.y - dona.y, 0), Math.max(0, dona.height - n.height));
    graph.reparentNode(id, dona.id);
    graph.updateNode(id, { layoutPositioning: 'ABSOLUTE', x, y } as Livre);
    avisar({ tipo: 'dica', texto: 'O que fica fora de uma tela não faz parte do desenho. Trouxe para a mais próxima.' });
  }
}
/** Conta ao app o que a pessoa mudou. Uma tela inteira apagada volta: apagar versões é pelo menu. */
async function avisarMudancas() {
  clearTimeout(espera);
  if (ocupada || !embutido) return;
  recolherSoltas();
  for (const [id, t] of telas) {
    const n = noDe(t.no);
    if (!n) {
      ocupada++;
      try { t.no = (await desenhar(t.jsx, t.x, t.y)).id; graph.updateNode(t.no, { name: t.nome } as Livre); editor.undo.clear(); } finally { ocupada--; }
      avisar({ tipo: 'dica', texto: 'A tela inteira não dá para apagar por aqui. Coloquei de volta.' });
      continue;
    }
    if (n.x !== t.x || n.y !== t.y) graph.updateNode(t.no, { x: t.x, y: t.y } as Livre);
    const jsx = exportar(t.no);
    if (jsx !== t.jsx) { t.jsx = jsx; recebidos.delete(id); avisar({ tipo: 'mudou', tela: id, jsx }); }
  }
  redesenhar();
}
/** Curto o bastante para não perder nada se a pessoa trocar de tela logo depois de mexer. */
const marcar = () => { clearTimeout(espera); espera = setTimeout(() => (ocupada ? marcar() : void avisarMudancas()), 120); };
editor.onEditorEvent('history:changed', () => { if (telas.size) marcar(); });
editor.onEditorEvent('selection:changed', (ids: string[]) => {
  let achado: Extract<Aviso, { tipo: 'selecao' }>['pedaco'] = null;
  if (ids.length === 1) {
    const caminho: number[] = [];
    let n = noDe(ids[0]!);
    const nome = n?.name ?? '';
    while (n && ![...telas.values()].some((t) => t.no === n.id)) { const pai = noDe(n.parentId); if (!pai) { n = null; break; } caminho.unshift(pai.childIds.indexOf(n.id)); n = pai; }
    const tela = n && [...telas].find(([, t]) => t.no === n.id)?.[0];
    if (tela) achado = { tela, caminho, nome };
  }
  avisar({ tipo: 'selecao', pedaco: achado });
});

/** Quem aponta para um botão quer o botão, e não a área em que ele está nem a letra dentro dele. */
function apontado(e: PointerEvent): string | null {
  const tela = (e.target as HTMLElement).getBoundingClientRect();
  const { x, y } = editor.screenToCanvas(e.clientX - tela.x, e.clientY - tela.y);
  const fundo: Livre = editor.hitTestAtPoint(x, y, true);
  if (!fundo) return null;
  const donas = new Set([...telas.values()].map((t) => t.no));
  for (let n = fundo, nivel = 0; n && !donas.has(n.id) && nivel < 4; n = noDe(n.parentId), nivel++) {
    const pintado = [...(n.fills ?? []), ...(n.strokes ?? [])].some((f: Livre) => f.visible !== false);
    if (n.childIds?.length && n.childIds.length <= 3 && n.height <= 140 && pintado) return n.id;
  }
  // Um traço solto não diz nada; a figura de que ele faz parte, sim.
  const inteiro = fundo.type === 'TEXT' || fundo.childIds?.length || donas.has(fundo.parentId) ? fundo : noDe(fundo.parentId) ?? fundo;
  return donas.has(inteiro.id) ? null : inteiro.id;
}
window.addEventListener('pointerdown', (e) => {
  if (!(e.target instanceof HTMLCanvasElement) || e.button || e.detail > 1 || e.shiftKey || e.metaKey || e.altKey || editor.state.activeTool !== 'SELECT') return;
  const alvo = apontado(e);
  // Dentro do que já está selecionado, o clique é para arrastar.
  const dentro = (id: string) => { for (let n = noDe(id); n; n = noDe(n.parentId)) if (editor.state.selectedIds.has(n.id) && ![...telas.values()].some((t) => t.no === n.id)) return n.id === id; return false; };
  if (alvo && !dentro(alvo)) editor.select([alvo]);
}, true);

window.addEventListener('message', (e) => {
  if (!embutido || e.source !== window.parent) return;
  const { n, acao, args } = e.data as ParaPrancheta;
  if (typeof n !== 'number' || !Object.hasOwn(acoes, acao)) return;
  (acoes[acao] as (...a: unknown[]) => Promise<unknown>)(...args).then((valor) => dizer({ n, valor }), (erro: Error) => dizer({ n, erro: erro.message }));
});

// ---------- barra ----------

const FERRAMENTAS: [string, string, string][] = [['SELECT', 'mouse-pointer-2', 'Mover (V)'], ['HAND', 'hand', 'Arrastar a prancheta (H)'], ['RECTANGLE', 'square', 'Retângulo (R)'], ['ELLIPSE', 'circle', 'Círculo (O)'], ['TEXT', 'type', 'Texto (T)']];
const Icone = (nome: string) => h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', 'aria-hidden': 'true', innerHTML: (lucide.icons as Livre)[nome]?.body ?? '' });
const estado = ref<'abrindo' | 'pronto' | 'falhou'>('abrindo');

const Casca = defineComponent({
  setup() {
    useEditorKeyboard({});
    return () => h('main', { class: 'prancheta' }, [
      h(CanvasRoot as Livre, { onReady: () => { estado.value = 'pronto'; avisar({ tipo: 'pronto' }); }, onFailed: (e: unknown) => { estado.value = 'falhou'; avisar({ tipo: 'falhou', motivo: String(e) }); } }, () => h(CanvasSurface as Livre, { class: 'superficie' })),
      embutido ? h('nav', { class: 'barra', 'aria-label': 'Ferramentas de desenho' }, [
        ...FERRAMENTAS.map(([k, i, t]) => h('button', { key: k, title: t, 'aria-label': t, 'aria-pressed': editor.state.activeTool === k, onClick: () => editor.setTool(k) }, Icone(i))),
        h('i'),
        h('button', { title: 'Desfazer (⌘Z)', 'aria-label': 'Desfazer', onClick: () => editor.undoAction() }, Icone('undo-2')),
        h('button', { title: 'Ver tudo (⇧1)', 'aria-label': 'Ver tudo', onClick: () => editor.zoomToFit() }, Icone('maximize')),
      ]) : null,
    ]);
  },
});
const Raiz = defineComponent({ setup() { provideEditor(editor); return () => h(Casca); } });
Object.assign(window, { prancheta: acoes, estadoDaPrancheta: () => estado.value });
carregarFontes().then(() => createApp(Raiz).mount('#prancheta'), (e) => { estado.value = 'falhou'; avisar({ tipo: 'falhou', motivo: String(e) }); });
