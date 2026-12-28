import { problemaDaFonte } from './fontes.ts';

type Livre = any;
interface Caixa { n: Livre; x: number; y: number; w: number; h: number; pais: Caixa[]; opacidade: number; i: number; icone: boolean; pintada: boolean }
type Cor = { r: number; g: number; b: number };

const visiveis = (l: Livre[] | undefined) => (l ?? []).filter((f) => f.visible !== false);
const luz = (c: Cor) => { const f = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
const sobre = (cima: Cor, a: number, base: Cor): Cor => ({ r: cima.r * a + base.r * (1 - a), g: cima.g * a + base.g * (1 - a), b: cima.b * a + base.b * (1 - a) });
const cruza = (a: Livre, b: Livre) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const contem = (a: Livre, b: Livre, folga = 1) => a.x <= b.x + folga && a.y <= b.y + folga && a.x + a.w >= b.x + b.w - folga && a.y + a.h >= b.y + b.h - folga;
/** A caixa do texto inclui a entrelinha e pode ser mais larga que as letras; o que colide de verdade é a tinta. */
const tinta = (t: Caixa) => {
  const { n } = t, alto = t.h * 0.7 + 1;
  const linhas = String(n.text ?? '').split('\n'), maior = Math.max(...linhas.map((l) => l.length));
  const largo = Math.min(t.w, maior * (n.fontSize * 0.56 + Math.max(0, Number(n.letterSpacing) || 0)));
  const sobra = t.w - largo, x = n.textAlignHorizontal === 'CENTER' ? sobra / 2 : n.textAlignHorizontal === 'RIGHT' ? sobra : 0;
  return { x: t.x + x, y: t.y + (t.h - alto) / 2, w: largo, h: alto };
};

/**
 * O que dá para conferir sem gosto. `erros` precisam ser corrigidos; `avisos` são suspeitas, e quem revisa decide.
 * Fica de fora o que acusaria escolhas legítimas: texto sobre foto ou gradiente, colunas que sangram, marcadores.
 */
export function conferirTela(graph: Livre, raizId: string): { erros: string[]; avisos: string[] } {
  const raiz = graph.getNode(raizId), celular = raiz.width < 600;
  const erros = new Set<string>(), avisos = new Set<string>();
  const lista: Caixa[] = [];
  const ehIcone = (n: Livre) => n.childIds?.length > 0 && n.width <= 64 && n.childIds.every((k: string) => graph.getNode(k)?.type === 'VECTOR');
  const andar = (id: string, ox: number, oy: number, pais: Caixa[], opacidade: number) => {
    const n = graph.getNode(id);
    if (!n || n.visible === false) return;
    const c: Caixa = { n, x: id === raizId ? 0 : ox + n.x, y: id === raizId ? 0 : oy + n.y, w: n.width, h: n.height, pais, opacidade: opacidade * (n.opacity ?? 1), i: lista.length, icone: ehIcone(n), pintada: n.type !== 'GROUP' && n.type !== 'TEXT' && visiveis(n.fills).length + visiveis(n.strokes).length > 0 };
    lista.push(c);
    if (n.type !== 'TEXT' && !c.icone) for (const f of n.childIds ?? []) andar(f, c.x, c.y, [...pais, c], c.opacidade);
  };
  andar(raizId, 0, 0, [], 1);
  const textos = lista.filter((c) => c.n.type === 'TEXT' && String(c.n.text ?? '').trim());
  // Luz desfocada não tem beira: nada fica "pela metade" sobre ela.
  const borrada = (n: Livre) => visiveis(n.effects).some((e) => e.type === 'LAYER_BLUR' && e.radius > 8);
  const formas = lista.filter((c) => c.i && c.pintada && !c.icone && !borrada(c.n));
  const onde = (c: Caixa) => [...c.pais.slice(1), c].map((x) => x.n.name).filter(Boolean).slice(-3).join(' / ').slice(0, 90);
  const opaca = (c: Caixa) => c.opacidade > 0.98 && visiveis(c.n.fills).some((f) => f.type === 'SOLID' && (f.opacity ?? 1) * (f.color.a ?? 1) > 0.98);
  const girada = (c: Caixa) => [...c.pais, c].some((x) => Math.abs(x.n.rotation ?? 0) > 0.5);

  for (const t of textos) {
    const { n } = t;
    const trechos = [n, ...(n.styleRuns ?? []).map((r: Livre) => ({ ...n, ...r.style }))];
    for (const s of trechos) { const p = problemaDaFonte(s.fontFamily ?? 'Inter', s.fontWeight ?? 400, !!s.italic); if (p) erros.add(`${onde(t)}: ${p}`); }
    if (n.fontSize < 11) erros.add(`Letra menor que 11: ${onde(t)}`);
    else if (n.fontSize < 12) avisos.add(`Letra de ${n.fontSize}, difícil de ler: ${onde(t)}`);
    if (t.x < -2 || t.y < -2 || t.x + t.w > raiz.width + 2 || t.y + t.h > raiz.height + 2) erros.add(`Texto fora da tela: ${onde(t)}`);
    else if (!girada(t) && (t.x < 12 || t.x + t.w > raiz.width - 12)) avisos.add(`Texto a menos de 12 da borda da tela: ${onde(t)}`);
    for (const p of t.pais) if (p.n.clipsContent && p.i && !girada(t) && cruza(p, tinta(t)) < tinta(t).w * tinta(t).h * 0.97) { erros.add(`Texto cortado por "${p.n.name}": ${onde(t)}`); break; }

    // Contraste contra o que está mesmo atrás dele, na ordem em que foi pintado.
    const cx = t.x + t.w / 2, cy = t.y + t.h / 2;
    let fundo: Cor = { r: 1, g: 1, b: 1 }, certo = true;
    for (const o of lista.slice(0, t.i)) {
      if (!o.pintada || o.icone || cx < o.x || cx > o.x + o.w || cy < o.y || cy > o.y + o.h) continue;
      if (o.n.type !== 'FRAME' && o.n.type !== 'RECTANGLE') { certo = false; continue; }
      for (const f of visiveis(o.n.fills)) { if (f.type === 'SOLID') { const a = (f.opacity ?? 1) * (f.color.a ?? 1) * o.opacidade; fundo = sobre(f.color, a, fundo); if (a > 0.98) certo = true; } else certo = false; }
    }
    const f = visiveis(n.fills)[0];
    if (certo && f?.type === 'SOLID') {
      const frente = sobre(f.color, (f.opacity ?? 1) * (f.color.a ?? 1) * t.opacidade, fundo);
      const [a, b] = [luz(frente), luz(fundo)], razao = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const minimo = n.fontSize >= 24 || (n.fontSize >= 18.66 && n.fontWeight >= 700) ? 3 : 4.5;
      if (razao < minimo - 0.05) erros.add(`Contraste ${razao.toFixed(1)}, precisa de ${minimo}: ${onde(t)}`);
    }
  }
  for (let i = 0; i < textos.length; i++) for (let j = i + 1; j < textos.length; j++) {
    const [a, b] = [textos[i]!, textos[j]!];
    if (!girada(a) && !girada(b) && cruza(tinta(a), tinta(b)) > 12) erros.add(`Um texto em cima do outro: ${onde(a)} e ${onde(b)}`);
  }
  /** O que sobra de uma forma depois dos recortes dos pais. */
  const visivel = (o: Caixa) => { let { x, y, w, h } = o; for (const p of o.pais) if (p.n.clipsContent) { const x2 = Math.min(x + w, p.x + p.w), y2 = Math.min(y + h, p.y + p.h); x = Math.max(x, p.x); y = Math.max(y, p.y); w = Math.max(0, x2 - x); h = Math.max(0, y2 - y); } return { x, y, w, h }; };
  for (const t of textos) for (const o of formas) {
    if (cruza(tinta(t), visivel(o)) <= 12) continue;
    if (t.pais.includes(o) || girada(t) || girada(o) || cruza(tinta(t), o) <= 12 || contem(o, tinta(t), 2)) continue;
    if (o.n.type === 'ELLIPSE' || o.n.type === 'VECTOR' || o.n.type === 'STAR' || o.n.type === 'POLYGON') continue; // a caixa delas é maior que o desenho
    // Pintada antes de um bloco opaco que está atrás do texto: ninguém a vê.
    if (t.pais.some((p) => p.i > o.i && opaca(p) && contem(p, tinta(t), 2))) continue;
    if (o.h <= 4 || o.w <= 4) erros.add(`Um fio atravessa o texto: ${onde(t)} e "${o.n.name}"`);
    else avisos.add(`Texto pela metade sobre "${o.n.name}": ${onde(t)}`);
  }
  const controle = (c: Caixa) => /\b(bot[aã]o|link|campo|button|input)\b/i.test(c.n.name ?? '');
  for (const c of formas) {
    if (c.n.type !== 'FRAME' || !controle(c) || c.h > 120 || c.w >= raiz.width * 0.9) continue;
    const minimo = celular ? 44 : 32;
    if (c.h < minimo - 0.5) erros.add(`Área de toque com ${Math.round(c.h)} de altura, precisa de ${minimo}: ${onde(c)}`);
    const dono = c.pais[c.pais.length - 1];
    if (c.pais.length <= 2 && dono && Math.min(c.x, c.y, raiz.width - c.x - c.w, raiz.height - c.y - c.h) < 8) avisos.add(`Controle colado na borda da tela: ${onde(c)}`);
  }
  // Etiqueta, botão ou cartão com letra que a borda da tela corta. Foto, faixa e janela que sangram de propósito são grandes ou cortadas por baixo.
  const comTexto = new Set(textos.flatMap((t) => t.pais));
  for (const c of formas) {
    if (c.n.type !== 'FRAME' || !comTexto.has(c) || girada(c) || c.w > raiz.width * 0.6 || c.h > 140) continue;
    const fora = Math.max(-c.x, c.x + c.w - raiz.width);
    if (fora > 2 && fora < c.w) erros.add(`Cortado pela lateral da tela (${Math.round(fora)} para fora): ${onde(c)}`);
  }
  // Uma forma solta que corta a beira de um bloco costuma parecer defeito.
  const blocos = formas.filter((c) => c.n.type === 'FRAME' && c.w > 80 && c.h > 40);
  for (const o of formas) {
    if (o.n.childIds?.length || Math.min(o.w, o.h) < 6 || o.w * o.h > raiz.width * raiz.height * 0.05) continue;
    const b = blocos.find((p) => p !== o && !p.n.clipsContent && (() => { const s = cruza(o, p) / (o.w * o.h); return s > 0.1 && s < 0.9; })());
    if (b) avisos.add(`"${o.n.name}" corta a beira de "${b.n.name}". Se não tiver função, tire.`);
  }
  // O número gigante de uma tela não conta como mais um degrau.
  const tamanhos = [...new Set(textos.map((t) => Math.round(t.n.fontSize * 10) / 10))].sort((a, b) => a - b).filter((s) => s < 56);
  if (tamanhos.length > 7) avisos.add(`${tamanhos.length} tamanhos de letra abaixo de 56 (${tamanhos.join(', ')}). Fique com até 7, bem separados.`);
  const colados = tamanhos.filter((s, i) => i && s / tamanhos[i - 1]! < 1.1);
  if (colados.length > 1) avisos.add(`Tamanhos de letra quase iguais: ${tamanhos.join(', ')}. Junte os vizinhos.`);
  const cantos = new Set(formas.filter((c) => c.n.type === 'FRAME' && c.n.cornerRadius > 0 && c.n.cornerRadius < Math.min(c.w, c.h) / 2 - 1).map((c) => Math.round(c.n.cornerRadius)));
  if (cantos.size > 4) avisos.add(`${cantos.size} raios de canto diferentes (${[...cantos].sort((a, b) => a - b).join(', ')}). Fique com dois ou três.`);
  return { erros: [...erros].slice(0, 20), avisos: [...avisos].slice(0, 14) };
}
