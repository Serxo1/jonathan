import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Artefatos, conferirArtefatos, ESQUEMA_ARTEFATOS } from '../core/artefatos.ts';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const novo = () => {
  const raiz = mkdtempSync(join(tmpdir(), 'artefatos-'));
  return { raiz, a: new Artefatos(join(raiz, '.jonathan', 'artefatos')) };
};

test('confere o que o agente entrega, descartando o que não serve', () => {
  const bom = { titulo: ' Relatório\nfinal ', tipo: 'documento', conteudo: '# oi', extra: 1 };
  assert.deepEqual(conferirArtefatos([
    null, 'x', { ...bom, tipo: 'imagem' }, { ...bom, titulo: '' }, { ...bom, conteudo: '  ' }, { ...bom, conteudo: 'é'.repeat(210_000) }, bom,
  ]), [{ titulo: 'Relatório final', tipo: 'documento', conteudo: '# oi' }]);
  assert.equal(conferirArtefatos([bom, bom, bom, bom]).length, 3);
  assert.deepEqual(conferirArtefatos({}), []);
  assert.equal(ESQUEMA_ARTEFATOS.maxItems, 3);
});

test('guarda, lista do mais novo, lê e remove', () => {
  const { a } = novo();
  assert.deepEqual(a.listar(), []);
  assert.equal(existsSync(a.pasta), false, 'listar não cria pastas');
  const doc = a.guardar({ titulo: '../../Ação!', tipo: 'documento', conteudo: '# oi' }, 'revisor', 'T-1');
  const svg = a.guardar({ titulo: 'Desenho', tipo: 'imagem', conteudo: '<svg xmlns="http://www.w3.org/2000/svg"/>' }, 'revisor');
  const foto = a.guardarImagem('Tela inicial', PNG, 'implementador', 'T-2');
  assert.match(doc.id, /^acao-[0-9a-f]{8}$/);
  assert.deepEqual(a.listar(), [foto, svg, doc]);
  assert.equal(a.ler(doc.id), '# oi');
  assert.equal(a.caminho(foto.id), join(a.pasta, foto.id, 'imagem.png'));
  assert.deepEqual(new Uint8Array(readFileSync(a.caminho(foto.id))), PNG);
  assert.throws(() => a.ler(foto.id), /imagem/);
  a.remover(doc.id);
  a.remover(doc.id);
  assert.deepEqual(a.listar(), [foto, svg]);
});

test('recusa conteúdo inválido sem deixar restos', () => {
  const { a } = novo();
  assert.throws(() => a.guardarImagem('x', new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]), 'a'), /PNG/);
  const grande = new Uint8Array(8 * 1024 * 1024 + 1);
  grande.set(PNG);
  assert.throws(() => a.guardarImagem('x', grande, 'a'), /8 MB/);
  assert.throws(() => a.guardar({ titulo: 'x', tipo: 'imagem', conteudo: '<html>' }, 'a'), /SVG/);
  assert.throws(() => a.guardar({ titulo: ' ', tipo: 'pagina', conteudo: 'x' }, 'a'), /título/);
  assert.throws(() => a.guardar({ titulo: 'x', tipo: 'pagina', conteudo: 'x'.repeat(400 * 1024 + 1) }, 'a'), /400 KB/);
  assert.equal(existsSync(a.pasta) ? readdirSync(a.pasta).length : 0, 0);
});

test('tolera lixo, não segue links e não aceita caminho de fora', () => {
  const { raiz, a } = novo();
  const bom = a.guardar({ titulo: 'Bom', tipo: 'pagina', conteudo: '<p>oi</p>' }, 'a');
  const segredo = join(raiz, 'segredo.txt');
  writeFileSync(segredo, 'não leia');
  const plantar = (id: string, ficha: unknown) => {
    mkdirSync(join(a.pasta, id));
    writeFileSync(join(a.pasta, id, 'artefato.json'), typeof ficha === 'string' ? ficha : JSON.stringify(ficha));
    return join(a.pasta, id);
  };
  const ficha = { titulo: 'x', tipo: 'documento', arquivo: 'documento.md', autor: 'a', em: new Date().toISOString() };
  plantar('quebrado', '{');
  plantar('nulo', 'null');
  writeFileSync(join(plantar('foge', { ...ficha, arquivo: '../../../segredo.txt' }), 'documento.md'), 'x');
  symlinkSync(segredo, join(plantar('atalho', ficha), 'documento.md'));
  symlinkSync(join(a.pasta, bom.id), join(a.pasta, 'pasta-atalho'));
  writeFileSync(join(a.pasta, 'solto'), 'x');
  assert.deepEqual(a.listar(), [bom]);
  for (const id of ['atalho', 'foge', 'pasta-atalho', '..', '../x', '/etc', 'quebrado']) {
    assert.throws(() => a.caminho(id), /não encontrado/, id);
    assert.throws(() => a.ler(id), /não encontrado/, id);
  }
  assert.throws(() => a.remover('pasta-atalho'), /pasta comum/);
  assert.throws(() => a.remover('..'), /inválido/);
  a.remover('atalho');
  assert.equal(readFileSync(segredo, 'utf8'), 'não leia');
  assert.equal(a.listar().length, 1);
});

test('link no lugar de .jonathan ou de artefatos não recebe nada', () => {
  for (const onde of ['.jonathan', join('.jonathan', 'artefatos')]) {
    const { raiz, a } = novo();
    const fora = mkdtempSync(join(tmpdir(), 'fora-'));
    if (onde !== '.jonathan') mkdirSync(join(raiz, '.jonathan'));
    symlinkSync(fora, join(raiz, onde));
    assert.throws(() => a.guardar({ titulo: 'x', tipo: 'documento', conteudo: 'x' }, 'a'), /pasta comum/);
    assert.throws(() => a.remover('qualquer'), /pasta comum/);
    assert.deepEqual(a.listar(), []);
    assert.deepEqual(readdirSync(fora), []);
    rmSync(fora, { recursive: true });
  }
});

test('poda só as fotos mais antigas', () => {
  const { a } = novo();
  const doc = a.guardar({ titulo: 'Doc', tipo: 'documento', conteudo: 'x' }, 'a');
  const svg = a.guardar({ titulo: 'Desenho', tipo: 'imagem', conteudo: '<svg />' }, 'a');
  const fotos = [1, 2, 3, 4].map((n) => a.guardarImagem(`Foto ${n}`, PNG, 'a'));
  a.podar(2);
  assert.deepEqual(a.listar().map((x) => x.id), [fotos[3].id, fotos[2].id, svg.id, doc.id]);
  a.podar(0);
  assert.deepEqual(a.listar(), [svg, doc]);
});
