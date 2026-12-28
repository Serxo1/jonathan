// CI local: sugere comandos a partir do projeto e roda, isolados por sandbox-exec, os que a pessoa autorizou.
import type { AbrirSessao } from './ponte.ts';
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join, resolve, sep } from 'node:path';
import { parse } from 'yaml';
import { caminhosDeBusca } from './processo.ts';
import type { ResultadoVerificacao, Verificacao } from './tipos.ts';

const SANDBOX = '/usr/bin/sandbox-exec';
const MAX_SUGESTOES = 10;
const MAX_SAIDA = 16 * 1024;

// ---------- sugestões ----------

/** Só arquivos comuns e pequenos: o repositório não é confiável e um link poderia apontar para fora. */
function ler(caminho: string): string | null {
  try {
    const info = lstatSync(caminho);
    return info.isFile() && info.size <= 512 * 1024 ? readFileSync(caminho, 'utf8') : null;
  } catch { return null; }
}

const PERIGOSO = /deploy|publish|push|release|secrets|\$\{\{|\$\{?GITHUB_|\bsudo\b|[\x00-\x1f\x7f]/i;
const INSTALACAO = /^(npm (ci|install|i)|pnpm (install|i)|yarn( install)?|bun install|(python3? -m )?pip3? install|poetry install|uv sync|cargo fetch|go mod download)(\s|$)/;

/** `npm test` e `npm run test` são o mesmo comando. */
const chave = (comando: string) => comando.replace(/\s+/g, ' ').replace(/^(npm|pnpm|yarn|bun) run /, '$1 ').trim();

/**
 * `semPessoa`: ninguém vai ler a lista antes de ela rodar. O que instala com internet passa a vir só dos comandos
 * escritos aqui, sem executar scripts dos pacotes nem do projeto, que rodam depois, já sem internet.
 */
export function sugerirVerificacoes(projeto: string, semPessoa = false): Verificacao[] {
  const achadas = new Map<string, Verificacao>();
  const sugerir = (comando: string, preparo = false, nome = comando, rede = preparo) => {
    if (comando.length > 300 || achadas.has(chave(comando))) return;
    const id = `v-${createHash('sha1').update(comando).digest('hex').slice(0, 10)}`;
    achadas.set(chave(comando), { id, nome: nome.slice(0, 80), comando, rede, preparo, limiteMin: preparo ? 15 : 10 });
  };
  const arquivo = (nome: string) => ler(join(projeto, nome));
  const existe = (nome: string) => existsSync(join(projeto, nome));

  deNode(arquivo, existe, sugerir, semPessoa);
  dePython(arquivo, existe, sugerir, semPessoa);
  const cargo = arquivo('Cargo.toml');
  if (cargo !== null) {
    if (/^\[(workspace\.)?(dev-|build-)?dependencies(\]\s*\n\s*[\w"-]|\.)/m.test(cargo)) sugerir('cargo fetch', true);
    sugerir('cargo test');
  }
  const go = arquivo('go.mod');
  if (go !== null) {
    if (/^require\b/m.test(go)) sugerir('go mod download', true);
    sugerir('go vet ./...');
    sugerir('go test ./...');
  }
  const make = arquivo('Makefile');
  if (make !== null) {
    for (const alvo of ['lint', 'check', 'test', 'build']) {
      const receita = new RegExp(`^${alvo}[ \\t]*:(?!=).*((\\n\\t.*)*)`, 'm').exec(make);
      if (receita && !PERIGOSO.test(receita[1].replace(/[\n\t\r]/g, ' '))) sugerir(`make ${alvo}`);
    }
  }
  deWorkflows(projeto, semPessoa || [...achadas.values()].some((v) => v.preparo), sugerir);
  return [...achadas.values()].sort((a, b) => Number(b.preparo) - Number(a.preparo)).slice(0, MAX_SUGESTOES);
}

type Ler = (nome: string) => string | null;
type Existe = (nome: string) => boolean;
type Sugerir = (comando: string, preparo?: boolean, nome?: string, rede?: boolean) => void;

function deNode(ler: Ler, existe: Existe, sugerir: Sugerir, semPessoa: boolean) {
  let pacote: any;
  try { pacote = JSON.parse(ler('package.json') ?? ''); } catch { return; }
  if (!pacote || typeof pacote !== 'object') return;
  const gerente = existe('pnpm-lock.yaml') ? 'pnpm' : existe('yarn.lock') ? 'yarn' : existe('bun.lock') || existe('bun.lockb') ? 'bun' : 'npm';
  const temDependencias = ['dependencies', 'devDependencies'].some((c) => Object.keys(pacote[c] ?? {}).length > 0);
  if (temDependencias) {
    const berry = existe('.yarnrc.yml') || /^yarn@([2-9]|\d\d)/.test(String(pacote.packageManager ?? ''));
    if (semPessoa) {
      sugerir({
        npm: 'npm install --no-audit --no-fund --ignore-scripts', pnpm: 'pnpm install --no-frozen-lockfile --ignore-scripts --ignore-pnpmfile',
        yarn: berry ? 'yarn install --no-immutable --mode=skip-build' : 'yarn install --ignore-scripts', bun: 'bun install --ignore-scripts',
      }[gerente], true);
      // Alguns pacotes baixam arquivos aqui e vão falhar sem internet; se fizerem falta, o teste seguinte mostra.
      const refazer = { npm: 'npm rebuild', pnpm: 'pnpm rebuild', yarn: berry ? 'yarn rebuild' : 'npm rebuild', bun: '' }[gerente];
      if (refazer) sugerir(`${refazer} || true`, true, 'Preparar os pacotes sem internet', false);
    } else sugerir({
      // Sem travar versões: um agente edita o manifesto, mas não consegue atualizar o arquivo de versões sozinho.
      npm: 'npm install --no-audit --no-fund',
      pnpm: 'pnpm install --no-frozen-lockfile',
      yarn: berry ? 'yarn install --no-immutable' : 'yarn install',
      bun: 'bun install',
    }[gerente], true);
  }
  for (const nome of ['typecheck', 'type-check', 'check', 'lint', 'test', 'test:unit', 'build']) {
    const corpo = pacote.scripts?.[nome];
    if (typeof corpo !== 'string' || /no test specified|--watch/.test(corpo) || PERIGOSO.test(corpo.replace(/\n/g, ' '))) continue;
    sugerir(`${gerente} run ${nome}`);
  }
}

function dePython(ler: Ler, existe: Existe, sugerir: Sugerir, semPessoa: boolean) {
  const pyproject = ler('pyproject.toml');
  const requisitos = ler('requirements.txt');
  if (pyproject === null && requisitos === null) return;
  const texto = `${pyproject ?? ''}\n${requisitos ?? ''}\n${ler('requirements-dev.txt') ?? ''}`;
  let prefixo = '';
  if (existe('uv.lock')) { sugerir('uv sync --frozen', true); prefixo = 'uv run '; }
  else if (existe('poetry.lock')) { sugerir('poetry install', true); prefixo = 'poetry run '; }
  else {
    const alvos = [
      ...['requirements.txt', 'requirements-dev.txt'].filter((n) => /^\s*[A-Za-z0-9-]/m.test(ler(n) ?? '')).map((n) => `-r ${n}`),
    ];
    if (!alvos.length && /^dependencies\s*=\s*\[\s*["']/m.test(pyproject ?? '')) alvos.push('-e .');
    if (alvos.length) {
      sugerir(`python3 -m venv .venv && .venv/bin/pip install ${semPessoa ? '--only-binary=:all: ' : ''}${alvos.join(' ')}`, true, 'Instalar dependências do Python');
      prefixo = '.venv/bin/';
    }
  }
  if (/\bruff\b/.test(texto)) sugerir(`${prefixo}ruff check .`);
  if (/\bpytest\b/.test(texto) || existe('pytest.ini') || existe('tests')) {
    sugerir(prefixo === '.venv/bin/' || !prefixo ? `${prefixo || 'python3 -m '}pytest` : `${prefixo}pytest`);
  }
}

function deWorkflows(projeto: string, temPreparo: boolean, sugerir: Sugerir) {
  const pasta = join(projeto, '.github', 'workflows');
  let nomes: string[];
  try {
    // Um link no caminho levaria a leitura para fora do projeto.
    if (!realpathSync(pasta).startsWith(realpathSync(projeto) + sep)) return;
    nomes = readdirSync(pasta).filter((n) => /\.ya?ml$/i.test(n)).sort().slice(0, 30);
  } catch { return; }
  for (const nome of nomes) {
    let fluxo: any;
    try { fluxo = parse(ler(join(pasta, nome)) ?? ''); } catch { continue; }
    for (const trabalho of Object.values<any>(fluxo?.jobs ?? {})) {
      if (!Array.isArray(trabalho?.steps)) continue;
      const deslocado = trabalho.defaults?.run?.['working-directory'] || fluxo.defaults?.run?.['working-directory'];
      if (deslocado || /secrets\./.test(JSON.stringify([fluxo.env, trabalho.env]) ?? '')) continue;
      for (const passo of trabalho.steps) {
        if (typeof passo?.run !== 'string' || passo['working-directory']) continue;
        const comando = passo.run.trim();
        if (!comando || PERIGOSO.test(comando) || /secrets\.|\$\{\{/.test(JSON.stringify(passo))) continue;
        const instala = INSTALACAO.test(comando);
        if (instala && temPreparo) continue;
        sugerir(comando, instala);
      }
    }
  }
}

// ---------- validação ----------

export function validarVerificacoes(lista: unknown): Verificacao[] {
  if (!Array.isArray(lista)) throw new Error('As verificações precisam ser uma lista.');
  if (lista.length > 20) throw new Error('São no máximo 20 verificações.');
  const ids = new Set<string>();
  return lista.map((item: any, i) => {
    const erro = (campo: string) => new Error(`Verificação ${i + 1}: ${campo}.`);
    if (!item || typeof item !== 'object') throw erro('formato inválido');
    const { id, nome, comando, rede, preparo, limiteMin } = item;
    if (typeof id !== 'string' || !/^[\w.:-]{1,60}$/.test(id)) throw erro('identificador inválido');
    if (ids.has(id)) throw erro('identificador repetido');
    ids.add(id);
    if (typeof nome !== 'string' || !nome.trim() || nome.length > 80) throw erro('o nome precisa ter de 1 a 80 caracteres');
    if (typeof comando !== 'string' || !comando.trim() || comando.length > 1000 || comando.includes('\0')) throw erro('o comando precisa ter de 1 a 1000 caracteres');
    if (typeof rede !== 'boolean' || typeof preparo !== 'boolean') throw erro('"rede" e "preparo" precisam ser verdadeiro ou falso');
    if (!Number.isInteger(limiteMin) || limiteMin < 1 || limiteMin > 60) throw erro('o limite precisa ser um número inteiro de 1 a 60 minutos');
    return { id, nome: nome.trim(), comando: comando.trim(), rede, preparo, limiteMin };
  });
}

// ---------- isolamento ----------

/** Relativos à pasta pessoal; o conteúdo não pode ser lido. */
const SEGREDOS_NA_HOME = [
  '.ssh', '.aws', '.azure', '.gnupg', '.kube', '.docker', '.password-store', '.terraform.d', '.vercel', '.wrangler',
  '.claude', '.claude.json', '.gemini', '.codex', '.netrc', '.npmrc', '.yarnrc', '.yarnrc.yml', '.pypirc', '.git-credentials',
  '.zshrc', '.zshenv', '.zprofile', '.zsh_history', '.zsh_sessions', '.bashrc', '.bash_profile', '.bash_history', '.profile',
  '.config/gh', '.config/gcloud', '.config/git/credentials', '.config/op', '.config/stripe', '.config/configstore', '.config/.wrangler',
  '.cargo/credentials', '.cargo/credentials.toml', '.m2/settings.xml', '.gradle/gradle.properties',
  'Library/Keychains', 'Library/Cookies', 'Library/Safari', 'Library/Mail', 'Library/Messages', 'Library/Containers', 'Library/Group Containers',
  'Library/Preferences/com.vercel.cli', 'Library/Application Support/com.vercel.cli',
  ...['Google', 'Chromium', 'BraveSoftware', 'Microsoft Edge', 'Firefox', 'Arc', 'Vivaldi', 'com.operasoftware.Opera', 'Claude', '1Password', 'jonathan']
    .map((n) => `Library/Application Support/${n}`),
];

/** Onde gerenciadores de versão instalam programas, relativos à pasta pessoal. */
const FERRAMENTAS_NA_HOME = [
  '.nvm', '.volta', '.fnm', '.asdf', '.pyenv', '.rbenv', '.rustup', '.cargo/bin', '.bun/bin', '.deno/bin', '.local/bin', '.local/lib', '.local/share/mise', '.local/share/fnm',
  '.local/share/uv', '.local/share/pnpm', '.local/pipx', '.npm-global', 'Library/pnpm', 'Library/Python', 'go/bin', '.sdkman', '.goenv', '.corepack', '.cache/node/corepack',
];

/**
 * Cada projeto tem os próprios caches, na pasta do app. Os da pessoa guardam código que outros projetos
 * executam depois, sem isolamento: deixar gravar neles seria uma saída.
 */
const caches = (c: string): NodeJS.ProcessEnv => ({
  npm_config_cache: join(c, 'npm'), npm_config_store_dir: join(c, 'pnpm'), YARN_CACHE_FOLDER: join(c, 'yarn'), BUN_INSTALL_CACHE_DIR: join(c, 'bun'),
  CARGO_HOME: join(c, 'cargo'), GOMODCACHE: join(c, 'go-mod'), GOCACHE: join(c, 'go'), UV_CACHE_DIR: join(c, 'uv'), PIP_CACHE_DIR: join(c, 'pip'),
  POETRY_CACHE_DIR: join(c, 'poetry'), XDG_CACHE_HOME: join(c, 'xdg'),
});

/** Dentro do projeto: a saída das verificações volta para a IA, então o que um agente não lê elas também não leem. */
const SENHAS = '(\\.env(\\.[^/]*)?|\\.envrc|\\.dev\\.vars[^/]*|\\.netrc|\\.pypirc|\\.pgpass|credentials\\.json|service-?account[^/]*\\.json|[^/]*\\.tfvars|[^/]*\\.tfstate)';
const EXEMPLOS = '\\.(example|sample|template|dist)';

/** As mesmas que os agentes não podem alterar: mudá-las faria um programa rodar depois, fora do isolamento. */
const PROTEGIDOS = ['.jonathan', '.git', '.claude', '.agents', '.gemini', '.vscode', '.husky', '.mcp.json'];

/** O sandbox compara caminhos reais (/tmp e /var são links no macOS). */
function real(caminho: string): string {
  try { return realpathSync.native(caminho); } catch { return resolve(caminho); }
}

function aspas(texto: string): string {
  if (/[\x00-\x1f\x7f]/.test(texto)) throw new Error('Há caracteres de controle no caminho da pasta.');
  return `"${texto.replace(/[\\"]/g, '\\$&')}"`;
}

/** Ignora maiúsculas porque o disco do macOS também ignora: `.GIT` criaria a mesma pasta. */
const semCaixa = (nome: string) => nome.replace(/[a-z]/gi, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`).replace(/\./g, '\\.');
/** O mesmo para uma expressão pronta: troca só as letras que não fazem parte de um escape. */
const qualquerCaixa = (regex: string) => regex.replace(/\\.|[a-z]/gi, (c) => (c.length > 1 ? c : `[${c.toLowerCase()}${c.toUpperCase()}]`));
const literalRegex = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function perfilSandbox(pasta: string, rede: boolean, home: string, temp: string, cache = join(temp, 'cache'), soProjeto = rede): string {
  const [p, h, t, k] = [pasta, home, temp, cache].map(real);
  const sub = (c: string) => `(subpath ${aspas(c)})`;
  const soquetes = [sub(p), sub(t)];
  // Quem tem internet, ou usa o cofre, pode mandar embora o que lê: da pasta pessoal, só vê o projeto, o próprio cache e as ferramentas.
  const soFerramentas = soProjeto ? [`(deny file-read-data ${sub(h)} (subpath "/Volumes"))`, `(allow file-read-data ${FERRAMENTAS_NA_HOME.map((c) => sub(join(h, c))).join(' ')})`] : [];
  return [
    '(version 1)',
    '(allow default)',

    // Saídas do isolamento: abrir apps, controlar outros, agendar serviços, chaveiro e área de transferência.
    '(deny lsopen)',
    '(deny appleevent-send)',
    '(deny job-creation)',
    '(deny mach-lookup (global-name "com.apple.SecurityServer") (global-name "com.apple.securityd.xpc") (global-name "com.apple.pasteboard.1"))',
    '(deny signal)',
    '(allow signal (target same-sandbox))',

    ...(rede
      // Com internet, os soquetes locais continuam fechados: o do Docker e o do ssh-agent dão acesso total.
      ? ['(deny network-outbound (remote unix-socket))', '(allow network-outbound (literal "/private/var/run/mDNSResponder"))']
      : ['(deny network*)', '(allow network-bind (local ip "localhost:*"))', '(allow network-inbound (local ip "localhost:*"))', '(allow network-outbound (remote ip "localhost:*"))',
        // Depuração de navegador e do Node, Docker e modelos locais: dão controle sobre outros programas.
        `(deny network-outbound ${[9222, 9229, 2375, 11434].map((n) => `(remote ip "localhost:${n}")`).join(' ')})`]),
    ...soquetes.flatMap((s) => [`(allow network-bind (local unix-socket ${s}))`, `(allow network-inbound (local unix-socket ${s}))`, `(allow network-outbound (remote unix-socket ${s}))`]),

    ...soFerramentas,
    '(deny file-read-data',
    ...SEGREDOS_NA_HOME.map((c) => `  ${sub(join(h, c))}`),
    '  (regex "/\\\\.[eE][nN][vV](\\\\.[^/]*)?$"))',
    // A pasta da tarefa pode morar dentro dos dados do app.
    `(allow file-read-data ${sub(p)} ${sub(t)} ${sub(k)})`,
    `(deny file-read-data (regex ${aspas(`/${qualquerCaixa(SENHAS)}$`)}))`,
    `(allow file-read-data (require-all ${sub(p)} (regex ${aspas(`${qualquerCaixa(EXEMPLOS)}$`)})))`,

    '(deny file-write*)',
    `(allow file-write* ${sub(p)} ${sub(t)} ${sub(k)}`,
    '  (literal "/dev/null") (literal "/dev/zero") (literal "/dev/dtracehelper") (literal "/dev/ptmx") (regex "^/dev/tty") (regex "^/dev/fd/"))',
    // Sem isto bastaria renomear o arquivo para poder ler.
    `(deny file-write* (require-all ${sub(p)} (regex ${aspas(`/${qualquerCaixa(SENHAS)}$`)})))`,
    `(allow file-write* (require-all ${sub(p)} (regex ${aspas(`${qualquerCaixa(EXEMPLOS)}$`)})))`,
    `(deny file-write* (regex ${aspas(`^${literalRegex(p)}/(${PROTEGIDOS.map(semCaixa).join('|')})(/|$)`)}))`,
  ].join('\n');
}

// ---------- execução ----------

/** Ambiente montado do zero: nada de tokens nem chaves herdados do app. */
function ambiente(home: string, temp: string, rede: boolean, cache: string): NodeJS.ProcessEnv {
  return {
    PATH: caminhosDeBusca().join(delimiter),
    HOME: home,
    LANG: process.env.LANG || 'pt_BR.UTF-8',
    CI: 'true',
    TMPDIR: temp,
    // O da pessoa costuma ter token e a leitura dele é negada.
    npm_config_userconfig: '/dev/null',
    npm_config_update_notifier: 'false',
    COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    ...caches(cache),
    ...(rede ? {} : { CARGO_NET_OFFLINE: 'true', GOFLAGS: '-buildvcs=false' }),
  };
}

// Sequências de terminal (cores, cursor, títulos) e demais caracteres de controle.
const ANSI = /\x1b(\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(\x07|\x1b\\)?|[@-_])|[\x00-\x08\x0b-\x1f\x7f]/g;
const limpar = (texto: string) => texto.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(ANSI, '');

/** Os últimos 16 KB, sem partir um caractere no meio. */
function cauda(texto: string): string {
  const bytes = Buffer.from(texto);
  if (bytes.length <= MAX_SAIDA) return texto;
  let inicio = bytes.length - MAX_SAIDA;
  while ((bytes[inicio] & 0xc0) === 0x80) inicio++;
  return bytes.subarray(inicio).toString();
}

const vivos = new Set<ChildProcess>();
function encerrar(filho: ChildProcess, sinal: NodeJS.Signals) {
  if (filho.pid === undefined) return;
  try { process.kill(-filho.pid, sinal); } catch { /* o grupo já terminou */ }
}

/** Para o app chamar ao fechar, junto de `encerrarTodos`. */
export function encerrarVerificacoes() {
  for (const filho of vivos) encerrar(filho, 'SIGKILL');
}

/** Sem sandbox ou numa pasta ampla demais, nada roda. Devolve os caminhos reais. */
function conferirPasta(pasta: string): { alvo: string; home: string } {
  if (process.platform !== 'darwin' || !existsSync(SANDBOX)) {
    throw new Error('Não encontrei o sandbox-exec do macOS. Sem isolamento, o comando não roda.');
  }
  const alvo = real(pasta);
  const home = real(homedir());
  if (!statSync(alvo, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`A pasta não existe: ${pasta}`);
  if (home === alvo || home.startsWith(alvo === sep ? sep : alvo + sep)) throw new Error('Nenhum comando roda na pasta pessoal inteira nem acima dela.');
  return { alvo, home };
}

/**
 * Como abrir um zsh isolado em `pasta`, com o ambiente limpo. Quem chama apaga `temp` quando o processo acabar.
 */
export function isolar(pasta: string, argumentos: string[], rede: boolean, pastaCache?: string, soProjeto = rede): { programa: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv; temp: string } {
  const { alvo, home } = conferirPasta(pasta);
  const temp = real(mkdtempSync(join(tmpdir(), 'orq-ver-')));
  try {
    const cache = pastaCache ?? join(temp, 'cache');
    mkdirSync(cache, { recursive: true });
    const perfil = perfilSandbox(alvo, rede, home, temp, cache, soProjeto);
    // -f: sem ele o zsh carregaria os arquivos de inicialização da pessoa, que costumam exportar tokens.
    return { programa: SANDBOX, args: ['-p', perfil, '/bin/zsh', '-f', ...argumentos], cwd: alvo, env: ambiente(home, temp, rede, real(cache)), temp };
  } catch (e) {
    rmSync(temp, { recursive: true, force: true });
    throw e;
  }
}

export async function rodarVerificacao(v: Verificacao, pasta: string, sinal: AbortSignal, aoSair?: (texto: string) => void, pastaCache?: string, abrirSessao?: AbrirSessao): Promise<ResultadoVerificacao> {
  conferirPasta(pasta);

  const inicio = Date.now();
  const resultado = (ok: boolean, codigo: number | null, saida: string, motivo?: ResultadoVerificacao['motivo']): ResultadoVerificacao =>
    ({ id: v.id, nome: v.nome, ok, codigo, duracaoMs: Date.now() - inicio, saida, ...(motivo && { motivo }) });
  if (sinal.aborted) return resultado(false, null, '', 'cancelado');

  // Instalar dependências roda código de terceiros: nunca com o cofre por perto.
  const sessao = v.preparo ? undefined : await abrirSessao?.(v.rede);
  let temp = '';
  try {
    const { programa, args, cwd, env, temp: t } = isolar(pasta, ['-c', v.comando], v.rede, pastaCache, v.rede || !!sessao);
    temp = t;
    if (sessao) Object.assign(env, sessao.instalar(temp));
    return await new Promise((resolver) => {
      const filho = spawn(programa, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      sessao?.dono(filho.pid);
      vivos.add(filho);
      let saida = '';
      let motivo: ResultadoVerificacao['motivo'];
      let forcar: NodeJS.Timeout | undefined;
      let folga: NodeJS.Timeout | undefined;

      const parar = (porque: 'tempo' | 'cancelado') => {
        motivo ??= porque;
        encerrar(filho, 'SIGTERM');
        forcar ??= setTimeout(() => encerrar(filho, 'SIGKILL'), 2_000);
      };
      const abortar = () => parar('cancelado');
      const total = setTimeout(() => parar('tempo'), v.limiteMin * 60_000);
      sinal.addEventListener('abort', abortar, { once: true });

      const receber = (parte: string) => {
        saida = (saida + parte).slice(-8 * MAX_SAIDA);
        try { aoSair?.(limpar(parte)); } catch { /* quem ouve não derruba a execução */ }
      };
      filho.stdout!.setEncoding('utf8').on('data', receber);
      filho.stderr!.setEncoding('utf8').on('data', receber);

      const terminar = (codigo: number | null, falha?: Error) => {
        vivos.delete(filho);
        for (const t of [total, forcar, folga]) clearTimeout(t);
        sinal.removeEventListener('abort', abortar);
        const dica = codigo === 0 ? '' : sessao?.dica();
        const texto = cauda(limpar([saida, falha?.message, dica].filter(Boolean).join('\n')));
        const porque = motivo ?? (falha ? 'falha' : undefined);
        resolver(resultado(codigo === 0 && !porque, codigo, texto, porque));
      };
      filho.on('error', (e) => terminar(null, e));
      filho.on('exit', () => {
        // Nada fica rodando depois do comando. Quem escapou do grupo não pode segurar a saída aberta.
        encerrar(filho, 'SIGKILL');
        folga = setTimeout(() => { filho.stdout!.destroy(); filho.stderr!.destroy(); }, 1_000);
      });
      filho.on('close', (codigo) => terminar(codigo));
    });
  } finally {
    sessao?.fechar();
    if (temp) try { rmSync(temp, { recursive: true, force: true }); } catch { /* o sistema limpa depois */ }
  }
}

export async function rodarVerificacoes(lista: Verificacao[], pasta: string, sinal: AbortSignal, aoSair?: (texto: string) => void, pastaCache?: string, abrirSessao?: AbrirSessao): Promise<ResultadoVerificacao[]> {
  const resultados: ResultadoVerificacao[] = [];
  for (const v of lista) {
    if (sinal.aborted) break;
    const r = await rodarVerificacao(v, pasta, sinal, aoSair, pastaCache, abrirSessao);
    resultados.push(r);
    if (v.preparo && !r.ok) break;
  }
  return resultados;
}
