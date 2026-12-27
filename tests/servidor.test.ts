import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';
import { acharSegredos } from '../core/projeto.ts';
import { descobrirServidor, encerrarServidores, subirServidor } from '../core/servidor.ts';

after(encerrarServidores);

const novaPasta = () => realpathSync(mkdtempSync(join(tmpdir(), 'orq-s-')));
function projeto(arquivos: Record<string, string>, raiz = novaPasta()) {
  for (const [nome, texto] of Object.entries(arquivos)) {
    mkdirSync(dirname(join(raiz, nome)), { recursive: true });
    writeFileSync(join(raiz, nome), texto);
  }
  return raiz;
}
const semSinal = () => new AbortController().signal;
const vivo = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function morreu(pid: number) {
  for (let i = 0; i < 150 && vivo(pid); i++) await esperar(20);
  return !vivo(pid);
}
const texto = async (url: string) => (await fetch(url)).text();

const SERVIDOR = `require('node:http').createServer((q, r) => r.end('ola ' + process.env.PORT)).listen(Number(process.env.PORT), '127.0.0.1');`;
/** Abre um neto que só dorme e anota o número dele. */
const NETO = `const neto = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
require('node:fs').writeFileSync('neto.pid', String(neto.pid));`;
const numeroDoNeto = (p: string) => Number(readFileSync(join(p, 'neto.pid'), 'utf8'));

describe('descoberta', () => {
  const comando = (arquivos: Record<string, string>) => {
    const achado = descobrirServidor(projeto(arquivos));
    return achado?.tipo === 'comando' ? achado.comando : achado;
  };
  const pacote = (scripts: object, mais: object = {}) => JSON.stringify({ scripts, ...mais });

  test('scripts do package.json, na ordem dev, start, preview', () => {
    assert.equal(comando({ 'package.json': pacote({ preview: 'vite preview', dev: 'vite' }) }), 'npm run dev');
    assert.equal(comando({ 'package.json': pacote({ dev: 'tsc --watch', start: 'next start' }), 'pnpm-lock.yaml': '' }), 'pnpm run start');
    assert.equal(comando({ 'package.json': pacote({ start: 'node server.js' }), 'server.js': SERVIDOR }), 'npm run start');
    assert.equal(comando({ 'package.json': pacote({ start: 'expo start', web: 'expo start --web' }, { dependencies: { expo: '1', 'react-native-web': '1' } }) }), 'npm run web');
  });

  test('python', () => {
    assert.equal(comando({ 'manage.py': 'import django' }), 'python3 manage.py runserver');
    assert.equal(comando({ 'main.py': 'from fastapi import FastAPI\napi = FastAPI()\n' }), 'python3 -m uvicorn main:api');
    assert.equal(comando({ 'app.py': 'from flask import Flask\napp = Flask(__name__)\n' }), 'python3 -m flask --app app:app run');
    assert.equal(comando({ 'app.py': 'import streamlit as st\n' }), 'python3 -m streamlit run app.py');
  });

  test('páginas prontas; nada para biblioteca, ferramenta de terminal ou pasta que sai por link', () => {
    const p = projeto({ 'dist/index.html': 'x' });
    assert.deepEqual(descobrirServidor(p), { tipo: 'estatico', raiz: join(p, 'dist') });
    assert.equal(comando({ 'package.json': pacote({ dev: 'tsup --watch', build: 'vite build' }), 'src/index.ts': '' }), null);
    assert.equal(comando({ 'package.json': pacote({ start: 'node cli.js' }, { bin: 'cli.js' }), 'cli.js': 'console.log(1)' }), null);
    assert.equal(comando({ 'package.json': pacote({ dev: 'electron-vite dev' }) }), null);
    const q = novaPasta();
    symlinkSync(projeto({ 'index.html': 'fora' }), join(q, 'public'));
    assert.equal(descobrirServidor(q), null);
  });
});

describe('servidor de comando', () => {
  test('passa a porta em PORT, isola e mata o grupo inteiro ao parar', async () => {
    const fora = join(novaPasta(), 'fora.txt');
    const p = projeto({
      'package.json': JSON.stringify({ scripts: { start: 'node server.js' } }),
      'server.js': `${NETO}\ntry { require('node:fs').writeFileSync(${JSON.stringify(fora)}, 'x'); } catch (e) { console.log('negado', e.code); }\n${SERVIDOR}`,
    });
    const s = await subirServidor(p, '', semSinal());
    assert.match(s.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.equal(await texto(s.url), `ola ${new URL(s.url).port}`);
    assert.match(s.saida(), /negado EPERM/);
    assert.ok(!existsSync(fora));
    const neto = numeroDoNeto(p);
    assert.ok(vivo(neto));
    await s.parar();
    await s.parar();
    assert.ok(await morreu(neto));
    await assert.rejects(fetch(s.url));
  });

  test('passa as opções da ferramenta conhecida por trás do npm run', async () => {
    const p = projeto({
      'package.json': JSON.stringify({ scripts: { dev: 'vite' } }),
      'node_modules/.bin/vite': `#!/usr/bin/env node
const a = process.argv.slice(2);
console.log('args', a.join(' '));
require('node:http').createServer((q, r) => r.end('vite')).listen(Number(a[a.indexOf('--port') + 1]), a[a.indexOf('--host') + 1]);`,
    });
    chmodSync(join(p, 'node_modules/.bin/vite'), 0o755);
    const s = await subirServidor(p, '', semSinal());
    assert.match(s.saida(), new RegExp(`args --port ${new URL(s.url).port} --host 127\\.0\\.0\\.1`));
    await s.parar();
  });

  test('acha a porta que a ferramenta escolheu, também em IPv6', async () => {
    const p = projeto({
      'a.js': `const s = require('node:http').createServer((q, r) => r.end('outra')).listen(0, '::1', () => console.log('  Local: \\x1b[36mhttp://localhost:\\x1b[1m' + s.address().port + '\\x1b[0m/'));`,
    });
    const s = await subirServidor(p, 'node a.js', semSinal(), { limiteMs: 8_000 });
    assert.match(s.url, /^http:\/\/\[::1\]:\d+\/$/);
    assert.equal(await texto(s.url), 'outra');
    await s.parar();
  });

  test('nunca aceita o servidor de outra pessoa', async () => {
    const alheio = createServer((_, r) => r.end('alheio')).listen(0, '127.0.0.1');
    after(() => alheio.close());
    await new Promise((r) => alheio.once('listening', r));
    const { port } = alheio.address() as AddressInfo;
    const p = projeto({ 'a.js': `console.log('http://127.0.0.1:${port}/'); setInterval(() => {}, 1000);` });
    await assert.rejects(subirServidor(p, 'node a.js', semSinal(), { limiteMs: 1_500 }), /não respondeu em 2 s[\s\S]*Últimas linhas/);
  });

  test('queda antes de responder mostra o fim da saída e não deixa netos', async () => {
    const p = projeto({ 'a.js': `${NETO}\nconsole.error('faltou o banco'); process.exit(3);` });
    await assert.rejects(subirServidor(p, 'node a.js', semSinal()), /terminou antes de responder \(código 3\)[\s\S]*faltou o banco/);
    assert.ok(await morreu(numeroDoNeto(p)));
  });

  test('queda depois de no ar leva os netos junto', async () => {
    const p = projeto({ 'a.js': `${NETO}\n${SERVIDOR}\nsetTimeout(() => process.exit(1), 2500);` });
    const s = await subirServidor(p, 'node a.js', semSinal());
    assert.ok(await morreu(numeroDoNeto(p)));
    await s.parar();
  });

  test('prazo esgotado e cancelamento encerram tudo', async () => {
    const p = projeto({ 'a.js': `${NETO}\nconsole.log('compilando'); setInterval(() => {}, 1000);` });
    await assert.rejects(subirServidor(p, 'node a.js', semSinal(), { limiteMs: 1_200 }), /não respondeu[\s\S]*compilando/);
    assert.ok(await morreu(numeroDoNeto(p)));

    const parar = new AbortController();
    setTimeout(() => parar.abort(), 800);
    await assert.rejects(subirServidor(p, 'node a.js', parar.signal), /Cancelado/);
    assert.ok(await morreu(numeroDoNeto(p)));
    await assert.rejects(subirServidor(p, 'node a.js', parar.signal), /Cancelado/);

    const depois = new AbortController();
    const q = projeto({ 'a.js': SERVIDOR });
    const s = await subirServidor(q, 'node a.js', depois.signal);
    depois.abort();
    await s.parar();
    await assert.rejects(fetch(s.url));
  });

  test('se o app morrer de repente, o servidor morre junto', async () => {
    const p = projeto({ 'a.js': `${NETO}\n${SERVIDOR}` });
    const app = spawn(process.execPath, ['--input-type=module', '-e', `
      const { subirServidor } = await import(${JSON.stringify(new URL('../core/servidor.ts', import.meta.url).href)});
      await subirServidor(${JSON.stringify(p)}, 'node a.js', new AbortController().signal);
      console.log('no ar');`], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise<void>((r) => app.stdout.once('data', () => r()));
    const neto = numeroDoNeto(p);
    app.kill('SIGKILL');
    assert.ok(await morreu(neto));
  });

  test('sem como abrir', async () => {
    await assert.rejects(subirServidor(novaPasta(), '', semSinal()), /Não descobri como abrir/);
    await assert.rejects(subirServidor('/nao/existe', '', semSinal()), /não existe/);
  });
});

test('servidor de arquivos: tipos, rotas da aplicação e nada além do permitido', async () => {
  const fora = projeto({ 'segredo.txt': 'DE FORA' });
  const escondidos = ['.env', '.env.local', '.git/config', '.jonathan/x.json', 'chave.pem', 'credentials.json', 'conf/secrets.yaml', 'id_rsa'];
  const p = projeto({
    'index.html': '<p>inicio</p>', 'app.js': '1', 'sub/index.html': 'sub', 'vazia/a.css': 'b{}',
    ...Object.fromEntries(escondidos.map((n) => [n, 'SEGREDO'])),
  });
  symlinkSync(join(fora, 'segredo.txt'), join(p, 'link.txt'));
  symlinkSync(fora, join(p, 'pasta'));
  symlinkSync(join(p, '.env'), join(p, 'env.txt'));
  const s = await subirServidor(p, '', semSinal());
  const porta = new URL(s.url).port;
  /** O fetch normaliza `..` e não deixa trocar o Host, por isso o pedido cru. */
  const pedir = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
    new Promise<{ codigo: number; tipo: string; corpo: string }>((resolver, rejeitar) => {
      request({ host: '127.0.0.1', port: porta, path, method, headers }, (r) => {
        let corpo = '';
        r.setEncoding('utf8').on('data', (d) => { corpo += d; }).on('end', () => resolver({ codigo: r.statusCode!, tipo: String(r.headers['content-type']), corpo }));
      }).on('error', rejeitar).end();
    });
  const navegar = { accept: 'text/html,*/*' };

  assert.deepEqual(await pedir('/'), { codigo: 200, tipo: 'text/html; charset=utf-8', corpo: '<p>inicio</p>' });
  assert.equal((await pedir('/app.js?v=1')).tipo, 'text/javascript; charset=utf-8');
  assert.equal((await pedir('/sub')).codigo, 301);
  assert.equal((await pedir('/sub/')).corpo, 'sub');
  assert.equal((await pedir('/vazia/', {}, 'GET')).codigo, 404);
  assert.equal((await pedir('/clientes/7', navegar)).corpo, '<p>inicio</p>');
  assert.equal((await pedir('/clientes/7')).codigo, 404);
  assert.equal((await pedir('/nao.js', navegar)).codigo, 404);

  const recusados = [...escondidos.map((n) => `/${n}`), '/.ENV', '/CHAVE.PEM', '/%2eenv', '/link.txt', '/pasta/segredo.txt', '/env.txt',
    `/../${fora.split('/').at(-1)}/segredo.txt`, '/..%2f..%2fetc%2fpasswd', '/sub/..%2f.env', '/a%00', '/%5c..%5c.env', '/%zz'];
  for (const caminho of recusados) {
    const r = await pedir(caminho, navegar);
    assert.ok(r.codigo === 404 || r.codigo === 400, `${caminho}: ${r.codigo}`);
    assert.doesNotMatch(r.corpo, /SEGREDO|DE FORA/, caminho);
  }
  // O que os agentes não podem ler, o navegador também não.
  for (const segredo of acharSegredos(p).filter((c) => existsSync(c))) assert.equal((await pedir(segredo.slice(p.length))).codigo, 404, segredo);

  assert.equal((await pedir('/', { host: `localhost:${porta}` })).codigo, 200);
  assert.equal((await pedir('/', { host: `mal.example:${porta}` })).codigo, 403);
  assert.equal((await pedir('/app.js', {}, 'PUT')).codigo, 405);
  assert.match(s.saida(), /403 GET/);
  await s.parar();
  await assert.rejects(pedir('/'));
});
