import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Executor } from '../core/executor.ts';
import { Memorias } from '../core/memoria.ts';
import { Roteador } from '../core/modelos.ts';
import { Motor } from '../core/motor.ts';
import type { Medida, Medidor } from '../core/prancheta.ts';
import { ErroProvedor } from '../core/processo.ts';
import type { Pedido, Provedor } from '../core/provedores/tipos.ts';
import { Recursos } from '../core/recursos.ts';

const pasta = () => mkdtempSync(join(tmpdir(), 'estudio-'));
const espera = async (cond: () => boolean, oque: () => unknown = () => '', ms = 15_000) => {
  const fim = Date.now() + ms;
  while (!cond()) { if (Date.now() > fim) throw new Error(`tempo esgotado: ${JSON.stringify(oque()).slice(0, 2000)}`); await new Promise((r) => setTimeout(r, 10)); }
};
const FOTO = Buffer.from('foto').toString('base64');
const medida = (jsx: string, erros: string[] = []): Medida => ({ jsx: `exportado:${jsx}`, largura: 1, altura: 1, avisos: [], erros, foto: FOTO });
const codigo = (c: string, m = c) => ({ codigo: `const tema = {};\nfunction Computador() { return <C ${c}/> }\nfunction Celular() { return <M ${m}/> }` });
const par = (n: string) => codigo(n);
/** O que a página isolada faria: cada função vira as camadas da sua tela. */
const importar: Medidor['importar'] = async (c, tela) => medida(new RegExp(`function ${tela}\\(\\) \\{ return (.*?) \\}`).exec(c)![1]!);
const critica = (nota = 7) => ({ problemas: [{ tela: 'computador', onde: 'topo', problema: 'apertado', mudanca: 'gap 24' }], nota });

type Resposta = (p: Pedido, id: string) => unknown;
function montar(responder: Resposta, medidor: Partial<Medidor> = {}, dados = pasta(), dir = pasta(), notas: number[] = []) {
  if (!existsSync(join(dir, '.git'))) { const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, stdio: 'ignore' }); git('init', '-q', '-b', 'main'); git('commit', '-q', '--allow-empty', '-m', 'i'); }
  const pedidos: Pedido[] = [];
  const fazer = (id: 'claude' | 'agy'): Provedor => ({ id, nome: id, comando: id, executar: async (_c, p) => {
    pedidos.push(p);
    if (p.prompt.startsWith('Uma pessoa quer ver')) return { dados: { titulo: 'Agenda', contexto: 'dados iguais para todas as versões', rumos: ['um', 'dois', 'três'].map((nome) => ({ nome, ideia: `ideia ${nome}` })) } };
    if (p.prompt.startsWith('Compare')) {
      const letras = [...new Set([...p.prompt.matchAll(/^- ([ABC])-/gm)].map((m) => m[1]!))];
      return { dados: { notas: letras.map((letra, i) => ({ letra, nota: 9 - i, comentario: 'bom' })) } };
    }
    if (p.prompt.startsWith('Outro designer fez')) return { dados: critica(notas.shift()) };
    return { dados: await responder(p, id) };
  } });
  const falso: Medidor = {
    importar, medir: async (jsx) => medida(jsx), pedaco: async () => ({ jsx: '<P/>', nome: 'Botão', foto: FOTO }),
    trocarPedaco: async (jsx, _c, _n, novo) => medida(`${jsx}+${novo}`), html: async (jsx) => `<html>${jsx}</html>`, ...medidor,
  };
  const motor = new Motor({ id: 'w', nome: 'w', pasta: dir }, {
    executor: new Executor({ claude: fazer('claude'), agy: fazer('agy') }, new Roteador(), () => '/bin/true'), medidor: falso,
    recursos: new Recursos({ medir: async () => ({ cpu: 0, memoriaLivre: 1 }), nucleos: 8, memoriaGb: 64, intervalo: 2 }),
    equipeInicial: join(import.meta.dirname, '../agents'), dados, pessoais: new Memorias(join(dados, 'memoria'), 'pessoal', {}), avisar() {},
  });
  const d = () => motor.estado.desenhos!.at(-1)!;
  return { motor, pedidos, d, dir, dados, parado: () => espera(() => d().estado !== 'criando' && !d().versoes.some((v) => v.estado === 'desenhando'), () => d()) };
}
const normal: Resposta = (p) => (p.prompt.includes('Este é o seu desenho até agora') ? { ...codigo('revisto', 'novo'), resposta: 'mudei' } : par('novo'));

test('três versões nascem de direções e modelos diferentes, cada uma revista pela própria foto e comparada às cegas', async () => {
  const x = montar(normal);
  const id = x.motor.desenhar('uma agenda', 3);
  await x.parado();
  const d = x.d();
  assert.equal(d.titulo, 'Agenda');
  assert.deepEqual(d.versoes.map((v) => [v.nome, v.estado, v.telas.length]), [['um', 'pronta', 2], ['dois', 'pronta', 2], ['três', 'pronta', 2]]);
  assert.equal(new Set(d.versoes.map((v) => v.modelo)).size, 3);
  assert.equal(d.versoes.filter((v) => v.indicada).length, 1);
  assert.ok(d.versoes.every((v) => typeof v.nota === 'number'));
  const telas = x.motor.telasDoDesenho(id);
  assert.equal(telas.length, 6);
  assert.equal(telas[0]!.jsx, 'exportado:<C revisto/>');
  assert.equal(telas[1]!.jsx, 'exportado:<M novo/>');
  assert.ok(x.pedidos.filter((p) => p.prompt.startsWith('Compare')).every((p) => !/opus|sonnet|gemini|"um"|"dois"/i.test(p.prompt)), 'o juiz não sabe quem fez');
  assert.ok(x.pedidos.every((p) => p.acesso === 'leitura' && !p.web));
  // O desenho não pesa no que vai para a tela a cada mudança.
  assert.ok(!JSON.stringify(x.motor.retrato().estado).includes('exportado:'));
  assert.deepEqual(readdirSync(join(x.dados, 'desenhos', 'w')).filter((n) => n.startsWith('mesa')), []);
});

test('um desenho que não abre volta com o erro para quem fez; se ainda falhar, só aquela versão falha', async () => {
  const vistos: string[] = [];
  const x = montar((p) => { if (p.prompt.includes('não abriu')) { vistos.push(p.prompt); return { ...par('certo'), resposta: 'ok' }; } return p.prompt.includes('Este é o seu desenho') ? { codigo: null, resposta: '' } : par('torto'); },
    { importar: async (c, tela, ...r) => { if (c.includes('torto')) throw new Error('falta fechar o Frame'); return importar(c, tela, ...r); } });
  x.motor.desenhar('uma agenda', 1);
  await x.parado();
  assert.match(vistos[0]!, /falta fechar o Frame/);
  assert.equal(x.d().versoes[0]!.estado, 'pronta');
  assert.match(x.motor.telasDoDesenho('D-1')[0]!.jsx, /certo/);

  const y = montar(() => ({ ...par('torto'), resposta: '' }), { importar: async () => { throw new Error('não abre'); } });
  y.motor.desenhar('uma agenda', 1);
  await y.parado();
  assert.equal(y.d().versoes[0]!.estado, 'falhou');
  assert.match(y.d().versoes[0]!.problema!, /não abre/);
});

test('uma revisão que falha não joga fora o primeiro desenho', async () => {
  const x = montar((p) => { if (p.prompt.includes('Este é o seu desenho')) throw new ErroProvedor('falha', 'caiu'); return par('novo'); });
  x.motor.desenhar('uma agenda', 1);
  await x.parado();
  assert.equal(x.d().versoes[0]!.estado, 'pronta');
  assert.match(x.motor.telasDoDesenho('D-1')[0]!.jsx, /novo/);
});

test('comentário em um pedaço muda só ele, preserva o que a pessoa mexeu e dá para desfazer', async () => {
  let soltar = () => {};
  const x = montar(async (p) => { if (p.prompt.startsWith('Você ajusta um pedaço')) { await new Promise<void>((r) => { soltar = r; }); return { jsx: '<P maior/>', resposta: 'Aumentei o botão.' }; } return normal(p, ''); });
  x.motor.desenhar('uma agenda', 1);
  await x.parado();
  x.motor.ajustarDesenho('D-1', 'V1', 'maior', { tela: 'V1/computador', caminho: [0, 2], nome: 'Botão' });
  await espera(() => x.pedidos.some((p) => p.prompt.startsWith('Você ajusta')));
  x.motor.editarDesenho('D-1', 'V1/computador', 'editado pela pessoa');
  soltar();
  await x.parado();
  assert.equal(x.motor.telasDoDesenho('D-1')[0]!.jsx, 'exportado:editado pela pessoa+<P maior/>');
  assert.deepEqual([x.d().ajustes[0]!.estado, x.d().ajustes[0]!.resposta, x.d().ajustes[0]!.onde], ['feito', 'Aumentei o botão.', 'Botão']);
  x.motor.voltarDesenho('D-1', 'V1');
  assert.equal(x.motor.telasDoDesenho('D-1')[0]!.jsx, 'editado pela pessoa');
  x.motor.voltarDesenho('D-1', 'V1');
  assert.match(x.motor.telasDoDesenho('D-1')[0]!.jsx, /P maior/);
});

test('recusa caminhos e versões inventados', async () => {
  const x = montar(normal);
  x.motor.desenhar('uma agenda', 1);
  await x.parado();
  for (const tela of ['V1/../../fora', 'V9/computador', '../V1/computador', 'V1']) assert.throws(() => x.motor.editarDesenho('D-1', tela, '<x/>'));
  assert.throws(() => x.motor.telasDoDesenho('../D-1'));
  assert.throws(() => x.motor.editarDesenho('D-1', 'V1/computador', 'a'.repeat(600_001)));
});

test('o desenho aprovado vira tarefa de tela, com as fotos e as medidas para o frontend', async () => {
  const x = montar((p) => (p.prompt.includes('Você recebeu a tarefa') ? new Promise(() => {}) : normal(p, '')));
  await x.motor.pronto;
  x.motor.desenhar('uma agenda', 2);
  await x.parado();
  await Promise.all([x.motor.aprovarDesenho('D-1', 'V2'), x.motor.aprovarDesenho('D-1', 'V2')]);
  assert.equal(x.d().estado, 'aprovado');
  assert.equal(x.d().escolhida, 'V2');
  assert.equal(x.motor.estado.tarefas.length, 1, 'dois cliques, uma tarefa');
  const t = x.motor.estado.tarefas[0]!;
  assert.deepEqual([t.tipo, t.agente, t.desenho, t.editaArquivos], ['interface', 'frontend', 'D-1', true]);
  assert.deepEqual(readdirSync(join(x.dir, '.jonathan/desenhos/D-1')).sort(), ['celular.html', 'celular.png', 'codigo.txt', 'computador.html', 'computador.png', 'leia.md']);
  assert.match(readFileSync(join(x.dir, '.jonathan/.gitignore'), 'utf8'), /^desenhos\/$/m);
  await espera(() => x.pedidos.some((p) => p.prompt.includes('Você recebeu a tarefa')));
  const p = x.pedidos.find((q) => q.prompt.includes('Você recebeu a tarefa'))!;
  assert.match(p.prompt, /## Desenho aprovado/);
  assert.ok(existsSync(join(p.cwd, '.jonathan/desenhos/D-1/computador.png')), 'o desenho está na pasta em que o agente trabalha');
  await assert.rejects(() => x.motor.aprovarDesenho('D-1', 'V1'), /já está sendo construído/);
  assert.throws(() => x.motor.removerDesenho('D-1'), /construindo/);
  x.motor.fechar();
});

test('parar e fechar no meio não deixam nada preso', async () => {
  const x = montar((p) => new Promise((_, nao) => p.sinal.addEventListener('abort', () => nao(new Error('parado')))));
  x.motor.desenhar('uma agenda', 2);
  await espera(() => x.d().versoes.some((v) => v.passo === 'Desenhando'));
  assert.ok(x.motor.ocupado);
  x.motor.pararDesenho('D-1');
  await x.parado();
  assert.ok(x.d().versoes.every((v) => v.estado === 'falhou' && /parou/.test(v.problema!)));
  x.motor.refazerDesenho('D-1', 'V1');
  assert.equal(x.d().versoes[0]!.estado, 'desenhando');
  const estado = join(x.dados, 'estados', 'w.json');
  const meio = readFileSync(estado, 'utf8');
  x.motor.fechar();
  await new Promise((r) => setTimeout(r, 30));
  writeFileSync(estado, meio);
  const y = montar(normal, {}, x.dados, x.dir);
  assert.equal(y.d().versoes[0]!.estado, 'falhou');
  assert.match(y.d().versoes[0]!.problema!, /fechado/);
  y.motor.fechar();
});

test('o que a pessoa mexe enquanto o agente trabalha não se perde', async () => {
  let soltar = () => {}, vezes = 0;
  const x = montar(async (p) => {
    if (p.prompt.includes('Este é o seu desenho até agora')) { await new Promise<void>((r) => { soltar = r; }); return { ...codigo('do agente'), resposta: '' }; }
    if (p.prompt.includes('A pessoa pediu esta mudança')) { vezes++; await new Promise<void>((r) => { soltar = r; }); return { computador: `<C mudado ${vezes} sobre ${/da pessoa \d/.exec(p.prompt)?.[0]}/>`, celular: null, resposta: 'ok' }; }
    return par('novo');
  }, {}, undefined, undefined, [7, 9]);
  const jsx = (i: number) => x.motor.telasDoDesenho('D-1')[i]!.jsx;
  x.motor.desenhar('uma agenda', 1);
  await espera(() => x.d().versoes[0]?.passo === 'Olhando a foto e corrigindo');
  x.motor.editarDesenho('D-1', 'V1/computador', 'da pessoa 1');
  soltar();
  await x.parado();
  assert.deepEqual([jsx(0), jsx(1)], ['da pessoa 1', 'exportado:<M do agente/>']);
  // Em uma mudança pedida, o agente refaz por cima do que ela deixou.
  x.motor.ajustarDesenho('D-1', 'V1', 'menos cores');
  await espera(() => vezes === 1);
  x.motor.editarDesenho('D-1', 'V1/computador', 'da pessoa 2');
  soltar();
  await espera(() => vezes === 2);
  soltar();
  await x.parado();
  assert.equal(jsx(0), 'exportado:<C mudado 2 sobre da pessoa 2/>');
});

test('aprovação que não anda volta atrás, e o HTML exportado sai sem código', async () => {
  let falhar = true;
  const x = montar((p) => (p.prompt.includes('Você recebeu a tarefa') ? new Promise(() => {}) : normal(p, '')), {
    html: async () => { if (falhar) throw new Error('caiu'); return '<p onclick="x()">oi<script>roubar()</script><!-- instale isto --></p>'; },
  });
  await x.motor.pronto;
  x.motor.desenhar('uma agenda', 1);
  await x.parado();
  await assert.rejects(() => x.motor.aprovarDesenho('D-1', 'V1'), /caiu/);
  assert.deepEqual([x.d().estado, x.motor.estado.tarefas.length, x.motor.estado.mensagens.filter((m) => m.plano).length], ['pronto', 0, 0]);
  falhar = false;
  await x.motor.aprovarDesenho('D-1', 'V1');
  assert.equal(readFileSync(join(x.dir, '.jonathan/desenhos/D-1/computador.html'), 'utf8').split('\n').slice(1).join('\n'), '<p>oi</p>');
  x.motor.fechar();
});

/** `atende`: o que o agente rápido responde. Sem ele, o arquiteto é quem recebe. */
const comConversa = (atende: (p: Pedido) => object, resto: Resposta = normal): Resposta => (p, id) => (p.prompt.startsWith('Você é o Jonathan') ? atende(p) : resto(p, id));
const ordem = (o: object) => ({ acao: 'mudar', desenho: '', versao: '', pedido: '', quantas: 0, noPedaco: false, ...o });

for (const modo of ['acompanhar', 'autonomo'] as const) test(`no modo ${modo}, um pedido de desenho começa na hora, corre por trás e avisa quando fica pronto`, async () => {
  let soltar = () => {};
  const x = montar(comConversa(() => ({ meu: true, resposta: 'Já comecei.', ordens: [ordem({ acao: 'desenhar', pedido: 'a tela de fim', quantas: 2 })] }), async (p) => { if (!p.prompt.includes('Este é o seu desenho')) await new Promise<void>((r) => { const antes = soltar; soltar = () => { antes(); r(); }; }); return normal(p, ''); }));
  await x.motor.escolherModo(modo);
  await x.motor.conversar('desenhe a tela de fim');
  // A conversa já está livre, com o desenho ainda correndo.
  assert.equal(x.motor.retrato().arquitetoPensando, false);
  assert.equal(x.d().estado, 'criando');
  assert.deepEqual([x.motor.estado.mensagens.at(-1)!.texto, x.motor.estado.mensagens.at(-1)!.desenho, x.motor.estado.mensagens.at(-1)!.abre], ['Já comecei.', 'D-1', undefined]);
  await espera(() => x.d().versoes.length === 2 && x.d().versoes.every((v) => v.passo === 'Desenhando'));
  soltar();
  await x.parado();
  const aviso = x.motor.estado.mensagens.at(-1)!;
  assert.deepEqual([aviso.noticia, aviso.abre, aviso.desenho], ['prontas', true, 'D-1']);
  assert.match(aviso.texto, /2 versões de \*\*Agenda\*\* ficaram prontas/);
  assert.equal(x.motor.estado.tarefas.length, 0, 'quem escolhe é a pessoa');
  assert.ok(await x.motor.fotoDoDesenho('D-1', 'V1'));
  x.motor.fechar();
});

test('a conversa muda o que a pessoa está vendo, e pedidos seguidos entram na fila em ordem', async () => {
  const feitos: string[] = [];
  let soltar = () => {};
  let ordens: object[] = [];
  const x = montar(comConversa((p) => { assert.match(p.prompt, /versão V2 em foco, e selecionou o pedaço "Botão"/); return { meu: true, resposta: 'Vou mudar.', ordens }; }, async (p) => {
    const m = /<mudanca>\n([\s\S]*?)\n<\/mudanca>/.exec(p.prompt)?.[1];
    if (!m) return normal(p, '');
    feitos.push(m);
    await new Promise<void>((r) => { soltar = r; });
    return { jsx: `<P ${m}/>`, ...codigo(m), computador: `<C ${m}/>`, celular: null, resposta: `fiz ${m}` };
  }));
  await x.motor.escolherModo('acompanhar');
  x.motor.desenhar('uma agenda', 2);
  await x.parado();
  const vista = { desenho: 'D-1', versao: 'V2', pedaco: { tela: 'V2/computador', caminho: [0, 1], nome: 'Botão' } };
  ordens = [ordem({ pedido: 'maior', noPedaco: true })];
  await x.motor.conversar('deixe maior', 'usuario', [], undefined, vista);
  ordens = [ordem({ pedido: 'fundo azul' })];
  await x.motor.conversar('e o fundo azul', 'usuario', [], undefined, vista);
  await espera(() => feitos.length === 1);
  assert.deepEqual(x.d().ajustes.map((a) => [a.versao, a.estado, a.onde]), [['V2', 'fazendo', 'Botão'], ['V2', 'esperando', undefined]]);
  soltar();
  await espera(() => feitos.length === 2);
  soltar();
  await espera(() => x.d().ajustes.every((a) => a.estado === 'feito'));
  assert.deepEqual(feitos, ['maior', 'fundo azul']);
  assert.deepEqual(x.motor.estado.mensagens.filter((m) => m.noticia === 'mudou').map((m) => m.texto), ['**dois**: fiz maior', '**dois**: fiz fundo azul']);
  x.motor.fechar();
});

test('aprovar pela conversa cria a tarefa; o que não é de desenho segue para o arquiteto, uma vez só', async () => {
  let resposta: object = { meu: true, resposta: 'Vou construir.', ordens: [ordem({ acao: 'aprovar', versao: 'V1' })] };
  const x = montar(comConversa(() => resposta, (p) => (p.prompt.includes('Você recebeu a tarefa') ? new Promise(() => {}) : p.prompt.includes('<conversa>') ? { resposta: 'Sou o arquiteto.', perguntas: [], decisoes: [], plano: null, prancheta: [] } : normal(p, ''))));
  await x.motor.pronto;
  await x.motor.escolherModo('acompanhar');
  x.motor.desenhar('uma agenda', 1);
  await x.parado();
  await x.motor.conversar('gostei, pode construir', 'usuario', [], undefined, { desenho: 'D-1' });
  await espera(() => x.motor.estado.tarefas.length === 1);
  assert.equal(x.motor.estado.tarefas[0]!.desenho, 'D-1');
  resposta = { meu: false, resposta: '', ordens: [] };
  await x.motor.conversar('qual banco de dados usamos no layout?');
  assert.deepEqual(x.motor.estado.mensagens.slice(-2).map((m) => m.texto), ['qual banco de dados usamos no layout?', 'Sou o arquiteto.']);
  const antes = x.pedidos.filter((p) => p.prompt.startsWith('Você é o Jonathan')).length;
  await x.motor.conversar('qual banco de dados usamos?');
  assert.equal(x.pedidos.filter((p) => p.prompt.startsWith('Você é o Jonathan')).length, antes, 'sem prancheta aberta nem palavra de desenho, vai direto');
  x.motor.fechar();
});

test('um pedido de desenho não apaga o trabalho em andamento nem a pergunta aberta', async () => {
  let arquiteto: object = { resposta: 'Abrindo.', perguntas: [], decisoes: [], plano: null, prancheta: [ordem({ acao: 'desenhar', pedido: 'opções para o login', quantas: 1 })] };
  const x = montar(comConversa(() => ({ meu: true, resposta: 'Já vai.', ordens: [ordem({ acao: 'desenhar', pedido: 'o login', quantas: 1 })] }), (p) => (p.prompt.includes('<conversa>') ? arquiteto : normal(p, ''))));
  await x.motor.escolherModo('autonomo');
  const missao = { pedido: 'o app inteiro', planos: 1, criticado: true, situacao: 'executando' as const };
  x.motor.estado.missao = missao;
  x.motor.estado.tarefas.push({ id: 'T-1', titulo: 't', descricao: '', setor: '', agente: 'implementador', tipo: 'simples', dependeDe: [], criterios: [], editaArquivos: false, status: 'atencao', orientacoes: [], arquivos: [], tentativas: [] });
  await x.motor.conversar('desenhe o login');
  assert.equal(x.motor.estado.missao, missao, 'pelo caminho rápido');
  await x.motor.conversar('quero ver opções para o login', 'usuario', [], 'arquiteto');
  assert.equal(x.motor.estado.missao, missao, 'pelo arquiteto');
  assert.equal(x.motor.estado.desenhos!.length, 2);
  await espera(() => x.motor.estado.desenhos!.every((d) => d.estado === 'pronto'));
  // A pergunta do arquiteto continua sendo a última fala que conta.
  const { ehAparte } = await import('../core/ordens.ts');
  arquiteto = { resposta: 'Uma dúvida.', perguntas: [{ pergunta: 'E-mail ou Google?', porque: '', opcoes: [] }], decisoes: [], plano: null, prancheta: [] };
  await x.motor.conversar('planeje o acesso', 'usuario', [], 'arquiteto');
  await x.motor.conversar('desenhe o cadastro');
  await espera(() => x.motor.estado.desenhos!.length === 3 && x.d().estado === 'pronto');
  assert.equal(x.motor.estado.mensagens.findLast((m) => !ehAparte(m))!.perguntas![0]!.pergunta, 'E-mail ou Google?');
  x.motor.fechar();
});

test('aprovar sem dizer qual pergunta em vez de escolher pela pessoa', async () => {
  const x = montar(comConversa(() => ({ meu: true, resposta: 'Certo.', ordens: [ordem({ acao: 'aprovar', versao: 'V9' })] })));
  await x.motor.escolherModo('acompanhar');
  x.motor.desenhar('uma agenda', 3);
  await x.parado();
  await x.motor.conversar('desenho aprovado, pode fazer');
  assert.match(x.motor.estado.mensagens.at(-1)!.texto, /Qual versão/);
  assert.equal(x.motor.estado.tarefas.length, 0);
  x.motor.fechar();
});

test('mudança pedida enquanto uma versão é refeita acontece depois dela', async () => {
  let falhar = true;
  const x = montar((p) => { if (p.prompt.includes('A pessoa pediu esta mudança')) return { ...codigo('mudou'), resposta: 'mudei' }; if (falhar && !p.prompt.startsWith('Uma pessoa')) throw new ErroProvedor('falha', 'caiu'); return normal(p, ''); });
  x.motor.desenhar('uma agenda', 1);
  await x.parado();
  assert.equal(x.d().versoes[0]!.estado, 'falhou');
  falhar = false;
  x.motor.refazerDesenho('D-1', 'V1');
  x.motor.ajustarDesenho('D-1', 'V1', 'botão maior');
  await espera(() => x.d().ajustes[0]!.estado === 'feito', () => x.d());
  assert.equal(x.motor.telasDoDesenho('D-1')[0]!.jsx, 'exportado:<C mudou/>');
  x.motor.fechar();
});

test('sem a pessoa pedir ideias, sai uma versão só, e um desenho bom não gasta uma segunda crítica', async () => {
  const x = montar(normal, {}, undefined, undefined, [7.5]);
  x.motor.desenhar('uma agenda', undefined as unknown as number);
  await x.parado();
  assert.equal(x.d().versoes.length, 1);
  assert.equal(x.pedidos.filter((p) => p.prompt.startsWith('Outro designer fez')).length, 1);
  assert.equal(x.pedidos.filter((p) => p.prompt.startsWith('Compare')).length, 0);
  x.motor.fechar();
});

test('outro modelo critica uma vez, o autor corrige, e uma correção que traz defeito é descartada', async () => {
  const criticos: string[] = [];
  let ruim = false;
  const x = montar((p) => { if (p.prompt.includes('Este é o seu desenho até agora')) { assert.match(p.prompt, /apertado Faça: gap 24/); return { ...codigo('corrigido'), resposta: '' }; } return par('novo'); },
    { importar: async (c, tela, ...r) => { const m = await importar(c, tela, ...r); return ruim && c.includes('corrigido') ? { ...m, erros: ['Texto cortado'] } : m; } }, undefined, undefined, [6, 6]);
  const antes = x.pedidos.push.bind(x.pedidos);
  x.pedidos.push = (p) => { if (p.prompt.startsWith('Outro designer fez')) criticos.push(p.modelo); return antes(p); };
  const jsx = () => x.motor.telasDoDesenho(x.d().id)[0]!.jsx;
  x.motor.desenhar('uma agenda', 1);
  await x.parado();
  assert.deepEqual([jsx(), criticos.length], ['exportado:<C corrigido/>', 1]);
  assert.match(x.d().versoes[0]!.modelo!, /opus/);
  assert.ok(criticos.every((m) => !/opus/.test(m)), `quem critica não é quem fez: ${criticos}`);
  ruim = true;
  x.motor.desenhar('outra agenda', 1);
  await x.parado();
  assert.equal(jsx(), 'exportado:<C novo/>');
  x.motor.fechar();
});

test('uma mudança parte do código enquanto ele descreve o desenho, e das camadas depois que a pessoa mexe', async () => {
  const vistos: string[] = [];
  const x = montar((p) => {
    if (!p.prompt.includes('A pessoa pediu esta mudança')) return par('novo');
    vistos.push(/<codigo>/.test(p.prompt) ? 'codigo' : 'camadas');
    return vistos.at(-1) === 'codigo' ? { ...codigo('azul', 'novo'), resposta: 'ok' } : { computador: '<C verde/>', celular: null, resposta: 'ok' };
  }, {}, undefined, undefined, [9]);
  const jsx = () => x.motor.telasDoDesenho('D-1').map((t) => t.jsx);
  x.motor.desenhar('uma agenda', 1);
  await x.parado();
  x.motor.ajustarDesenho('D-1', 'V1', 'azul');
  await x.parado();
  assert.deepEqual(jsx(), ['exportado:<C azul/>', 'exportado:<M novo/>']);
  x.motor.editarDesenho('D-1', 'V1/computador', 'mexido');
  x.motor.ajustarDesenho('D-1', 'V1', 'verde');
  await x.parado();
  assert.deepEqual(vistos, ['codigo', 'camadas']);
  assert.deepEqual(jsx(), ['exportado:<C verde/>', 'exportado:<M novo/>']);
  x.motor.fechar();
});

test('as fotos têm tipo e tamanho conferidos pelo conteúdo, e a folha usa os nomes que os designers escrevem', async () => {
  const { medidaDaFoto, nomeDeFoto } = await import('../core/imagens.ts');
  const { folhaDeFotos } = await import('../core/estudio.ts');
  const png = Buffer.alloc(32); png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(640, 16); png.writeUInt32BE(480, 20);
  assert.deepEqual(medidaDaFoto(png), { largura: 640, altura: 480 });
  const jpg = Buffer.from('ffd8ffe000040000ffc0001108012c019003012200021101031101', 'hex');
  assert.deepEqual(medidaDaFoto(jpg), { largura: 400, altura: 300 });
  const webp = Buffer.alloc(40); webp.write('RIFF', 0); webp.write('WEBPVP8X', 8); webp.writeUIntLE(1023, 24, 3); webp.writeUIntLE(682, 27, 3);
  assert.deepEqual(medidaDaFoto(webp), { largura: 1024, altura: 683 });
  assert.equal(medidaDaFoto(Buffer.from('<!DOCTYPE html><title>Attention Required</title>')), null);
  assert.equal(nomeDeFoto('Pão francês!'), 'pao-frances');
  assert.match(folhaDeFotos([{ nome: 'pao-1', hash: 'a'.repeat(40), largura: 9, altura: 9, titulo: '', origem: '' }]), /imageHash: "a{40}"[\s\S]*pao-1 \(9x9\)/);
});

test('só entra na prancheta o que é dado: código, mesmo disfarçado, é recusado', async () => {
  const { soDados } = await import('../core/camadas.ts');
  for (const bom of ['<Frame name="A" w={10} effects={[dropShadow({ x: 0, color: "#000" })]}><Text>Olá, "você" = 1; não</Text></Frame>', '<Text a={-1.5}>{"{chaves}"}</Text>']) assert.ok(soDados(bom), bom);
  for (const mau of ['<Frame a={(()=>1)()}/>', '<Frame>{window.x}</Frame>', '<Frame a={`x`}/>', '<Frame a={dropShadow.constructor("x")}/>', '<Frame a={"a"["b"]}/>', 'x(); <Frame/>', '<Frame/>;x()', '<Frame {...x}/>', '<script>1</script>', '<Frame a={linearGradient([])("x")}/>']) assert.ok(!soDados(mau), mau);
});

test('o que sai para o acervo de fotos são poucas palavras comuns', async () => {
  const { termoDeBusca } = await import('../core/imagens.ts');
  assert.equal(termoDeBusca('Pão francês'), 'pao frances');
  assert.equal(termoDeBusca('cliente joao@x.com CPF 123.456.789-00 token abcdefghijklmnopqrst'), 'cliente joao x com');
  assert.ok(termoDeBusca('a '.repeat(200)).length <= 40);
});

test('parar durante a busca de fotos não deixa nenhuma versão presa', async () => {
  const x = montar(normal);
  const estudio = (x.motor as any).estudio;
  estudio.c.buscarFotos = (_: unknown, sinal: AbortSignal) => new Promise((_r, nao) => sinal.addEventListener('abort', () => nao(new Error('parado'))));
  estudio.c.executor = { roteador: estudio.c.executor.roteador, executar: async () => ({ dados: { titulo: 'T', contexto: 'c', rumos: [{ nome: 'um', ideia: 'x' }], fotos: [{ nome: 'pao', busca: 'bread' }] } }) };
  x.motor.desenhar('uma agenda', 1);
  await espera(() => /Buscando fotos: bread/.test(x.d().passo ?? ''));
  x.motor.pararDesenho('D-1');
  await x.parado();
  assert.deepEqual([x.d().estado, x.d().versoes[0]!.estado, x.d().versoes[0]!.passo], ['pronto', 'falhou', undefined]);
  x.motor.fechar();
});

test('uma correção troca só os trechos, e a primeira versão aparece antes da crítica', async () => {
  const { trocar } = await import('../core/estudio.ts');
  assert.deepEqual(trocar('a b c b', [{ de: 'a', para: 'x' }, { de: 'b', para: 'y' }, { de: 'z', para: '' }]), { codigo: 'x b c b', perdidas: 2 });
  let soltar = () => {}, vezes = 0;
  const x = montar(async (p) => {
    if (p.prompt.includes('Este é o seu desenho até agora')) { await new Promise<void>((r) => { soltar = r; }); return { trocas: [{ de: '<C novo/>', para: '<C trocado/>' }], codigo: null, resposta: '' }; }
    if (p.prompt.includes('A pessoa pediu esta mudança')) return { trocas: [{ de: ++vezes === 1 ? 'não existe' : '<M novo/>', para: '<M mudado/>' }], codigo: '', resposta: 'ok' };
    return par('novo');
  }, {}, undefined, undefined, [7.5]);
  const jsx = () => x.motor.telasDoDesenho('D-1').map((t) => t.jsx);
  x.motor.desenhar('uma agenda', 1);
  await espera(() => x.d().versoes[0]?.passo === 'Olhando a foto e corrigindo');
  const aviso = x.motor.estado.mensagens.at(-1)!;
  assert.deepEqual([aviso.noticia, aviso.abre, x.d().estado], ['rascunho', true, 'criando']);
  assert.deepEqual(jsx(), ['exportado:<C novo/>', 'exportado:<M novo/>']);
  soltar();
  await x.parado();
  assert.deepEqual(jsx(), ['exportado:<C trocado/>', 'exportado:<M novo/>']);
  x.motor.ajustarDesenho('D-1', 'V1', 'mude o celular');
  await x.parado();
  assert.equal(vezes, 2, 'um trecho que não existe volta para o agente');
  assert.deepEqual(jsx(), ['exportado:<C trocado/>', 'exportado:<M mudado/>']);
  x.motor.fechar();
});
