import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarMedidor, Recursos, SemFolego, type Medida } from '../core/recursos.ts';

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nunca = () => new AbortController().signal;
function montar(medida: Partial<Medida> = {}, o = {}) {
  const m: Medida = { cpu: 0.1, memoriaLivre: 0.8, ...medida };
  const r = new Recursos({ medir: async () => ({ ...m }), nucleos: 10, memoriaGb: 64, intervalo: 5, ...o });
  let vivos = 0, maximo = 0;
  const soltar: (() => void)[] = [];
  const abrir = (tipo: 'agente' | 'verificacao') => r.usar(tipo, nunca(), async (s) => {
    maximo = Math.max(maximo, ++vivos);
    try { await new Promise<void>((ok, nao) => { soltar.push(ok); s.addEventListener('abort', () => nao(new Error('abortado'))); }); return 'feito'; } finally { vivos--; }
  });
  return { r, m, abrir, soltar, vivos: () => vivos, maximo: () => maximo };
}

test('com folga, abre até o teto do ritmo e a fila anda quando alguém sai', async () => {
  const t = montar();
  const todos = Array.from({ length: 5 }, () => t.abrir('verificacao'));
  await dormir(80);
  assert.equal(t.vivos(), 3); // 10 núcleos no ritmo equilibrado
  assert.equal(t.r.estado().esperando, 2);
  while (t.soltar.length) { t.soltar.shift()!(); await dormir(20); }
  assert.deepEqual(await Promise.all(todos), Array(5).fill('feito'));
  assert.equal(t.maximo(), 3);
  t.r.fechar();
});

test('processador cheio, pouca memória, calor ou bateria baixa: mantém só uma verificação andando', async () => {
  for (const [medida, motivo] of [[{ cpu: 0.9 }, /Processador/], [{ memoriaLivre: 0.2 }, /memória/], [{ pressao: 'alerta' }, /memória/], [{ quente: true }, /quente/], [{ bateria: 0.1 }, /Bateria/]] as const) {
    const t = montar(medida);
    void t.abrir('verificacao'); void t.abrir('verificacao');
    await dormir(50);
    assert.equal(t.vivos(), 1);
    assert.match(t.r.estado().freio!, motivo);
    t.r.fechar();
  }
});

test('agentes são leves: um alerta de memória não os segura, memória realmente baixa sim', async () => {
  for (const [medida, esperado] of [[{ pressao: 'alerta', memoriaLivre: 0.34, cpu: 0.8 }, 3], [{ memoriaLivre: 0.12 }, 1]] as const) {
    const t = montar(medida);
    for (let i = 0; i < 3; i++) void t.abrir('agente');
    await dormir(60);
    assert.equal(t.vivos(), esperado);
    t.r.fechar();
  }
});

test('volta a abrir quando o computador alivia', async () => {
  const t = montar({ cpu: 0.99 });
  void t.abrir('agente'); void t.abrir('agente');
  await dormir(40);
  assert.equal(t.vivos(), 1);
  t.m.cpu = 0.2;
  await dormir(40);
  assert.equal(t.vivos(), 2);
  assert.equal(t.r.estado().freio, undefined);
  t.r.fechar();
});

test('memória crítica: não abre nada e solta a verificação mais nova, nunca a última nem um agente', async () => {
  const t = montar();
  const primeira = t.abrir('verificacao'); await dormir(20);
  const segunda = t.abrir('verificacao'); const agente = t.abrir('agente'); await dormir(30);
  assert.equal(t.vivos(), 3);
  t.m.memoriaLivre = 0.05;
  await assert.rejects(segunda, SemFolego);
  const outra = t.abrir('agente');
  await dormir(40);
  assert.equal(t.vivos(), 2);
  t.m.memoriaLivre = 0.9;
  await dormir(40);
  assert.equal(t.vivos(), 3);
  t.soltar.forEach((s) => s());
  assert.deepEqual(await Promise.all([primeira, agente, outra]), ['feito', 'feito', 'feito']);
  t.r.fechar();
});

test('cancelar na fila sai da fila sem ocupar vaga', async () => {
  const t = montar({ cpu: 0.99 });
  void t.abrir('agente'); await dormir(20);
  const c = new AbortController();
  const espera = t.r.usar('agente', c.signal, async () => 'não');
  c.abort();
  await assert.rejects(espera, /Cancelado/);
  assert.equal(t.r.estado().esperando, 0);
  t.r.fechar();
});

test('erro do trabalho chega inteiro e libera a vaga', async () => {
  const t = montar();
  const erro = new Error('quebrou');
  await assert.rejects(t.r.usar('agente', nunca(), async () => { throw erro; }), (e) => e === erro);
  assert.equal(t.r.estado().agentes, 0);
  t.r.fechar();
});

test('computador de 8 GB recebe tetos menores que um de 64 GB', () => {
  const tetos = (memoriaGb: number, ritmo: 'leve' | 'equilibrado' | 'maximo') => { const r = new Recursos({ nucleos: 8, memoriaGb, ritmo }); return [r.teto('agente'), r.teto('verificacao')]; };
  assert.deepEqual([tetos(8, 'leve'), tetos(8, 'equilibrado'), tetos(8, 'maximo'), tetos(64, 'maximo')], [[2, 1], [4, 2], [6, 2], [12, 4]]);
});

test('medidor real devolve valores plausíveis', async () => {
  const medir = criarMedidor();
  await dormir(120);
  const m = await medir();
  assert.ok(m.cpu >= 0 && m.cpu <= 1 && m.memoriaLivre > 0 && m.memoriaLivre <= 1, JSON.stringify(m));
});
