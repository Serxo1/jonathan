// A prancheta: o editor de design (OpenPencil) em uma página própria, sem internet e sem alcance ao app.
// O desenho das IAs é código JavaScript; ele só roda nesta página, nunca na janela do app nem no processo principal.
import { app, BrowserWindow, session, type Session } from 'electron';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { soDados } from '../core/camadas.ts';
import { tipoDaFoto } from '../core/imagens.ts';
import type { Medida, Medidor } from '../core/prancheta.ts';

const PASTA = join(import.meta.dirname, '../prancheta');
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
// unsafe-eval: é assim que o desenho em JSX vira camadas. Por isso nada aqui sai para a rede.
const CSP = "default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; "
  + "connect-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; webrtc 'block'";

/** Fotos dos desenhos, com o nome igual ao resumo do conteúdo: quem não tem o desenho não adivinha o endereço. */
export const pastaDasFotos = () => join(app.getPath('userData'), 'desenhos', 'imagens');

export function servirPrancheta(ses: Session) {
  ses.protocol.handle('prancheta', (pedido) => {
    const url = new URL(pedido.url);
    const foto = /^\/imagens\/([0-9a-f]{40})$/.exec(url.pathname)?.[1];
    if (foto && url.hostname === 'app' && pedido.method === 'GET') {
      try { const b = readFileSync(join(pastaDasFotos(), foto)); return new Response(new Uint8Array(b), { headers: { 'Content-Type': tipoDaFoto(b), 'X-Content-Type-Options': 'nosniff' } }); } catch { return new Response(null, { status: 404 }); }
    }
    const caminho = normalize(join(PASTA, decodeURIComponent(url.pathname)));
    if (pedido.method !== 'GET' || url.hostname !== 'app' || !caminho.startsWith(PASTA + sep)) return new Response(null, { status: 404 });
    try {
      return new Response(new Uint8Array(readFileSync(caminho)), { headers: { 'Content-Type': MIME[extname(caminho)] ?? 'application/octet-stream', 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'X-DNS-Prefetch-Control': 'off', 'Referrer-Policy': 'no-referrer' } });
    } catch { return new Response(null, { status: 404 }); }
  });
}

const PRAZO = 45_000;
const OCIOSA = 45_000;

const textos = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 40).map((x) => x.slice(0, 400)) : []);
const textoDe = (v: unknown, max: number): string => { if (typeof v !== 'string' || !v || v.length > max) throw new Error('A prancheta devolveu um desenho inválido.'); return v; };
/** A página roda código de IA: o que ela devolve é conferido antes de virar arquivo ou pedido. */
const png = (v: unknown) => { const f = textoDe(v, 24_000_000); if (!/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(f)) throw new Error('A foto do desenho saiu inválida.'); return f; };
const camadas = (v: unknown) => { const j = textoDe(v, 600_000); if (!soDados(j)) throw new Error('A prancheta devolveu um desenho inválido.'); return j; };
const conferida = (m: any): Medida => ({ jsx: camadas(m?.jsx), largura: Number(m.largura) || 0, altura: Number(m.altura) || 0, avisos: textos(m.avisos), erros: textos(m.erros), foto: png(m.foto) });

/** Janela que ninguém vê, para medir, conferir e fotografar o que os agentes desenham. Um pedido por vez, cada um em uma página recém-carregada. */
class Oculta implements Medidor {
  #janela: Promise<BrowserWindow> | null = null;
  #fila: Promise<unknown> = Promise.resolve();
  #ocio: NodeJS.Timeout | undefined;

  async #abrir(): Promise<BrowserWindow> {
    const ses = session.fromPartition(`prancheta-${randomUUID()}`, { cache: false });
    await ses.setProxy({ proxyRules: 'http://127.0.0.1:9', proxyBypassRules: '<-loopback>' });
    servirPrancheta(ses);
    ses.webRequest.onBeforeRequest((d, r) => r({ cancel: !/^(prancheta:\/\/app\/|data:|blob:)/.test(d.url) }));
    ses.setPermissionRequestHandler((_w, _p, r) => r(false));
    ses.setPermissionCheckHandler(() => false);
    ses.on('will-download', (e) => e.preventDefault());
    const w = new BrowserWindow({ show: false, width: 1000, height: 700, skipTaskbar: true, focusable: false, webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, backgroundThrottling: false, disableDialogs: true, spellcheck: false } });
    w.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-frame-navigate', (e) => e.preventDefault());
    return this.#carregar(w);
  }
  /** O desenho de uma IA poderia deixar armadilhas na página para o próximo, talvez de outro projeto: ela nunca é reaproveitada. */
  async #carregar(w: BrowserWindow): Promise<BrowserWindow> {
    let relogio: NodeJS.Timeout | undefined;
    const abrir = async () => {
      await w.webContents.session.clearStorageData();
      await w.loadURL('prancheta://app/index.html');
      for (;;) {
        const estado = await w.webContents.executeJavaScript('window.estadoDaPrancheta?.() ?? "abrindo"');
        if (estado === 'pronto') return w;
        if (estado === 'falhou') throw new Error('A prancheta não abriu neste computador.');
        await new Promise((r) => setTimeout(r, 60));
      }
    };
    try {
      return await Promise.race([abrir(), new Promise<never>((_, nao) => { relogio = setTimeout(() => nao(new Error('A prancheta demorou demais para abrir.')), PRAZO); })]);
    } catch (e) { if (!w.isDestroyed()) w.destroy(); throw e; } finally { clearTimeout(relogio); }
  }
  #guardar(j: Promise<BrowserWindow>): Promise<BrowserWindow> {
    this.#janela = j;
    j.catch(() => { if (this.#janela === j) this.#janela = null; }); // a próxima tenta abrir de novo
    return j;
  }
  async #fechar() {
    const j = this.#janela;
    this.#janela = null;
    try { (await j)?.destroy(); } catch { /* nem chegou a abrir */ }
  }
  #pedir<T>(acao: keyof Medidor, args: unknown[], conferir: (v: any) => T): Promise<T> {
    const vez = this.#fila.then(async () => {
      clearTimeout(this.#ocio);
      let relogio: NodeJS.Timeout | undefined;
      let largar = () => {};
      try {
        const w = await (this.#janela ?? this.#guardar(this.#abrir()));
        // O erro volta como dado: o de dentro da página chegaria aqui sem a mensagem.
        const pedido = w.webContents.executeJavaScript(`window.prancheta[${JSON.stringify(acao)}](...${JSON.stringify(args)}).then((valor) => ({ valor }), (e) => ({ erro: String(e?.message ?? e) }))`) as Promise<{ valor?: unknown; erro?: unknown }>;
        const r = await Promise.race([pedido, new Promise<never>((_, nao) => {
          relogio = setTimeout(() => nao(new Error('O desenho demorou demais para ser montado.')), PRAZO);
          const fechou = () => nao(new Error('A prancheta foi fechada.')), caiu = () => nao(new Error('O desenho derrubou a prancheta. Simplifique-o.'));
          w.once('closed', fechou);
          w.webContents.once('render-process-gone', caiu);
          largar = () => { if (!w.isDestroyed()) { w.off('closed', fechou); w.webContents.off('render-process-gone', caiu); } };
        })]).catch(async (e) => { await this.#fechar(); throw e; }); // presa em um laço: a próxima começa limpa
        void this.#guardar(this.#carregar(w));
        if (r.erro !== undefined) throw new Error(String(r.erro).slice(0, 2_000));
        return conferir(r.valor);
      } finally {
        clearTimeout(relogio);
        largar();
        this.#ocio = setTimeout(() => void this.#fechar(), OCIOSA);
      }
    });
    this.#fila = vez.catch(() => {});
    return vez;
  }
  importar(codigo: string, tela: 'Computador' | 'Celular', largura: number, altura: number, fotos: Record<string, string>) { return this.#pedir('importar', [codigo, tela, largura, altura, fotos], conferida); }
  medir(jsx: string, largura: number, altura: number) { return this.#pedir('medir', [jsx, largura, altura], conferida); }
  pedaco(jsx: string, caminho: number[]) { return this.#pedir('pedaco', [jsx, caminho], (p) => ({ jsx: camadas(p?.jsx), nome: String(p.nome ?? '').slice(0, 500), foto: png(p.foto) })); }
  trocarPedaco(jsx: string, caminho: number[], nome: string, novo: string) { return this.#pedir('trocarPedaco', [jsx, caminho, nome, novo], conferida); }
  html(jsx: string) { return this.#pedir('html', [jsx], (h) => textoDe(h, 24_000_000)); }
  fechar() { clearTimeout(this.#ocio); void this.#fechar(); }
}
export const medidor = new Oculta();
app.on('will-quit', () => medidor.fechar());
