import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conferirRoteiros, erroGrave, ESQUEMA_ROTEIROS, promptRoteiros, resumoDaFalha, rodarRoteiro, type Pagina } from '../core/roteiro.ts';
import type { Passo, ResultadoRoteiro } from '../core/tipos.ts';

const roteiro = (passos: object[], x: object = {}) => conferirRoteiros({ roteiros: [{ id: '', titulo: 'Marcar horário', passos, ...x }] })[0]!;
const limites = { passoMs: 600, totalMs: 2000, assentarMs: 0 };

function falsa(x: Partial<Pagina> = {}) {
  const chamadas: string[] = [];
  const erros: string[] = [];
  const acao = (nome: string) => async (...a: unknown[]) => { chamadas.push([nome, ...a].join(' ')); };
  const pagina: Pagina = {
    abrir: acao('abrir'), clicar: acao('clicar'), escrever: acao('escrever'), escolher: acao('escolher'), tecla: acao('tecla'),
    esperar: acao('esperar'), recarregar: acao('recarregar'), tamanho: acao('tamanho'), fechar: acao('fechar'),
    visivel: async () => false, texto: async () => 'Total:   R$ 10', foto: async () => new Uint8Array([1]), tela: async () => '# Agenda',
    erros: () => erros, ...x,
  };
  return { pagina, chamadas, erros };
}
const rodar = (passos: object[], x: Partial<Pagina> = {}, sinal = new AbortController().signal) => {
  const f = falsa(x);
  const guardadas: string[] = [];
  return rodarRoteiro(roteiro(passos), f.pagina, sinal, (nome) => { guardadas.push(nome); return `art-${nome}`; }, limites).then((r) => ({ r, guardadas, ...f }));
};

test('o esquema é estrito: tudo obrigatório e nada a mais', () => {
  const conferir = (e: any) => {
    if (e.type === 'object') {
      assert.equal(e.additionalProperties, false);
      assert.deepEqual(e.required, Object.keys(e.properties));
      Object.values(e.properties).forEach(conferir);
    }
    if (e.items) conferir(e.items);
    e.anyOf?.forEach(conferir);
  };
  conferir(ESQUEMA_ROTEIROS);
});

test('confere o formato, limpa os nulos e cria ids únicos', () => {
  const passo = { acao: 'clicar', alvo: 'Salvar', caminho: null, texto: null, espera: null, largura: null, altura: null, nome: null };
  const tamanho = { ...passo, acao: 'tamanho', largura: 10, altura: 99999 };
  const um = { id: 'Ção 1!', titulo: 'Um', passos: [passo, tamanho] };
  const r = conferirRoteiros({ roteiros: [um, um, um, um, um] });
  assert.equal(r.length, 4);
  assert.deepEqual(r.map((x) => x.id), ['cao-1', 'cao-1-2', 'cao-1-3', 'cao-1-4']);
  assert.deepEqual(r[0]!.passos, [{ acao: 'clicar', alvo: 'Salvar' }, { acao: 'tamanho', largura: 240, altura: 2160 }]);
  assert.deepEqual(conferirRoteiros(r), r);
  assert.deepEqual(conferirRoteiros({ roteiros: [] }), []);
});

test('recusa o que foge do formato, inclusive endereço de fora', () => {
  assert.throws(() => conferirRoteiros(null), /formato/);
  assert.throws(() => roteiro([]), /faltam?/);
  assert.throws(() => roteiro(Array(26).fill({ acao: 'recarregar' })), /25 passos/);
  for (const caminho of ['https://exemplo.com', '//exemplo.com', '/\\exemplo.com', '/\t/exemplo.com', 'agenda', '', 'file:///etc/passwd']) {
    assert.throws(() => roteiro([{ acao: 'abrir', caminho }]), /abrir/, caminho);
  }
  assert.throws(() => roteiro([{ acao: 'apagar' }]), /desconhecida/);
  assert.throws(() => roteiro([{ acao: 'clicar', alvo: 'x'.repeat(201) }]), /alvo/);
  assert.throws(() => roteiro([{ acao: 'escrever', alvo: 'a', texto: null }]), /texto/);
  assert.throws(() => roteiro([{ acao: 'conferir', alvo: 'a', espera: null }]), /espera/);
  assert.throws(() => roteiro([{ acao: 'tecla', texto: 'Control+W' }]), /tecla/);
});

test('roda todos os passos, guarda as fotos e devolve a tela', async () => {
  const { r, chamadas, guardadas } = await rodar([
    { acao: 'abrir', caminho: '/agenda' }, { acao: 'escrever', alvo: 'Nome', texto: 'Ana' }, { acao: 'escolher', alvo: 'Dia', texto: 'Sexta' },
    { acao: 'clicar', alvo: 'Salvar' }, { acao: 'tecla', texto: 'Enter' }, { acao: 'conferirTexto', alvo: 'Total', texto: 'r$ 10' },
    { acao: 'conferir', alvo: 'Erro', espera: 'ausente' }, { acao: 'foto', nome: 'Salvo' },
  ]);
  assert.equal(r.ok, true);
  assert.equal(r.tela, '# Agenda');
  assert.deepEqual(guardadas, ['salvo', 'marcar-horario-fim']);
  assert.deepEqual(r.fotos, ['art-salvo', 'art-marcar-horario-fim']);
  assert.equal(chamadas[0], 'abrir /agenda');
});

test('espera o alvo ficar disponível antes de desistir', async () => {
  let vezes = 0;
  const { r } = await rodar([{ acao: 'clicar', alvo: 'Salvar' }], { clicar: async () => { if (++vezes < 3) throw new Error('está desativado'); } });
  assert.equal(r.ok, true);
  assert.equal(vezes, 3);
});

test('para no primeiro passo que falha, com o motivo e a foto', async () => {
  const { r, chamadas, guardadas } = await rodar(
    [{ acao: 'clicar', alvo: 'Salvar' }, { acao: 'recarregar' }],
    { clicar: async () => { throw new Error('"Salvar" está coberto por div#capa.'); } },
  );
  assert.equal(r.ok, false);
  assert.equal(r.passos.length, 1);
  assert.match(r.passos[0]!.detalhe, /coberto/);
  assert.deepEqual(chamadas, []);
  assert.deepEqual(guardadas, ['marcar-horario-falha']);
  const resumo = resumoDaFalha([r]);
  assert.match(resumo, /FALHOU clicar.*coberto/);
  assert.match(resumo, /# Agenda/);
  assert.equal(resumoDaFalha([{ ...r, ok: true }]), '');
});

test('conferências erradas reprovam', async () => {
  const texto = await rodar([{ acao: 'conferirTexto', alvo: 'Total', texto: '99' }]);
  assert.match(texto.r.passos[0]!.detalhe, /há "Total: +R\$ 10"/);
  const presente = await rodar([{ acao: 'conferir', alvo: 'Erro', espera: 'ausente' }], { visivel: async () => true });
  assert.match(presente.r.passos[0]!.detalhe, /ainda está visível/);
});

test('passo travado, tempo total e cancelamento não deixam o roteiro preso', async () => {
  const nunca = () => new Promise<never>(() => {});
  const travado = await rodar([{ acao: 'recarregar' }], { recarregar: nunca });
  assert.match(travado.r.passos[0]!.detalhe, /Passou do tempo/);

  const lento = () => new Promise<void>((r) => setTimeout(r, 250));
  const f = falsa({ recarregar: lento });
  const total = await rodarRoteiro(roteiro(Array(8).fill({ acao: 'recarregar' })), f.pagina, new AbortController().signal, () => 'x', { passoMs: 300, totalMs: 400, assentarMs: 0 });
  assert.equal(total.ok, false);
  assert.ok(total.passos.length < 4);

  const controle = new AbortController();
  setTimeout(() => controle.abort(), 30);
  const cancelado = await rodar([{ acao: 'clicar', alvo: 'x' }, { acao: 'recarregar' }], { clicar: nunca }, controle.signal);
  assert.equal(cancelado.r.ok, false);
  assert.match(cancelado.r.passos[0]!.detalhe, /Cancelado/);
  assert.deepEqual(cancelado.guardadas, []);
});

test('erro da página reprova; aviso, bloqueio e favicon não', async () => {
  const inofensivos = ['[aviso] diálogo alert aceito: oi', '[bloqueado] GET https://fonts.exemplo/x', 'pedido: GET http://localhost/favicon.ico respondeu 404'];
  const bom = await rodar([{ acao: 'recarregar' }], { erros: () => inofensivos });
  assert.equal(bom.r.ok, true);
  assert.deepEqual(bom.r.erros, inofensivos);
  const ruim = await rodar([{ acao: 'recarregar' }], { erros: () => ['exceção: TypeError: itens.map is not a function'] });
  assert.equal(ruim.r.ok, false);
  assert.deepEqual(ruim.guardadas, ['marcar-horario-falha']);
  assert.equal(erroGrave('console: falhou ao ler app.js.map'), false);
});

test('falha da foto ou da tela não esconde o resultado', async () => {
  const quebrada = async () => { throw new Error('janela morreu'); };
  const { r } = await rodar([{ acao: 'recarregar' }], { foto: quebrada, tela: quebrada });
  assert.equal(r.ok, true);
  assert.deepEqual(r.fotos, []);
  assert.match(r.erros[0]!, /^\[aviso\].*janela morreu/);
});

test('o prompt leva a tarefa, os roteiros anteriores e a falha, com o diff cortado', () => {
  const passos: Passo[] = [{ acao: 'recarregar' }];
  const falha: ResultadoRoteiro = { id: 'a', titulo: 'Login', ok: false, passos: [{ passo: passos[0]!, ok: false, detalhe: 'sumiu', duracaoMs: 1 }], erros: [], fotos: [], tela: '' };
  const p = promptRoteiros({ titulo: 'Tela de login', descricao: 'd', criterios: ['entra'], diff: 'x'.repeat(100_000), anteriores: [{ id: 'velho', titulo: 'v', passos }], tela: '# Entrar', falha: [falha] });
  for (const parte of [/Tela de login/, /- entra/, /"velho"/, /# Entrar/, /FALHOU recarregar: sumiu/, /"roteiros": \[\]/, /375/]) assert.match(p, parte);
  assert.ok(p.length < 40_000);
});
