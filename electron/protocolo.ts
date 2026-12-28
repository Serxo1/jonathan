import { app, protocol, webContents, type Session, type WebContents, type WebFrameMain } from 'electron';
import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import type { Artefato } from '../core/tipos.ts';

export type Achar = (projeto: string, id: string) => { caminho: string; tipo: Artefato['tipo'] } | null;

const PROJETO = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ID = /^[a-z0-9][a-z0-9-]{0,60}$/;

// `sandbox` sem allow-same-origin dá à página uma origem opaca: ela não alcança o app, nem cookies, nem armazenamento.
const CSP_PAGINA = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; connect-src 'none'; "
  + "frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; webrtc 'block'; sandbox allow-scripts";
const CSP_IMAGEM = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox";

/** Precisa ser chamado antes de o app ficar pronto. */
export function registrarEsquema() {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'artefato', privileges: { standard: true, secure: true } },
    { scheme: 'prancheta', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  ]);
}

const nada = (status = 404) => new Response(null, { status, headers: { 'X-Content-Type-Options': 'nosniff' } });

/** Não segue link nem lê o que não for arquivo comum de tamanho razoável. */
function lerArquivo(caminho: string): Buffer<ArrayBuffer> | null {
  let fd: number | undefined;
  try {
    fd = openSync(caminho, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const i = fstatSync(fd);
    return i.isFile() && i.size <= 8 * 1024 * 1024 ? readFileSync(fd) as Buffer<ArrayBuffer> : null;
  } catch { return null; } finally { if (fd !== undefined) closeSync(fd); }
}

function responder(pedido: Request, achar: Achar): Response {
  if (pedido.method !== 'GET') return nada(405);
  try {
    const url = new URL(pedido.url);
    // O `.p` é o sufixo que verArtefatoUrl põe quando o id do projeto é só de números (senão a URL o leria como IP).
    const projeto = url.hostname.replace(/\.p$/, '');
    const id = url.pathname.slice(1);
    if (url.search || url.port || url.username || url.password || !PROJETO.test(projeto) || !ID.test(id)) return nada();
    const achado = achar(projeto, id);
    if (!achado || (achado.tipo !== 'pagina' && achado.tipo !== 'imagem')) return nada();
    const corpo = lerArquivo(achado.caminho);
    if (!corpo) return nada();
    const pagina = achado.tipo === 'pagina';
    const mime = pagina ? 'text/html; charset=utf-8' : achado.caminho.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
    return new Response(corpo, {
      headers: {
        'Content-Type': mime,
        'Content-Security-Policy': pagina ? CSP_PAGINA : CSP_IMAGEM,
        'X-Content-Type-Options': 'nosniff',
        'X-DNS-Prefetch-Control': 'off',
        'Referrer-Policy': 'no-referrer',
        'Cache-Control': 'no-store',
      },
    });
  } catch { return nada(); }
}

const deArtefato = (f: WebFrameMain | null | undefined): boolean => !!f && (/^(artefato|prancheta):/.test(f.url) || deArtefato(f.parent));

/**
 * O CSP não impede a página de navegar o próprio quadro para um site e levar dados na URL.
 * Quem está num artefato ou na prancheta não navega para lugar nenhum; o app continua trocando o `src` do iframe.
 */
function cercar(wc: WebContents) {
  wc.on('will-frame-navigate', (e) => {
    if (deArtefato(e.initiator) || deArtefato(e.frame?.parent)) e.preventDefault();
  });
  // O CSP não alcança o WebRTC: sem UDP fora de proxy, ele não manda pacotes para fora.
  wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
}

/**
 * A sessão passada é a da janela do app, que não precisa de rede: um proxy que não existe corta o que o CSP
 * não alcança numa página de artefato (WebRTC por TCP). Só no modo de desenvolvimento o localhost fica de fora, por causa do Vite.
 */
export function servirArtefatos(session: Session, achar: Achar) {
  void session.setProxy({ proxyRules: 'http://127.0.0.1:9', proxyBypassRules: process.env.ELECTRON_RENDERER_URL ? '' : '<-loopback>' });
  session.protocol.handle('artefato', (pedido) => responder(pedido, achar));
  const vigiar = (wc: WebContents) => { if (wc.session === session) cercar(wc); };
  webContents.getAllWebContents().forEach(vigiar);
  app.on('web-contents-created', (_e, wc) => vigiar(wc));
}
