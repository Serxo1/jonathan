import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { conferirResposta } from '../core/arquiteto.ts';
import { BASES, blocoVisual, conferirEspecialistas } from '../core/especialistas.ts';
import { conferirOlhar, juntarPareceres, candidatosDaProva, provarVisual } from '../core/visual.ts';
import { Executor } from '../core/executor.ts';
import { Roteador, TABELA_PADRAO } from '../core/modelos.ts';
import { montarTabela } from '../core/setup.ts';
import { TIPOS_TAREFA, type AvaliacaoModelo, type ModeloDisponivel, type TarefaPlanejada } from '../core/tipos.ts';
import type { Provedor } from '../core/provedores/tipos.ts';

const EQUIPE = join(import.meta.dirname, '../agents');
const t = (id: string, x: Partial<TarefaPlanejada> = {}): TarefaPlanejada => ({ id, titulo: id, descricao: 'd', setor: 'Servidor', agente: 'implementador', tipo: 'implementacao', dependeDe: [], criterios: [], editaArquivos: true, ...x });
const resposta = (tarefas: TarefaPlanejada[], especialistas: unknown[] = []) => conferirResposta({ resposta: 'ok', plano: { objetivo: 'o', tarefas }, especialistas }, ['implementador', 'revisor'], [], EQUIPE).plano!;

test('especialistas: cada base existe, e a adaptação do projeto entra junto', () => {
  for (const base of BASES) {
    const [a] = conferirEspecialistas([{ nome: base, base, descricao: '', adaptacao: 'Usa a stack X.', motivo: 'm' }], EQUIPE, []);
    assert.ok(a.instrucoes.length > 800 && a.instrucoes.endsWith('## Neste projeto\n\nUsa a stack X.'), base);
    assert.ok(a.descricao);
  }
  const lista = conferirEspecialistas([{ nome: 'Regras de Imposto', base: 'propria', adaptacao: 'x'.repeat(220) }, { nome: 'curto', base: 'propria', adaptacao: 'x' }, { nome: 'arquiteto', base: 'backend' }, { nome: 'backend', base: 'backend' }], EQUIPE, ['backend']);
  assert.deepEqual(lista.map((a) => a.nome), ['regras-de-imposto']);
});

test('plano: as tarefas já saem para os especialistas criados na mesma resposta', () => {
  const p = resposta([t('A', { agente: 'Banco de Dados' }), t('B', { agente: 'frontend', tipo: 'interface' })], [{ nome: 'banco-de-dados', base: 'banco-de-dados', adaptacao: 'Postgres 17.' }, { nome: 'frontend', base: 'frontend', adaptacao: 'React.' }, { nome: 'infra', base: 'infra', adaptacao: '' }]);
  assert.deepEqual(p.tarefas.map((x) => x.agente), ['banco-de-dados', 'frontend']);
  assert.deepEqual(p.equipe!.map((e) => e.nome), ['banco-de-dados', 'frontend']); // infra não tinha tarefa
});

test('plano com tela sempre ganha frontend; sem tela, não', () => {
  const p = resposta([t('A', { setor: 'Interface' }), t('B')]);
  assert.deepEqual(p.tarefas.map((x) => [x.agente, x.tipo]), [['frontend', 'interface'], ['implementador', 'implementacao']]);
  assert.deepEqual(p.equipe!.map((e) => e.nome), ['frontend']);
  assert.equal(resposta([t('B')]).equipe, undefined);
  assert.throws(() => resposta([t('A', { agente: 'fulano' })]), /não existe/);
});

test('bloco visual: manda ler as skills de design instaladas', () => {
  const b = blocoVisual([{ nome: 'frontend-design', descricao: '' }, { nome: 'postgres', descricao: 'banco' }]);
  assert.ok(b.includes('skills/frontend-design/SKILL.md') && !b.includes('postgres') && b.includes('DESIGN.md'));
});

test('olhar: nota baixa reprova, e código e visual precisam aprovar', () => {
  const ruim = conferirOlhar({ nota: 5, resumo: 'vazio', problemas: [{ onde: 'foto 1', descricao: 'sobra espaço', correcao: 'use colunas' }] });
  assert.deepEqual([ruim.aprovado, ruim.visual, ruim.problemas[0].gravidade], [false, 5, 'media']);
  const bom = { aprovado: true, resumo: 'ok', problemas: [] };
  assert.equal(juntarPareceres(bom, ruim)!.aprovado, false);
  assert.equal(juntarPareceres(bom, conferirOlhar({ nota: 8, resumo: 'bom', problemas: [] }))!.aprovado, true);
  assert.equal(juntarPareceres(null, null), null);
  assert.throws(() => conferirOlhar({ nota: 'dez' }));
});

const m = (provedor: 'claude' | 'agy', modelo: string): ModeloDisponivel => ({ provedor, modelo, familia: modelo.startsWith('gemini') ? 'gemini' : 'claude', cota: provedor === 'claude' ? 'claude' : 'agy-gemini', nome: modelo });
test('prova: os juízes não veem nomes, e a nota da tela pesa mais que a da pesquisa', async () => {
  const modelos = [m('claude', 'opus'), m('agy', 'gemini-x-medium'), m('agy', 'gemini-x-high')];
  assert.deepEqual(candidatosDaProva(modelos).map((x) => x.modelo), ['opus', 'gemini-x-medium']);
  assert.deepEqual(candidatosDaProva(modelos, ['agy/gemini-x-high']).map((x) => x.modelo), ['gemini-x-high', 'opus']);
  const prompts: string[] = [];
  const fazer = (id: 'claude' | 'agy'): Provedor => ({ id, nome: id, comando: id, executar: async (_c, p) => {
    if (p.prompt.startsWith('Faça a tela')) return { dados: { html: `<html>${p.modelo}</html>` } };
    prompts.push(p.prompt);
    const { readFileSync } = await import('node:fs');
    // Quem fez aparece só dentro da foto falsa; o juiz descobre lendo o arquivo.
    return { dados: { notas: ['A', 'B'].map((letra) => ({ letra, comentario: 'c', nota: readFileSync(join(p.cwd, `juiz${id === 'claude' ? 1 : 2}-${letra}-celular.png`), 'utf8').includes('opus') ? 9 : 4 })) } };
  } });
  const executor = new Executor({ claude: fazer('claude'), agy: fazer('agy') }, new Roteador(), () => '/bin/true');
  const { mkdtempSync, readdirSync } = await import('node:fs');
  const pasta = mkdtempSync(join((await import('node:os')).tmpdir(), 'prova-'));
  const notas = await provarVisual(executor, modelos, pasta, new AbortController().signal, async (html) => ({ computador: Buffer.from(html), celular: Buffer.from(html) }));
  assert.deepEqual([notas.get('claude/opus')!.nota, notas.get('agy/gemini-x-medium')!.nota], [9, 4]);
  assert.equal(prompts.length, 2);
  assert.ok(prompts.every((p) => !/opus|gemini/i.test(p)));
  assert.deepEqual(readdirSync(pasta), []);
  const aval = modelos.map((x): AvaliacaoModelo => ({ provedor: x.provedor, modelo: x.modelo, custo: 3, resumo: '', fontes: [], notas: Object.fromEntries(TIPOS_TAREFA.map((k) => [k, x.modelo === 'opus' ? 6 : 9])), ...(notas.has(`${x.provedor}/${x.modelo}`) && { visual: { nota: notas.get(`${x.provedor}/${x.modelo}`)!.nota, comentario: '' } }) }));
  const tabela = montarTabela(modelos, aval, TABELA_PADRAO);
  assert.equal(tabela.interface[0].modelo, 'opus');
  assert.notEqual(tabela.implementacao[0].modelo, 'opus');
});

test('plano: a primeira tela vem antes das outras, sem criar círculo, e setor de dados não é tela', () => {
  const p = resposta([t('A', { tipo: 'interface', dependeDe: ['B'] }), t('B', { tipo: 'interface' }), t('C', { tipo: 'interface' }), t('D', { setor: 'Design do banco de dados' }), t('E', { setor: 'Interface de linha de comando' })]);
  assert.deepEqual(p.tarefas.map((x) => [x.id, x.agente, x.dependeDe.join()]), [['A', 'frontend', 'B'], ['B', 'frontend', ''], ['C', 'frontend', 'B'], ['D', 'implementador', ''], ['E', 'implementador', '']]);
});

test('plano: especialista mal descrito não derruba a resposta', () => {
  const p = resposta([t('A', { agente: 'pagamentos' })], [{ nome: 'pagamentos', base: 'propria', adaptacao: 'curto demais' }]);
  assert.deepEqual([p.tarefas[0].agente, p.equipe], ['implementador', undefined]);
});

test('tabela: quem não fez a prova de visual não passa à frente de quem fez', () => {
  const modelos = [m('claude', 'opus'), m('claude', 'sonnet'), m('agy', 'gemini-y-high')];
  const aval = modelos.map((x): AvaliacaoModelo => ({ provedor: x.provedor, modelo: x.modelo, custo: 2, resumo: '', fontes: [], notas: Object.fromEntries(TIPOS_TAREFA.map((k) => [k, x.modelo.startsWith('gemini') ? 9.5 : 8])), ...(x.provedor === 'claude' && { visual: { nota: x.modelo === 'opus' ? 7 : 5, comentario: '' } }) }));
  assert.equal(montarTabela(modelos, aval, TABELA_PADRAO).interface[0].modelo, 'opus');
});
