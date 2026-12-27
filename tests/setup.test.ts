import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as pausa } from 'node:timers/promises';
import { createContext, runInContext } from 'node:vm';
import { Executor } from '../core/executor.ts';
import { Roteador, TABELA_PADRAO } from '../core/modelos.ts';
import { ErroProvedor } from '../core/processo.ts';
import type { Pedido, Provedor } from '../core/provedores/tipos.ts';
import { chaveModelo, descobrirModelos, lerModelosAgy, montarTabela, pesquisarModelos, PROVAS, reduzirCandidatos, Setup, testarModelos } from '../core/setup.ts';
import { TIPOS_TAREFA, type AvaliacaoModelo, type EstadoSetup, type ModeloDisponivel } from '../core/tipos.ts';

const pasta = () => mkdtempSync(join(tmpdir(), 'jonathan-setup-'));
const SAIDA = 'Fetching available models...\n\ngemini-4-neon-high\tGemini Neon (High)\ngemini-4-neon-medium\tGemini Neon (Medium)\ngemini-4-neon-xhigh\tGemini Neon (XHigh)\n'
  + 'claude-opus-5-5-medium\tClaude Opus (Medium)\ngemini-4-orchestrator\tGemini Orchestrator\ngpt-oss-120b\tGPT OSS\n--flag\tarmadilha\nLogged in as someone\n';

type Fn = (p: Pedido, provedor: string) => unknown;
function montar(fn: Fn, comandos: Record<string, string> = { claude: '/bin/true' }) {
  const fazer = (id: 'claude' | 'agy'): Provedor => ({ id, nome: id, comando: id, executar: async (_c, p) => ({ dados: await fn(p, id) }) });
  return new Executor({ claude: fazer('claude'), agy: fazer('agy') }, new Roteador(), (c) => comandos[c] ?? null);
}
function agyFalso(corpo: string) {
  const caminho = join(pasta(), 'agy');
  writeFileSync(caminho, `#!/bin/sh\n${corpo}\n`);
  chmodSync(caminho, 0o755);
  return caminho;
}
const modelo = (modelo: string, provedor: 'claude' | 'agy' = 'claude'): ModeloDisponivel => {
  const familia = modelo.startsWith('gemini') ? 'gemini' : 'claude';
  return { provedor, modelo, familia, cota: provedor === 'claude' ? 'claude' : familia === 'gemini' ? 'agy-gemini' : 'agy-3p', nome: modelo };
};
const avaliacao = (m: ModeloDisponivel, nota: number, custo: number): AvaliacaoModelo =>
  ({ provedor: m.provedor, modelo: m.modelo, custo, resumo: 'r', fontes: [], notas: Object.fromEntries(TIPOS_TAREFA.map((t) => [t, nota])) as AvaliacaoModelo['notas'] });
const acertos = () => ({ respostas: PROVAS.map((p) => ({ id: p.id, resposta: p.resposta })) });
const pesquisa = (ids: string[]) => ({ avaliacoes: ids.map((id) => ({ id, notas: Object.fromEntries(TIPOS_TAREFA.map((t) => [t, 8])), custo: 2, resumo: 'bom', fontes: ['https://exemplo.com/a'] })) });
const ehProva = (p: Pedido) => p.prompt.startsWith('### ');

test('agy models: ignora ruído, orquestradores, outras famílias e ids perigosos', () => {
  assert.deepEqual(lerModelosAgy(SAIDA).map((m) => [m.modelo, m.familia, m.cota]), [
    ['gemini-4-neon-high', 'gemini', 'agy-gemini'], ['gemini-4-neon-medium', 'gemini', 'agy-gemini'],
    ['gemini-4-neon-xhigh', 'gemini', 'agy-gemini'], ['claude-opus-5-5-medium', 'claude', 'agy-3p'],
  ]);
  assert.deepEqual(lerModelosAgy('erro qualquer'), []);
});

test('descoberta: CLI ausente, com falha ou travada não é erro', async () => {
  assert.deepEqual(await descobrirModelos(() => null), []);
  const so = async (corpo: string, ms?: number) => (await descobrirModelos((c) => (c === 'agy' ? agyFalso(corpo) : null), ms)).length;
  assert.equal(await so("printf 'gemini-x-low\\tX\\n'"), 1);
  assert.equal(await so("printf 'gemini-x-low\\tX\\n'; exit 1"), 0);
  assert.equal(await so('exec sleep 5', 200), 0);
  assert.deepEqual((await descobrirModelos((c) => (c === 'claude' ? '/bin/true' : null))).map((m) => m.modelo), ['opus', 'sonnet', 'haiku']);
});

test('candidatos: descarta xhigh/none, limita a 12 e mantém todas as cotas', () => {
  const muitos = [...Array(10)].flatMap((_, i) => ['low', 'medium', 'high', 'xhigh', 'none'].map((e) => modelo(`gemini-${i}-${e}`, 'agy')));
  const r = reduzirCandidatos([modelo('opus'), ...muitos, modelo('claude-z-medium', 'agy')]);
  assert.equal(r.length, 12);
  assert.ok(r.every((m) => !/-(xhigh|none)$/.test(m.modelo)));
  assert.equal(new Set(r.map((m) => m.cota)).size, 3);
  assert.ok(r.slice(0, 12).filter((m) => m.modelo.endsWith('-medium')).length >= 10);
});

test('pesquisa: limita notas, descarta desconhecidos e fontes ruins, completa os que faltam', async () => {
  let visto: Pedido | undefined;
  const ex = montar((p) => {
    visto = p;
    return { avaliacoes: [
      { id: 'claude/opus', notas: { arquitetura: 99, revisao: -3, implementacao: 'x' }, custo: 40, resumo: 'ótimo', fontes: ['javascript:alert(1)', 'file:///etc/passwd', 'https://ok.dev/x', 'nada'] },
      { id: 'claude/inventado', notas: {}, custo: 1, resumo: '', fontes: [] },
    ] };
  });
  const r = await pesquisarModelos(ex, [modelo('opus'), modelo('sonnet')], pasta(), new AbortController().signal);
  assert.deepEqual(r.map((a) => a.modelo), ['opus', 'sonnet']);
  assert.deepEqual([r[0].notas.arquitetura, r[0].notas.revisao, r[0].notas.implementacao, r[0].custo], [10, 0, 5, 5]);
  assert.deepEqual(r[0].fontes, ['https://ok.dev/x']);
  assert.deepEqual([r[1].notas.escrita, r[1].custo], [5, 3]);
  assert.match(r[1].resumo, /Sem evidência/);
  assert.deepEqual([visto!.web, visto!.acesso], [true, 'leitura']);
  await assert.rejects(pesquisarModelos(montar(() => ({ avaliacoes: [] })), [modelo('opus')], pasta(), new AbortController().signal), /nenhum dos modelos/);
});

test('provas: o gabarito confere executando os trechos (escritos à mão, nunca por modelo)', async () => {
  const prova = (id: string) => PROVAS.find((p) => p.id === id)!;
  assert.ok(PROVAS.length >= 6 && PROVAS.length <= 8);
  const trecho = (id: string) => prova(id).enunciado.slice(prova(id).enunciado.indexOf('\n') + 1);
  const imprimir = async (id: string) => {
    const saida: string[] = [];
    runInContext(trecho(id), createContext({ console: { log: (x: unknown) => saida.push(String(x)) }, setTimeout, queueMicrotask }));
    await pausa(30);
    return saida.join();
  };
  assert.equal(await imprimir('ordem'), prova('ordem').resposta);
  assert.equal(await imprimir('saida'), prova('saida').resposta);

  const linhas = trecho('linha').split('\n').map((l) => l.replace(/^\d+ /, ''));
  const falha = (codigo: string) => {
    const busca = runInContext(`(${codigo})`, createContext({}));
    return [1, 2, 3, 4, 5, 6, 7, 8].some((n) => { const v = [...Array(n).keys()]; return v.some((x) => busca(v, x) !== x); });
  };
  assert.equal(prova('linha').resposta, '3');
  assert.ok(falha(linhas.join('\n')));
  assert.ok(!falha(linhas.map((l, i) => (i === 2 ? l.replace('<', '<=') : l)).join('\n')));

  const media = runInContext(`(${trecho('borda').split('\n')[0]})`, createContext({}));
  const casos: [string, number[], number][] = [['A', [], -1], ['B', [10], 10], ['C', [0, 0], 0], ['D', [-2, -4], -3]];
  assert.deepEqual(casos.filter(([, v, certo]) => media(v) !== certo).map(([l]) => l), [prova('borda').resposta]);

  const impares = [17, 4, 23, 8, 42, 15].filter((n) => n % 2).sort((a, b) => b - a);
  assert.equal(`#${impares.join(';')}#`, prova('restricao').resposta);

  const eventos = [...trecho('extracao').matchAll(/(\S+) pedido=(\S+) status=(\S+)(?: motivo=(\S+))?/g)];
  const pendentes = eventos.filter((e, i) => e[1] > '14:00' && e[4] === 'tempo' && !eventos.slice(i + 1).some((d) => d[2] === e[2] && d[3] === 'ok'));
  assert.deepEqual(pendentes.map((e) => e[2]), [prova('extracao').resposta]);
});

test('teste prático: corrige, pula cota e login sem abortar e roda no máximo 2 juntos', async () => {
  let juntos = 0, pico = 0;
  const ex = montar(async (p) => {
    pico = Math.max(pico, ++juntos);
    await pausa(10);
    juntos--;
    if (p.modelo === 'sonnet') throw new ErroProvedor('login', 'deslogado');
    if (p.modelo.startsWith('gemini')) throw new ErroProvedor('cota', 'acabou');
    if (p.modelo === 'haiku') return { respostas: [{ id: 'linha', resposta: 'Linha 3.' }, { id: 'borda', resposta: 'c)' }, { id: 'saida', resposta: '6' }] };
    return acertos();
  }, { claude: '/bin/true', agy: '/bin/true' });
  const m = [modelo('sonnet'), modelo('gemini-a', 'agy'), modelo('gemini-b', 'agy'), modelo('opus'), modelo('haiku')];
  const r = await testarModelos(ex, m, pasta(), new AbortController().signal);
  assert.deepEqual([...r.keys()].sort(), ['claude/haiku', 'claude/opus']);
  assert.deepEqual([r.get('claude/opus')!.acertos, r.get('claude/haiku')!.acertos, r.get('claude/opus')!.total], [PROVAS.length, 2, PROVAS.length]);
  assert.equal(pico, 2);
  const parado = new AbortController();
  parado.abort();
  await assert.rejects(testarModelos(ex, m, pasta(), parado.signal), /Cancelado/);
});

test('tabela: custo pesa nas tarefas simples, fallbacks cruzam cotas e revisão muda de família', () => {
  const m = [modelo('opus'), modelo('sonnet'), modelo('haiku'), modelo('gemini-n-high', 'agy'), modelo('gemini-n-low', 'agy'), modelo('claude-o-medium', 'agy')];
  const av = [avaliacao(m[0], 10, 5), avaliacao(m[1], 9, 2), avaliacao(m[2], 6, 1), avaliacao(m[3], 8.5, 2), avaliacao(m[4], 7, 1), avaliacao(m[5], 7, 4)];
  const t = montarTabela(m, av, TABELA_PADRAO);
  assert.deepEqual(t, montarTabela(m, av, TABELA_PADRAO));
  assert.equal(t.arquitetura[0].modelo, 'opus');
  assert.equal(t.arquitetura[0].esforco, 'high');
  assert.notEqual(t.simples[0].modelo, 'opus');
  assert.notEqual(t.revisao[0].familia, t.implementacao[0].familia);
  for (const tipo of TIPOS_TAREFA) {
    assert.ok(t[tipo].length >= 3 && t[tipo].length <= 4, tipo);
    assert.notEqual(t[tipo][0].cota, t[tipo][1].cota, tipo);
    assert.ok(t[tipo].every((o) => !('nome' in o) && !(o.provedor === 'agy' && o.esforco) && !(o.modelo === 'haiku' && o.esforco)));
  }
  // o teste prático derruba quem foi mal
  const testado = av.map((a) => ({ ...a, teste: { acertos: a.modelo === 'sonnet' ? 1 : 7, total: 7, segundos: 1 } }));
  assert.notEqual(montarTabela(m, testado, TABELA_PADRAO).implementacao[0].modelo, 'sonnet');
  assert.deepEqual(montarTabela([], [], TABELA_PADRAO), TABELA_PADRAO);
});

test('setup: avalia, salva, só propõe e recupera o resultado; arquivo ruim é ignorado', async () => {
  const dir = pasta();
  const arquivo = join(dir, 'setup.json');
  writeFileSync(arquivo, '{quebrado');
  const fases: string[] = [];
  const comandos = { claude: '/bin/true', agy: agyFalso("printf 'gemini-n-high\\tNeon\\n'") };
  const ids = ['claude/opus', 'claude/sonnet', 'claude/haiku', 'agy/gemini-n-high'];
  const ex = montar((p) => (ehProva(p) ? acertos() : pesquisa(ids)), comandos);
  const s = new Setup(ex, arquivo, join(dir, 'vazia'), (e: EstadoSetup) => fases.push(e.fase));
  assert.equal(s.estado.fase, 'parado');
  const primeira = s.avaliar(true);
  await assert.rejects(s.avaliar(false), /em andamento/);
  await primeira;
  assert.deepEqual([...new Set(fases)], ['descobrindo', 'pesquisando', 'testando', 'pronto']);
  assert.deepEqual(s.estado.avaliacoes.map(chaveModelo).sort(), [...ids].sort());
  assert.ok(s.estado.avaliacoes.every((a) => a.teste?.acertos === PROVAS.length));
  assert.ok(s.estado.proposta);
  assert.equal(ex.roteador.tabela, TABELA_PADRAO);
  assert.deepEqual(new Setup(ex, arquivo, dir, () => {}).estado, JSON.parse(readFileSync(arquivo, 'utf8')));

  writeFileSync(arquivo, JSON.stringify({ ...s.estado, proposta: { ...s.estado.proposta, simples: [{ provedor: 'agy', modelo: '--x', familia: 'gemini', cota: 'c' }] } }));
  assert.equal(new Setup(ex, arquivo, dir, () => {}).estado.proposta, undefined);
});

test('setup: falha e interrupção não apagam a proposta anterior', async () => {
  const dir = pasta();
  const arquivo = join(dir, 'sub', 'setup.json');
  let modo: 'ok' | 'falha' | 'trava' = 'ok';
  const ex = montar(async (p) => {
    if (modo === 'falha') throw new ErroProvedor('falha', 'quebrou');
    if (modo === 'trava') await new Promise((_, rejeitar) => p.sinal.addEventListener('abort', () => rejeitar(new Error('x'))));
    return pesquisa(['claude/opus']);
  });
  const s = new Setup(ex, arquivo, join(dir, 'vazia'), () => {});
  await s.avaliar(false);
  const { proposta } = s.estado;
  assert.ok(proposta && existsSync(arquivo));
  modo = 'falha';
  await s.avaliar(false);
  assert.deepEqual([s.estado.fase, s.estado.detalhe], ['erro', 'quebrou']);
  assert.deepEqual(s.estado.proposta, proposta);
  modo = 'trava';
  const rodando = s.avaliar(false);
  while (s.estado.fase !== 'pesquisando') await pausa(2);
  await pausa(10);
  s.parar();
  await rodando;
  assert.equal(s.estado.fase, 'parado');
  assert.deepEqual(s.estado.proposta, proposta);

  const semNada = new Setup(montar(() => null, {}), join(dir, 'outro.json'), join(dir, 'vazia'), () => {});
  await semNada.avaliar(false);
  assert.match(semNada.estado.detalhe, /Nenhum modelo/);
});
