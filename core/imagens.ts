// Fotos para os desenhos: Pexels, se a pessoa pôs a chave dela no cofre, e o acervo aberto Openverse, só com domínio público (CC0 e PDM). Da máquina dela sai apenas a palavra buscada.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as dormir } from 'node:timers/promises';
import { gravar, lerJson } from './loja.ts';

/** O que explica uma busca vazia. */
export type SemFoto = 'cota' | 'chave' | 'rede' | 'nada';
export interface PedidoDeFoto { nome: string; busca: string }
export interface FotoDoDesenho { nome: string; hash: string; largura: number; altura: number; titulo: string; origem: string }

const API = 'https://api.openverse.org/v1/images/';
const PEXELS = 'https://api.pexels.com/v1/search';
const CASAS = new Set(['images.pexels.com', 'cdn.stocksnap.io', 'images.rawpixel.com', 'images.nappy.co', 'api.openverse.org']);
const AGENTE = { 'User-Agent': 'app-de-design/1.0' };
const MAIOR = 4_000_000;
/** Acervos abertos têm muita gravura e foto de época, com cenas que não cabem em um produto de hoje. */
const DE_EPOCA = /\b1[5-9]\d\d|\b19[0-7]\ds?\b|vintage|antique|illustration|engraving|lithograph|painting|portrait|slave|plantation|stereo(graph|scop)|chromolith|drawing|poster/i;

/** O tipo pelo começo do arquivo. */
export const tipoDaFoto = (b: Uint8Array) => (b[0] === 0x89 ? 'image/png' : b[0] === 0x52 ? 'image/webp' : 'image/jpeg');
/** Tamanho e tipo lidos do próprio arquivo: o endereço e o cabeçalho podem mentir. */
export function medidaDaFoto(b: Uint8Array): { largura: number; altura: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 24 && v.getUint32(0) === 0x89504e47) return { largura: v.getUint32(16), altura: v.getUint32(20) };
  if (b.length > 30 && v.getUint32(0) === 0x52494646 && v.getUint32(8) === 0x57454250) {
    const tipo = v.getUint32(12);
    if (tipo === 0x56503858) return { largura: 1 + (v.getUint32(24, true) & 0xffffff), altura: 1 + (v.getUint32(26, true) >>> 8) };
    if (tipo === 0x56503820) return { largura: v.getUint16(26, true) & 0x3fff, altura: v.getUint16(28, true) & 0x3fff };
    if (tipo === 0x5650384c) { const n = v.getUint32(21, true); return { largura: 1 + (n & 0x3fff), altura: 1 + (n >>> 14 & 0x3fff) }; }
    return null;
  }
  if (b.length < 4 || v.getUint16(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const marca = b[i + 1]!;
    if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc) return { altura: v.getUint16(i + 5), largura: v.getUint16(i + 7) };
    i += marca === 0xff ? 1 : 2 + v.getUint16(i + 2);
  }
  return null;
}
/** O acervo aceita poucas buscas por minuto: uma de cada vez e, se ele pedir calma, espera. */
let vez: Promise<unknown> = Promise.resolve();
/** Sem cadastro são poucas buscas por dia. Acabou, não adianta insistir. */
let fechadoAte = 0;
function pedir(url: string, sinal: AbortSignal, redirect: 'error' | 'manual' = 'error'): Promise<Response> {
  const minha = vez.then(async () => {
    if (Date.now() < fechadoAte) return new Response(null, { status: 429 });
    for (let tentativa = 0; ; tentativa++) {
      const r = await fetch(url, { headers: AGENTE, redirect, signal: AbortSignal.any([sinal, AbortSignal.timeout(12_000)]) });
      if (r.status !== 429 || tentativa >= 2) return r;
      const espera = Number(r.headers.get('retry-after')) || 15;
      if (espera > 40) { fechadoAte = Date.now() + espera * 1000; return r; }
      await dormir(espera * 1000, undefined, { signal: sinal });
    }
  });
  vez = minha.catch(() => {});
  return minha;
}
async function baixar(url: string, sinal: AbortSignal): Promise<Uint8Array | null> {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !CASAS.has(u.hostname)) return null;
  // Cada salto é conferido antes de acontecer: um redirecionamento não leva o app a outro endereço.
  let r = await (u.hostname === 'api.openverse.org' ? pedir(url, sinal, 'manual') : fetch(u, { headers: AGENTE, redirect: 'manual', signal: AbortSignal.any([sinal, AbortSignal.timeout(12_000)]) }));
  for (let salto = 0; r.status >= 300 && r.status < 400 && salto < 3; salto++) {
    const vai = new URL(r.headers.get('location') ?? '', u);
    if (vai.protocol !== 'https:' || !CASAS.has(vai.hostname)) return null;
    r = await fetch(vai, { headers: AGENTE, redirect: 'manual', signal: AbortSignal.any([sinal, AbortSignal.timeout(12_000)]) });
  }
  if (!r.ok || !r.body) return null;
  const partes: Uint8Array[] = [];
  let total = 0;
  for await (const p of r.body) { total += p.length; if (total > MAIOR) return null; partes.push(p); }
  const b = new Uint8Array(Buffer.concat(partes));
  return medidaDaFoto(b) ? b : null;
}
/** O termo vem de uma IA que leu o projeto e vai para um serviço de fora: só palavras comuns, poucas e curtas. */
export const termoDeBusca = (s: string) => (s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z]+/g) ?? []).filter((p) => p.length <= 14).slice(0, 4).join(' ').slice(0, 40);
/** Texto de terceiros que vai para um documento lido por agentes: uma linha, sem marcação. */
const semMarcas = (v: unknown) => String(v ?? '').replace(/[`#<>[\]*_|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
const enderecoDe = (v: unknown) => { try { const u = new URL(String(v)); return u.protocol === 'https:' ? u.href.slice(0, 300) : ''; } catch { return ''; } };
export const nomeDeFoto = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);

const PRAZO = 45_000;
/** Até `quantas` opções para cada busca. Sem internet, sem resultado ou sem tempo, volta o que deu: o desenho não espera por foto. */
export async function buscarFotos(pedidos: PedidoDeFoto[], pasta: string, parar: AbortSignal, pexels?: string, quantas = 3): Promise<{ fotos: FotoDoDesenho[]; falta?: SemFoto }> {
  let falta: SemFoto = 'nada';
  mkdirSync(pasta, { recursive: true });
  const sinal = AbortSignal.any([parar, AbortSignal.timeout(PRAZO)]);
  const vistas = new Set<string>();
  const arquivo = join(pasta, 'buscas.json');
  let feitas: Record<string, FotoDoDesenho[]> = {};
  try { feitas = lerJson(arquivo) ?? {}; } catch { /* estragado: começa de novo */ }
  const porPedido = await Promise.all(pedidos.slice(0, 6).map(async ({ nome, busca: pedida }) => {
    const busca = termoDeBusca(pedida);
    const achadas: FotoDoDesenho[] = [], base = nomeDeFoto(nome);
    if (!base || !busca) return achadas;
    // Uma busca já feita não gasta a cota outra vez.
    const guardada = (casa: string) => feitas[`${casa}:${busca}`]?.filter((f) => existsSync(join(pasta, f.hash)));
    const antiga = pexels ? guardada('p') : guardada('o');
    if (antiga?.length) return antiga.slice(0, quantas).map((f, i) => ({ ...f, nome: `${base}-${i + 1}` }));
    // Sem resultado para a frase inteira, a primeira parte dela costuma ter.
    const termos = [busca, busca.split(' ').slice(0, 2).join(' ')].filter((t, i, l) => l.indexOf(t) === i);
    const guardar = (b: Uint8Array | null, minimo: number, titulo: unknown, origem: unknown) => {
      const m = b && medidaDaFoto(b);
      if (!b || !m || m.largura < minimo) return;
      const hash = createHash('sha1').update(b).digest('hex');
      if (!existsSync(join(pasta, hash))) writeFileSync(join(pasta, hash), b);
      achadas.push({ nome: `${base}-${achadas.length + 1}`, hash, ...m, titulo: semMarcas(titulo), origem: enderecoDe(origem) });
    };
    // Com a chave da pessoa, o Pexels vem primeiro: mais fotos, mais certeiras e sem o limite diário do acervo aberto.
    if (pexels) try {
      const r = await fetch(`${PEXELS}?${new URLSearchParams({ query: termos[0]!, per_page: String(quantas + 2) })}`, { headers: { ...AGENTE, Authorization: pexels }, redirect: 'error', signal: AbortSignal.any([sinal, AbortSignal.timeout(12_000)]) });
      if (r.status === 401 || r.status === 403) falta = 'chave';
      const { photos = [] } = r.ok ? await r.json() as { photos?: any[] } : {};
      for (const x of photos) {
        if (achadas.length >= quantas) break;
        if (typeof x?.src?.large !== 'string' || vistas.has(`p${x.id}`)) continue;
        vistas.add(`p${x.id}`);
        guardar(await baixar(x.src.large, sinal).catch(() => null), 400, `${x.alt ?? ''}. Foto de ${x.photographer ?? 'autor desconhecido'}, no Pexels`, x.url);
      }
      if (achadas.length) { feitas[`p:${busca}`] = achadas; return achadas; }
    } catch (e) { if (parar.aborted) throw e; if (falta === 'nada') falta = 'rede'; }
    const reserva = guardada('o');
    if (reserva?.length) return reserva.slice(0, quantas).map((f, i) => ({ ...f, nome: `${base}-${i + 1}` }));
    for (const q of termos) {
      try {
        const r = await pedir(`${API}?${new URLSearchParams({ q, license: 'cc0,pdm', source: 'stocksnap,rawpixel,nappy', page_size: '12', mature: 'false' })}`, sinal);
        if (r.status === 429 && falta !== 'chave') falta = 'cota';
        const { results = [] } = r.ok ? await r.json() as { results?: any[] } : {};
        for (const x of results) {
          if (achadas.length >= quantas) break;
          if (typeof x?.url !== 'string' || !/^(cc0|pdm)$/.test(x.license) || !/^[0-9a-f-]{36}$/.test(x.id) || vistas.has(x.id) || !(x.width >= 900) || DE_EPOCA.test(String(x.title))) continue;
          vistas.add(x.id);
          // A miniatura do próprio acervo gasta a cota de buscas: só quando ainda não há nenhuma foto.
          const b = await baixar(x.url, sinal).catch(() => null) ?? (achadas.length ? null : await baixar(`${API}${x.id}/thumb/`, sinal).catch(() => null));
          guardar(b, 500, x.title, x.foreign_landing_url);
        }
      } catch (e) { if (parar.aborted) throw e; if (falta === 'nada') falta = 'rede'; }
      if (achadas.length || sinal.aborted) break;
    }
    if (achadas.length) feitas[`o:${busca}`] = achadas;
    return achadas;
  }));
  gravar(arquivo, JSON.stringify(Object.fromEntries(Object.entries(feitas).slice(-300))));
  const fotos = porPedido.flat();
  return { fotos, ...(!fotos.length && { falta }) };
}
