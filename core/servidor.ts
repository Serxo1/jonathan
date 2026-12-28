// Sobe a cópia de trabalho de uma tarefa em localhost, para o navegador isolado testar.
import type { AbrirSessao } from './ponte.ts';
import { execFile, spawn } from 'node:child_process';
import { constants, existsSync, lstatSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { open, realpath, stat } from 'node:fs/promises';
import { createServer, get, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as criarSoquete, type AddressInfo } from 'node:net';
import { extname, join, relative, resolve, sep } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { stripVTControlCharacters } from 'node:util';
import { isolar } from './verificacoes.ts';

export type Servidor = { tipo: 'comando'; comando: string } | { tipo: 'estatico'; raiz: string };
export interface ServidorNoAr { url: string; saida(): string; parar(): Promise<void> }

const LSOF = '/usr/sbin/lsof';
const MAX_SAIDA = 16 * 1024;

// ---------- descoberta ----------

/** Só arquivos comuns e pequenos: o repositório não é confiável e um link poderia apontar para fora. */
function ler(caminho: string): string | null {
  try {
    const info = lstatSync(caminho);
    return info.isFile() && info.size <= 512 * 1024 ? readFileSync(caminho, 'utf8') : null;
  } catch { return null; }
}

function lerPacote(pasta: string): any {
  try { return JSON.parse(ler(join(pasta, 'package.json')) ?? '') ?? {}; } catch { return {}; }
}

/** Uma opção que a ferramenta entende; `ja` reconhece quando o comando já a traz. */
type Opcao = [ja: RegExp, texto: (porta: number) => string];
const opcao = (nomes: string, texto: (porta: number) => string): Opcao => [new RegExp(`(^|\\s)(${nomes})(=|\\s|\\d|$)`), texto];
const PORTA = opcao('--port|-p', (p) => `--port ${p}`);
const HOST = opcao('--host', () => '--host 127.0.0.1');

const FERRAMENTAS: [RegExp, Opcao[]][] = [
  [/(^|\s|\/)vite(?!\s+(build|optimize))(\s|$)|(^|\s|\/)remix\s+vite:dev\b/, [PORTA, HOST]],
  [/(^|\s|\/)(astro|nuxt|nuxi|vitepress)\s+(dev|preview)\b|(^|\s|\/)ng\s+serve\b|(^|\s|\/)(webpack\s+serve|webpack-dev-server|docusaurus\s+start)\b/, [PORTA, HOST]],
  [/(^|\s|\/)next\s+(dev|start)\b/, [PORTA, opcao('--hostname|-H', () => '--hostname 127.0.0.1')]],
  [/(^|\s|\/)expo\s+start\b/, [opcao('--web|-w', () => '--web'), PORTA, opcao('--host|--localhost|--lan|--tunnel', () => '--localhost')]],
  [/(^|\s|\/)(uvicorn|fastapi\s+(dev|run))\s|(^|\s|\/)flask\s(.*\s)?run\b/, [PORTA, HOST]],
  [/(^|\s|\/)streamlit\s+run\b/, [
    opcao('--server\\.port', (p) => `--server.port ${p}`), opcao('--server\\.address', () => '--server.address 127.0.0.1'),
    opcao('--server\\.headless', () => '--server.headless true'),
  ]],
  [/manage\.py\s+runserver\b/, [[/runserver(\s+-\S+)*\s+[\d[]/, (p) => `127.0.0.1:${p}`]]],
  [/(^|\s|\/)http-server\b/, [opcao('-p|--port', (p) => `-p ${p}`), opcao('-a', () => '-a 127.0.0.1')]],
];

/** Servidores que escolhem a porta por variável de ambiente ou que só a saída revela. */
const OUTROS_SERVIDORES = /(^|\s|\/)(react-scripts\s+start|remix\s+dev|remix-serve|nest\s+start|gatsby\s+(develop|serve)|vue-cli-service\s+serve|wrangler\s+(pages\s+)?dev|live-server|serve(\s|$)|parcel(?!\s+build)(\s|$)|hugo\s+server|eleventy\b.*--serve)/;

const servidorWeb = (corpo: string) => OUTROS_SERVIDORES.test(corpo) || FERRAMENTAS.some(([re]) => re.test(corpo));

/** `node server.js` pode ser um servidor ou uma ferramenta de linha de comando: só o código diz. */
function scriptDeServidor(pasta: string, corpo: string): boolean {
  const arquivo = /(?:^|&&)\s*(?:node|nodemon|tsx|ts-node|bun)(?:\s+(?:watch|run|--?[\w=:.-]+))*\s+([\w./-]+\.[cm]?[jt]sx?)\b/.exec(corpo)?.[1];
  if (!arquivo || arquivo.split('/').includes('..')) return false;
  return /createServer|\.listen\(|Bun\.serve|\bserve\(|from ['"](express|fastify|koa|hono|@nestjs\/core)['"]|require\(['"](express|fastify|koa)['"]\)/.test(ler(join(pasta, arquivo)) ?? '');
}

function deNode(pasta: string): string | null {
  const pacote = lerPacote(pasta);
  const scripts = pacote.scripts ?? {};
  const existe = (nome: string) => existsSync(join(pasta, nome));
  const gerente = existe('pnpm-lock.yaml') ? 'pnpm' : existe('yarn.lock') ? 'yarn' : existe('bun.lock') || existe('bun.lockb') ? 'bun' : 'npm';
  const expo = !!pacote.dependencies?.expo;
  // Sem react-native-web o Expo não tem versão que abra no navegador.
  if (expo && !pacote.dependencies['react-native-web']) return null;
  for (const nome of [...(expo ? ['web'] : []), 'dev', 'start', 'preview']) {
    const corpo = scripts[nome];
    if (typeof corpo === 'string' && (servidorWeb(corpo) || scriptDeServidor(pasta, corpo))) return `${gerente} run ${nome}`;
  }
  return null;
}

function dePython(pasta: string): string | null {
  const python = existsSync(join(pasta, '.venv/bin/python')) ? '.venv/bin/python' : 'python3';
  if (/django/i.test(ler(join(pasta, 'manage.py')) ?? '')) return `${python} manage.py runserver`;
  for (const modulo of ['streamlit_app', 'app', 'main', 'server', 'api']) {
    const texto = ler(join(pasta, `${modulo}.py`));
    if (texto === null) continue;
    if (/^(import|from) streamlit\b/m.test(texto)) return `${python} -m streamlit run ${modulo}.py`;
    const fastapi = /^(\w+)\s*=\s*FastAPI\(/m.exec(texto);
    if (fastapi) return `${python} -m uvicorn ${modulo}:${fastapi[1]}`;
    const flask = /^(\w+)\s*=\s*Flask\(/m.exec(texto);
    if (flask) return `${python} -m flask --app ${modulo}:${flask[1]} run`;
  }
  return null;
}

const dentro = (raiz: string, caminho: string) => caminho === raiz || caminho.startsWith(raiz + sep);

function paginaPronta(pasta: string): string | null {
  for (const nome of ['.', 'public', 'dist', 'build', 'out', 'docs']) {
    try {
      const raiz = realpathSync(join(pasta, nome));
      if (dentro(realpathSync(pasta), raiz) && lstatSync(join(raiz, 'index.html')).isFile()) return raiz;
    } catch { /* tenta a próxima */ }
  }
  return null;
}

/** Como servir o projeto. Null quando não há o que abrir no navegador (biblioteca, ferramenta de terminal). */
export function descobrirServidor(pasta: string): Servidor | null {
  const comando = deNode(pasta) ?? dePython(pasta);
  if (comando) return { tipo: 'comando', comando };
  const raiz = paginaPronta(pasta);
  return raiz ? { tipo: 'estatico', raiz } : null;
}

/** Acrescenta a porta e o endereço nas ferramentas conhecidas, mesmo por trás de um `npm run`. */
function completar(comando: string, pasta: string, porta: number): string {
  const script = /^(npm|pnpm|yarn|bun)(?: run)? ([\w:.-]+)( .*)?$/.exec(comando);
  const doPacote = script && lerPacote(pasta).scripts?.[script[2]];
  const corpo = typeof doPacote === 'string' ? `${doPacote}${script![3] ?? ''}` : comando;
  // Com vários comandos em paralelo ou em sequência solta, as opções iriam para o errado.
  if (/[|;\n]|(^|[^&>])&([^&]|$)/.test(corpo)) return comando;
  const ultimo = corpo.split('&&').at(-1)!;
  const opcoes = FERRAMENTAS.find(([re]) => re.test(ultimo))?.[1].filter(([ja]) => !ja.test(ultimo)) ?? [];
  if (!opcoes.length) return comando;
  // Só o npm precisa do `--`; os outros o repassariam ao script.
  const separador = typeof doPacote === 'string' && script![1] === 'npm' && !/ --( |$)/.test(comando) ? ['--'] : [];
  return [comando, ...separador, ...opcoes.map(([, texto]) => texto(porta))].join(' ');
}

// ---------- quem está ouvindo ----------

interface Ouvinte { grupo: number; endereco: string; porta: number; ipv6: boolean }

function ouvintes(): Promise<Ouvinte[]> {
  return new Promise((resolver, rejeitar) => {
    execFile(LSOF, ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpgtn'], { timeout: 10_000, maxBuffer: 4 * 1024 * 1024 }, (erro, texto) => {
      // O lsof sai com 1 quando não acha nada.
      if (erro && erro.code !== 1) return rejeitar(new Error(`Não consegui conferir as portas com o lsof: ${erro.message}`));
      const achados: Ouvinte[] = [];
      let grupo = 0;
      let ipv6 = false;
      for (const linha of texto.split('\n')) {
        const valor = linha.slice(1);
        if (linha[0] === 'g') grupo = Number(valor);
        else if (linha[0] === 't') ipv6 = valor === 'IPv6';
        else if (linha[0] === 'n') {
          const corte = valor.lastIndexOf(':');
          achados.push({ grupo, ipv6, endereco: valor.slice(0, corte), porta: Number(valor.slice(corte + 1)) });
        }
      }
      resolver(achados);
    });
  });
}

/**
 * O endereço em que a porta leva a um processo nosso, ou null. Nunca testamos outro servidor da pessoa:
 * um endereço exato ganha do curinga, então um curinga nosso não vale se alguém de fora estiver na frente.
 */
function hostNosso(lista: Ouvinte[], grupo: number, porta: number): string | null {
  const daPorta = lista.filter((o) => o.porta === porta);
  for (const [host, ipv6] of [['127.0.0.1', false], ['[::1]', true]] as const) {
    const exato = (o: Ouvinte) => o.endereco === host;
    const curinga = (o: Ouvinte) => o.endereco === '*' && o.ipv6 === ipv6;
    const alheios = daPorta.filter((o) => o.grupo !== grupo);
    if (alheios.some(exato)) continue;
    const nossos = daPorta.filter((o) => o.grupo === grupo);
    if (nossos.some(exato) || (nossos.some(curinga) && !alheios.some(curinga))) return host;
  }
  return null;
}

// ---------- servidor de comando ----------

/** O cano fecha se o app morrer de qualquer jeito, e aí o grupo inteiro vai junto. */
const VIGIA = '{ /bin/cat <&3 >/dev/null 2>&1; kill -KILL 0 } &\nexec /bin/zsh -f -c "$1"';

const ativos = new Set<() => void>();

/** Para o app chamar ao fechar. */
export function encerrarServidores() {
  for (const matar of ativos) matar();
}

const portaLivre = () => new Promise<number>((resolver, rejeitar) => {
  const soquete = criarSoquete().on('error', rejeitar);
  soquete.listen(0, '127.0.0.1', () => {
    const { port } = soquete.address() as AddressInfo;
    soquete.close(() => resolver(port));
  });
});

const responde = (url: string, limiteMs: number, sinal: AbortSignal) => new Promise<boolean>((resolver) => {
  const pedido = get(url, { agent: false, signal: AbortSignal.any([sinal, AbortSignal.timeout(limiteMs)]) }, (r) => {
    r.destroy();
    resolver(true);
  });
  pedido.on('error', () => resolver(false));
});

const finais = (texto: string) => texto.trim().split('\n').slice(-20).join('\n') || '(sem saída)';

async function subirComando(pasta: string, comando: string, sinal: AbortSignal, limiteMs: number, pastaCache?: string, abrirSessao?: AbrirSessao): Promise<ServidorNoAr> {
  const porta = await portaLivre();
  if (sinal.aborted) throw new Error('Cancelado.');
  const completo = completar(comando, pasta, porta);
  const sessao = await abrirSessao?.(false);
  let isolado: ReturnType<typeof isolar>;
  try {
    if (sinal.aborted) throw new Error('Cancelado.');
    isolado = isolar(pasta, ['-c', VIGIA, 'jonathan', completo], false, pastaCache, !!sessao);
    if (sessao) Object.assign(isolado.env, sessao.instalar(isolado.temp));
  } catch (e) { sessao?.fechar(); throw e; }
  const { programa, args, cwd, env, temp } = isolado;
  const filho = spawn(programa, args, {
    cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
    env: {
      ...env, PORT: String(porta), HOST: '127.0.0.1', BROWSER: 'none', PYTHONUNBUFFERED: '1', FORCE_COLOR: '0',
      NEXT_TELEMETRY_DISABLED: '1', ASTRO_TELEMETRY_DISABLED: '1', NUXT_TELEMETRY_DISABLED: '1', EXPO_NO_TELEMETRY: '1', EXPO_OFFLINE: '1',
    },
  });

  sessao?.dono(filho.pid);

  let bruto = '';
  const receber = (parte: string) => { bruto = (bruto + parte).slice(-4 * MAX_SAIDA); };
  filho.stdout!.setEncoding('utf8').on('data', receber);
  filho.stderr!.setEncoding('utf8').on('data', receber);
  const saida = () => [stripVTControlCharacters(bruto).replace(/\r\n?/g, '\n').slice(-MAX_SAIDA), fim ? dica : sessao?.dica()].filter(Boolean).join('\n');

  const sinalizar = (s: NodeJS.Signals | 0) => {
    if (filho.pid === undefined) return false;
    try { process.kill(-filho.pid, s); return true; } catch { return false; }
  };
  const matar = () => { sinalizar('SIGKILL'); };
  let dica = '';
  let fim: { codigo: number | null; falha?: string } | undefined;
  const acabou = new Promise<void>((resolver) => {
    const terminar = (codigo: number | null, falha?: string) => {
      if (fim) return;
      fim = { codigo, falha };
      // Se o comando principal caiu, netos não ficam para trás.
      matar();
      ativos.delete(matar);
      sinal.removeEventListener('abort', parar);
      // Quem escapou do grupo não pode segurar a saída aberta.
      setTimeout(() => { for (const cano of filho.stdio) cano?.destroy(); }, 500).unref();
      dica = sessao?.dica() ?? '';
      sessao?.fechar();
      try { rmSync(temp, { recursive: true, force: true }); } catch { /* o sistema limpa depois */ }
      resolver();
    };
    filho.on('error', (e) => terminar(null, e.message));
    // Um instante para a saída chegar inteira antes da mensagem de erro.
    filho.on('exit', (codigo) => {
      matar();
      const prazo = setTimeout(() => terminar(codigo), 500);
      filho.on('close', () => { clearTimeout(prazo); terminar(codigo); });
    });
  });

  let parando: Promise<void> | undefined;
  function parar(): Promise<void> {
    return (parando ??= (async () => {
      sinalizar('SIGTERM');
      const forcar = setTimeout(matar, 2_000);
      await acabou;
      clearTimeout(forcar);
      for (let i = 0; i < 100 && sinalizar(0); i++) await esperar(20);
    })());
  }
  ativos.add(matar);
  sinal.addEventListener('abort', parar, { once: true });

  const inicio = Date.now();
  const falhar = async (mensagem: string): Promise<never> => {
    await parar();
    const falta = !existsSync(join(cwd, 'node_modules')) && existsSync(join(cwd, 'package.json')) ? '\nAs dependências não estão instaladas nesta pasta.' : '';
    throw new Error(`${mensagem}${falta}\nComando: ${completo}\nÚltimas linhas:\n${finais(saida())}`);
  };
  try {
    for (;;) {
      if (sinal.aborted) { await parar(); throw new Error('Cancelado.'); }
      if (fim) return await falhar(fim.falha ? `Não consegui abrir o servidor: ${fim.falha}.` : `O servidor terminou antes de responder (código ${fim.codigo ?? 'desconhecido'}).`);
      const resta = limiteMs - (Date.now() - inicio);
      if (resta <= 0) return await falhar(`O servidor não respondeu em ${Math.round(limiteMs / 1000)} s.`);

      const lista = await ouvintes();
      const anunciadas = [...saida().matchAll(/\bhttp:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):(\d{1,5})/gi)].map((m) => Number(m[1]));
      // Quem fixa a porta no código e não a anuncia: depois de um tempo, vale a única que o grupo abriu.
      const abertas = new Set(Date.now() - inicio > 3_000 ? lista.filter((o) => o.grupo === filho.pid).map((o) => o.porta) : []);
      for (const candidata of new Set([...anunciadas, porta, ...(abertas.size === 1 ? abertas : [])])) {
        const host = filho.pid === undefined ? null : hostNosso(lista, filho.pid, candidata);
        if (!host) continue;
        const url = `http://${host}:${candidata}/`;
        if (await responde(url, Math.max(1, Math.min(resta, 15_000)), sinal) && !sinal.aborted) return { url, saida, parar };
      }
      await esperar(200);
    }
  } catch (e) {
    await parar();
    throw e;
  }
}

// ---------- servidor de arquivos ----------

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8', '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf', '.wasm': 'application/wasm', '.pdf': 'application/pdf',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
};

/** Os mesmos nomes de `acharSegredos` (core/projeto.ts), que não os exporta. */
const SEGREDO = /^(id_(rsa|ed25519|ecdsa|dsa)|.+\.(pem|p12|pfx|key|keystore|jks|tfvars|tfstate|tfstate\.backup)|(client_)?secrets?\.(json|ya?ml|toml)|credentials(\.json)?|service-?account.*\.json)$/i;
/** Ponto na frente cobre .env, .git, .jonathan e os demais escondidos. */
const proibido = (partes: string[]) => partes.some((p) => p.startsWith('.') || SEGREDO.test(p));

/** Abre um arquivo da raiz; 'proibido' quando o caminho, ou o destino do link, não pode sair. */
async function abrir(raiz: string, partes: string[]) {
  let caminho: string;
  try {
    caminho = await realpath(join(raiz, ...partes));
    if ((await stat(caminho)).isDirectory()) caminho = await realpath(join(caminho, 'index.html'));
  } catch { return null; }
  if (!dentro(raiz, caminho) || proibido(relative(raiz, caminho).split(sep))) return 'proibido' as const;
  try {
    // O_NOFOLLOW: o arquivo pode virar um link entre a conferência e a leitura. O_NONBLOCK: um FIFO travaria.
    const arquivo = await open(caminho, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const info = await arquivo.stat();
    if (info.isFile()) return { arquivo, caminho, tamanho: info.size };
    await arquivo.close();
  } catch { /* não dá para ler */ }
  return null;
}

async function atender(raiz: string, porta: number, pedido: IncomingMessage, resposta: ServerResponse): Promise<number> {
  const recusar = (codigo: number, texto: string) => {
    resposta.writeHead(codigo, { 'Content-Type': 'text/plain; charset=utf-8' }).end(texto);
    return codigo;
  };
  // Outro nome no Host é uma página da internet tentando ler o projeto (DNS rebinding).
  if (![`127.0.0.1:${porta}`, `localhost:${porta}`].includes(pedido.headers.host ?? '')) return recusar(403, 'Host recusado.');
  if (pedido.method !== 'GET' && pedido.method !== 'HEAD') return recusar(405, 'Somente leitura.');
  const cru = (pedido.url ?? '/').split(/[?#]/)[0];
  let caminho: string;
  try { caminho = decodeURIComponent(cru); } catch { return recusar(400, 'Endereço inválido.'); }
  if (/[\0\\]/.test(caminho)) return recusar(400, 'Endereço inválido.');
  const partes = caminho.split('/').filter(Boolean);
  if (proibido(partes)) return recusar(404, 'Não encontrado.');

  let achado = await abrir(raiz, partes);
  const navegacao = pedido.headers['sec-fetch-mode'] === 'navigate' || /text\/html/.test(pedido.headers.accept ?? '');
  if (!achado && navegacao && !extname(partes.at(-1) ?? '')) achado = await abrir(raiz, []);
  if (!achado || achado === 'proibido') return recusar(404, 'Não encontrado.');

  // Sem a barra, os caminhos relativos de uma subpasta apontariam para o lugar errado.
  if (achado.caminho.endsWith(`${sep}index.html`) && partes.length && !caminho.endsWith('/') && partes.at(-1) !== 'index.html'
    && (await stat(join(raiz, ...partes)).catch(() => null))?.isDirectory()) {
    await achado.arquivo.close();
    resposta.writeHead(301, { Location: `/${partes.map(encodeURIComponent).join('/')}/` }).end();
    return 301;
  }
  resposta.writeHead(200, {
    'Content-Type': TIPOS[extname(achado.caminho).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': achado.tamanho, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  });
  if (pedido.method === 'HEAD') { await achado.arquivo.close(); resposta.end(); }
  else achado.arquivo.createReadStream().on('error', () => resposta.destroy()).pipe(resposta).on('close', () => achado.arquivo.close().catch(() => {}));
  return 200;
}

async function subirEstatico(pasta: string, sinal: AbortSignal): Promise<ServidorNoAr> {
  if (sinal.aborted) throw new Error('Cancelado.');
  const raiz = realpathSync(pasta);
  let porta = 0;
  let registro = '';
  const servidor = createServer((pedido, resposta) => {
    atender(raiz, porta, pedido, resposta)
      .then((codigo) => { if (codigo >= 400) registro = `${registro}${codigo} ${pedido.method} ${pedido.url}\n`.slice(-MAX_SAIDA); })
      .catch(() => resposta.destroy());
  });
  await new Promise<void>((resolver, rejeitar) => servidor.once('error', rejeitar).listen(0, '127.0.0.1', resolver));
  porta = (servidor.address() as AddressInfo).port;

  let parando: Promise<void> | undefined;
  const parar = () => (parando ??= new Promise<void>((resolver) => {
    ativos.delete(parar);
    sinal.removeEventListener('abort', parar);
    servidor.close(() => resolver());
    servidor.closeAllConnections();
  }));
  ativos.add(parar);
  sinal.addEventListener('abort', parar, { once: true });
  return { url: `http://127.0.0.1:${porta}/`, saida: () => registro, parar };
}

// ---------- entrada ----------

export async function subirServidor(pasta: string, comando: string, sinal: AbortSignal, opcoes: { pastaCache?: string; limiteMs?: number; abrirSessao?: AbrirSessao } = {}): Promise<ServidorNoAr> {
  if (!statSync(pasta, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`A pasta não existe: ${pasta}`);
  let escolhido = comando.trim();
  if (!escolhido) {
    const achado = descobrirServidor(resolve(pasta));
    if (!achado) throw new Error('Não descobri como abrir este projeto no navegador. Informe o comando que sobe o servidor.');
    if (achado.tipo === 'estatico') return subirEstatico(achado.raiz, sinal);
    escolhido = achado.comando;
  }
  if (escolhido.length > 1000 || escolhido.includes('\0')) throw new Error('O comando do servidor é inválido.');
  return subirComando(pasta, escolhido, sinal, opcoes.limiteMs ?? 60_000, opcoes.pastaCache, opcoes.abrirSessao);
}
