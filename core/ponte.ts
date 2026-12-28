// Ponte do cofre: o programa recebe um código provisório, e a chave real só entra no pedido que sai daqui para o site dela.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, closeSync, constants, fstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { Agent, request, type RequestOptions } from 'node:https';
import { connect, type AddressInfo, type Socket } from 'node:net';
import { join } from 'node:path';
import type { Duplex } from 'node:stream';
import { createSecureContext, TLSSocket, type SecureContext } from 'node:tls';
import { promisify } from 'node:util';
import type { Aberto, Cofre } from './cofre.ts';

const rodar = promisify(execFile);
const OPENSSL = '/usr/bin/openssl';
const RAIZES = '/etc/ssl/cert.pem';
const MAX_PEDIDOS = 200;
const MAX_CORPO = 50 * 1024 * 1024;

/** Onde uma chave costuma ir. Em qualquer outro lugar o provisório segue como está. */
const CABECALHOS = new Set(['authorization', 'x-api-key', 'api-key', 'apikey', 'x-goog-api-key', 'x-auth-token', 'x-access-token', 'x-auth-key', 'private-token', 'xi-api-key', 'x-subscription-token', 'x-rapidapi-key', 'x-figma-token', 'x-shopify-access-token']);
/** Mudam o formato da resposta ou da conexão e fariam a chave voltar sem ser reconhecida. */
const TIRAR = new Set(['host', 'connection', 'keep-alive', 'proxy-connection', 'proxy-authorization', 'accept-encoding', 'range', 'if-range', 'te', 'trailer', 'expect', 'upgrade', 'transfer-encoding', 'x-forwarded-host', 'forwarded', 'x-http-method-override', 'x-original-url', 'x-rewrite-url']);
const TIRAR_DA_VOLTA = new Set(['connection', 'keep-alive', 'transfer-encoding', 'trailer', 'content-length', 'upgrade', 'proxy-authenticate', 'alt-svc']);

/** Faz os clientes do Node que criam o próprio Agent (SDKs) usarem a ponte. Um Node antigo deixa um sinal em vez de falhar sem explicação. */
const PRELOAD = `'use strict';
try {
  const [a, b] = process.versions.node.split('.').map(Number);
  if (!process.versions.bun && !(a > 24 || (a === 24 && b >= 5) || (a === 22 && b >= 21))) require('node:fs').writeFileSync(require('node:path').join(__dirname, 'node-antigo'), process.version);
  for (const m of [require('node:http'), require('node:https')]) {
    const Base = m.Agent;
    const Ponte = class Agent extends Base { constructor(o) { super(new.target === Ponte ? { proxyEnv: process.env, ...o } : o); } };
    m.Agent = Ponte;
  }
  require('node:module').syncBuiltinESMExports();
} catch {}
`;
/** O Python do sistema ignora SSL_CERT_FILE. */
const SITE_PYTHON = `import os, ssl
_antes = ssl.SSLContext.load_default_certs
def _carregar(self, *a, **k):
    _antes(self, *a, **k)
    f = os.environ.get('SSL_CERT_FILE')
    if f:
        self.load_verify_locations(f)
ssl.SSLContext.load_default_certs = _carregar
`;
const CONFIG_CA = `[req]
distinguished_name=dn
prompt=no
[dn]
CN=Jonathan (só neste app)
[v3]
basicConstraints=critical,CA:TRUE,pathlen:0
keyUsage=critical,keyCertSign,cRLSign
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid:always
`;
const extensoes = (host: string) => `[v3]
subjectAltName=DNS:${host}
extendedKeyUsage=serverAuth
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
subjectKeyIdentifier=hash
authorityKeyIdentifier=keyid,issuer
`;

/** Certificados que só os programas abertos pelo app aceitam. Nada é instalado no Mac. */
class Certificados {
  private base: string;
  private pasta = '';
  private folhas = new Map<string, Promise<SecureContext>>();
  private pronta: Promise<string> | undefined;
  constructor(base: string) { this.base = base; }
  /** Só no primeiro uso: um segundo app que vai fechar em seguida não pode apagar a pasta do primeiro. */
  private preparar() {
    mkdirSync(this.base, { recursive: true, mode: 0o700 });
    chmodSync(this.base, 0o700);
    // Sobras de uma execução que não fechou direito.
    for (const n of readdirSync(this.base)) if (n.startsWith('ca-')) rmSync(join(this.base, n), { recursive: true, force: true });
    this.pasta = mkdtempSync(join(this.base, 'ca-'));
  }
  private async chave(nome: string) {
    const arquivo = join(this.pasta, nome);
    await rodar(OPENSSL, ['ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', arquivo]);
    chmodSync(arquivo, 0o600);
    return arquivo;
  }
  ca(): Promise<string> {
    return this.pronta ??= (async () => {
      this.preparar();
      const [chave, config, saida] = [await this.chave('ca.key'), join(this.pasta, 'ca.cnf'), join(this.pasta, 'ca.pem')];
      writeFileSync(config, CONFIG_CA);
      await rodar(OPENSSL, ['req', '-x509', '-new', '-sha256', '-utf8', '-key', chave, '-config', config, '-extensions', 'v3', '-days', '30', '-out', saida]);
      return readFileSync(saida, 'utf8');
    })();
  }
  /** `host` já passou por conferirSite. */
  para(host: string): Promise<SecureContext> {
    let folha = this.folhas.get(host);
    if (!folha) {
      folha = (async () => {
        await this.ca();
        const base = randomBytes(8).toString('hex');
        const [chave, pedido, ext, saida] = [await this.chave(`${base}.key`), join(this.pasta, `${base}.csr`), join(this.pasta, `${base}.ext`), join(this.pasta, `${base}.pem`)];
        writeFileSync(ext, extensoes(host));
        await rodar(OPENSSL, ['req', '-new', '-sha256', '-key', chave, '-subj', '/CN=Jonathan', '-config', join(this.pasta, 'ca.cnf'), '-out', pedido]);
        await rodar(OPENSSL, ['x509', '-req', '-sha256', '-in', pedido, '-CA', join(this.pasta, 'ca.pem'), '-CAkey', join(this.pasta, 'ca.key'), '-set_serial', `0x${randomBytes(8).toString('hex')}`, '-days', '30', '-extfile', ext, '-extensions', 'v3', '-out', saida]);
        return createSecureContext({ key: readFileSync(chave), cert: readFileSync(saida) });
      })();
      folha.catch(() => this.folhas.delete(host));
      this.folhas.set(host, folha);
    }
    return folha;
  }
  fechar() { if (this.pasta) try { rmSync(this.pasta, { recursive: true, force: true }); } catch { /* o app apaga na próxima abertura */ } }
}

export interface Sessao {
  /** Escreve os certificados na pasta temporária do comando e devolve as variáveis dele. */
  instalar(temp: string): NodeJS.ProcessEnv;
  /** Só conexões deste grupo de processos são aceitas. */
  dono(grupo: number | undefined): void;
  /** O que explicar quando o comando falha. */
  dica(): string;
  fechar(): void;
}
export type AbrirSessao = (rede: boolean) => Promise<Sessao | undefined>;

interface Ativa {
  id: string; projeto: string; tarefa?: string; token: string; rede: boolean; grupo?: number; temp?: string;
  /** Código provisório → segredo. */
  provisorios: Map<string, { id: string; nome: string; sites: string[] }>;
  pedidos: number; recusas: Set<string>; canos: Set<Duplex>; fechada: boolean;
}

/** O sinal fica em uma pasta em que o próprio programa escreve: um link ou um cano ali não pode ser seguido nem travar o app. */
function nodeAntigo(temp: string): string | undefined {
  let fd: number | undefined;
  try {
    fd = openSync(join(temp, 'node-antigo'), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    if (!fstatSync(fd).isFile()) return undefined;
    const b = Buffer.alloc(32);
    return /^v\d{1,3}\.\d{1,3}\.\d{1,3}$/.exec(b.toString('latin1', 0, readSync(fd, b, 0, 32, 0)))?.[0];
  } catch { return undefined; } finally { if (fd !== undefined) closeSync(fd); }
}

/** Quem está do outro lado: o grupo do processo que abriu esta porta. */
async function grupoDaPorta(porta: number): Promise<number | undefined> {
  try {
    const { stdout } = await rodar('/usr/sbin/lsof', ['-nP', '-a', `-iTCP@127.0.0.1:${porta}`, '-sTCP:ESTABLISHED', '-Fpgn'], { timeout: 5_000 });
    let grupo: number | undefined;
    for (const l of stdout.split('\n')) {
      if (l[0] === 'g') grupo = Number(l.slice(1));
      else if (l[0] === 'n' && l.slice(1).startsWith(`127.0.0.1:${porta}->`)) return grupo;
    }
  } catch { /* sem resposta, sem acesso */ }
  return undefined;
}

export interface OpcoesPonte {
  /** Só para testes: para onde ligar no lugar do site. */
  destino?: (host: string) => RequestOptions;
  grupoDe?: (porta: number) => Promise<number | undefined>;
}

/** Troca o provisório pelo valor só quando ele é a credencial inteira. Devolve também o que pode voltar em um eco. */
export function trocar(cabecalho: string, valor: string, provisorio: string, real: string): { valor: string; montado: string } | null {
  if (valor === provisorio) return { valor: real, montado: real };
  if (cabecalho !== 'authorization') return null;
  const m = /^([A-Za-z][A-Za-z0-9-]{1,40}) +(\S+)$/.exec(valor);
  if (!m) return null;
  if (m[2] === provisorio) return { valor: `${m[1]} ${real}`, montado: real };
  if (m[1].toLowerCase() !== 'basic') return null;
  const par = Buffer.from(m[2], 'base64').toString('utf8');
  const i = par.indexOf(':');
  if (i < 0) return null;
  const [usuario, senha] = [par.slice(0, i), par.slice(i + 1)];
  if (senha !== provisorio && !(usuario === provisorio && senha === '')) return null;
  const montado = Buffer.from(senha === provisorio ? `${usuario}:${real}` : `${real}:`).toString('base64');
  return { valor: `${m[1]} ${montado}`, montado };
}

/** Troca trechos em um fluxo sem segurar mais do que o começo de um possível achado: respostas em tempo real não travam. */
export function trocador(padroes: string[], por: string) {
  const alvos = [...new Set(padroes)].filter((p) => p.length >= 6).map((p) => p.toLowerCase()).sort((a, b) => b.length - a.length);
  let resto = '';
  const passar = (texto: string, fim: boolean) => {
    let tudo = resto + texto;
    let baixo = tudo.toLowerCase();
    let saida = '';
    for (;;) {
      let onde = -1, qual = '';
      for (const a of alvos) { const i = baixo.indexOf(a); if (i >= 0 && (onde < 0 || i < onde)) { onde = i; qual = a; } }
      if (onde < 0) break;
      saida += tudo.slice(0, onde) + por;
      tudo = tudo.slice(onde + qual.length);
      baixo = baixo.slice(onde + qual.length);
    }
    let segura = 0;
    if (!fim) for (const a of alvos) for (let n = Math.min(a.length - 1, baixo.length); n > segura; n--) if (baixo.endsWith(a.slice(0, n))) { segura = n; break; }
    resto = segura ? tudo.slice(-segura) : '';
    return saida + (segura ? tudo.slice(0, -segura) : tudo);
  };
  // latin1 mantém cada byte no lugar, seja texto ou imagem.
  return { parte: (b: Buffer) => Buffer.from(passar(b.toString('latin1'), false), 'latin1'), fim: () => Buffer.from(passar('', true), 'latin1') };
}

export class Ponte {
  private cofre: Cofre;
  private opcoes: OpcoesPonte;
  private certificados: Certificados;
  private sessoes = new Map<string, Ativa>();
  private porta: Promise<number> | undefined;
  private entrada: Server;
  private interno: Server;
  /** De qual sessão e site é cada túnel aberto. */
  private tuneis = new WeakMap<object, { sessao: Ativa; host: string }>();
  private saida = new Agent({ keepAlive: false, proxyEnv: {} } as object);

  /** `pasta` precisa ficar fora do que os comandos isolados leem. */
  constructor(cofre: Cofre, pasta: string, opcoes: OpcoesPonte = {}) {
    this.cofre = cofre;
    this.opcoes = opcoes;
    this.certificados = new Certificados(pasta);
    const texto = (r: ServerResponse, codigo: number, t: string) => { r.writeHead(codigo, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' }).end(`Cofre do Jonathan: ${t}\n`); };
    this.entrada = createServer((_p, r) => texto(r, 405, 'esta biblioteca não usa CONNECT para HTTPS e não funciona com o cofre. Use fetch ou outro cliente.'));
    this.entrada.on('connect', (p, cano, cabeca) => { void this.conectar(p, cano, cabeca).catch(() => cano.destroy()); });
    this.entrada.on('clientError', (_e, cano) => cano.destroy());
    this.interno = createServer({ maxHeaderSize: 32 * 1024, requestTimeout: 10 * 60_000 }, (p, r) => {
      this.atender(p, r).catch(() => { if (r.headersSent) r.destroy(); else texto(r, 502, 'o pedido não pôde ser entregue.'); });
    });
    this.interno.on('upgrade', (_p, cano) => cano.end('HTTP/1.1 501 Not Implemented\r\nconnection: close\r\n\r\n'));
    this.interno.on('connect', (_p, cano) => cano.destroy());
    this.interno.on('clientError', (_e, cano) => cano.destroy());
  }

  private ligar(): Promise<number> {
    return this.porta ??= new Promise((resolver, rejeitar) => {
      this.entrada.once('error', rejeitar).listen(0, '127.0.0.1', () => resolver((this.entrada.address() as AddressInfo).port));
      this.entrada.unref();
    });
  }

  /** Uma sessão por comando. Sem nada no cofre para o projeto, não há sessão e nada muda. */
  async abrir(projeto: string, rede: boolean, tarefa?: string): Promise<Sessao | undefined> {
    const segredos = this.cofre.doProjeto(projeto);
    if (!segredos.length) return undefined;
    const [porta, ca] = await Promise.all([this.ligar(), this.certificados.ca()]);
    const s: Ativa = {
      id: randomBytes(6).toString('hex'), token: randomBytes(24).toString('hex'), projeto, rede, ...(tarefa && { tarefa }), pedidos: 0, recusas: new Set(), canos: new Set(), fechada: false,
      provisorios: new Map(segredos.map(({ id, nome, sites }) => [`cofre_${randomBytes(20).toString('hex')}`, { id, nome, sites }])),
    };
    this.sessoes.set(s.id, s);
    return {
      dono: (grupo) => { s.grupo = grupo; },
      instalar: (temp) => {
        s.temp = temp;
        const em = (nome: string, conteudo: string) => { const c = join(temp, nome); writeFileSync(c, conteudo, { flag: 'wx' }); return c; };
        const so = em('cofre-ca.pem', ca);
        const todas = em('cofre-raizes.pem', `${readFileSync(RAIZES, 'utf8')}\n${ca}`);
        const pre = em('cofre.cjs', PRELOAD);
        em('sitecustomize.py', SITE_PYTHON);
        const proxy = `http://${s.id}:${s.token}@127.0.0.1:${porta}`;
        const livres = 'localhost,127.0.0.1,::1,[::1]';
        return {
          ...Object.fromEntries([...s.provisorios].map(([codigo, x]) => [x.nome, codigo])),
          HTTPS_PROXY: proxy, https_proxy: proxy, NO_PROXY: livres, no_proxy: livres, NODE_USE_ENV_PROXY: '1',
          NODE_EXTRA_CA_CERTS: so, SSL_CERT_FILE: todas, REQUESTS_CA_BUNDLE: todas, CURL_CA_BUNDLE: todas, GIT_SSL_CAINFO: todas,
          NODE_OPTIONS: `--require=${pre}`, PYTHONPATH: temp,
          // Sem isto o git tentaria guardar o código da sessão nas Chaves.
          GIT_HTTP_PROXY_AUTHMETHOD: 'basic', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'credential.helper', GIT_CONFIG_VALUE_0: '', GIT_TERMINAL_PROMPT: '0',
        };
      },
      dica: () => {
        const linhas = [...s.recusas];
        const antigo = s.temp && nodeAntigo(s.temp);
        if (antigo) linhas.push(`Este projeto rodou no Node ${antigo}, que não alcança o cofre. É preciso o Node 24.5 ou mais novo (ou 22.21). Não é defeito do código.`);
        return linhas.length ? `[cofre] ${linhas.join('\n[cofre] ')}` : '';
      },
      fechar: () => { s.fechada = true; this.sessoes.delete(s.id); for (const c of s.canos) c.destroy(); },
    };
  }

  private async conectar(p: IncomingMessage, cano: Duplex, cabeca: Buffer) {
    cano.on('error', () => cano.destroy());
    const recusar = (linha: string, extra = '') => { cano.end(`HTTP/1.1 ${linha}\r\n${extra}content-length: 0\r\nconnection: close\r\n\r\n`); };
    const [id, token] = Buffer.from(/^Basic (\S+)$/i.exec(p.headers['proxy-authorization'] ?? '')?.[1] ?? '', 'base64').toString().split(':');
    const s = this.sessoes.get(id ?? '');
    if (!s || !token || token !== s.token) return recusar('407 Proxy Authentication Required', 'proxy-authenticate: Basic realm="cofre"\r\n');
    const [, host = '', porta = ''] = /^([a-z0-9.-]+|\[[0-9a-f:]+\]):(\d{1,5})$/i.exec(p.url ?? '') ?? [];
    const alvo = host.toLowerCase().replace(/\.$/, '');
    // O token aparece no ambiente do processo, que outro programa isolado consegue ler: o que vale é quem abriu a conexão.
    const grupo = await (this.opcoes.grupoDe ?? grupoDaPorta)((cano as Socket).remotePort ?? 0);
    if (s.fechada || s.grupo === undefined || grupo !== s.grupo) return recusar('403 Forbidden');
    s.canos.add(cano);
    cano.on('close', () => s.canos.delete(cano));

    if (porta === '443' && [...s.provisorios.values()].some((x) => x.sites.includes(alvo))) {
      const secureContext = await this.certificados.para(alvo);
      if (s.fechada || cano.destroyed) return cano.destroy();
      cano.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (cabeca.length) cano.unshift(cabeca);
      const tls = new TLSSocket(cano as Socket, { isServer: true, secureContext, ALPNProtocols: ['http/1.1'] });
      tls.on('error', (e: Error) => { if (/certificate|unknown ca/i.test(e.message)) s.recusas.add(`Um programa não aceitou o certificado do cofre para ${alvo}. Isso acontece com programas em Go e alguns em Rust, que não funcionam com ele.`); cano.destroy(); });
      this.tuneis.set(tls, { sessao: s, host: alvo });
      this.interno.emit('connection', tls);
      return;
    }
    if (!s.rede) {
      s.recusas.add(`O programa tentou acessar ${alvo.slice(0, 100)}, que não está liberado. Este teste só alcança os sites das chaves guardadas no cofre.`);
      return recusar('403 Forbidden');
    }
    // Este comando já tem internet: a ponte só repassa, sem ver o conteúdo.
    const fora = connect(Number(porta), alvo.replace(/^\[|\]$/g, ''));
    fora.on('error', () => cano.destroy());
    cano.on('close', () => fora.destroy());
    fora.on('close', () => cano.destroy());
    fora.once('connect', () => { cano.write('HTTP/1.1 200 Connection Established\r\n\r\n'); if (cabeca.length) fora.write(cabeca); fora.pipe(cano); cano.pipe(fora); });
  }

  private async atender(p: IncomingMessage, r: ServerResponse) {
    const tunel = this.tuneis.get(p.socket);
    if (!tunel) return void p.socket.destroy();
    const { sessao: s, host } = tunel;
    const recusar = (codigo: number, motivo: string) => {
      s.recusas.add(`${host}: ${motivo}`);
      p.resume();
      r.writeHead(codigo, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' }).end(`Cofre do Jonathan: ${motivo}\n`);
    };
    const caminho = p.url ?? '';
    if (s.fechada) return void p.socket.destroy();
    if (!/^\/(?![/\\])[\x21-\x7e]*$/.test(caminho) && caminho !== '/') return recusar(400, 'endereço inválido.');
    if (![host, `${host}:443`].includes((p.headers.host ?? '').toLowerCase())) return recusar(400, 'o pedido indica outro site.');
    if (++s.pedidos > MAX_PEDIDOS) return recusar(429, `passou de ${MAX_PEDIDOS} pedidos em um só teste.`);

    // Cabeçalho repetido seria ambíguo: o Node junta alguns e descarta outros.
    const vistos = new Set<string>();
    for (let i = 0; i < p.rawHeaders.length; i += 2) {
      const nome = p.rawHeaders[i].toLowerCase();
      if (vistos.has(nome) && (CABECALHOS.has(nome) || nome === 'host')) return recusar(400, 'cabeçalho de autenticação repetido.');
      vistos.add(nome);
    }
    const donos = [...s.provisorios].filter(([, x]) => x.sites.includes(host));
    const cabecalhos: Record<string, string | string[]> = {};
    const usados = new Map<string, Aberto>();
    const ecos: string[] = [];
    for (const [nome, bruto] of Object.entries(p.headers)) {
      if (bruto === undefined || TIRAR.has(nome)) continue;
      cabecalhos[nome] = bruto;
      if (typeof bruto !== 'string') continue;
      for (const [codigo, { id }] of donos) {
        if (!bruto.includes(codigo) && !(nome === 'authorization' && /^basic /i.test(bruto))) continue;
        const aberto = await this.cofre.abrir(id, s.projeto);
        if (!aberto || !aberto.sites.includes(host)) return recusar(403, 'esta chave foi mudada, apagada ou o cofre está trancado.');
        if (!CABECALHOS.has(nome) && nome !== aberto.cabecalho) continue;
        const t = trocar(nome, bruto, codigo, aberto.valor);
        if (!t) continue;
        cabecalhos[nome] = t.valor;
        usados.set(codigo, aberto);
        ecos.push(aberto.valor, t.montado, encodeURIComponent(aberto.valor), Buffer.from(aberto.valor).toString('base64').replace(/=+$/, ''));
        break;
      }
      // Credencial que não veio do cofre levaria dados do projeto para a conta de outra pessoa.
      if ((CABECALHOS.has(nome) || nome === 'cookie') && cabecalhos[nome] === bruto) return recusar(403, 'a credencial deste pedido não é a do cofre. Use a variável de ambiente, sozinha, no cabeçalho de autenticação.');
    }
    if (!usados.size) return recusar(403, 'o pedido não usou nenhuma chave do cofre no cabeçalho de autenticação.');
    if (s.fechada) return void p.socket.destroy();
    const tamanho = Number(p.headers['content-length'] ?? 0);
    if (tamanho > MAX_CORPO) return recusar(413, 'o envio é grande demais para um teste.');

    const anotar = (ok: boolean) => { for (const a of usados.values()) this.cofre.anotar({ em: new Date().toISOString(), id: a.id, nome: a.nome, projeto: s.projeto, ...(s.tarefa && { tarefa: s.tarefa }), destino: `${p.method} ${host}`, ok }); };
    const [codigo] = usados.keys();
    await new Promise<void>((resolver) => {
      const fora = request({
        agent: this.saida, timeout: 5 * 60_000, ...this.opcoes.destino?.(host),
        ...(this.opcoes.destino ? {} : { host, port: 443 }), servername: host, method: p.method, path: caminho,
        headers: { ...cabecalhos, host, 'accept-encoding': 'identity', connection: 'close' },
      }, (v) => {
        const status = v.statusCode ?? 502;
        anotar(status < 400);
        const formato = v.headers['content-encoding'];
        // Comprimida ou em pedaços, uma chave devolvida pelo site passaria sem ser vista.
        if ((formato && formato !== 'identity') || status === 206 || status < 200) { v.destroy(); recusar(502, 'o site respondeu em um formato que o cofre não consegue conferir.'); return resolver(); }
        const limpa = (t: string) => { const x = trocador(ecos, codigo!); return Buffer.concat([x.parte(Buffer.from(t, 'latin1')), x.fim()]).toString('latin1'); };
        const volta: Record<string, string | string[]> = {};
        for (const [nome, b] of Object.entries(v.headers)) if (b !== undefined && !TIRAR_DA_VOLTA.has(nome)) volta[nome] = Array.isArray(b) ? b.map(limpa) : limpa(b);
        r.writeHead(status, volta);
        r.flushHeaders();
        const x = trocador(ecos, codigo!);
        v.on('data', (b: Buffer) => { const parte = x.parte(b); if (parte.length && !r.write(parte)) { v.pause(); r.once('drain', () => v.resume()); } });
        v.on('end', () => { r.end(x.fim()); resolver(); });
        v.on('error', () => { r.destroy(); resolver(); });
      });
      fora.on('timeout', () => fora.destroy());
      fora.on('error', () => { if (!r.headersSent) recusar(502, 'não consegui falar com o site.'); else r.destroy(); resolver(); });
      r.on('close', () => { fora.destroy(); resolver(); });
      let enviados = 0;
      p.on('data', (b: Buffer) => { enviados += b.length; if (enviados > MAX_CORPO) { fora.destroy(); p.destroy(); } });
      p.pipe(fora);
    });
  }

  fechar() {
    for (const s of this.sessoes.values()) { s.fechada = true; for (const c of s.canos) c.destroy(); }
    this.sessoes.clear();
    this.entrada.close();
    this.interno.close();
    this.certificados.fechar();
  }
}
