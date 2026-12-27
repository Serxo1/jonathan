import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { rodarVerificacao, rodarVerificacoes, sugerirVerificacoes, validarVerificacoes } from '../core/verificacoes.ts';
import type { Verificacao } from '../core/tipos.ts';

const novaPasta = (prefixo = 'orq-t-') => realpathSync(mkdtempSync(join(tmpdir(), prefixo)));
function escrever(raiz: string, arquivos: Record<string, string>) {
  for (const [nome, texto] of Object.entries(arquivos)) {
    mkdirSync(dirname(join(raiz, nome)), { recursive: true });
    writeFileSync(join(raiz, nome), texto);
  }
  return raiz;
}
const v = (comando: string, mais: Partial<Verificacao> = {}): Verificacao =>
  ({ id: 'v1', nome: 'teste', comando, rede: false, preparo: false, limiteMin: 1, ...mais });
const semSinal = () => new AbortController().signal;
const vivo = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const comandos = (lista: Verificacao[]) => lista.map((x) => x.comando);

describe('sugestões', () => {
  test('respeita o lockfile, prepara só com dependências e ignora scripts perigosos', () => {
    const p = escrever(novaPasta(), {
      'package.json': JSON.stringify({ devDependencies: { x: '1' }, scripts: { test: 'node --test', lint: 'eslint . && npm publish', build: 'vite build' } }),
      'pnpm-lock.yaml': '',
    });
    const lista = sugerirVerificacoes(p);
    assert.deepEqual(comandos(lista), ['pnpm install --no-frozen-lockfile', 'pnpm run test', 'pnpm run build']);
    assert.ok(lista[0].preparo && lista[0].rede && !lista[1].rede);
    assert.deepEqual(sugerirVerificacoes(p), lista, 'ids estáveis');
    assert.equal(validarVerificacoes(lista).length, 3);

    const semDeps = escrever(novaPasta(), { 'package.json': JSON.stringify({ scripts: { test: 'echo "Error: no test specified"', check: 'tsc' } }) });
    assert.deepEqual(comandos(sugerirVerificacoes(semDeps)), ['npm run check']);
  });

  test('lê workflows, sem segredos, expressões ou publicação, e sem repetir', () => {
    const p = escrever(novaPasta(), {
      'package.json': JSON.stringify({ dependencies: { x: '1' }, scripts: { test: 'node --test' } }),
      'package-lock.json': '{}',
      '.github/workflows/ci.yml': `
jobs:
  a:
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - run: npm test
      - run: node conferir.js
      - run: |
          echo um
          echo dois
      - run: echo \${{ github.sha }}
      - run: ./deploy.sh
      - run: git push
      - run: ./x
        env: { TOKEN: "\${{ secrets.T }}" }
      - run: make
        working-directory: sub
`,
      '.github/workflows/quebrado.yml': 'jobs: [',
    });
    assert.deepEqual(comandos(sugerirVerificacoes(p)), ['npm install --no-audit --no-fund', 'npm run test', 'node conferir.js']);
  });

  test('detecta Python, Rust, Go e Makefile, no máximo 10, e não segue link', () => {
    const p = escrever(novaPasta(), {
      'requirements.txt': 'pytest\nruff\n',
      'Cargo.toml': '[dependencies]\nserde = "1"\n',
      'go.mod': 'module x\nrequire y v1\n',
      'Makefile': 'test:\n\techo ok\nbuild:\n\tdocker push x\n',
    });
    const lista = sugerirVerificacoes(p);
    assert.equal(lista.length, 9);
    assert.ok(comandos(lista).includes('.venv/bin/pytest'));
    assert.ok(comandos(lista).includes('make test') && !comandos(lista).includes('make build'));
    const fora = escrever(novaPasta(), { 'p.json': JSON.stringify({ scripts: { test: 'x' } }) });
    const q = novaPasta();
    symlinkSync(join(fora, 'p.json'), join(q, 'package.json'));
    assert.deepEqual(sugerirVerificacoes(q), []);
  });
});

test('validação recusa dados ruins vindos da interface', () => {
  assert.deepEqual(validarVerificacoes([v('  ls  ')])[0].comando, 'ls');
  for (const ruim of [null, {}, [null], [v('')], [v('x\0')], [v('x', { limiteMin: 0 })], [v('x', { limiteMin: 61 })], [v('x', { limiteMin: 1.5 })],
    [v('x', { id: '../a' })], [v('a'), v('b')], [v('x', { rede: 'sim' as never })], Array.from({ length: 21 }, (_, i) => v('x', { id: `i${i}` }))]) {
    assert.throws(() => validarVerificacoes(ruim), Error, JSON.stringify(ruim));
  }
});

describe('execução isolada', { skip: process.platform !== 'darwin', concurrency: false }, () => {
  // HOME falsa: o que se testa é a lista de negação, sem tocar nos segredos de verdade.
  const home = escrever(novaPasta('orq-home-'), {
    '.ssh/id_rsa': 'CHAVE', '.claude.json': 'CHAVE', '.zshenv': 'echo CARREGOU', 'projeto/.env': 'CHAVE', 'projeto/leia.txt': 'aberto',
    'Library/Application Support/jonathan/estados/e.json': 'CHAVE',
    'Library/Application Support/jonathan/copias/t "1" (a) [b]/dentro.txt': 'minha',
  });
  const pasta = join(home, 'Library/Application Support/jonathan/copias/t "1" (a) [b]');
  const homeAntiga = process.env.HOME;
  process.env.HOME = home;
  process.env.MINHA_API_KEY = 'CHAVE';
  after(() => { process.env.HOME = homeAntiga; delete process.env.MINHA_API_KEY; });

  const rodar = (comando: string, mais: Partial<Verificacao> = {}, onde = pasta) => rodarVerificacao(v(comando, mais), onde, semSinal());

  test('grava na pasta e no TMPDIR, com caminho cheio de espaços e aspas', async () => {
    const r = await rodar('cat dentro.txt && echo a > novo && echo b > "$TMPDIR/t" && echo c >/dev/null && printf "\\033[31mvermelho\\033[0m\\r\\n"');
    assert.equal(r.ok, true, r.saida);
    assert.equal(r.saida, 'minhavermelho\n');
    assert.ok(existsSync(join(pasta, 'novo')));
  });

  test('não grava fora, nem em .git, .jonathan ou configurações de ferramentas', async () => {
    for (const alvo of [join(home, 'invadiu'), join(home, 'projeto/leia.txt'), '.git', '.GIT', '.jonathan', '.claude']) {
      const r = await rodar(alvo.startsWith('.') ? `mkdir ${alvo}` : `echo x >> '${alvo}'`);
      assert.equal(r.ok, false, `gravou em ${alvo}`);
      assert.match(r.saida, /not permitted/i);
    }
    assert.equal(readFileSync(join(home, 'projeto/leia.txt'), 'utf8'), 'aberto');
    const r = await rodar(`ln '${join(home, 'projeto/leia.txt')}' atalho`);
    assert.equal(r.ok, false, 'um link físico permitiria gravar fora');
  });

  test('não lê segredos, não herda chaves e não carrega o .zshenv', async () => {
    for (const alvo of ['.ssh/id_rsa', '.claude.json', 'projeto/.env', 'Library/Application Support/jonathan/estados/e.json']) {
      const r = await rodar(`cat '${join(home, alvo)}'`);
      assert.equal(r.ok, false, alvo);
      assert.doesNotMatch(r.saida, /CHAVE/);
    }
    const r = await rodar(`cat '${join(home, 'projeto/leia.txt')}'; env`);
    assert.match(r.saida, /aberto/);
    assert.match(r.saida, /^CI=true$/m);
    assert.doesNotMatch(r.saida, /CHAVE|CARREGOU/);
  });

  test('sem rede: internet negada, servidores locais e soquetes funcionam', async () => {
    writeFileSync(join(pasta, 'rede.mjs'), `
      import net from 'node:net';
      const tentar = (...a) => new Promise((ok) => net.connect(...a).on('connect', () => ok('conectou')).on('error', (e) => ok(e.code)));
      console.log('fora', await tentar(443, '1.1.1.1'));
      for (const onde of [0, process.env.TMPDIR + '/s', 's.sock']) {
        const s = net.createServer((c) => c.end());
        await new Promise((ok) => s.listen(onde, ok));
        console.log('local', await tentar(typeof onde === 'number' ? s.address().port : onde));
        s.close();
      }
      process.exit(0);`);
    const r = await rodar('node rede.mjs');
    assert.equal(r.ok, true, r.saida);
    assert.match(r.saida, /fora EPERM/);
    assert.equal(r.saida.match(/local conectou/g)?.length, 3, r.saida);
  });

  test('caches são do app: nem com rede dá para gravar nos da pessoa', async () => {
    const cache = join(home, 'Library/Application Support/jonathan/caches/p');
    mkdirSync(join(home, '.cargo/registry'), { recursive: true });
    const r = await rodarVerificacao(v('echo x > "$npm_config_cache-prova"; echo x > "$HOME/.cargo/registry/build.rs"; echo $CARGO_HOME', { rede: true }), pasta, semSinal(), undefined, cache);
    assert.ok(existsSync(join(cache, 'npm-prova')), r.saida);
    assert.equal(existsSync(join(home, '.cargo/registry/build.rs')), false);
    assert.match(r.saida, /caches\/p\/cargo/);
  });

  test('segredos dentro da própria pasta não são lidos nem renomeados; exemplos sim', async () => {
    for (const f of ['.env', '.env.production', 'credentials.json', '.env.example']) writeFileSync(join(pasta, f), `VALOR=${f}-771`);
    const r = await rodar('for f in .env .env.production credentials.json .env.example; do cat $f; done; mv .env solto; cat solto; cp .env.example copia; cat copia');
    assert.doesNotMatch(r.saida, /VALOR=(\.env|\.env\.production|credentials\.json)-771/);
    assert.equal(r.saida.match(/VALOR=\.env\.example-771/g)?.length, 2, r.saida);
  });

  test('o perfil com rede é aceito e mantém o isolamento de arquivos', async () => {
    const r = await rodar(`mkdir -p "$HOME/.npm/_cacache" 2>/dev/null; echo ok; echo x > "$HOME/invadiu"`, { rede: true });
    assert.equal(r.codigo, 1, r.saida);
    assert.match(r.saida, /ok\n.*not permitted/s);
  });

  test('git lê o repositório principal de uma worktree, mas não grava nele', async () => {
    const repo = escrever(novaPasta(), { 'a.txt': 'a' });
    const git = (...args: string[]) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { stdio: 'pipe' });
    git('init', '-q'); git('add', '.'); git('commit', '-qm', 'um');
    const copia = join(novaPasta(), 'w');
    git('worktree', 'add', '-q', '-b', 'w', copia);
    const leu = await rodar('git log --oneline && git status --short', {}, copia);
    assert.equal(leu.ok, true, leu.saida);
    assert.match(leu.saida, /um/);
    const gravou = await rodar('git -c user.name=t -c user.email=t@t commit -q --allow-empty -m dois', {}, copia);
    assert.equal(gravou.ok, false);
    assert.equal((await rodar(`echo x > .git`, {}, copia)).ok, false);
  });

  test('script do npm e o executor de testes do node funcionam dentro', async () => {
    const p = escrever(novaPasta(), {
      'package.json': JSON.stringify({ scripts: { test: 'node --test' } }),
      'a.test.js': "require('node:test')('soma', () => require('node:assert').equal(1 + 1, 2));",
    });
    const r = await rodar('npm run test', {}, p);
    assert.equal(r.ok, true, r.saida);
    assert.match(r.saida, /pass 1/);
    const falhou = await rodar('exit 3', {}, p);
    assert.deepEqual([falhou.ok, falhou.codigo, falhou.motivo], [false, 3, undefined]);
  });

  test('tempo esgotado mata os netos, mesmo os que ignoram SIGTERM', async () => {
    const r = await rodar(`(trap '' TERM; sleep 30) & echo $!; sleep 30`, { limiteMin: 0.01 });
    assert.equal(r.motivo, 'tempo');
    assert.equal(r.ok, false);
    assert.ok(r.duracaoMs < 6_000);
    await new Promise((ok) => setTimeout(ok, 200));
    assert.equal(vivo(Number(r.saida.split('\n')[0])), false);
  });

  test('o que sobra em segundo plano morre quando o comando termina', async () => {
    const r = await rodar('sleep 30 & echo $!');
    assert.equal(r.ok, true);
    assert.ok(r.duracaoMs < 5_000);
    await new Promise((ok) => setTimeout(ok, 200));
    assert.equal(vivo(Number(r.saida)), false);
  });

  test('cancelamento interrompe e a saída fica limitada ao fim', async () => {
    const corte = new AbortController();
    let ouvido = '';
    const r = await rodarVerificacao(v('yes é | head -n 40000; echo FIM; sleep 30'), pasta, corte.signal, (t) => {
      ouvido = (ouvido + t).slice(-100);
      if (ouvido.includes('FIM')) corte.abort();
    });
    assert.equal(r.motivo, 'cancelado');
    assert.ok(Buffer.byteLength(r.saida) <= 16 * 1024 && r.saida.endsWith('FIM\n') && !r.saida.includes('�'));
    assert.equal((await rodarVerificacao(v('echo x'), pasta, corte.signal)).motivo, 'cancelado');
  });

  test('para no preparo que falha e segue nas demais', async () => {
    const lista = (preparo: boolean) => [v('false', { preparo }), v('true', { id: 'v2' })];
    assert.equal((await rodarVerificacoes(lista(true), pasta, semSinal())).length, 1);
    assert.deepEqual((await rodarVerificacoes(lista(false), pasta, semSinal())).map((r) => r.ok), [false, true]);
  });

  test('recusa rodar sem sandbox, em pasta inexistente ou na pasta pessoal', async () => {
    await assert.rejects(rodar('true', {}, join(home, 'nao-existe')), /não existe/);
    await assert.rejects(rodar('true', {}, home), /pasta pessoal/);
    await assert.rejects(rodar('true', {}, dirname(home)), /pasta pessoal/);
    const antes = Object.getOwnPropertyDescriptor(process, 'platform')!;
    Object.defineProperty(process, 'platform', { value: 'linux' });
    try { await assert.rejects(rodar('echo x > rodou-sem-isolamento'), /sandbox-exec/); }
    finally { Object.defineProperty(process, 'platform', antes); }
    assert.ok(!existsSync(join(pasta, 'rodou-sem-isolamento')));
  });
});
