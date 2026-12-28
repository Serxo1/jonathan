import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Executor } from '../core/executor.ts';
import { Memorias } from '../core/memoria.ts';
import { Roteador } from '../core/modelos.ts';
import { Motor } from '../core/motor.ts';
import { CONFIG_PADRAO } from '../core/oficina.ts';
import type { Pedido, Provedor } from '../core/provedores/tipos.ts';
import { Recursos } from '../core/recursos.ts';
import type { Pagina } from '../core/roteiro.ts';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const pasta = () => mkdtempSync(join(tmpdir(), 'visual-'));
const espera = async (cond: () => boolean, oque: () => unknown, ms = 25_000) => {
  const fim = Date.now() + ms;
  while (!cond()) { if (Date.now() > fim) throw new Error(`tempo esgotado: ${JSON.stringify(oque()).slice(0, 3000)}`); await new Promise((r) => setTimeout(r, 15)); }
};

/** Um projeto de uma tela, com navegador falso. `notas`: o que o diretor de arte responde, em ordem. */
async function rodar(notas: (number | null)[]) {
  const dir = pasta(), dados = pasta();
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  git('init', '-q', '-b', 'main'); writeFileSync(join(dir, 'index.html'), '<h1>oi</h1>'); git('add', '-A'); git('commit', '-qm', 'i');
  const juizes: { provedor: string; prompt: string; fotos: boolean }[] = [], autores: Pedido[] = [], outros: string[] = [];
  const fazer = (id: 'claude' | 'agy'): Provedor => ({ id, nome: id, comando: id, executar: async (_c, p) => {
    if (p.prompt.includes('<conversa>')) return { dados: { resposta: 'ok', perguntas: [], decisoes: [], plano: { objetivo: 'o', tarefas: [{ id: 'A', titulo: 'tela', descricao: 'd', setor: 'Interface', agente: 'implementador', tipo: 'implementacao', dependeDe: [], criterios: [], editaArquivos: true }] } } };
    if (p.prompt.startsWith('Escreva roteiros')) return { dados: { obsoletos: [], roteiros: [{ id: 'ver', titulo: 'Ver a tela', passos: [{ acao: 'conferir', alvo: 'h1', espera: 'visivel' }] }] } };
    if (p.prompt.startsWith('Você é diretor de arte')) {
      const arquivos = [...p.prompt.matchAll(/^- (\.jonathan\/olhar\/\S+)$/gm)].map((x) => x[1]);
      juizes.push({ provedor: id, prompt: p.prompt, fotos: arquivos.length === 2 && arquivos.every((a) => readFileSync(join(p.cwd, a)).subarray(0, 4).equals(PNG.subarray(0, 4))) });
      const nota = notas[Math.min(juizes.length, notas.length) - 1];
      return { dados: nota === null ? {} : { nota, resumo: 'r', problemas: [{ onde: 'foto 1', descricao: 'vazio demais', correcao: 'use colunas' }] } };
    }
    if (p.prompt.startsWith('Revise o que')) return { dados: { aprovado: true, resumo: 'código bom', problemas: [] } };
    if (!p.prompt.includes('Você recebeu a tarefa')) { outros.push(p.prompt.slice(0, 60)); throw new Error('sem resposta'); }
    autores.push(p);
    writeFileSync(join(p.cwd, 'index.html'), `<h1>versão ${autores.length}</h1>`); p.aoAlterar('index.html');
    return { dados: { status: 'concluida', resumo: 'feito', entregas: [], pendencias: [] } };
  } });
  const nada = async () => {};
  const abrirPagina = async (): Promise<Pagina> => ({ abrir: nada, clicar: nada, escrever: nada, escolher: nada, tecla: nada, esperar: nada, recarregar: nada, tamanho: nada, fechar: nada, visivel: async () => true, texto: async () => 'x', foto: async () => PNG, tela: async () => 'h1', erros: () => [] });
  const motor = new Motor({ id: 'w', nome: 'w', pasta: dir }, {
    executor: new Executor({ claude: fazer('claude'), agy: fazer('agy') }, new Roteador(), () => '/bin/true'), abrirPagina,
    recursos: new Recursos({ medir: async () => ({ cpu: 0, memoriaLivre: 1 }), nucleos: 8, memoriaGb: 64, intervalo: 2 }),
    equipeInicial: join(import.meta.dirname, '../agents'), dados, pessoais: new Memorias(join(dados, 'memoria'), 'pessoal', {}), avisar() {},
  });
  motor.estado.config = { ...CONFIG_PADRAO, maxRodadas: 4 };
  await motor.pronto; await motor.conversar('vai'); await motor.aprovarPlano(motor.estado.mensagens.at(-1)!.id);
  const [t] = motor.estado.tarefas;
  await espera(() => t.status === 'concluida' || t.status === 'atencao', () => [t.status, t.motivo, t.ciclo?.historico]);
  motor.fechar();
  return { t, juizes, autores, outros, dir, git, motor };
}

test('visual fraco volta com a crítica, e o juiz é de outra família', { timeout: 40_000 }, async () => {
  const r = await rodar([5, 8]);
  assert.deepEqual([r.t.status, r.t.agente, r.t.tipo, r.t.familia, r.autores.length, r.t.ciclo!.parecer!.visual], ['concluida', 'frontend', 'interface', 'claude', 2, 8]);
  assert.ok(r.juizes.every((j) => j.provedor === 'agy' && j.fotos));
  assert.ok(!r.outros.some((o) => o.startsWith('Um erro chegou')), 'gosto não vira trava de código');
  assert.match(r.autores[0].prompt, /## Visual[\s\S]*DESIGN\.md/);
  assert.match(r.autores[0].sistema, /olho de designer/);
  assert.match(r.autores[1].prompt, /use colunas/);
  assert.ok(existsSync(join(r.dir, '.jonathan/agentes/frontend.md')));
  assert.ok(!r.git('ls-tree', '-r', '--name-only', r.motor.estado.planos![0].branch).includes('olhar'));
});

test('visual que não melhora segue depois de duas devoluções, com a nota à mostra', { timeout: 40_000 }, async () => {
  const r = await rodar([3]);
  assert.deepEqual([r.t.status, r.autores.length, r.t.ciclo!.parecer!.visual, r.t.ciclo!.parecer!.visualFraco], ['concluida', 3, 3, true]);
});

test('avaliador que não responde não trava a tarefa, e a tela diz que ninguém avaliou', { timeout: 40_000 }, async () => {
  const r = await rodar([null]);
  assert.deepEqual([r.t.status, r.t.ciclo!.parecer!.semVisual, r.t.ciclo!.parecer!.resumo], ['concluida', 'o avaliador não respondeu', 'código bom']);
});
