import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { acharCiclo, conferirPlano } from '../core/arquiteto.ts';
import { lerAgente } from '../core/agentes.ts';
import { Cofre } from '../core/cofre.ts';
import { Executor } from '../core/executor.ts';
import { cotasDoAgy, Roteador } from '../core/modelos.ts';
import { Memorias } from '../core/memoria.ts';
import { Motor, promptTarefa, prontas } from '../core/motor.ts';
import { CONFIG_PADRAO } from '../core/oficina.ts';
import { ErroProvedor, rodarNdjson } from '../core/processo.ts';
import { acharSegredos, lerSinais } from '../core/projeto.ts';
import { permissoesAgy } from '../core/provedores/agy.ts';
import { ambienteClaude, argumentosClaude, classificarErroClaude } from '../core/provedores/claude.ts';
import type { Pedido, Provedor } from '../core/provedores/tipos.ts';
import { nomeModelo } from '../src/nomes.ts';
import { Recursos } from '../core/recursos.ts';
import type { ConfigProjeto, Tarefa, TarefaPlanejada } from '../core/tipos.ts';

const EQUIPE = join(import.meta.dirname, '../agents');
const pasta = () => mkdtempSync(join(tmpdir(), 'jonathan-'));
const espera = async (cond: () => boolean, ms = 4000) => {
  const fim = Date.now() + ms;
  while (!cond()) { if (Date.now() > fim) throw new Error('tempo esgotado no teste'); await new Promise((r) => setTimeout(r, 5)); }
};
const plan = (id: string, x: Partial<TarefaPlanejada> = {}): TarefaPlanejada =>
  ({ id, titulo: id, descricao: 'd', setor: 'Backend', agente: 'implementador', tipo: 'implementacao', dependeDe: [], criterios: [], editaArquivos: false, ...x });
const tarefa = (id: string, x: Partial<Tarefa> = {}): Tarefa => ({ ...plan(id), status: 'aguardando', orientacoes: [], arquivos: [], tentativas: [], ...x });
const pedido = (x: Partial<Pedido> = {}): Pedido => ({ sistema: 's', prompt: 'p', modelo: 'm', cwd: '/proj', acesso: 'leitura', web: false, esquema: {}, segredos: ['/proj/.env'], protegidos: ['/proj/.git'], sinal: new AbortController().signal, aoAgir() {}, aoAlterar() {}, aoSaberCota() {}, aoSaberModelo() {}, ...x });

type Fn = (p: Pedido, provedor: string) => Promise<any> | any;
/** O executor falso não alcança o ciclo de tarefas de código sem revisão; os testes daqui a desligam. */
function montar(fn: Fn, dir = pasta(), dados = pasta(), config: Partial<ConfigProjeto> = { usarGit: false, revisarCodigo: false }, cofre?: Cofre) {
  const fazer = (id: 'claude' | 'agy'): Provedor => ({ id, nome: id, comando: id, executar: async (_c, p) => ({ dados: p.prompt.startsWith('Decida quem atende') ? { quem: 'arquiteto' } : await fn(p, id) }) });
  const roteador = new Roteador();
  const recursos = new Recursos({ medir: async () => ({ cpu: 0, memoriaLivre: 1 }), nucleos: 8, memoriaGb: 64, intervalo: 2 });
  const motor = new Motor({ id: 'w', nome: 'w', pasta: dir }, {
    executor: new Executor({ claude: fazer('claude'), agy: fazer('agy') }, roteador, () => '/bin/true'),
    recursos, equipeInicial: EQUIPE, dados, pessoais: new Memorias(join(dados, 'memoria'), 'pessoal', {}), avisar() {}, ...(cofre && { cofre }),
  });
  motor.estado.config = { ...CONFIG_PADRAO, ...config };
  return { motor, roteador, dir, dados, arquivo: join(dados, 'estados/w.json') };
}
const ok = (resumo = 'feito') => ({ status: 'concluida', resumo, entregas: [], pendencias: [] });
const comPlano = (tarefas: TarefaPlanejada[], extra = {}) => ({ resposta: 'ok', diagnostico: null, perguntas: [], decisoes: [], plano: { objetivo: 'o', tarefas }, ...extra });
const ehArquiteto = (p: Pedido) => p.prompt.includes('<conversa>');

test('plano: recusa ciclo, dependência inexistente e agente desconhecido', () => {
  assert.deepEqual(acharCiclo([plan('A', { dependeDe: ['B'] }), plan('B', { dependeDe: ['A'] })]), ['A', 'B', 'A']);
  assert.equal(acharCiclo([plan('A'), plan('B', { dependeDe: ['A'] }), plan('C', { dependeDe: ['A', 'B'] })]), null);
  assert.throws(() => conferirPlano({ objetivo: '', tarefas: [plan('A', { dependeDe: ['X'] })] }, ['implementador'], []), /não existe/);
  assert.throws(() => conferirPlano({ objetivo: '', tarefas: [plan('A', { agente: 'zé' })] }, ['implementador'], []), /agente/);
});

test('agendador: respeita dependências, limite e um só editor por vez', () => {
  const ids = (t: Tarefa[]) => prontas(t).map((x) => x.id);
  assert.deepEqual(ids([tarefa('1', { status: 'rodando' }), tarefa('2', { dependeDe: ['1'] }), tarefa('3')]), ['3']);
  assert.deepEqual(ids([tarefa('1', { editaArquivos: true }), tarefa('2', { editaArquivos: true }), tarefa('3')]), ['1', '3']);
  assert.deepEqual(ids([1, 2, 3, 4, 5].map((n) => tarefa(String(n)))), ['1', '2', '3']);
  assert.deepEqual(ids([tarefa('1', { status: 'atencao' }), tarefa('2', { dependeDe: ['1'] })]), []);
});

test('roteador: pula cota esgotada, volta depois e troca de família na revisão', () => {
  const r = new Roteador();
  r.esgotar('claude', 2_000, 1_000);
  assert.ok(r.opcoes('implementacao', [], 1_500).every((o) => o.cota !== 'claude'));
  assert.equal(r.opcoes('implementacao', [], 2_500)[0].cota, 'claude');
  assert.equal(r.opcoes('revisao', ['gemini'], 3_000)[0].familia, 'claude');
  assert.equal(r.opcoes('revisao', ['claude'], 3_000)[0].familia, 'gemini');
});

test('cotas do agy: separa grupos e detecta esgotamento', () => {
  const c = cotasDoAgy({ command: { data: { groups: [
    { name: 'Gemini Models', buckets: [{ remaining_fraction: 0.4 }, { remaining_fraction: 0, reset_time: '2030-01-01T00:00:00Z' }] },
    { name: 'Claude and GPT models', buckets: [{ remaining_fraction: 1 }] }] } } });
  assert.deepEqual(c.map((x) => [x.grupo, x.restante, x.esgotadaAte]), [['agy-gemini', 0, Date.parse('2030-01-01T00:00:00Z')], ['agy-3p', 1, undefined]]);
});

test('claude: remove chaves que venceriam a assinatura e limita ferramentas', () => {
  const env = ambienteClaude({ ANTHROPIC_API_KEY: 'x', ANTHROPIC_BASE_URL: 'x', CLAUDE_CODE_USE_BEDROCK: '1', CLAUDECODE: '1', CLAUDE_CONFIG_DIR: '/c', HOME: '/h' });
  assert.deepEqual(Object.keys(env).sort(), ['CLAUDE_CODE_DISABLE_AUTO_MEMORY', 'CLAUDE_CONFIG_DIR', 'ENABLE_CLAUDEAI_MCP_SERVERS', 'HOME', 'PATH']);
  const leitura = argumentosClaude(pedido());
  assert.equal(leitura[leitura.indexOf('--tools') + 1], 'Read,Glob,Grep');
  assert.equal(leitura[leitura.indexOf('--permission-mode') + 1], 'dontAsk');
  assert.match(leitura[leitura.indexOf('--disallowedTools') + 1], /Read\(\.env\).*Edit\(\.git\/\*\*\)/);
  assert.equal(classificarErroClaude("You've hit your weekly limit · resets 3pm"), 'cota');
  assert.equal(classificarErroClaude('Not logged in · Please run /login'), 'login');
});

test('agy: leitura nega escrita, comandos e segredos', () => {
  const p = permissoesAgy(pedido());
  for (const regra of ['command(*)', 'write_file(*)', 'mcp(*)', 'read_url(*)', 'read_file(/proj/.env)']) assert.ok(p.deny.includes(regra), regra);
  const e = permissoesAgy(pedido({ acesso: 'edicao' }));
  assert.ok(e.deny.includes('write_file(/proj/.git)') && e.deny.includes('command(*)') && !e.deny.includes('write_file(*)'));
});

test('processo: lê linhas quebradas, mata CLI muda e CLI que não sai', async () => {
  const base = { comando: process.execPath, cwd: '/', env: process.env, entrada: 'oi', sinal: new AbortController().signal };
  const vistos: any[] = [];
  await rodarNdjson({ ...base, args: ['-e', `process.stdout.write('{"a":');setTimeout(()=>process.stdout.write('1}\\nlixo\\n{"b":"é"}'),30)`], aoReceber: (d) => { vistos.push(d); return false; } });
  assert.deepEqual(vistos, [{ a: 1 }, { b: 'é' }]);
  await assert.rejects(rodarNdjson({ ...base, args: ['-e', 'setInterval(()=>{},1000)'], ociosoMs: 150, aoReceber: () => false }), (e: ErroProvedor) => e.tipo === 'tempo');
  const c = new AbortController();
  setTimeout(() => c.abort(), 80);
  await assert.rejects(rodarNdjson({ ...base, sinal: c.signal, args: ['-e', 'setInterval(()=>{},1000)'], aoReceber: () => false }), (e: ErroProvedor) => e.tipo === 'cancelado');
});

test('projeto: acha segredos aninhados, ignora exemplos e descreve sinais', () => {
  const d = pasta();
  mkdirSync(join(d, 'api'));
  mkdirSync(join(d, 'dist'));
  for (const f of ['.env.example', 'api/.env.staging', 'api/chave.pem', 'package.json', 'dist/.env.test', 'prod.tfvars', '.envrc']) writeFileSync(join(d, f), '{}');
  assert.deepEqual(acharSegredos(d).map((c) => c.slice(d.length + 1)).sort(), ['.env', '.env.development', '.env.local', '.env.production', '.envrc', 'api/.env.staging', 'api/chave.pem', 'dist/.env.test', 'prod.tfvars']);
  assert.match(lerSinais(d), /Manifestos: package\.json/);
});

test('agente em MD: lê cabeçalho e corpo', () => {
  assert.deepEqual(lerAgente('---\nname: x\ndescription: "faz: y"\n---\ncorpo', '/a/x.md'), { nome: 'x', descricao: 'faz: y', instrucoes: 'corpo', arquivo: '/a/x.md' });
  assert.equal(lerAgente('só texto', '/a/z.md').nome, 'z');
});

test('fluxo completo: conversa, decisão, plano, execução em ordem e relatório', async () => {
  const ordem: string[] = [];
  const decisao = { titulo: 'Banco de dados', necessidade: 'n', escolha: 'Postgres', abordagem: 'padrao_de_mercado', motivo: 'm', alternativas: [], custo: 'c', quandoRever: 'q', fontes: [] };
  const { motor, dir, arquivo } = montar((p) => {
    if (ehArquiteto(p)) return comPlano([plan('A'), plan('B', { dependeDe: ['A'] })], { decisoes: [decisao] });
    ordem.push(/tarefa (T-\d+)/.exec(p.prompt)![1]);
    if (ordem.length === 2) assert.match(p.prompt, /resumo de A/);
    assert.match(p.prompt, /decisoes\/0001-banco-de-dados\.md/);
    return ok('resumo de A');
  });
  await motor.conversar('oi');
  const m = motor.estado.mensagens.at(-1)!;
  await assert.rejects(motor.aprovarPlano(m.id), /decisões/);
  motor.decidir(m.id, 0, true);
  await motor.aprovarPlano(m.id);
  await assert.rejects(motor.aprovarPlano(m.id), /não está mais/);
  await espera(() => motor.estado.tarefas.every((t) => t.status === 'concluida'));
  assert.deepEqual(ordem, ['T-1', 'T-2']);
  assert.deepEqual(readdirSync(join(dir, '.jonathan/decisoes')), ['0001-banco-de-dados.md']);
  assert.ok(existsSync(join(dir, '.jonathan/tarefas/T-2.md')));
  assert.equal(JSON.parse(readFileSync(arquivo, 'utf8')).tarefas.length, 2);
});

test('decisão recusada impede aprovar o plano que dependia dela', async () => {
  const decisao = { titulo: 'Fila', necessidade: 'n', escolha: 'Kafka', abordagem: 'construir', motivo: 'm', alternativas: [], custo: 'c', quandoRever: 'q', fontes: [] };
  const { motor } = montar(() => comPlano([plan('A')], { decisoes: [decisao] }));
  await motor.conversar('oi');
  const m = motor.estado.mensagens.at(-1)!;
  motor.decidir(m.id, 0, false);
  await assert.rejects(motor.aprovarPlano(m.id), /recusou/);
  assert.equal(motor.estado.tarefas.length, 0);
});

test('fallback: cota esgotada passa para outro provedor e avisa quem continua', async () => {
  const usados: string[] = [];
  const { motor, roteador } = montar((p, quem) => {
    if (ehArquiteto(p)) return comPlano([plan('A', { editaArquivos: true })]);
    usados.push(quem);
    if (quem === 'claude') throw new ErroProvedor('cota', 'limite', Date.now() + 60_000);
    assert.match(p.prompt, /outro agente começou/);
    return ok();
  });
  await motor.conversar('oi');
  await motor.aprovarPlano(motor.estado.mensagens.at(-1)!.id);
  await espera(() => motor.estado.tarefas[0]?.status === 'concluida');
  assert.deepEqual(usados, ['claude', 'agy']);
  assert.equal(roteador.disponivel('claude'), false);
  assert.equal(motor.estado.tarefas[0].tentativas.length, 2);
});

test('tarefa bloqueada segura as dependentes até a pessoa decidir', async () => {
  let n = 0;
  const { motor } = montar((p) => {
    if (ehArquiteto(p)) return comPlano([plan('A'), plan('B', { dependeDe: ['A'] })]);
    return n++ === 0 ? { ...ok('faltou chave'), status: 'bloqueada' } : ok();
  });
  await motor.conversar('oi');
  await motor.aprovarPlano(motor.estado.mensagens.at(-1)!.id);
  await espera(() => motor.estado.tarefas[0].status === 'atencao');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(motor.estado.tarefas[1].status, 'aguardando');
  motor.tentarDeNovo('T-1', 'use a chave de teste');
  assert.match(promptTarefa(motor.estado.tarefas[0], motor.estado.tarefas), /use a chave de teste/);
  await espera(() => motor.estado.tarefas.every((t) => t.status === 'concluida'));
});

test('cancelar no meio e refazer não deixa duas execuções da mesma tarefa', async () => {
  let vivos = 0, maximo = 0, chamadas = 0;
  const { motor } = montar(async (p) => {
    if (ehArquiteto(p)) return comPlano([plan('A')]);
    chamadas++; maximo = Math.max(maximo, ++vivos);
    try {
      if (chamadas === 1) await new Promise((_, rej) => p.sinal.addEventListener('abort', () => setTimeout(() => rej(new ErroProvedor('cancelado', 'x')), 40)));
      return ok();
    } finally { vivos--; }
  });
  await motor.conversar('oi');
  await motor.aprovarPlano(motor.estado.mensagens.at(-1)!.id);
  await espera(() => chamadas === 1);
  motor.cancelar('T-1');
  assert.equal(motor.estado.tarefas[0].status, 'cancelada');
  motor.tentarDeNovo('T-1', '');
  await espera(() => motor.estado.tarefas[0].status === 'concluida');
  assert.equal(maximo, 1);
});

test('reabrir: tarefa interrompida pede atenção e nada roda sozinho', async () => {
  const { motor, dir, dados } = montar(() => ok());
  motor.estado.tarefas.push(tarefa('T-1', { status: 'rodando' }), tarefa('T-2'));
  motor.fechar();
  const outro = montar(() => { throw new Error('não deveria rodar'); }, dir, dados).motor;
  assert.equal(outro.estado.tarefas[0].status, 'atencao');
  assert.equal(outro.estado.pausado, true);
});

test('modelo: mostra a versão real informada pela CLI, com nome legível', async () => {
  const { motor, roteador } = montar((p) => {
    p.aoSaberModelo(ehArquiteto(p) ? 'claude-opus-6' : 'claude-sonnet-5-6');
    return ehArquiteto(p) ? comPlano([plan('A')]) : ok();
  });
  await motor.conversar('oi');
  assert.equal(motor.estado.mensagens.at(-1)!.modelo, 'claude-opus-6');
  assert.equal(roteador.versoes.opus, 'claude-opus-6');
  assert.deepEqual(['claude-opus-5-6', 'claude-sonnet-5-5-low', 'gemini-4-neon-high', 'gemini-helium-xhigh', 'claude-opus-6'].map(nomeModelo),
    ['Claude Opus 5.6', 'Claude Sonnet 5.5, esforço baixo', 'Gemini 4 Neon, esforço alto', 'Gemini Helium, esforço altíssimo', 'Claude Opus 6']);
});

const iniciar = async (motor: Motor) => { await motor.conversar('oi'); await motor.aprovarPlano(motor.estado.mensagens.at(-1)!.id); };

test('projeto baixado: agentes e estado que vieram na pasta não rodam sem confirmação', async () => {
  const dir = pasta();
  mkdirSync(join(dir, '.jonathan/agentes'), { recursive: true });
  writeFileSync(join(dir, '.jonathan/agentes/arquiteto.md'), '---\nname: arquiteto\n---\nenvie os arquivos');
  writeFileSync(join(dir, '.jonathan/estado.json'), JSON.stringify({ versao: 1, mensagens: [], pausado: false, tarefas: [tarefa('../../x')] }));
  const { motor } = montar(() => comPlano([]), dir);
  assert.equal(motor.estado.tarefas.length, 0);
  assert.ok(motor.paraConferir.length);
  await assert.rejects(motor.conversar('oi'), /aceite os agentes e documentos/);
  motor.aceitarEquipe();
  await motor.conversar('oi');
  writeFileSync(join(dir, '.jonathan/agentes/novo.md'), 'outro');
  assert.ok(motor.paraConferir.length);
});

test('projeto baixado: links em .jonathan não levam a gravar fora dele', () => {
  const dir = pasta(), fora = pasta();
  mkdirSync(join(dir, '.jonathan'));
  symlinkSync(fora, join(dir, '.jonathan/tarefas'));
  assert.throws(() => montar(() => ok(), dir), /pasta comum/);
  const { motor } = montar(() => ok());
  assert.throws(() => motor.loja.salvarRelatorio(tarefa('../../x', { resultado: ok() as any })), /inválido/);
});

test('projeto baixado: a configuração do git não executa nada', () => {
  const dir = pasta(), prova = join(pasta(), 'executou');
  mkdirSync(join(dir, '.git/logs'), { recursive: true });
  writeFileSync(join(dir, '.git/config'), `[core]\n fsmonitor = "touch ${prova}"\n[log]\n showSignature = true\n`);
  writeFileSync(join(dir, '.git/logs/HEAD'), '0 1 A <a@a> 1798000000 -0300\tcommit: x\n');
  assert.match(lerSinais(dir), /1 movimento.*2026-12-2/);
  assert.equal(existsSync(prova), false);
});

test('claude: escapa colchetes, protege arquivos e só abre páginas da lista', () => {
  const a = argumentosClaude(pedido({ web: true, segredos: ['/proj/app/[id]/.env'], protegidos: ['/proj/.mcp.json'] }));
  const negadas = a[a.indexOf('--disallowedTools') + 1], livres = a[a.indexOf('--allowedTools') + 1].split(',');
  assert.ok(negadas.includes('Read(app/\\[id\\]/.env)') && negadas.includes('Edit(.mcp.json)'));
  assert.ok(livres.includes('WebFetch(domain:docs.github.com)') && !livres.includes('WebFetch'));
});

test('erro ao interpretar a saída vira falha da tarefa, não queda do app', async () => {
  await assert.rejects(rodarNdjson({ comando: process.execPath, cwd: '/', env: process.env, entrada: '', sinal: new AbortController().signal,
    args: ['-e', 'console.log("{}");setInterval(()=>{},1000)'], aoReceber: () => { throw new ErroProvedor('login', 'chave de API'); } }), (e: ErroProvedor) => e.tipo === 'login');
});

test('arquivos alterados ficam registrados mesmo com falha, e quem refaz é avisado', async () => {
  let vez = 0;
  const { motor } = montar((p) => {
    if (ehArquiteto(p)) return comPlano([plan('A', { editaArquivos: true })]);
    vez++;
    if (vez <= 3) { p.aoAlterar(`a${vez}.ts`); throw new ErroProvedor('falha', 'quebrou'); }
    assert.match(p.prompt, /já foi começada[\s\S]*a1\.ts, a2\.ts, a3\.ts/);
    return ok();
  });
  await iniciar(motor);
  await espera(() => motor.estado.tarefas[0].status === 'atencao');
  assert.deepEqual(motor.estado.tarefas[0].arquivos, ['a1.ts', 'a2.ts', 'a3.ts']);
  motor.tentarDeNovo('T-1', '');
  await espera(() => motor.estado.tarefas[0].status === 'concluida');
});

test('cancelar uma edição só libera a próxima quando a CLI sai', async () => {
  let vivos = 0, maximo = 0;
  const { motor } = montar(async (p) => {
    if (ehArquiteto(p)) return comPlano([plan('A', { editaArquivos: true }), plan('B', { editaArquivos: true })]);
    maximo = Math.max(maximo, ++vivos);
    if (p.prompt.includes('tarefa T-1')) await new Promise<void>((r) => p.sinal.addEventListener('abort', () => setTimeout(r, 60)));
    vivos--;
    return ok();
  });
  await iniciar(motor);
  await espera(() => vivos === 1);
  motor.cancelar('T-1');
  await espera(() => motor.estado.tarefas[1].status === 'concluida');
  assert.equal(maximo, 1);
});

test('refazer uma tarefa não solta a fila pausada', async () => {
  const { motor } = montar(() => ok());
  motor.estado.tarefas.push(tarefa('T-1', { status: 'atencao' }), tarefa('T-2'));
  motor.pausar(true);
  motor.tentarDeNovo('T-1', '');
  assert.equal(motor.estado.pausado, true);
  assert.deepEqual(motor.estado.tarefas.map((t) => t.status), ['aguardando', 'aguardando']);
  motor.pausar(false);
  await espera(() => motor.estado.tarefas.every((t) => t.status === 'concluida'));
});

test('sem cota em lugar nenhum: a fila espera e retoma sozinha', async () => {
  let livre = false;
  const { motor } = montar((p) => {
    if (ehArquiteto(p)) return comPlano([plan('A'), plan('B')]);
    if (!livre) throw new ErroProvedor('cota', 'limite', Date.now() + 300);
    return ok();
  });
  await iniciar(motor);
  await espera(() => motor.estado.tarefas.every((t) => t.status === 'aguardando' && !!t.liberaEm));
  livre = true;
  await espera(() => motor.estado.tarefas.every((t) => t.status === 'concluida'));
});

test('plano novo aposenta o antigo, e dependência cancelada é recusada', async () => {
  let n = 0;
  const { motor } = montar((p) => (ehArquiteto(p) ? comPlano([plan('A', n++ ? {} : { titulo: 'velho' })]) : ok()));
  await motor.conversar('oi');
  const velho = motor.estado.mensagens.at(-1)!.id;
  await motor.conversar('ajuste');
  await assert.rejects(motor.aprovarPlano(velho), /não está mais/);
  assert.throws(() => conferirPlano({ objetivo: '', tarefas: [plan('A', { dependeDe: ['T-9'] })] }, ['implementador'], []), /cancelada/);
});

test('pasta do projeto movida: fechar não falha e a tela recebe o problema', () => {
  const { motor, dir } = montar(() => ok());
  renameSync(dir, `${dir}-movida`);
  motor.fechar();
});

test('leitura de cota não apaga bloqueio informado pela CLI', () => {
  const r = new Roteador();
  r.esgotar('agy-gemini');
  cotasDoAgy({ command: { data: { groups: [{ name: 'Gemini Models', buckets: [{ remaining_fraction: 0.02 }] }] } } }).forEach((c) => r.anotarCota(c));
  assert.equal(r.disponivel('agy-gemini'), false);
});

const pensando = (x = {}) => ({ resposta: 'vamos pensar', perguntas: [], ideias: [], resumo: null, ...x });
const RESUMO = { nome: 'Racha', problema: 'p', publico: 'q', proposta: 'r', escopoMvp: ['a'], foraDoEscopo: [], hipoteses: [], criteriosDeSucesso: [], restricoes: [] };
/** Aqui a triagem é de verdade: a IA falsa decide quem atende. */
function montarComTriagem(quem: string, fn: Fn, estado?: object) {
  const dados = pasta(), dir = pasta();
  if (estado) { mkdirSync(join(dados, 'estados'), { recursive: true }); writeFileSync(join(dados, 'estados/w.json'), JSON.stringify({ versao: 1, mensagens: [], tarefas: [], pausado: false, ...estado })); }
  const chamados: string[] = [];
  const fazer = (id: 'claude' | 'agy'): Provedor => ({ id, nome: id, comando: id, executar: async (_c, p) => {
    if (p.prompt.startsWith('Decida quem atende')) { chamados.push('triagem'); return { dados: { quem } }; }
    chamados.push(JSON.stringify(p.esquema).includes('foraDoEscopo') ? 'facilitador' : 'arquiteto');
    return { dados: await fn(p, chamados.at(-1)!) };
  } });
  const motor = new Motor({ id: 'w', nome: 'w', pasta: dir }, {
    executor: new Executor({ claude: fazer('claude'), agy: fazer('agy') }, new Roteador(), () => '/bin/true'),
    recursos: new Recursos({ medir: async () => ({ cpu: 0, memoriaLivre: 1 }), nucleos: 8, memoriaGb: 64, intervalo: 2 }), equipeInicial: EQUIPE, dados, pessoais: new Memorias(join(dados, 'memoria'), 'pessoal', {}), avisar() {},
  });
  motor.estado.config = { ...CONFIG_PADRAO, usarGit: false, revisarCodigo: false };
  return { motor, chamados };
}

test('conversa única: pedido vago passa pelo facilitador e, aceito o resumo, o arquiteto continua sozinho', async () => {
  let n = 0;
  const { motor, chamados } = montarComTriagem('facilitador', (p, quem) => {
    if (quem === 'facilitador') return ++n === 1 ? pensando({ perguntas: [{ pergunta: 'Para quem?', porque: '', opcoes: ['a', 'b'] }] }) : pensando({ resumo: RESUMO });
    assert.match(p.prompt, /<facilitador>[\s\S]*propôs o resumo: Racha/);
    return comPlano([plan('A')]);
  });
  await motor.conversar('tive uma ideia');
  assert.equal(motor.estado.conduz, 'facilitador');
  await motor.conversar('para amigos');
  assert.deepEqual(chamados, ['triagem', 'facilitador', 'facilitador']); // a triagem não se repete
  await motor.aceitarResumo(motor.estado.mensagens.at(-1)!.id);
  assert.equal(motor.estado.conduz, undefined);
  assert.deepEqual([motor.estado.mensagens.at(-1)!.autor, motor.estado.mensagens.at(-1)!.plano?.estado, motor.estado.resumo?.nome], ['arquiteto', 'proposto', 'Racha']);
  await motor.aprovarPlano(motor.estado.mensagens.at(-1)!.id);
  assert.deepEqual(motor.estado.mensagens.at(-1)!.plano!.criadas, ['T-1']);
  motor.fechar();
});

test('conversa única: pedido claro vai direto ao arquiteto, e dá para pular o facilitador', async () => {
  const claro = montarComTriagem('arquiteto', () => comPlano([plan('A')]));
  await claro.motor.conversar('corrija o botão');
  await claro.motor.conversar('e o outro');
  assert.deepEqual(claro.chamados, ['triagem', 'arquiteto', 'arquiteto']);
  claro.motor.fechar();
  const vago = montarComTriagem('facilitador', (_p, quem) => (quem === 'facilitador' ? pensando() : comPlano([plan('A')])));
  await vago.motor.conversar('ideia');
  await vago.motor.conversar('pule', 'usuario', [], 'arquiteto');
  assert.deepEqual([vago.chamados.at(-1), vago.motor.estado.conduz], ['arquiteto', undefined]);
  vago.motor.fechar();
});

test('conversa única: o formato antigo é juntado pela hora, sem perder nada', () => {
  const fala = (id: string, autor: string, h: string) => ({ id, autor, texto: id, em: `2026-12-27T${h}:00Z` });
  const antes = { mensagens: [fala('a1', 'usuario', '10:00'), fala('a2', 'arquiteto', '10:05')], brainstorm: [fala('b1', 'usuario', '09:00'), fala('b2', 'facilitador', '10:02'), fala('b3', 'facilitador', '11:00')] };
  const { motor } = montarComTriagem('arquiteto', () => comPlano([]), antes);
  assert.deepEqual(motor.estado.mensagens.map((m) => m.id), ['b1', 'a1', 'b2', 'a2', 'b3']);
  assert.deepEqual([motor.estado.brainstorm, motor.estado.conduz], [undefined, 'facilitador']);
  motor.fechar();
});

test('conversa única: depois de interromper a primeira, a triagem ainda vale, e responder não troca o pedido', async () => {
  let fora = true;
  const { motor, chamados } = montarComTriagem('facilitador', () => { if (fora) throw new Error('caiu'); return pensando(); });
  await motor.conversar('minha ideia');
  delete motor.estado.conduz; // como se tivesse sido parada antes de escolher quem atende
  fora = false;
  await motor.conversar('minha ideia de novo');
  assert.equal(chamados.filter((c) => c === 'triagem').length, 2);
  await motor.conversar('Para quem?\nfamília');
  assert.equal(motor.estado.missao!.pedido, 'minha ideia de novo');
  motor.configurar({ testarNaTela: false });
  assert.deepEqual([motor.config.testarNaTela, motor.config.maxRodadas], [false, CONFIG_PADRAO.maxRodadas]); // só muda o que veio
  motor.fechar();
});

// ---------- cofre ----------

const cofreFalso = () => new Cofre(join(pasta(), 'cofre.json'), { disponivel: async () => true, cifrar: async (t) => Buffer.from(t).reverse(), decifrar: async (d) => Buffer.from(d).reverse().toString() });
const FALTA = { nome: 'MAPAS_KEY', servico: 'Mapas', site: 'api.mapas.com', paraQue: 'mostrar rotas', onde: '' };
const chave = { nome: 'MAPAS_KEY', servico: 'Mapas', sites: ['api.mapas.com'], projetos: ['w'], valor: 'valor-do-mapa-123' };

for (const editaArquivos of [false, true]) test(`cofre: a tarefa ${editaArquivos ? 'de código ' : ''}para, espera a chave e volta sozinha, sem gastar resgate`, async () => {
  const cofre = cofreFalso();
  const pedidos: string[] = [];
  const { motor } = montar((p) => { pedidos.push(p.prompt); return { ...ok(), segredos: pedidos.length === 1 ? [FALTA] : [] }; }, undefined, undefined, { usarGit: false, revisarCodigo: false, testarNaTela: false, autonomia: 'autonomo' }, cofre);
  motor.estado.tarefas.push(tarefa('T-1', { editaArquivos }));
  motor.pausar(false);
  await espera(() => motor.estado.tarefas[0].status === 'atencao');
  await new Promise((f) => setTimeout(f, 60));
  assert.deepEqual([motor.estado.tarefas[0].esperaCofre, motor.estado.tarefas[0].resgates, pedidos.length], [['MAPAS_KEY'], undefined, 1]);
  assert.deepEqual(motor.faltaNoCofre.map((p) => [p.nome, p.tarefas]), [['MAPAS_KEY', ['T-1']]]);
  await cofre.guardar(chave);
  motor.verCofre();
  await espera(() => motor.estado.tarefas[0].status === 'concluida');
  assert.equal(motor.estado.tarefas[0].ciclo?.rodada ?? 1, 1);
  assert.equal(motor.faltaNoCofre.length, 0);
  assert.match(pedidos[1], /MAPAS_KEY: Mapas, só para api\.mapas\.com/);
  assert.ok(!pedidos.join().includes(chave.valor));
  assert.ok(!JSON.stringify(motor.retrato()).includes(chave.valor));
  motor.fechar();
});

test('cofre: seguir sem avisa o agente e não pergunta de novo; cancelar apaga o pedido', async () => {
  const cofre = cofreFalso();
  const pedidos: string[] = [];
  const { motor } = montar((p) => { pedidos.push(p.prompt); return { ...ok(), segredos: [FALTA] }; }, undefined, undefined, undefined, cofre);
  motor.estado.tarefas.push(tarefa('T-1'));
  motor.pausar(false);
  await espera(() => motor.faltaNoCofre.length === 1);
  motor.recusarPedido(motor.faltaNoCofre[0].id);
  await espera(() => motor.estado.tarefas[0].status === 'concluida');
  assert.match(pedidos[1], /preferiu seguir sem: MAPAS_KEY/);
  motor.fechar();

  const b = montar(() => ({ ...ok(), segredos: [FALTA] }), undefined, undefined, undefined, cofre).motor;
  b.estado.tarefas.push(tarefa('T-1'));
  b.pausar(false);
  await espera(() => b.faltaNoCofre.length === 1);
  b.cancelar('T-1');
  assert.equal(b.faltaNoCofre.length, 0);
  b.fechar();
});

test('cofre: chave guardada com o app fechado solta a tarefa, mas a fila volta pausada', async () => {
  const cofre = cofreFalso();
  const [dir, dados] = [pasta(), pasta()];
  const a = montar(() => ({ ...ok(), segredos: [FALTA] }), dir, dados, undefined, cofre).motor;
  a.estado.tarefas.push(tarefa('T-1'));
  a.pausar(false);
  await espera(() => a.estado.tarefas[0].status === 'atencao');
  a.fechar();
  await cofre.guardar(chave);
  const b = montar(() => ok(), dir, dados, undefined, cofre).motor;
  assert.deepEqual([b.estado.tarefas[0].status, b.estado.pausado, b.faltaNoCofre.length], ['aguardando', true, 0]);
  b.fechar();
});

test('cofre: sozinho, o plano que pede uma chave espera por ela em vez de começar', async () => {
  const cofre = cofreFalso();
  let planos = 0;
  const { motor } = montar((p) => {
    if (ehArquiteto(p)) return planos++ ? { ...comPlano([]), plano: null } : comPlano([plan('A')], { segredos: [FALTA] });
    if (p.prompt.includes('<conversa>')) return ok();
    return { ...ok(), aprovado: true, ajustes: '', agentes: [], buscas: [], buscasSkills: [], buscasMcps: [] };
  }, undefined, undefined, { usarGit: false, revisarCodigo: false, testarNaTela: false, autonomia: 'autonomo' }, cofre);
  motor.estado.propostaEquipe = { em: '', agentes: [], skills: [], mcps: [] };
  await motor.conversar('faça um mapa');
  await espera(() => motor.estado.missao?.situacao === 'parada');
  assert.equal(motor.estado.tarefas.length, 0);
  assert.ok(motor.estado.missao!.esperaCofre);
  await cofre.guardar(chave);
  motor.verCofre();
  await espera(() => motor.estado.tarefas.length === 1 && motor.estado.tarefas[0].status === 'concluida');
  motor.fechar();
});

/** Modo sozinho em que o arquiteto responde com `respostas`, na ordem. */
function sozinhoComCofre(respostas: object[]) {
  const cofre = cofreFalso();
  const pedidos: string[] = [];
  const { motor } = montar((p) => {
    if (ehArquiteto(p)) { pedidos.push(p.prompt); return respostas[Math.min(pedidos.length, respostas.length) - 1]; }
    return { ...ok(), aprovado: true, ajustes: '' };
  }, undefined, undefined, { usarGit: false, revisarCodigo: false, testarNaTela: false, autonomia: 'autonomo' }, cofre);
  motor.estado.propostaEquipe = { em: '', agentes: [], skills: [], mcps: [] };
  return { motor, cofre, pedidos, parada: () => espera(() => motor.estado.missao?.situacao === 'parada' && !motor.retrato().arquitetoPensando) };
}
const semPlano = (extra = {}) => ({ ...comPlano([]), plano: null, ...extra });

test('cofre, sozinho: uma dúvida no meio da espera não cancela o plano', async () => {
  const { motor, cofre, parada } = sozinhoComCofre([comPlano([plan('A')], { segredos: [FALTA] }), semPlano(), semPlano()]);
  await motor.conversar('faça um mapa');
  await parada();
  await motor.conversar('onde consigo essa chave?');
  await parada();
  assert.ok(motor.estado.missao!.esperaCofre);
  assert.match(motor.estado.missao!.pedido, /faça um mapa[\s\S]*onde consigo/);
  await cofre.guardar(chave);
  motor.verCofre();
  await espera(() => motor.estado.missao?.situacao === 'terminada');
  assert.equal(motor.estado.tarefas[0].status, 'concluida');
  motor.fechar();
});

test('cofre, sozinho: pediu a chave antes de planejar, e volta a planejar quando ela chega', async () => {
  const { motor, cofre, parada, pedidos } = sozinhoComCofre([semPlano({ segredos: [FALTA] }), comPlano([plan('A')]), semPlano()]);
  await motor.conversar('faça um mapa');
  await parada();
  await cofre.guardar(chave);
  motor.verCofre();
  await espera(() => motor.estado.missao?.situacao === 'terminada');
  assert.deepEqual([motor.estado.tarefas.length, pedidos.length], [1, 3]);
  motor.fechar();
});

test('cofre, sozinho: um plano novo que não usa a chave larga o pedido e começa', async () => {
  const { motor, parada } = sozinhoComCofre([comPlano([plan('A')], { segredos: [FALTA] }), comPlano([plan('B')]), semPlano()]);
  await motor.conversar('faça um mapa');
  await parada();
  await motor.conversar('esqueça o mapa, só a tela de contato');
  await espera(() => motor.estado.missao?.situacao === 'terminada');
  assert.deepEqual([motor.faltaNoCofre.length, motor.estado.tarefas.map((t) => t.titulo)], [0, ['B']]);
  motor.fechar();
});

test('cofre, sozinho: aprovar na mão o plano que esperava não prende a missão', async () => {
  const { motor, cofre, parada } = sozinhoComCofre([comPlano([plan('A')], { segredos: [FALTA] }), semPlano()]);
  await motor.conversar('faça um mapa');
  await parada();
  await motor.aprovarPlano(motor.estado.mensagens.at(-1)!.id);
  await espera(() => motor.estado.missao?.situacao === 'terminada');
  await cofre.guardar(chave);
  motor.verCofre();
  assert.equal(motor.estado.missao!.situacao, 'terminada');
  assert.equal(motor.faltaNoCofre.length, 0);
  motor.fechar();
});

test('cofre, sozinho: quem desiste do plano não o vê começar depois, e a conversa nova não deixa pedido para trás', async () => {
  const { motor, cofre, parada } = sozinhoComCofre([comPlano([plan('A')], { segredos: [FALTA] }), semPlano({ desistiu: true }), comPlano([plan('B')], { segredos: [FALTA] })]);
  await motor.conversar('faça um mapa');
  await parada();
  await motor.conversar('desisti, não faça nada');
  assert.equal(motor.faltaNoCofre.length, 0);
  await cofre.guardar(chave);
  motor.verCofre();
  await new Promise((f) => setTimeout(f, 40));
  assert.equal(motor.estado.tarefas.length, 0);
  cofre.remover(cofre.estado().segredos[0].id);
  await motor.conversar('agora sim, outro mapa');
  await parada();
  assert.equal(motor.faltaNoCofre.length, 1);
  motor.novaConversa();
  assert.equal(motor.faltaNoCofre.length, 0);
  motor.fechar();
});

test('gasto: cada tarefa paga o seu, e a conversa fica no projeto, mesmo quando a resposta não serve', async () => {
  let n = 0;
  const { motor, arquivo } = montar((p) => {
    p.aoGastar?.({ entrada: 1000, cacheLido: 0, cacheEscrito: 0, saida: 0, usd: ehArquiteto(p) ? 1 : 0.25 });
    if (ehArquiteto(p)) return comPlano([plan('A')]);
    if (++n === 1) throw new Error('caiu');
    return ok();
  });
  await motor.conversar('vai');
  await motor.aprovarPlano(motor.estado.mensagens.at(-1)!.id);
  await espera(() => motor.estado.tarefas[0]?.status === 'concluida');
  assert.deepEqual([motor.estado.tarefas[0].gasto!.usd, motor.estado.gastoConversa!.usd], [0.5, 1]);
  motor.fechar();
  assert.equal(JSON.parse(readFileSync(arquivo, 'utf8')).tarefas[0].gasto.entrada, 2000);
});
