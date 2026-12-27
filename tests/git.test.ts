import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { Git } from '../core/git.ts';

// Isola a configuração pessoal de quem roda os testes; de quebra, exercita a máquina sem user.name.
const casa = mkdtempSync(join(tmpdir(), 'jonathan-casa-'));
Object.assign(process.env, { HOME: casa, XDG_CONFIG_HOME: casa, GIT_CONFIG_NOSYSTEM: '1' });
for (const v of ['GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL', 'EMAIL']) delete process.env[v];
writeFileSync(join(casa, '.gitconfig'), '[user]\n\tuseConfigOnly = true\n');

const sh = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const gravar = (raiz: string, arquivo: string, texto: string | Buffer) => {
  mkdirSync(dirname(join(raiz, arquivo)), { recursive: true });
  writeFileSync(join(raiz, arquivo), texto);
};
const ler = (raiz: string, arquivo: string) => readFileSync(join(raiz, arquivo), 'utf8');

function pastas() {
  const base = mkdtempSync(join(tmpdir(), 'jonathan git '));
  const projeto = join(base, 'meu projeto');
  const worktrees = join(base, 'pastas de trabalho');
  mkdirSync(projeto);
  return { base, projeto, worktrees, git: new Git(projeto, worktrees) };
}
async function iniciado(arquivos: Record<string, string> = { 'a.txt': 'um\ndois\ntrês\n' }) {
  const p = pastas();
  for (const [nome, texto] of Object.entries(arquivos)) gravar(p.projeto, nome, texto);
  await p.git.iniciar();
  return p;
}

test('iniciar não grava senhas, não exige identidade e recusa repositório existente', async () => {
  const { projeto, git, worktrees } = pastas();
  assert.deepEqual(await git.estado(), { usa: false, temCommits: false });
  gravar(projeto, '.gitignore', 'node_modules/\n'); // o da pessoa não cobre as senhas
  gravar(projeto, '.env', 'SENHA=1');
  gravar(projeto, 'sub/chave.pem', 'x');
  gravar(projeto, '.env.example', 'SENHA=');
  gravar(projeto, '.jonathan/estado.md', 'x');
  gravar(projeto, 'app.js', '1');
  await git.iniciar();
  assert.deepEqual(sh(projeto, 'ls-files').split('\n').sort(), ['.env.example', '.gitignore', 'app.js']);
  assert.equal(sh(projeto, 'log', '-1', '--format=%an <%ae>'), 'Jonathan <jonathan@localhost>');
  assert.doesNotMatch(ler(projeto, '.git/config'), /\[user\]/);
  assert.deepEqual(await git.estado(), { usa: true, temCommits: true, branch: 'main', limpo: true });
  await assert.rejects(git.iniciar(), /Já existe/);
  mkdirSync(join(projeto, 'sub2'));
  await assert.rejects(new Git(join(projeto, 'sub2'), worktrees).iniciar(), /Já existe/);
  assert.equal((await new Git(join(projeto, 'sub2'), worktrees).estado()).usa, false);
});

test('iniciar cria um .gitignore; github sai sem credenciais', async () => {
  const { projeto, git } = await iniciado();
  assert.match(ler(projeto, '.gitignore'), /node_modules\//);
  sh(projeto, 'remote', 'add', 'origin', 'https://fulano:ghp_segredo@github.com/dono/repo.git');
  assert.equal((await git.estado()).github, 'dono/repo');
  sh(projeto, 'remote', 'set-url', 'origin', 'git@github.com:dono/outro.repo');
  assert.equal((await git.estado()).github, 'dono/outro.repo');
});

test('plano exige commit e branch, e é idempotente', async () => {
  const vazio = pastas();
  sh(vazio.projeto, 'init', '-q');
  await assert.rejects(vazio.git.prepararPlano('P-1'), /nenhum commit/);
  const { projeto, worktrees, git } = await iniciado();
  await assert.rejects(git.prepararPlano('../x'), /inválido/);
  await assert.rejects(git.prepararTarefa('P-1', 'T-1'), /Prepare o plano/);
  sh(projeto, 'checkout', '-q', '--detach');
  await assert.rejects(git.prepararPlano('P-1'), /HEAD solto/);
  sh(projeto, 'checkout', '-q', 'main');
  gravar(projeto, 'a.txt', 'não commitado');
  assert.equal((await git.estado()).limpo, false);
  const plano = await git.prepararPlano('P-1');
  assert.deepEqual(plano, { base: 'main', branch: 'jonathan/P-1', pasta: join(worktrees, 'P-1') });
  assert.equal(ler(plano.pasta, 'a.txt'), 'um\ndois\ntrês\n');
  sh(projeto, 'checkout', '-q', '-b', 'outra');
  assert.deepEqual(await git.prepararPlano('P-1'), plano);
  rmSync(plano.pasta, { recursive: true });
  assert.deepEqual(await git.prepararPlano('P-1'), plano);
  assert.ok(existsSync(join(plano.pasta, 'a.txt')));
});

test('tarefas paralelas, conflito, resolução e entrega', async () => {
  const { projeto, git } = await iniciado();
  const plano = await git.prepararPlano('P-1');
  const [um, dois] = await Promise.all([git.prepararTarefa('P-1', 'T-1'), git.prepararTarefa('P-1', 'T-2')]);
  gravar(um.pasta, 'a.txt', 'um\nDOIS da tarefa 1\ntrês\n');
  gravar(dois.pasta, 'a.txt', 'um\nDOIS da tarefa 2\ntrês\n');
  gravar(dois.pasta, 'novo.txt', 'novo\n');
  assert.ok(await git.salvar(um.pasta, 'T-1'));
  assert.equal(await git.salvar(um.pasta, 'de novo'), null);
  assert.ok(await git.salvar(dois.pasta, 'T-2'));
  await Promise.all([git.integrar('P-1', 'T-1'), assert.rejects(git.integrar('P-1', 'T-2'), /atrás do plano/)]);

  assert.deepEqual(await git.atualizar('P-1', 'T-2'), { conflitos: ['a.txt'] });
  assert.match(ler(dois.pasta, 'a.txt'), /^<{7}/m);
  await assert.rejects(git.salvar(dois.pasta, 'x'), /conflitos sem resolver em: a\.txt/);
  assert.deepEqual(await git.atualizar('P-1', 'T-2'), { conflitos: ['a.txt'] });
  // mesmo que o agente rode "git add" com os marcadores dentro
  sh(dois.pasta, 'add', 'a.txt');
  await assert.rejects(git.salvar(dois.pasta, 'x'), /conflitos sem resolver/);
  gravar(dois.pasta, 'a.txt', 'um\nDOIS das duas\ntrês\n');
  // durante a junção, o que veio do plano não conta como obra da tarefa
  assert.deepEqual((await git.diferenca({ plano: 'P-1', tarefa: 'T-2' })).arquivos.map((a) => a.caminho), ['a.txt', 'novo.txt']);
  assert.ok(await git.salvar(dois.pasta, 'resolve'));
  assert.deepEqual(await git.atualizar('P-1', 'T-2'), { conflitos: [] });
  await git.integrar('P-1', 'T-2');
  assert.equal(ler(plano.pasta, 'a.txt'), 'um\nDOIS das duas\ntrês\n');
  assert.equal(ler(projeto, 'a.txt'), 'um\ndois\ntrês\n', 'a pasta da pessoa não muda antes da entrega');

  // a base andou depois que o plano começou
  gravar(projeto, 'outro.txt', 'da pessoa\n');
  sh(projeto, 'add', '.');
  sh(projeto, '-c', 'user.name=a', '-c', 'user.email=a@a', 'commit', '-qm', 'da pessoa');
  assert.deepEqual((await git.diferenca({ plano: 'P-1' })).arquivos, [{ caminho: 'a.txt', mais: 1, menos: 1 }, { caminho: 'novo.txt', mais: 1, menos: 0 }]);
  await git.juntar('P-1', 'main');
  assert.equal(ler(projeto, 'novo.txt'), 'novo\n');
  assert.equal(sh(projeto, 'log', '-1', '--format=%p').split(' ').length, 2);
  assert.equal((await git.diferenca({ plano: 'P-1' })).arquivos.length, 2, 'continua visível depois de entregue');
});

test('juntar recusa pasta suja ou branch errada e desfaz conflito sem deixar rastro', async () => {
  const { projeto, git } = await iniciado({ 'a.txt': 'um\n', '.gitignore': 'local.txt\n' });
  await git.prepararPlano('P-1');
  const t = await git.prepararTarefa('P-1', 'T-1');
  gravar(t.pasta, 'a.txt', 'do plano\n');
  await git.salvar(t.pasta, 'T-1');
  await git.integrar('P-1', 'T-1');

  await assert.rejects(git.juntar('P-1', 'outra'), /volta para outra/);
  gravar(projeto, 'solto.txt', 'x');
  await assert.rejects(git.juntar('P-1', 'main'), /sem commit/);
  rmSync(join(projeto, 'solto.txt'));

  gravar(projeto, 'a.txt', 'da pessoa\n');
  sh(projeto, '-c', 'user.name=a', '-c', 'user.email=a@a', 'commit', '-qam', 'mudança');
  gravar(projeto, '.jonathan/estado.md', 'fica');
  const antes = [sh(projeto, 'rev-parse', 'HEAD'), sh(projeto, 'status', '--porcelain')];
  await assert.rejects(git.juntar('P-1', 'main'), /conflita.*a\.txt.*Nada foi alterado/);
  assert.deepEqual([sh(projeto, 'rev-parse', 'HEAD'), sh(projeto, 'status', '--porcelain')], antes);
  assert.equal(ler(projeto, 'a.txt'), 'da pessoa\n');
  assert.equal(existsSync(join(projeto, '.git/MERGE_HEAD')), false);
});

test('juntar não sobrescreve arquivo ignorado da pessoa', async () => {
  const { projeto, git } = await iniciado({ '.gitignore': 'local.txt\n' });
  await git.prepararPlano('P-1');
  const t = await git.prepararTarefa('P-1', 'T-1');
  gravar(t.pasta, '.gitignore', '');
  gravar(t.pasta, 'local.txt', 'do agente');
  await git.salvar(t.pasta, 'T-1');
  await git.integrar('P-1', 'T-1');
  gravar(projeto, 'local.txt', 'da pessoa');
  await assert.rejects(git.juntar('P-1', 'main'), /já existem.*local\.txt/);
  assert.equal(ler(projeto, 'local.txt'), 'da pessoa');
});

test('nova tentativa mantém o trabalho; dependências e contexto chegam à tarefa sem seguir links', async () => {
  const { base, projeto, git } = await iniciado({ '.gitignore': 'node_modules/\nvendor/\n', 'vendor/ok.txt': '1' });
  gravar(projeto, 'node_modules/lib/index.js', 'x');
  gravar(projeto, 'venv/nao-ignorado', 'x');
  gravar(base, 'fora.txt', 'de fora');
  gravar(projeto, '.jonathan/arquitetura.md', 'desenho');
  gravar(projeto, '.jonathan/decisoes/1.md', 'decisão');
  gravar(projeto, '.jonathan/estado.json', '{}');
  symlinkSync(join(base, 'fora.txt'), join(projeto, '.jonathan/decisoes/link.md'));
  symlinkSync(join(base, 'fora.txt'), join(projeto, '.jonathan/projeto.md'));
  await git.prepararPlano('P-1');
  const t = await git.prepararTarefa('P-1', 'T-1');
  assert.equal(ler(t.pasta, 'node_modules/lib/index.js'), 'x');
  assert.ok(existsSync(join(t.pasta, 'vendor/ok.txt')));
  assert.equal(existsSync(join(t.pasta, 'venv')), false);
  assert.equal(ler(t.pasta, '.jonathan/decisoes/1.md'), 'decisão');
  for (const f of ['.jonathan/estado.json', '.jonathan/projeto.md', '.jonathan/decisoes/link.md']) assert.equal(existsSync(join(t.pasta, f)), false, f);
  gravar(t.pasta, 'meu.txt', 'pela metade');
  assert.deepEqual(await git.prepararTarefa('P-1', 'T-1'), t);
  assert.equal(ler(t.pasta, 'meu.txt'), 'pela metade');
  assert.equal(await git.salvar(t.pasta, 'x').then(() => sh(t.pasta, 'show', '--name-only', '--format=', 'HEAD')), 'meu.txt');
});

test('um link .jonathan vindo do repositório não leva a gravação para fora', async () => {
  const { base, projeto, git } = await iniciado();
  const alvo = join(base, 'alvo');
  mkdirSync(alvo);
  symlinkSync(alvo, join(projeto, '.jonathan'));
  sh(projeto, 'add', '-f', '.jonathan');
  sh(projeto, '-c', 'user.name=a', '-c', 'user.email=a@a', 'commit', '-qm', 'link');
  rmSync(join(projeto, '.jonathan'));
  gravar(projeto, '.jonathan/arquitetura.md', 'desenho');
  await git.prepararPlano('P-1');
  const t = await git.prepararTarefa('P-1', 'T-1');
  assert.ok(lstatSync(join(t.pasta, '.jonathan')).isDirectory());
  assert.equal(existsSync(join(alvo, 'arquitetura.md')), false);
});

test('diferença inclui o que não foi salvo, aceita binário, corta e esconde senhas', async () => {
  const { projeto, git } = await iniciado();
  await git.prepararPlano('P-1');
  const t = await git.prepararTarefa('P-1', 'T-1');
  gravar(t.pasta, 'a.txt', 'um\n');
  gravar(t.pasta, 'b in.bin', Buffer.from([0, 1, 2, 0]));
  gravar(t.pasta, 'grande.txt', 'ção\n'.repeat(60_000));
  gravar(t.pasta, '.npmrc', 'token=abc');
  sh(t.pasta, 'add', '-f', '.npmrc'); // preparado pelo agente
  const status = sh(t.pasta, 'status', '--porcelain');
  const d = await git.diferenca({ plano: 'P-1', tarefa: 'T-1' });
  assert.deepEqual(d.arquivos, [{ caminho: 'a.txt', mais: 0, menos: 2 }, { caminho: 'b in.bin', mais: 0, menos: 0 }, { caminho: 'grande.txt', mais: 60_000, menos: 0 }]);
  assert.equal(d.cortado, true);
  assert.ok(Buffer.byteLength(d.texto) <= 200_000);
  assert.doesNotMatch(d.texto, /token=abc/);
  assert.equal(sh(t.pasta, 'status', '--porcelain'), status, 'o índice do agente não muda');
  await git.salvar(t.pasta, 'x');
  assert.doesNotMatch(sh(t.pasta, 'ls-files'), /npmrc/);
  assert.equal(sh(projeto, 'status', '--porcelain'), '');
});

test('descartar só apaga o que é nosso', async () => {
  const { projeto, git } = await iniciado();
  sh(projeto, 'branch', 'minha');
  await git.prepararPlano('P-1');
  await git.prepararPlano('P-10');
  const um = await git.prepararTarefa('P-1', 'T-1');
  const dois = await git.prepararTarefa('P-1', 'T-2');
  gravar(um.pasta, 'solto', 'x');
  await git.descartar('P-1', 'T-1');
  assert.equal(existsSync(um.pasta), false);
  assert.ok(existsSync(dois.pasta));
  sh(dois.pasta, 'checkout', '-q', '--detach');
  sh(projeto, 'checkout', '-q', 'jonathan/P-1-T-2');
  await assert.rejects(git.descartar('P-1'), /está aberta em/);
  assert.ok(existsSync(join(dois.pasta, '..', 'P-1')), 'nada é apagado pela metade');
  sh(projeto, 'checkout', '-q', 'main');
  await git.descartar('P-1');
  assert.equal(existsSync(dois.pasta), false);
  assert.deepEqual(sh(projeto, 'for-each-ref', '--format=%(refname)').split('\n'), [
    'refs/heads/jonathan/P-10', 'refs/heads/main', 'refs/heads/minha', 'refs/jonathan/base/P-10', 'refs/jonathan/inicio/P-10',
  ]);
  await assert.rejects(git.descartar('minha'), /inválido/);
  await assert.rejects(git.salvar(projeto, 'x'), /não é uma pasta de trabalho/);
});

test('não executa programas apontados pela configuração do repositório', async () => {
  const { base, projeto, git } = await iniciado();
  const marca = join(base, 'executou');
  gravar(projeto, '.git/hooks/post-checkout', `#!/bin/sh\ntouch "${marca}"\n`);
  chmodSync(join(projeto, '.git/hooks/post-checkout'), 0o755);
  await git.prepararPlano('P-1');
  assert.equal(existsSync(marca), false);
  sh(projeto, 'config', 'filter.mal.clean', `touch "${marca}"`);
  gravar(projeto, '.gitattributes', '* filter=mal\n');
  await assert.rejects(git.prepararPlano('P-2'), /filter\.mal\.clean/);
  const estado = await git.estado();
  assert.equal(estado.usa, true);
  assert.equal(estado.limpo, undefined);
  assert.equal(existsSync(marca), false);
});

test('PR: envia para o remoto sem forçar e devolve o endereço do gh', async (t) => {
  const { base, projeto, git } = await iniciado();
  const remoto = join(base, 'remoto.git');
  sh(base, 'init', '-q', '--bare', remoto);
  await git.prepararPlano('P-1');
  await assert.rejects(git.abrirPR('P-1', 'main', 't', 'c'), /origin/);
  sh(projeto, 'remote', 'add', 'origin', remoto);
  const bin = join(base, 'bin');
  gravar(bin, 'gh', `#!/bin/sh\nprintf '%s\\n' "$@" > "${base}/args"\ncat > "${base}/corpo"\necho https://github.com/dono/repo/pull/7\n`);
  chmodSync(join(bin, 'gh'), 0o755);
  const caminho = process.env.PATH;
  process.env.PATH = bin + delimiter + caminho;
  t.after(() => { process.env.PATH = caminho; });

  const tarefa = await git.prepararTarefa('P-1', 'T-1');
  gravar(tarefa.pasta, 'x', '1');
  await git.salvar(tarefa.pasta, 'x');
  await git.integrar('P-1', 'T-1');
  assert.equal(await git.abrirPR('P-1', 'main', '--título', 'corpo do PR'), 'https://github.com/dono/repo/pull/7');
  assert.equal(ler(base, 'corpo'), 'corpo do PR');
  assert.match(ler(base, 'args'), /^pr\ncreate\n--head=jonathan\/P-1\n--base=main\n--title=--título\n/);
  assert.equal(sh(remoto, 'rev-parse', 'jonathan/P-1'), sh(projeto, 'rev-parse', 'jonathan/P-1'));

  // o remoto divergiu: o envio falha em vez de sobrescrever
  const alheio = sh(remoto, '-c', 'user.name=a', '-c', 'user.email=a@a', 'commit-tree', '-m', 'alheio', 'jonathan/P-1^{tree}');
  sh(remoto, 'update-ref', 'refs/heads/jonathan/P-1', alheio);
  await assert.rejects(git.abrirPR('P-1', 'main', 't', 'c'), /push/);
  assert.equal(sh(remoto, 'rev-parse', 'jonathan/P-1'), alheio);
});

test('repositório com hook definido na configuração (Git 2.54) é recusado', async () => {
  const { projeto, git } = await iniciado();
  const prova = join(projeto, '..', 'executou');
  sh(projeto, 'config', 'hook.x.command', `touch '${prova}'`);
  sh(projeto, 'config', 'hook.x.event', 'post-checkout');
  await assert.rejects(git.prepararPlano('P-1'), /executar um programa \(hook\.x/);
  assert.equal(existsSync(prova), false);
});

test('arquivo de versões mexido pela conferência não trava a integração', async () => {
  const { git, projeto } = await iniciado({ 'package-lock.json': '{"v":1}' });
  const plano = await git.prepararPlano('P-1');
  gravar(plano.pasta, 'package-lock.json', '{"v":1,"normalizado":true}');
  gravar(plano.pasta, 'yarn.lock', 'solto');
  const t = await git.prepararTarefa('P-1', 'T-1');
  gravar(t.pasta, 'package-lock.json', '{"v":2}'); gravar(t.pasta, 'yarn.lock', 'da tarefa');
  await git.salvar(t.pasta, 'T-1');
  await git.atualizar('P-1', 'T-1');
  await git.integrar('P-1', 'T-1');
  assert.equal(ler(plano.pasta, 'package-lock.json'), '{"v":2}');
  assert.equal(ler(plano.pasta, 'yarn.lock'), 'da tarefa');
  assert.equal(ler(projeto, 'package-lock.json'), '{"v":1}');
});
