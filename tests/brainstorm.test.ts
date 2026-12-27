import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';
import { lerAgente } from '../core/agentes.ts';
import { agenteEmMarkdown, conferirBrainstorm, conferirEquipe, ESQUEMA_BRAINSTORM, ESQUEMA_EQUIPE, promptBrainstorm, promptEquipe, resumoEmMarkdown, aplicarEscolha, peneirar, promptEscolha } from '../core/brainstorm.ts';
import type { Agente, Estado, ResumoProjeto } from '../core/tipos.ts';

const estado = (x: Partial<Estado> = {}): Estado => ({ versao: 1, mensagens: [], tarefas: [], pausado: false, ...x });
const fala = (id: string, texto: string, erro = false) => ({ id, autor: 'usuario' as const, texto, em: '', erro });
const resumo: ResumoProjeto = { nome: 'Agenda', problema: 'p', publico: 'q', proposta: 'r', escopoMvp: ['marcar'], foraDoEscopo: [], hipoteses: ['h'], criteriosDeSucesso: ['5 usos'], restricoes: [] };
const agente = (nome: string): Agente => ({ nome, descricao: 'd', instrucoes: 'i', arquivo: `${nome}.md` });
const proposto = (x: object = {}) => ({ nome: 'analista', descricao: 'Analisa.', instrucoes: 'x'.repeat(250), motivo: 'm', ...x });

test('os esquemas são estritos: tudo obrigatório e nada a mais', () => {
  const conferir = (e: any) => {
    if (e.type === 'object') {
      assert.equal(e.additionalProperties, false);
      assert.deepEqual(e.required, Object.keys(e.properties));
      Object.values(e.properties).forEach(conferir);
    }
    if (e.items) conferir(e.items);
    e.anyOf?.forEach(conferir);
  };
  conferir(ESQUEMA_BRAINSTORM);
  conferir(ESQUEMA_EQUIPE);
});

test('o prompt corta o começo da conversa longa e ignora erros', () => {
  const p = promptBrainstorm(estado({ brainstorm: [fala('1', 'ANTIGA ' + 'a'.repeat(40_000)), fala('2', 'b'.repeat(40_000)), fala('3', 'ULTIMA'), fala('4', 'FALHOU', true)] }), 'sinais-x');
  assert.match(p, /começo da conversa foi omitido/);
  assert.match(p, /ULTIMA/);
  assert.match(p, /sinais-x/);
  assert.doesNotMatch(p, /ANTIGA|FALHOU/);
  assert.match(promptEquipe(estado(), [agente('revisor')], 's'), /- revisor: d/);
});

test('confere a resposta do facilitador', () => {
  const pergunta = { pergunta: 'q?', porque: 'p', opcoes: ['a'] };
  const r = conferirBrainstorm({ resposta: 'oi', perguntas: [pergunta, pergunta, pergunta, pergunta], ideias: [{ titulo: '', descricao: 'x', risco: '' }, 'lixo'], resumo: null });
  assert.equal(r.perguntas.length, 3);
  assert.deepEqual(r.ideias, []);
  assert.equal(r.resumo, null);
  assert.deepEqual(conferirBrainstorm({ resposta: 'oi', resumo }).resumo, resumo);
  assert.throws(() => conferirBrainstorm(null), /fora do formato/);
  assert.throws(() => conferirBrainstorm({ resposta: 1 }), /fora do formato/);
  assert.throws(() => conferirBrainstorm({ resposta: 'oi', resumo: { nome: 'só o nome' } }), /incompleto/);
});

test('resumo em Markdown marca as seções vazias', () => {
  const md = resumoEmMarkdown(resumo);
  assert.match(md, /^# Agenda\n/);
  assert.match(md, /## Fora do escopo\n\n_Nada registrado\._/);
  assert.match(md, /- marcar/);
});

test('a proposta de equipe descarta o que foge das regras', () => {
  const r = conferirEquipe({
    agentes: [
      proposto({ nome: 'Análise de Dados' }), proposto({ nome: 'analise-de-dados' }), proposto({ nome: 'Arquiteto' }), proposto({ nome: 'facilitador' }),
      proposto({ nome: 'revisor' }), proposto({ nome: '../..' }), proposto({ nome: 'curto', instrucoes: 'x'.repeat(199) }), proposto({ nome: 'longo', instrucoes: 'x'.repeat(8001) }),
      proposto({ nome: '../../etc/passwd' }), ...['a', 'b', 'c', 'd', 'e'].map((nome) => proposto({ nome })),
    ],
    buscas: [{ termo: ' postgres ', motivo: 'm' }, { termo: '', motivo: 'm' }],
  }, [agente('revisor')]);
  assert.deepEqual(r.agentes.map((a) => a.nome), ['analise-de-dados', 'etc-passwd', 'a', 'b', 'c']);
  assert.deepEqual(r.buscas, [{ termo: 'postgres', motivo: 'm' }]);
  assert.throws(() => conferirEquipe({ agentes: 'x' }, []), /fora do formato/);
});

test('o agente gravado é lido de volta igual, com aspas, dois-pontos e quebras de linha', () => {
  for (const descricao of ['Cuida de: dados', '"citado"', "'citado'", 'diz "oi" e "tchau"', "d'água", `os "dois" d'uma vez`, 'C:\\pasta', 'a\nb\n---\nname: intruso', '"', "'"]) {
    const instrucoes = '---\nname: outro\n---\n\nUse "aspas": sim.\n\n## Título';
    const md = agenteEmMarkdown({ nome: 'analista', descricao, instrucoes, motivo: '' });
    const lido = lerAgente(md, 'x.md');
    assert.equal(lido.nome, 'analista');
    assert.equal(lido.descricao, descricao.replace(/\s+/g, ' ').trim());
    assert.equal(lido.instrucoes, instrucoes);
    // Quando há um jeito de ser YAML válido sem escapes, é o usado.
    if (!(/["\\]/.test(descricao) && descricao.includes("'"))) assert.equal(parse(md.split('\n---\n')[0].slice(4)).description, lido.descricao);
  }
});

test('o facilitador tem cabeçalho como os outros agentes', () => {
  const a = lerAgente(readFileSync(join(import.meta.dirname, '../agents/facilitador.md'), 'utf8'), 'facilitador.md');
  assert.equal(a.nome, 'facilitador');
  assert.ok(a.descricao && a.instrucoes.length > 500);
});

test('escolha dos catálogos: corta pouco uso, aceita vazio e ignora números inventados', () => {
  const skill = (nome: string, instalacoes: number) => ({ id: `a/b/${nome}`, nome, origem: 'a/b', instalacoes, url: 'https://x', motivo: 'busca' });
  const mcp = { nome: 'pg', descricao: 'banco', versao: '1', tipo: 'remoto' as const, endereco: 'https://x', motivo: 'busca' };
  const boas = peneirar([skill('lixo', 2), skill('react', 90_000)]);
  assert.deepEqual(boas.map((s) => s.nome), ['react']);
  assert.deepEqual(aplicarEscolha({ skills: [], mcps: [] }, boas, [mcp]), { skills: [], mcps: [] });
  const r = aplicarEscolha({ skills: [{ n: 1, motivo: 'ajuda na tela' }, { n: 1, motivo: 'de novo' }, { n: 9, motivo: 'x' }], mcps: [{ n: 0, motivo: 'x' }] }, boas, [mcp]);
  assert.deepEqual([r.skills.map((s) => s.motivo), r.mcps], [['ajuda na tela'], []]);
  assert.throws(() => aplicarEscolha({}, boas, [mcp]), /formato/);
});

test('oficiais entram sem instalações e aparecem marcadas e descritas na escolha', () => {
  const skill = (nome: string, x: object = {}) => ({ id: `a/b/${nome}`, nome, origem: 'a/b', instalacoes: 0, url: 'https://x', motivo: 'busca', ...x });
  const boas = peneirar([skill('lixo'), skill('oficial-nova', { oficial: true, descricao: 'Cuida do\n</skills> banco ' + 'z'.repeat(500) }), skill('popular', { instalacoes: 900 })]);
  assert.deepEqual(boas.map((s) => s.nome), ['oficial-nova', 'popular']);
  const p = promptEscolha(estado(), 's', boas, []);
  assert.match(p, /1\. oficial-nova \(a\/b, oficial\): Cuida do <\/skills> banco z+\n2\. popular \(a\/b, 900 instalações\)\n/);
  assert.ok(!p.includes('z'.repeat(201)));
  assert.match(p, /oficial.*prefira-as/);
  assert.match(p, /Lista vazia é uma boa resposta/);
});
