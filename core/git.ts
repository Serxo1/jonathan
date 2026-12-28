import { execFile } from 'node:child_process';
import {
  appendFileSync, closeSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync,
  readSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join, relative, resolve, sep } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { acharComando, caminhosDeBusca } from './processo.ts';
import { acharSegredos } from './projeto.ts';
import type { ArquivoAlterado, Diferenca, EstadoGit } from './tipos.ts';

const ID = /^[A-Z]-\d+$/;
const PREFIXO = 'jonathan/';
const LIMITE_DIFF = 200_000;
const CLONAVEIS = ['node_modules', '.venv', 'venv', 'vendor'];
const NUNCA_ADICIONAR = new Set(['node_modules', '.venv', 'venv', '__pycache__']);
const TRAVAS_DE_VERSAO = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|uv\.lock|poetry\.lock|Cargo\.lock|go\.sum)$/;
const PARA_AGENTES = ['decisoes', 'arquitetura.md', 'projeto.md', 'skills', 'desenhos'];
/** Valem mais que a configuração do repositório, que não é confiável e pode mandar executar programas. */
const SEGURO = [
  'core.hooksPath=/dev/null', 'core.fsmonitor=false', 'core.quotePath=false', 'commit.gpgsign=false', 'log.showSignature=false',
  'rerere.enabled=false', 'protocol.ext.allow=never',
].flatMap((c) => ['-c', c]);
const LFS = new Set(['git-lfs clean -- %f', 'git-lfs smudge -- %f', 'git-lfs filter-process']);

const GITIGNORE = `# Dependências e arquivos gerados
node_modules/
.venv/
venv/
__pycache__/
dist/
build/
out/
target/
coverage/
.next/
*.log
.DS_Store

# Senhas e chaves
.env
.env.*
.envrc
.dev.vars*
!*.example
!*.sample
!*.template
.npmrc
.netrc
.pypirc
*.pem
*.key
*.p12
*.pfx
*.keystore
*.jks
*.tfstate*
*.tfvars
credentials.json
secrets.json
secrets.yaml
secrets.yml
service-account*.json
`;

interface Opcoes { entrada?: string; env?: NodeJS.ProcessEnv; limiteMs?: number }
interface Saida { codigo: number; stdout: string; stderr: string }

function ambiente(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: caminhosDeBusca().join(delimiter), GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', SSH_ASKPASS_REQUIRE: 'never' };
  for (const nome of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_NAMESPACE']) delete env[nome];
  return { ...env, ...extra };
}

/** Endereços de remoto podem trazer senha embutida; ela não pode aparecer em mensagens. */
const semCredenciais = (texto: string) => texto.replace(/(\w+:\/\/)[^/@\s]+@/g, '$1');

function executar(comando: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, o: Opcoes = {}): Promise<Saida> {
  return new Promise((ok, falha) => {
    const filho = execFile(comando, args, { cwd, env, timeout: o.limiteMs ?? 120_000, maxBuffer: 64 * 1024 * 1024, killSignal: 'SIGKILL' }, (erro, stdout, stderr) => {
      if (!erro) ok({ codigo: 0, stdout, stderr });
      else if (typeof erro.code === 'number') ok({ codigo: erro.code, stdout, stderr });
      else falha(new Error(erro.killed ? `${basename(comando)} passou do tempo máximo.` : `Não consegui rodar ${basename(comando)}: ${semCredenciais(erro.message)}`));
    });
    filho.stdin?.on('error', () => { /* saiu sem ler; o código de saída explica */ });
    filho.stdin?.end(o.entrada ?? '');
  });
}

const tentarGit = (cwd: string, args: string[], o: Opcoes = {}) =>
  executar('git', [...SEGURO, ...args], cwd, ambiente({ LC_ALL: 'C', ...o.env }), o);

async function git(cwd: string, args: string[], o: Opcoes = {}): Promise<string> {
  const r = await tentarGit(cwd, args, o);
  if (r.codigo === 0) return r.stdout;
  const comando = args.find((a, i) => !a.startsWith('-') && args[i - 1] !== '-c');
  throw new Error(`O git falhou (${comando}): ${semCredenciais(r.stderr || r.stdout).trim().slice(-600)}`);
}

const nulos = (saida: string) => saida.split('\0').filter(Boolean);
const literais = (caminhos: string[]) => caminhos.map((c) => `:(literal)${c}\0`).join('');
const DE_ENTRADA = ['--pathspec-from-file=-', '--pathspec-file-nul'];
const doApp = (c: string) => c === '.jonathan' || c.startsWith('.jonathan/');
const existe = (caminho: string) => { try { return lstatSync(caminho); } catch { return null; } };

/** Caminho sem links simbólicos, mesmo quando o fim dele ainda não existe. */
function real(caminho: string): string {
  const absoluto = resolve(caminho);
  try { return realpathSync(absoluto); } catch {
    const pai = dirname(absoluto);
    return pai === absoluto ? absoluto : join(real(pai), basename(absoluto));
  }
}

function conferirId(...ids: string[]) {
  for (const id of ids) if (!ID.test(id)) throw new Error(`Identificador inválido: ${JSON.stringify(id)}`);
}

/** Recusa filtros e programas de junção definidos no próprio repositório: o git os executaria. */
async function conferirConfig(cwd: string, envio = false) {
  const partes = nulos((await tentarGit(cwd, ['config', '--list', '--show-scope', '--includes', '-z'])).stdout);
  for (let i = 0; i + 1 < partes.length; i += 2) {
    if (partes[i] !== 'local' && partes[i] !== 'worktree') continue;
    const quebra = partes[i + 1].indexOf('\n');
    const chave = partes[i + 1].slice(0, quebra < 0 ? undefined : quebra);
    const valor = quebra < 0 ? '' : partes[i + 1].slice(quebra + 1);
    const perigosa = (/^filter\..*\.(clean|smudge|process)$/i.test(chave) && valor !== '' && !LFS.has(valor))
      || /^(merge\..*\.driver$|hook\.)/i.test(chave)
      || (envio && /^(core\.(sshcommand|askpass|gitproxy)|credential\.(.*\.)?helper|remote\..*\.(receivepack|vcs))$/i.test(chave));
    if (perigosa) throw new Error(`A configuração deste repositório manda o git executar um programa (${chave}). Por segurança não vou continuar; remova essa linha de .git/config ou faça a operação você mesmo.`);
  }
}

/** Só usa a identidade neutra quando a pessoa não configurou nenhuma, e sem gravar nada. */
async function identidade(cwd: string): Promise<string[]> {
  const nome = (await tentarGit(cwd, ['config', 'user.name'])).stdout.trim();
  const email = (await tentarGit(cwd, ['config', 'user.email'])).stdout.trim();
  return [...(nome ? [] : ['-c', 'user.name=Jonathan']), ...(email ? [] : ['-c', 'user.email=jonathan@localhost'])];
}

const temRef = async (cwd: string, ref: string) => (await tentarGit(cwd, ['rev-parse', '-q', '--verify', ref])).codigo === 0;
const ramoAtual = async (cwd: string) => (await tentarGit(cwd, ['symbolic-ref', '-q', '--short', 'HEAD'])).stdout.trim() || undefined;
const contem = async (cwd: string, ancestral: string, de: string) => (await tentarGit(cwd, ['merge-base', '--is-ancestor', ancestral, de])).codigo === 0;
const emConflito = async (cwd: string) => nulos(await git(cwd, ['diff', '--name-only', '-z', '--diff-filter=U']));
const alteracoes = async (cwd: string) => (await git(cwd, ['status', '--porcelain', '-z', '--untracked-files=normal', '--', '.', ':(exclude).jonathan'])).length > 0;

/** Arquivos em que ainda há marcadores de conflito, já no índice ou só na pasta. */
async function comMarcadores(cwd: string): Promise<string[]> {
  const saidas = await Promise.all([['--cached'], []].map((x) => tentarGit(cwd, ['diff', ...x, '--check', '--no-ext-diff', '--no-textconv'])));
  return [...new Set(saidas.flatMap((s) => [...s.stdout.matchAll(/^(.+?):\d+: leftover conflict marker$/gm)].map((m) => m[1])))];
}

/** Põe no índice tudo o que pode ser salvo: nunca .jonathan, senhas ou dependências. */
async function indexar(pasta: string, env: NodeJS.ProcessEnv = {}) {
  const segredos = new Set(acharSegredos(pasta).map((c) => relative(pasta, c).normalize('NFC')));
  const proibido = (c: string) => doApp(c) || segredos.has(c.normalize('NFC'));
  const novos = nulos(await git(pasta, ['ls-files', '-z', '-o', '--exclude-standard'], { env }))
    // Termina em "/" quando é outro repositório dentro deste.
    .filter((c) => !c.endsWith('/') && !c.split('/').some((p) => NUNCA_ADICIONAR.has(p)));
  const mudados = nulos(await git(pasta, ['ls-files', '-z', '-m'], { env }));
  const adicionar = [...new Set([...novos, ...mudados])].filter((c) => !proibido(c));
  // Lista vazia com -A adicionaria tudo.
  if (adicionar.length) await git(pasta, ['add', '-A', '-f', ...DE_ENTRADA], { env, entrada: literais(adicionar) });

  // O agente pode ter preparado algo proibido por conta própria.
  if (!await temRef(pasta, 'HEAD')) return;
  const preparados = async (contra: string) => nulos(await git(pasta, ['diff', '--cached', '--name-only', '-z', '--no-renames', contra], { env }));
  let tirar = (await preparados('HEAD')).filter(proibido);
  if (tirar.length && await temRef(pasta, 'MERGE_HEAD')) {
    // O que veio igual do outro lado da junção não é nosso para desfazer.
    const diferentes = new Set(await preparados('MERGE_HEAD'));
    tirar = tirar.filter((c) => diferentes.has(c));
  }
  if (tirar.length) await git(pasta, ['reset', '-q', ...DE_ENTRADA, 'HEAD'], { env, entrada: literais(tirar) });
}

export class Git {
  #projeto: string;
  #worktrees: string;
  #fila: Promise<unknown> = Promise.resolve();

  constructor(projeto: string, pastaWorktrees: string) {
    this.#projeto = resolve(projeto);
    this.#worktrees = resolve(pastaWorktrees);
  }

  /** Uma operação de branch ou worktree por vez: o git não aguenta concorrência nelas. */
  #emFila<T>(fn: () => Promise<T>): Promise<T> {
    const vez = this.#fila.then(fn);
    this.#fila = vez.catch(() => {});
    return vez;
  }

  /** Falso também para subpasta de um repositório maior: a worktree traria o repositório todo. */
  async #ehRaiz(): Promise<boolean> {
    const r = await tentarGit(this.#projeto, ['rev-parse', '--show-toplevel']);
    return r.codigo === 0 && real(r.stdout.replace(/\n$/, '')) === real(this.#projeto);
  }

  async #conferirRepo() {
    if (!await this.#ehRaiz()) throw new Error('Esta pasta não é a raiz de um repositório Git.');
    await conferirConfig(this.#projeto);
  }

  async estado(): Promise<EstadoGit> {
    try {
      if (!await this.#ehRaiz()) return { usa: false, temCommits: false };
      const estado: EstadoGit = { usa: true, temCommits: await temRef(this.#projeto, 'HEAD') };
      const branch = await ramoAtual(this.#projeto);
      if (branch) estado.branch = branch;
      const url = (await tentarGit(this.#projeto, ['remote', 'get-url', 'origin'])).stdout.trim();
      const m = /^(?:(?:https?|ssh|git):\/\/(?:[^/@]*@)?(?:ssh\.)?github\.com(?::\d+)?\/|(?:[\w.-]+@)?github\.com:)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(url);
      if (m) estado.github = `${m[1]}/${m[2]}`;
      await conferirConfig(this.#projeto);
      estado.limpo = !await alteracoes(this.#projeto);
      return estado;
    } catch {
      // Sem "limpo": não deu para conferir.
      const usa = await this.#ehRaiz().catch(() => false);
      return { usa, temCommits: usa && await temRef(this.#projeto, 'HEAD').catch(() => false) };
    }
  }

  iniciar(): Promise<void> {
    return this.#emFila(async () => {
      const raiz = this.#projeto;
      if (existe(join(raiz, '.git')) || (await tentarGit(raiz, ['rev-parse', '--git-dir'])).codigo === 0)
        throw new Error('Já existe um repositório Git nesta pasta (ou acima dela).');
      // Antes de criar qualquer coisa: falha se não der para garantir que nenhuma senha entre.
      const segredos = acharSegredos(raiz).filter((c) => existe(c));
      const padrao = (await tentarGit(raiz, ['config', 'init.defaultBranch'])).stdout.trim();
      await git(raiz, ['init', '-q', ...(padrao ? [] : ['-b', 'main'])]);
      try {
        await conferirConfig(raiz);
        if (!existe(join(raiz, '.gitignore'))) writeFileSync(join(raiz, '.gitignore'), GITIGNORE, { flag: 'wx' });
        // Ignora só nesta máquina o que o .gitignore da pessoa não cobre, para não sujar o repositório.
        mkdirSync(join(raiz, '.git/info'), { recursive: true });
        const linhas = segredos.map((c) => `/${relative(raiz, c).replace(/[\\*?[\]]/g, '\\$&')}`);
        if (linhas.length) appendFileSync(join(raiz, '.git/info/exclude'), `\n${linhas.join('\n')}\n`);
        await indexar(raiz);
        await git(raiz, [...await identidade(raiz), 'commit', '-q', '--no-verify', '--allow-empty', '-m', 'Início do repositório']);
      } catch (erro) {
        rmSync(join(raiz, '.git'), { recursive: true, force: true }); // acabamos de criar
        throw erro;
      }
    });
  }

  async #arvores(): Promise<{ pasta: string; branch?: string }[]> {
    const lista: { pasta: string; branch?: string }[] = [];
    for (const campo of nulos(await git(this.#projeto, ['worktree', 'list', '--porcelain', '-z']))) {
      if (campo.startsWith('worktree ')) lista.push({ pasta: campo.slice(9) });
      else if (campo.startsWith('branch refs/heads/')) lista.at(-1)!.branch = campo.slice(18);
    }
    return lista;
  }

  #nossa(pasta: string): boolean {
    return real(pasta).startsWith(real(this.#worktrees) + sep);
  }

  /** Garante a worktree de uma branch nossa, criando a branch a partir de `origem` se preciso. */
  async #garantirArvore(nome: string, origem: string): Promise<{ branch: string; pasta: string }> {
    const branch = PREFIXO + nome;
    const pasta = join(this.#worktrees, nome);
    const atual = (await this.#arvores()).find((a) => a.branch === branch);
    if (atual) {
      if (real(atual.pasta) !== real(pasta)) throw new Error(`A branch ${branch} está aberta em outra pasta: ${atual.pasta}`);
      if (existsSync(pasta)) return { branch, pasta };
      await git(this.#projeto, ['worktree', 'remove', '--force', atual.pasta]); // a pasta sumiu; só o registro ficou
    }
    if (existe(pasta)?.isSymbolicLink() || (existe(pasta) && !existe(pasta)!.isDirectory())) throw new Error(`Já existe algo em ${pasta} que não é uma pasta.`);
    mkdirSync(this.#worktrees, { recursive: true });
    const criar = await temRef(this.#projeto, `refs/heads/${branch}`) ? [pasta, branch] : ['--no-track', '-b', branch, pasta, origem];
    await git(this.#projeto, ['worktree', 'add', '-q', ...criar], { limiteMs: 300_000 });
    return { branch, pasta };
  }

  /** Confere que a pasta é uma worktree nossa deste repositório antes de mexer nela. */
  async #conferirPasta(pasta: string) {
    const arvore = (await this.#arvores()).find((a) => real(a.pasta) === real(pasta));
    const comum = async (cwd: string) => real(resolve(cwd, (await git(cwd, ['rev-parse', '--git-common-dir'])).replace(/\n$/, '')));
    if (!arvore?.branch?.startsWith(PREFIXO) || !this.#nossa(pasta) || !existsSync(pasta) || await comum(pasta) !== await comum(this.#projeto))
      throw new Error(`${pasta} não é uma pasta de trabalho do Jonathan.`);
    await conferirConfig(pasta);
  }

  async #pastaDe(nome: string): Promise<string> {
    const pasta = join(this.#worktrees, nome);
    if (!existsSync(pasta)) throw new Error(`A pasta de trabalho ${nome} não existe. Prepare-a de novo.`);
    await this.#conferirPasta(pasta);
    return pasta;
  }

  prepararPlano(plano: string): Promise<{ base: string; branch: string; pasta: string }> {
    return this.#emFila(async () => {
      conferirId(plano);
      await this.#conferirRepo();
      // A base é guardada como ref simbólica e o ponto de partida como ref comum, sem mexer na configuração.
      const refBase = `refs/jonathan/base/${plano}`;
      let base = (await tentarGit(this.#projeto, ['symbolic-ref', '-q', refBase])).stdout.trim().replace('refs/heads/', '');
      if (!base || !await temRef(this.#projeto, `refs/heads/${PREFIXO}${plano}`)) {
        if (!await temRef(this.#projeto, 'HEAD')) throw new Error('O repositório ainda não tem nenhum commit. Faça o primeiro antes de começar um plano.');
        const atual = await ramoAtual(this.#projeto);
        if (!atual) throw new Error('O repositório não está em nenhuma branch (HEAD solto). Volte para uma branch antes de começar um plano.');
        if (await temRef(this.#projeto, `refs/heads/${PREFIXO}${plano}`)) throw new Error(`Já existe uma branch ${PREFIXO}${plano} que não foi criada por este app.`);
        base = atual;
        await git(this.#projeto, ['symbolic-ref', refBase, `refs/heads/${base}`]);
        await git(this.#projeto, ['update-ref', `refs/jonathan/inicio/${plano}`, 'HEAD']);
      }
      return { base, ...await this.#garantirArvore(plano, 'HEAD') };
    });
  }

  async prepararTarefa(plano: string, tarefa: string): Promise<{ branch: string; pasta: string }> {
    conferirId(plano, tarefa);
    const arvore = await this.#emFila(async () => {
      await this.#conferirRepo();
      if (!await temRef(this.#projeto, `refs/heads/${PREFIXO}${plano}`)) throw new Error(`O plano ${plano} não tem branch. Prepare o plano antes.`);
      return this.#garantirArvore(`${plano}-${tarefa}`, `refs/heads/${PREFIXO}${plano}`);
    });
    await this.#clonarDependencias(arvore.pasta);
    this.#copiarContexto(arvore.pasta);
    return arvore;
  }

  /** Deixa as decisões e o desenho à vista de quem só lê o conjunto do plano. */
  async prepararLeitura(plano: string): Promise<string> {
    conferirId(plano);
    const pasta = await this.#pastaDe(plano);
    this.#copiarContexto(pasta);
    return pasta;
  }

  /** Apaga o que uma verificação deixou para trás. O trabalho já está salvo; só arquivos de versões de dependências ficam. */
  async limparSobras(pasta: string): Promise<void> {
    await this.#conferirPasta(pasta);
    if (await temRef(pasta, 'MERGE_HEAD')) return;
    const fica = (c: string) => doApp(c) || TRAVAS_DE_VERSAO.test(c);
    const mudados = nulos(await git(pasta, ['ls-files', '-z', '-m'])).filter((c) => !fica(c));
    if (mudados.length) await git(pasta, ['checkout', '-q', ...DE_ENTRADA, 'HEAD'], { entrada: literais(mudados) });
    for (const c of nulos(await git(pasta, ['ls-files', '-z', '-o', '--exclude-standard'])).filter((c) => !fica(c))) {
      if (real(dirname(join(pasta, c))).startsWith(real(pasta))) rmSync(join(pasta, c), { recursive: true, force: true });
    }
  }

  /** Copia os arquivos de um commit para uma pasta comum, para comparar versões. */
  async extrair(commit: string, destino: string): Promise<void> {
    if (!/^[0-9a-f]{40,64}$/.test(commit)) throw new Error('Commit inválido.');
    await this.#conferirRepo();
    mkdirSync(destino, { recursive: true });
    const pacote = `${destino}.tar`;
    try {
      await git(this.#projeto, ['archive', '--format=tar', `--output=${pacote}`, commit]);
      const r = await executar('/usr/bin/tar', ['-xf', pacote, '-C', destino], destino, process.env);
      if (r.codigo !== 0) throw new Error(`Não consegui abrir a versão ${commit.slice(0, 8)}.`);
    } finally { rmSync(pacote, { force: true }); }
  }

  async commitDe(plano: string, tarefa: string): Promise<string> {
    conferirId(plano, tarefa);
    return (await git(this.#projeto, ['rev-parse', `refs/heads/${PREFIXO}${plano}-${tarefa}`])).trim();
  }

  /** O commit em que a pasta está. */
  async commitDaPasta(pasta: string): Promise<string> {
    await this.#conferirPasta(pasta);
    return (await git(pasta, ['rev-parse', 'HEAD'])).trim();
  }
  async commitDoPlano(plano: string): Promise<string> {
    conferirId(plano);
    return (await git(this.#projeto, ['rev-parse', `refs/heads/${PREFIXO}${plano}`])).trim();
  }
  /** Se `commit` já faz parte da história de `ponta`. Um commit que não existe mais conta como não. */
  async contem(ponta: string, commit: string): Promise<boolean> {
    if (![ponta, commit].every((c) => /^[0-9a-f]{40,64}$/.test(c))) return false;
    return (await tentarGit(this.#projeto, ['merge-base', '--is-ancestor', commit, ponta])).codigo === 0;
  }

  /** O que mudou de um commit para outro, em texto. */
  async entre(de: string, para: string): Promise<string> {
    if (![de, para].every((c) => /^[0-9a-f]{40,64}$/.test(c))) throw new Error('Commit inválido.');
    await this.#conferirRepo();
    return (await git(this.#projeto, ['diff', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames', de, para, '--'])).slice(0, LIMITE_DIFF);
  }

  /** O GitHub não roda os workflows de um envio cujo último commit traz esta marca. */
  async pularActions(plano: string): Promise<void> {
    conferirId(plano);
    const pasta = await this.#pastaDe(plano);
    await git(pasta, [...await identidade(pasta), 'commit', '-q', '--no-verify', '--allow-empty', '-m', `Verificado no computador de quem enviou\n\n[skip ci]`]);
  }

  /** Registra no commit enviado o resultado das verificações locais. */
  async publicarStatus(plano: string, ok: boolean, descricao: string): Promise<void> {
    conferirId(plano);
    const { github } = await this.estado();
    const gh = acharComando('gh');
    if (!github || !gh) return;
    const sha = (await git(this.#projeto, ['rev-parse', `refs/heads/${PREFIXO}${plano}`])).trim();
    const r = await executar(gh, ['api', '--method=POST', `repos/${github}/statuses/${sha}`, '-f', `state=${ok ? 'success' : 'failure'}`, '-f', 'context=jonathan/verificacoes', '-f', `description=${descricao.slice(0, 130)}`],
      this.#projeto, ambiente({ GH_PROMPT_DISABLED: '1' }), { limiteMs: 60_000 });
    if (r.codigo !== 0) throw new Error(`O PR foi aberto, mas não consegui registrar o resultado das verificações: ${semCredenciais(r.stderr).trim().slice(-300)}`);
  }

  async #clonarDependencias(pasta: string) {
    for (const nome of CLONAVEIS) {
      const de = join(this.#projeto, nome);
      const para = join(pasta, nome);
      if (!existe(de)?.isDirectory() || existe(para)) continue;
      const ignorada = async (cwd: string) => (await tentarGit(cwd, ['check-ignore', '-q', '--', `${nome}/`])).codigo === 0;
      if (!await ignorada(this.#projeto) || !await ignorada(pasta)) continue;
      // Clona para um nome provisório: uma cópia pela metade não pode parecer pronta na próxima tentativa.
      const parcial = mkdtempSync(join(this.#worktrees, '.clone-'));
      try {
        const copiar = async (modo: string) => (await executar('cp', [modo, de, join(parcial, nome)], pasta, process.env, { limiteMs: 300_000 })).codigo === 0;
        let ok = await copiar('-Rc');
        if (!ok) { rmSync(join(parcial, nome), { recursive: true, force: true }); ok = await copiar('-R'); }
        if (ok) await executar('mv', [join(parcial, nome), para], pasta, process.env);
      } catch { /* sem as dependências, o preparo ou o agente as instala */ } finally {
        rmSync(parcial, { recursive: true, force: true });
      }
    }
  }

  #copiarContexto(pasta: string) {
    const origem = join(this.#projeto, '.jonathan');
    if (!existe(origem)?.isDirectory()) return;
    const destino = join(pasta, '.jonathan');
    // Um link que veio no repositório levaria a gravação para fora da worktree.
    if (existe(destino) && !existe(destino)!.isDirectory()) rmSync(destino, { force: true });
    mkdirSync(destino, { recursive: true });
    for (const nome of PARA_AGENTES) {
      const de = join(origem, nome);
      if (!existe(de) || existe(de)!.isSymbolicLink()) continue;
      rmSync(join(destino, nome), { recursive: true, force: true });
      cpSync(de, join(destino, nome), { recursive: true, filter: (c) => !lstatSync(c).isSymbolicLink() });
    }
  }

  async salvar(pasta: string, mensagem: string): Promise<string | null> {
    await this.#conferirPasta(pasta);
    const juntando = await temRef(pasta, 'MERGE_HEAD');
    const recusar = (arquivos: string[]) => {
      if (arquivos.length) throw new Error(`Ainda há conflitos sem resolver em: ${arquivos.join(', ')}`);
    };
    if (juntando) {
      // Olha antes de preparar, para os arquivos continuarem marcados como em conflito.
      recusar((await emConflito(pasta)).filter((c) => {
        const caminho = join(pasta, c);
        return existe(caminho)?.isFile() && /^(<{7}|>{7})( |\r?$)/m.test(readFileSync(caminho, 'utf8'));
      }));
    }
    await indexar(pasta);
    if (juntando) recusar([...new Set([...await comMarcadores(pasta), ...await emConflito(pasta)])]);
    else if ((await tentarGit(pasta, ['diff', '--cached', '--quiet', '--no-ext-diff'])).codigo === 0) return null;
    await git(pasta, [...await identidade(pasta), 'commit', '-q', '--no-verify', '--allow-empty-message', '-m', mensagem]);
    return (await git(pasta, ['rev-parse', 'HEAD'])).trim();
  }

  async atualizar(plano: string, tarefa: string): Promise<{ conflitos: string[] }> {
    conferirId(plano, tarefa);
    const pasta = await this.#pastaDe(`${plano}-${tarefa}`);
    const doPlano = `refs/heads/${PREFIXO}${plano}`;
    const pendentes = async () => [...new Set([...await emConflito(pasta), ...await comMarcadores(pasta)])];
    if (await temRef(pasta, 'MERGE_HEAD')) return { conflitos: await pendentes() };
    // Trabalho solto (ex.: algo que a verificação alterou) impediria a junção.
    await this.salvar(pasta, `Trabalho em andamento de ${tarefa}`);
    if (await contem(pasta, doPlano, 'HEAD')) return { conflitos: [] };
    const r = await tentarGit(pasta, [...await identidade(pasta), 'merge', '--ff', '--no-edit', '--no-verify', '--no-verify-signatures', doPlano]);
    if (r.codigo === 0) return { conflitos: [] };
    const conflitos = await emConflito(pasta);
    if (conflitos.length) return { conflitos };
    await tentarGit(pasta, ['merge', '--abort']);
    throw new Error(`Não consegui trazer o plano ${plano} para a tarefa ${tarefa}: ${(r.stderr || r.stdout).trim().slice(-600)}`);
  }

  integrar(plano: string, tarefa: string): Promise<void> {
    return this.#emFila(async () => {
      conferirId(plano, tarefa);
      const doPlano = await this.#pastaDe(plano);
      const [destino, origem] = [`refs/heads/${PREFIXO}${plano}`, `refs/heads/${PREFIXO}${plano}-${tarefa}`];
      if (!await temRef(doPlano, origem)) throw new Error(`A tarefa ${tarefa} não tem branch.`);
      if (await ramoAtual(doPlano) !== PREFIXO + plano) throw new Error(`A pasta do plano ${plano} está em outra branch.`);
      if (await temRef(doPlano, 'MERGE_HEAD')) await git(doPlano, ['merge', '--abort']); // sobra de uma integração interrompida
      // Aqui não há trabalho de agente, só sobras de verificações (como o arquivo de versões), que travariam a junção.
      await git(doPlano, ['reset', '-q', '--hard', 'HEAD']);
      for (const c of nulos(await git(doPlano, ['ls-files', '-z', '-o', '--exclude-standard'])).filter((c) => TRAVAS_DE_VERSAO.test(c))) rmSync(join(doPlano, c), { force: true });
      if (!await contem(doPlano, destino, origem)) throw new Error(`A tarefa ${tarefa} está atrás do plano ${plano}. Atualize-a antes de integrar.`);
      const r = await tentarGit(doPlano, [...await identidade(doPlano), 'merge', '--no-ff', '--no-verify', '--no-verify-signatures', '-m', `Integra ${tarefa} em ${plano}`, origem]);
      if (r.codigo !== 0) {
        await tentarGit(doPlano, ['merge', '--abort']);
        throw new Error(`Não consegui integrar ${tarefa}: ${(r.stderr || r.stdout).trim().slice(-600)}`);
      }
    });
  }

  async diferenca(alvo: { plano: string; tarefa?: string }): Promise<Diferenca> {
    const { plano, tarefa } = alvo;
    conferirId(plano, ...(tarefa === undefined ? [] : [tarefa]));
    await this.#conferirRepo();
    const doPlano = `refs/heads/${PREFIXO}${plano}`;
    const temporaria = mkdtempSync(join(tmpdir(), 'jonathan-diff-'));
    try {
      let cwd = this.#projeto;
      let env: NodeJS.ProcessEnv = {};
      let lados: string[];
      if (tarefa === undefined) {
        const inicio = `refs/jonathan/inicio/${plano}`;
        lados = [(await git(cwd, ['merge-base', inicio, doPlano])).trim(), doPlano];
      } else {
        cwd = await this.#pastaDe(`${plano}-${tarefa}`);
        // No meio de uma junção, o que veio do plano não é obra da tarefa.
        const base = await temRef(cwd, 'MERGE_HEAD') ? 'MERGE_HEAD' : (await git(cwd, ['merge-base', doPlano, 'HEAD'])).trim();
        // Índice descartável: inclui arquivos novos sem tocar no índice do agente.
        const indice = resolve(cwd, (await git(cwd, ['rev-parse', '--git-path', 'index'])).replace(/\n$/, ''));
        const copia = join(temporaria, 'index');
        copyFileSync(indice, copia);
        // Data mais antiga obriga o git a reler o que mudou no mesmo instante do índice.
        const antes = new Date(statSync(indice).mtimeMs - 1000);
        utimesSync(copia, antes, antes);
        env = { GIT_INDEX_FILE: copia };
        await indexar(cwd, env);
        lados = ['--cached', base];
      }
      const diff = ['diff', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/'];
      const arquivos: ArquivoAlterado[] = nulos(await git(cwd, [...diff, '--numstat', '-z', ...lados, '--'], { env })).map((linha) => {
        const [mais, menos, ...caminho] = linha.split('\t');
        return { caminho: caminho.join('\t'), mais: Number(mais) || 0, menos: Number(menos) || 0 }; // binário vem como "-"
      });
      const saida = join(temporaria, 'diff');
      await git(cwd, [...diff, `--output=${saida}`, ...lados, '--'], { env });
      const cortado = statSync(saida).size > LIMITE_DIFF;
      const pedaco = Buffer.alloc(Math.min(statSync(saida).size, LIMITE_DIFF));
      const fd = openSync(saida, 'r');
      try { readSync(fd, pedaco, 0, pedaco.length, 0); } finally { closeSync(fd); }
      // O decodificador descarta um caractere partido ao meio pelo corte.
      return { arquivos, texto: new StringDecoder('utf8').write(pedaco), cortado };
    } finally {
      rmSync(temporaria, { recursive: true, force: true });
    }
  }

  juntar(plano: string, base: string): Promise<void> {
    return this.#emFila(async () => {
      conferirId(plano);
      await this.#conferirRepo();
      const raiz = this.#projeto;
      const origem = `refs/heads/${PREFIXO}${plano}`;
      if (!await temRef(raiz, origem)) throw new Error(`O plano ${plano} não tem branch.`);
      const atual = await ramoAtual(raiz);
      if (atual !== base) throw new Error(`Sua pasta está em ${atual ?? 'nenhuma branch'}, mas o plano volta para ${base}. Troque para ${base} e tente de novo.`);
      if (await temRef(raiz, 'MERGE_HEAD')) throw new Error('Há uma junção em andamento na sua pasta. Termine ou cancele antes de entregar o plano.');
      if (await alteracoes(raiz)) throw new Error('Sua pasta tem mudanças sem commit. Faça o commit (ou guarde com git stash) antes de entregar o plano.');
      // O git sobrescreve arquivos ignorados sem avisar.
      const novos = nulos(await git(raiz, ['diff', '--name-only', '-z', '--no-renames', '--diff-filter=A', `HEAD...${origem}`]));
      const ocupados = novos.filter((c) => existe(join(raiz, c)));
      if (ocupados.length) throw new Error(`O plano criaria arquivos que já existem na sua pasta e o git ignora: ${ocupados.join(', ')}. Mova-os antes de entregar.`);
      const r = await tentarGit(raiz, [...await identidade(raiz), 'merge', '--no-ff', '--no-verify', '--no-verify-signatures', '--no-autostash', '-m', `Entrega o plano ${plano}`, origem])
        .catch((e: Error) => ({ codigo: 1, stdout: '', stderr: e.message }));
      if (r.codigo === 0) return;
      const conflitos = await emConflito(raiz);
      if (await temRef(raiz, 'MERGE_HEAD')) await git(raiz, ['merge', '--abort']);
      throw new Error(conflitos.length
        ? `O plano conflita com o que mudou em ${base} (${conflitos.join(', ')}). Nada foi alterado na sua pasta; abra um PR ou junte ${PREFIXO}${plano} manualmente.`
        : `Não consegui juntar o plano; nada foi alterado na sua pasta. ${(r.stderr || r.stdout).trim().slice(-600)}`);
    });
  }

  async abrirPR(plano: string, base: string, titulo: string, corpo: string): Promise<string> {
    conferirId(plano);
    await this.#conferirRepo();
    await conferirConfig(this.#projeto, true);
    const branch = PREFIXO + plano;
    if (!await temRef(this.#projeto, `refs/heads/${branch}`)) throw new Error(`O plano ${plano} não tem branch.`);
    if ((await tentarGit(this.#projeto, ['check-ref-format', `refs/heads/${base}`])).codigo !== 0) throw new Error(`Nome de branch inválido: ${base}`);
    if ((await tentarGit(this.#projeto, ['remote', 'get-url', 'origin'])).codigo !== 0) throw new Error('O repositório não tem um remoto "origin" para onde enviar.');
    const gh = acharComando('gh');
    if (!gh) throw new Error('Não encontrei o GitHub CLI (gh). Instale-o e entre na sua conta com "gh auth login".');

    // Última barreira antes de publicar: salvar() não inclui senhas, mas um commit feito por fora poderia.
    const pasta = join(this.#worktrees, plano);
    if (existsSync(pasta)) {
      const mudados = new Set(nulos(await git(this.#projeto, ['diff', '--name-only', '-z', '--no-renames', '--diff-filter=AM', `refs/jonathan/inicio/${plano}`, `refs/heads/${branch}`])));
      const vazados = acharSegredos(pasta).map((c) => relative(pasta, c)).filter((c) => mudados.has(c));
      if (vazados.length) throw new Error(`Não vou enviar: o plano inclui arquivos que costumam guardar senhas (${vazados.join(', ')}).`);
    }

    await git(this.#projeto, ['push', '--no-verify', '--no-follow-tags', '--recurse-submodules=no', 'origin', `refs/heads/${branch}:refs/heads/${branch}`], { limiteMs: 300_000 });
    const { github } = await this.estado();
    const r = await executar(gh, ['pr', 'create', ...(github ? [`--repo=${github}`] : []), `--head=${branch}`, `--base=${base}`, `--title=${titulo}`, '--body-file=-'],
      this.#projeto, ambiente({ GH_PROMPT_DISABLED: '1' }), { entrada: corpo, limiteMs: 120_000 });
    // Se o PR já existia, o gh falha mas informa o endereço: o push acima já o atualizou.
    const saida = r.codigo === 0 ? r.stdout : /already exists/i.test(r.stderr) ? r.stderr : '';
    const url = saida.match(/https:\/\/[^\s"'<>]+\/pull\/\d+/g)?.at(-1);
    if (!url) throw new Error(`Enviei a branch ${branch}, mas o gh não abriu o PR: ${semCredenciais(r.stderr || r.stdout).trim().slice(-600)}`);
    return url;
  }

  descartar(plano: string, tarefa?: string): Promise<void> {
    return this.#emFila(async () => {
      conferirId(plano, ...(tarefa === undefined ? [] : [tarefa]));
      await this.#conferirRepo();
      const nome = tarefa === undefined ? `${plano}(-[A-Z]-\\d+)?` : `${plano}-${tarefa}`;
      const alvo = new RegExp(`^${PREFIXO}${nome}$`);
      const branches = (await git(this.#projeto, ['for-each-ref', '--format=%(refname:short)', `refs/heads/${PREFIXO}`])).split('\n').filter((b) => alvo.test(b));
      // Também pelo caminho: o agente pode ter deixado a worktree fora da branch.
      const pelaPasta = new RegExp(`^${nome}$`);
      const arvores = (await this.#arvores()).filter((a) => (a.branch && branches.includes(a.branch))
        || (real(dirname(a.pasta)) === real(this.#worktrees) && pelaPasta.test(basename(a.pasta))));
      // Confere todas antes de apagar qualquer uma.
      const fora = arvores.find((a) => !this.#nossa(a.pasta));
      if (fora) throw new Error(`A branch ${fora.branch} está aberta em ${fora.pasta}. Troque de branch lá antes de descartar.`);
      for (const a of arvores) await git(this.#projeto, ['worktree', 'remove', '--force', a.pasta], { limiteMs: 300_000 });
      for (const b of branches) await git(this.#projeto, ['branch', '-q', '-D', b]);
      if (tarefa === undefined) {
        await tentarGit(this.#projeto, ['symbolic-ref', '--delete', `refs/jonathan/base/${plano}`]);
        await tentarGit(this.#projeto, ['update-ref', '-d', `refs/jonathan/inicio/${plano}`]);
      }
    });
  }
}
