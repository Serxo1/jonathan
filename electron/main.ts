import { app, BrowserWindow, dialog, ipcMain, nativeImage, Notification, safeStorage, session, shell } from 'electron';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join, parse } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { METODOS, type Api } from '../core/api.ts';
import { acharChave } from '../core/chaves.ts';
import { Cofre } from '../core/cofre.ts';
import { cotasGuardadas } from '../core/cotas.ts';
import { Executor } from '../core/executor.ts';
import { gravar, lerJson } from '../core/loja.ts';
import { cotasDoAgy, Roteador, TABELA_PADRAO } from '../core/modelos.ts';
import { Memorias } from '../core/memoria.ts';
import { Motor } from '../core/motor.ts';
import { acharComando, encerrarTodos } from '../core/processo.ts';
import { agy, ambienteAgy } from '../core/provedores/agy.ts';
import { ambienteClaude, claude } from '../core/provedores/claude.ts';
import { Ponte } from '../core/ponte.ts';
import { Recursos } from '../core/recursos.ts';
import { Setup } from '../core/setup.ts';
import { TIPOS_TAREFA, type EstadoProvedor, type Ritmo, type TabelaModelos, type Workspace } from '../core/tipos.ts';
import { listarMaquinas } from '../core/maquinas.ts';
import { LARGURAS } from '../core/visual.ts';
import { encerrarServidores, subirServidor } from '../core/servidor.ts';
import { encerrarVerificacoes } from '../core/verificacoes.ts';
import { Artefatos } from '../core/artefatos.ts';
import { abrirPagina } from './navegador.ts';
import type { Vista } from '../core/ordens.ts';
import { medidor, servirPrancheta } from './prancheta.ts';
import { registrarEsquema, servirArtefatos } from './protocolo.ts';

const rodar = promisify(execFile);
// O LangGraph envia o estado para fora se estas variáveis estiverem ligadas no ambiente da pessoa.
for (const v of Object.keys(process.env)) if (/^(LANGSMITH|LANGCHAIN)_/.test(v)) delete process.env[v];
if (process.env.JONATHAN_DADOS) { // usado nos testes: outros dados e nada das Chaves da pessoa
  app.setPath('userData', process.env.JONATHAN_DADOS);
  app.commandLine.appendSwitch('use-mock-keychain');
}
registrarEsquema(); // antes de o app ficar pronto
if (!app.requestSingleInstanceLock()) app.quit(); // dois apps no mesmo workspace se atropelariam

const dados = (nome: string) => join(app.getPath('userData'), nome);
const EQUIPE = join(app.getAppPath(), 'agents');
let janela: BrowserWindow | null = null;
let workspaces: Workspace[] = [];
const motores = new Map<string, Motor>();
const roteador = new Roteador();
try { for (const c of cotasGuardadas(lerJson(dados('cotas.json')))) roteador.anotarCota(c); } catch { /* sem leitura anterior */ }
let avisoDeCota: NodeJS.Timeout | undefined;
roteador.aoMudar = () => {
  avisoDeCota ??= setTimeout(() => {
    avisoDeCota = undefined;
    const cotas = [...roteador.cotas.values()];
    try { gravar(dados('cotas.json'), JSON.stringify(cotas)); } catch { /* só serve para a próxima abertura */ }
    janela?.webContents.send('cotas', cotas);
  }, 500);
};
const executor = new Executor({ claude, agy }, roteador);
interface Preferencias { ritmo?: Ritmo; memoriasAceitas: Record<string, string> }
const preferencias: Preferencias = (() => {
  try { const p = lerJson<Preferencias>(dados('preferencias.json')); return { ritmo: p?.ritmo, memoriasAceitas: p?.memoriasAceitas ?? {} }; } catch { return { memoriasAceitas: {} }; }
})();
const salvarPreferencias = () => gravar(dados('preferencias.json'), JSON.stringify(preferencias, null, 2));
/** O que vale em todos os projetos. Cada mudança nas aceitas é salva junto com o próximo aviso de qualquer projeto. */
const pessoais = new Memorias(dados('memoria'), 'pessoal', new Proxy(preferencias.memoriasAceitas, {
  set: (alvo, chave, valor) => { alvo[chave as string] = valor; salvarPreferencias(); return true; },
  deleteProperty: (alvo, chave) => { delete alvo[chave as string]; salvarPreferencias(); return true; },
}));
// Um só controle para o app inteiro: projetos diferentes disputam o mesmo computador.
const recursos = new Recursos({ ritmo: preferencias.ritmo, avisar: () => { for (const m of motores.values()) m.mudou(false); } });
const cofre = new Cofre(dados('cofre.json'), {
  disponivel: () => safeStorage.isAsyncEncryptionAvailable(),
  cifrar: (t) => safeStorage.encryptStringAsync(t),
  decifrar: async (d) => (await safeStorage.decryptStringAsync(Buffer.from(d))).result,
}, () => janela?.webContents.send('cofre', cofre.estado()));
const ponte = new Ponte(cofre, dados('ponte'));
/** Uma chave que ainda não está no cofre iria para a IA e ficaria gravada na conversa. */
async function semChaves(t: string, assim?: unknown, soConhecidas = false): Promise<string> {
  const limpo = await cofre.limpar(t);
  if (assim !== true && acharChave(limpo, soConhecidas)) throw new Error('Isto parece ter uma chave ou senha. Guarde em Ajustes, Cofre, e cite só o nome dela.');
  return limpo;
}
const setup = new Setup(executor, dados('setup.json'), dados('vazio'), (s) => janela?.webContents.send('setup', s), fotografar);

/** Abre uma página solta no navegador isolado e devolve como ela fica no computador e no celular. */
async function fotografar(html: string, sinal: AbortSignal) {
  const pasta = mkdtempSync(join(tmpdir(), 'jonathan-prova-'));
  let servidor: Awaited<ReturnType<typeof subirServidor>> | undefined;
  try {
    writeFileSync(join(pasta, 'index.html'), html);
    servidor = await subirServidor(pasta, '', sinal);
    const foto = async ([largura, altura]: readonly [number, number]) => {
      const pagina = await abrirPagina(servidor!.url);
      try { await pagina.tamanho(largura, altura); await pagina.abrir('/'); await new Promise((r) => setTimeout(r, 700)); return await pagina.foto(); } finally { await pagina.fechar(); }
    };
    return { computador: await foto(LARGURAS.computador), celular: await foto(LARGURAS.celular) };
  } finally { await servidor?.parar(); rmSync(pasta, { recursive: true, force: true }); }
}

/** Lê a tabela editável. Um arquivo inválido não derruba o app: vale a tabela padrão. */
function carregarTabela() {
  if (!existsSync(dados('modelos.json'))) gravar(dados('modelos.json'), JSON.stringify(TABELA_PADRAO, null, 2));
  try {
    const t = lerJson<TabelaModelos>(dados('modelos.json'));
    // Tabela de antes de o visual ter linha própria: ganha a padrão e mantém todo o resto.
    if (t && typeof t === 'object' && !Array.isArray(t.interface)) { t.interface = TABELA_PADRAO.interface; gravar(dados('modelos.json'), JSON.stringify(t, null, 2)); }
    const valida = TIPOS_TAREFA.every((tipo) => Array.isArray(t?.[tipo]) && t[tipo].length > 0 &&
      t[tipo].every((o) => (o.provedor === 'claude' || o.provedor === 'agy') && typeof o.modelo === 'string' && !o.modelo.startsWith('-') && !!o.cota && !!o.familia));
    if (t && valida) roteador.tabela = t;
  } catch { /* JSON malformado: mantém a tabela em uso */ }
}

let cotasLidas = 0;
let agyRespondeu = false;
let lendoCotas: Promise<void> | null = null;
/** Quem pedir durante uma leitura espera por ela, em vez de ver o resultado pela metade. */
function atualizarCotas(): Promise<void> {
  return lendoCotas ??= lerCotas().finally(() => { lendoCotas = null; });
}
async function lerCotas() {
  if (Date.now() - cotasLidas < 60_000) return;
  cotasLidas = Date.now();
  const caminho = acharComando('agy');
  if (!caminho) return;
  try {
    const { stdout } = await rodar(caminho, ['usage', '--json'], { timeout: 15_000, env: ambienteAgy() });
    const cotas = cotasDoAgy(JSON.parse(stdout));
    agyRespondeu = cotas.length > 0;
    cotas.forEach((c) => roteador.anotarCota(c));
  } catch {
    agyRespondeu = false;
    /* sem leitura de cota, o fallback ainda reage ao erro da CLI */
  }
}

async function verProvedores(): Promise<EstadoProvedor[]> {
  return Promise.all([claude, agy].map(async (p) => {
    const caminho = acharComando(p.comando);
    if (!caminho) return { id: p.id, nome: p.nome, caminho, problema: `Comando "${p.comando}" não encontrado.` };
    const env = p.id === 'claude' ? ambienteClaude() : ambienteAgy();
    try {
      const { stdout } = await rodar(caminho, ['--version'], { timeout: 10_000, env });
      const estado: EstadoProvedor = { id: p.id, nome: p.nome, caminho, versao: stdout.trim().split('\n')[0] };
      if (p.id === 'claude') {
        const login = await rodar(caminho, ['auth', 'status'], { timeout: 10_000, env }).then((r) => JSON.parse(r.stdout), () => null);
        if (login?.authMethod !== 'claude.ai') estado.problema = 'Sem login de assinatura. Rode "claude auth login" no terminal.';
      } else if (!agyRespondeu) estado.problema = 'Não consegui confirmar o login. Rode "agy login" no terminal.';
      estado.problema ??= executor.semLogin.get(p.id);
      return estado;
    } catch { return { id: p.id, nome: p.nome, caminho, problema: 'A CLI não respondeu.' }; }
  }));
}

const preparar = () => { carregarTabela(); void atualizarCotas(); };
const salvarWorkspaces = () => gravar(dados('workspaces.json'), JSON.stringify(workspaces, null, 2));

function motor(id: unknown): Motor {
  const w = workspaces.find((x) => x.id === id);
  if (!w) throw new Error('Workspace não encontrado.');
  let m = motores.get(w.id);
  if (!m) {
    m = new Motor(w, { executor, recursos, equipeInicial: EQUIPE, dados: app.getPath('userData'), pessoais, avisar: (r) => janela?.webContents.send('mudou', r), abrirPagina, aoVivo, notificar, cofre, ponte, medidor });
    motores.set(w.id, m);
  }
  return m;
}
const texto = (v: unknown, max = 100_000): string => {
  if (typeof v !== 'string' || v.length > max) throw new Error('Texto inválido ou longo demais.');
  return v;
};

const EDITORES: [string, string][] = [['VS Code', 'Visual Studio Code'], ['Cursor', 'Cursor'], ['Windsurf', 'Windsurf'], ['Zed', 'Zed'], ['Xcode', 'Xcode']];
const editores = () => EDITORES.flatMap(([nome, arquivo]) => {
  const caminho = ['/Applications', join(homedir(), 'Applications')].map((p) => join(p, `${arquivo}.app`)).find((c) => existsSync(c));
  return caminho ? [{ nome, caminho }] : [];
});

const semRetorno = (p: Promise<unknown>) => p.then(() => undefined);
const alvoDaDiferenca = (v: any): { tarefa: string } | { plano: string } => (typeof v?.tarefa === 'string' ? { tarefa: v.tarefa } : { plano: texto(v?.plano) });

const api: { [K in keyof Api]: (...args: unknown[]) => unknown } = {
  listar: () => workspaces,
  async escolherPasta() {
    const r = await dialog.showOpenDialog(janela!, { title: 'Escolha a pasta do projeto', buttonLabel: 'Usar esta pasta', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const pasta = realpathSync(r.filePaths[0]);
    // Os agentes leem a pasta inteira: a pasta pessoal ou o disco todo seria acesso demais.
    if (pasta === realpathSync(homedir()) || pasta === parse(pasta).root || !statSync(pasta).isDirectory()) throw new Error('Escolha a pasta de um projeto, não a sua pasta pessoal ou o disco inteiro.');
    const id = createHash('sha256').update(pasta).digest('hex').slice(0, 12);
    let w = workspaces.find((x) => x.id === id);
    if (!w) { w = { id, nome: basename(pasta), pasta }; workspaces.push(w); salvarWorkspaces(); }
    return w;
  },
  esquecer(id) {
    const m = motores.get(id as string);
    if (m?.ocupado) throw new Error('Há agentes trabalhando neste projeto. Cancele as tarefas antes de tirá-lo da lista.');
    m?.fechar();
    motores.delete(id as string);
    workspaces = workspaces.filter((w) => w.id !== id);
    salvarWorkspaces();
    return workspaces;
  },
  abrir: async (id) => { const m = motor(id); await m.pronto; return m.retrato(); },
  // A leitura de cota corre em paralelo: esperar por ela deixaria a tela sem resposta.
  async conversar(id, t, anexos, para, assim, v: any) {
    const p = v?.pedaco;
    const vista: Vista | undefined = v && typeof v === 'object' ? {
      desenho: texto(v.desenho, 20), ...(typeof v.versao === 'string' && { versao: texto(v.versao, 20) }),
      ...(p && Array.isArray(p.caminho) && p.caminho.length <= 60 && p.caminho.every((n: unknown) => Number.isInteger(n) && (n as number) >= 0) && { pedaco: { tela: texto(p.tela, 40), nome: texto(p.nome, 500), caminho: p.caminho as number[] } }),
    } : undefined;
    preparar();
    const m = motor(id);
    await m.conversar(await semChaves(texto(t), assim), 'usuario', Array.isArray(anexos) ? anexos.slice(0, 20).map((a) => texto(a, 300)) : [], para === 'arquiteto' || para === 'facilitador' ? para : undefined, vista);
    void m.talvezProporEquipe().catch(() => { /* a equipe inicial dá conta */ });
  },
  async anexar(id, nome, bytes, assim) {
    if (!(bytes instanceof Uint8Array)) throw new Error('Arquivo inválido.');
    const n = texto(nome, 300);
    if (/\.(txt|md|csv|json|log)$/i.test(n)) {
      // latin1 guarda cada byte no lugar: um arquivo em outra codificação sai igual a como entrou.
      const cru = Buffer.from(bytes).toString('latin1');
      if (assim !== true) await semChaves(Buffer.from(bytes).toString('utf8'));
      const limpo = await cofre.limpar(cru);
      if (limpo !== cru) bytes = new Uint8Array(Buffer.from(limpo, 'latin1'));
    }
    return motor(id).anexar(n, bytes as Uint8Array);
  },
  novaConversa: (id) => motor(id).novaConversa(),
  async abrirPasta(id, editor) {
    const { pasta } = motor(id).workspace;
    if (editor === undefined) return shell.showItemInFolder(pasta);
    const e = editores().find((x) => x.nome === editor);
    if (!e) throw new Error('Não encontrei este editor.');
    await rodar('/usr/bin/open', ['-a', e.caminho, pasta]);
  },
  pararConversa: (id) => motor(id).pararConversa(),
  decidir: (id, m, i, aceita) => motor(id).decidir(texto(m), Number(i), aceita === true),
  aprovarPlano: (id, m) => { preparar(); return motor(id).aprovarPlano(texto(m)); },
  async aceitarResumo(id, m) {
    preparar();
    const alvo = motor(id);
    await alvo.aceitarResumo(texto(m));
    void alvo.talvezProporEquipe().catch(() => {});
  },
  maquinas: () => listarMaquinas(),
  proporEquipe: (id) => { preparar(); return motor(id).proporEquipe(); },
  criarAgente: (id, nome) => motor(id).criarAgente(texto(nome)),
  lerSkill: (id, s) => motor(id).lerSkill(texto(s)),
  instalarSkill: (id, s) => motor(id).instalarSkill(texto(s)),
  removerSkill: (id, nome) => motor(id).removerSkill(texto(nome)),
  pausar: (id, p) => motor(id).pausar(p === true),
  tentarDeNovo: async (id, t, o, assim) => { preparar(); const limpo = await semChaves(texto(o), assim); motor(id).tentarDeNovo(texto(t), limpo); },
  aceitarAssim: (id, t) => motor(id).aceitarAssim(texto(t)),
  cancelar: (id, t) => motor(id).cancelar(texto(t)),
  iniciarGit: (id) => motor(id).iniciarGit(),
  async configurar(id, c: any) {
    if (typeof c?.comandoServidor === 'string') await semChaves(c.comandoServidor, false, true); // JWT_SECRET=teste em um comando é comum e inofensivo
    for (const v of Array.isArray(c?.verificacoes) ? c.verificacoes : []) await semChaves(String(v?.comando ?? ''), false, true);
    motor(id).configurar(c);
  },
  cofre: () => { cofre.destrancar(); return cofre.estado(); },
  async guardarSegredo(d: any, id) {
    if (!d || typeof d !== 'object') throw new Error('Dados inválidos.');
    await cofre.guardar(d, id === undefined ? undefined : texto(id, 100));
    for (const m of motores.values()) m.verCofre();
  },
  removerSegredo: (id) => cofre.remover(texto(id, 100)),
  recusarPedido: (id, p) => motor(id).recusarPedido(texto(p, 100)),
  reabrirPedido: (id, p) => motor(id).reabrirPedido(texto(p, 100)),
  sugerirVerificacoes: (id) => motor(id).sugerirVerificacoes(),
  verDiferenca: (id, alvo) => motor(id).verDiferenca(alvoDaDiferenca(alvo)),
  entregarPlano: (id, p, como) => motor(id).entregarPlano(texto(p), como === 'pr' ? 'pr' : 'juntar'),
  descartarPlano: (id, p) => motor(id).descartarPlano(texto(p)),
  telasDoDesenho: (id, d) => motor(id).telasDoDesenho(texto(d, 20)),
  editarDesenho: (id, d, tela, jsx) => motor(id).editarDesenho(texto(d, 20), texto(tela, 40), texto(jsx, 600_000)),
  async fotoDoDesenho(id, d, v) {
    const png = await motor(id).fotoDoDesenho(texto(d, 20), texto(v, 20));
    return png && `data:image/jpeg;base64,${nativeImage.createFromBuffer(Buffer.from(png)).resize({ width: 640 }).toJPEG(82).toString('base64')}`;
  },
  voltarDesenho: (id, d, v) => motor(id).voltarDesenho(texto(d, 20), texto(v, 20)),
  refazerDesenho: (id, d, v) => { preparar(); motor(id).refazerDesenho(texto(d, 20), texto(v, 20)); },
  pararDesenho: (id, d) => motor(id).pararDesenho(texto(d, 20)),
  removerDesenho: (id, d) => motor(id).removerDesenho(texto(d, 20)),
  aprovarDesenho: (id, d, v) => { preparar(); return motor(id).aprovarDesenho(texto(d, 20), texto(v, 20)); },
  aceitarMemoria: (id, alcance, m) => motor(id).aceitarMemoria(alcance === 'pessoal' ? 'pessoal' : 'projeto', texto(m)),
  removerMemoria: (id, alcance, m) => motor(id).removerMemoria(alcance === 'pessoal' ? 'pessoal' : 'projeto', texto(m)),
  aceitarTrava: (id, t) => motor(id).aceitarTrava(texto(t)),
  removerTrava: (id, t) => motor(id).removerTrava(texto(t)),
  removerRoteiro: (id, r) => motor(id).removerRoteiro(texto(r, 100)),
  definirRitmo(r) {
    if (r !== 'leve' && r !== 'equilibrado' && r !== 'maximo') throw new Error('Ritmo desconhecido.');
    recursos.mudarRitmo(r);
    preferencias.ritmo = r;
    salvarPreferencias();
  },
  escolherModo: (id, modo) => motor(id).escolherModo(modo === 'autonomo' ? 'autonomo' : 'acompanhar'),
  lerArtefato: (id, a) => motor(id).lerArtefato(texto(a)),
  mostrarArtefato: (id, a) => shell.showItemInFolder(motor(id).caminhoDoArtefato(texto(a))),
  removerArtefato: (id, a) => motor(id).removerArtefato(texto(a)),
  aceitarEquipe: (id) => motor(id).aceitarEquipe(),
  mostrarAgente(id, nome) {
    const a = motor(id).agentes.find((x) => x.nome === nome);
    if (a) shell.showItemInFolder(a.arquivo);
  },
  mostrarArquivo(id, qual) {
    const arquivo = join(motor(id).loja.pasta, qual === 'pasta' ? 'agentes' : qual === 'projeto' ? 'projeto.md' : 'arquitetura.md');
    if (!existsSync(arquivo)) throw new Error('Este arquivo ainda não existe.');
    shell.showItemInFolder(arquivo);
  },
  async sistema() {
    carregarTabela();
    await atualizarCotas(); // também confirma o login do Antigravity
    const provedores = await verProvedores();
    return { editores: editores().map((e) => e.nome), provedores, cotas: [...roteador.cotas.values()], tabela: roteador.tabela, versoes: roteador.versoes, setup: setup.estado };
  },
  avaliarModelos: (comTeste) => { preparar(); return semRetorno(setup.avaliar(comTeste === true)); },
  pararAvaliacao: () => setup.parar(),
  provaVisual(modelo, qual) {
    const m = texto(modelo, 200);
    if (!setup.estado.avaliacoes.some((a) => `${a.provedor}/${a.modelo}` === m && a.visual)) return null;
    const arquivo = setup.fotoDaProva(m, qual === 'celular' ? 'celular' : 'computador');
    return existsSync(arquivo) ? `data:image/png;base64,${readFileSync(arquivo).toString('base64')}` : null;
  },
  aplicarProposta() {
    const { proposta } = setup.estado;
    if (!proposta) throw new Error('Não há proposta para aplicar.');
    gravar(dados('modelos.json'), JSON.stringify(proposta, null, 2));
    carregarTabela();
  },
  mostrarModelos: () => shell.showItemInFolder(dados('modelos.json')),
};

/** Um quadro pequeno por ação: basta para acompanhar e não pesa. */
function aoVivo(projeto: string, tarefa: string, titulo: string, passo: string, png?: Uint8Array) {
  if (!janela) return;
  const imagem = png && `data:image/jpeg;base64,${nativeImage.createFromBuffer(Buffer.from(png)).resize({ width: 720 }).toJPEG(70).toString('base64')}`;
  janela.webContents.send('aoVivo', { projeto, tarefa, titulo, passo, imagem });
}

/** Só interrompe quem não está olhando. */
function notificar(titulo: string, corpo: string) {
  if (janela?.isFocused() || !Notification.isSupported()) return;
  const n = new Notification({ title: titulo, body: corpo });
  n.on('click', () => { if (!janela) criarJanela(); janela?.show(); janela?.focus(); });
  n.show();
}

const paginaLocal = pathToFileURL(join(import.meta.dirname, '../renderer/index.html')).href;
const paginaDev = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
const ehNossa = (url: string) => (paginaDev ? new URL(url).origin === new URL(paginaDev).origin : url.split(/[?#]/)[0] === paginaLocal);

for (const m of METODOS) {
  ipcMain.handle(`api:${m}`, async (evento, ...args) => {
    if (!evento.senderFrame || evento.senderFrame !== janela?.webContents.mainFrame || !ehNossa(evento.senderFrame.url)) return { erro: 'Origem não autorizada.' };
    try { return { valor: await api[m](...args) }; } catch (e) { return { erro: (e as Error).message }; }
  });
}

function abrirNoNavegador(url: string) {
  try { if (['https:', 'http:'].includes(new URL(url).protocol)) void shell.openExternal(url); } catch { /* link inválido */ }
}

function criarJanela() {
  janela = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600, title: 'Jonathan', show: false,
    // A barra de título some e a lateral deixa passar o desfoque do sistema.
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 15 }, vibrancy: 'sidebar', visualEffectState: 'followWindow', backgroundColor: '#00000000',
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  if (!process.env.JONATHAN_OCULTO) janela.once('ready-to-show', () => janela?.show());
  janela.on('closed', () => { janela = null; });
  // Links citados pelos agentes abrem no navegador, nunca dentro do app.
  janela.webContents.setWindowOpenHandler(({ url }) => { abrirNoNavegador(url); return { action: 'deny' }; });
  janela.webContents.on('will-navigate', (e, url) => { if (!ehNossa(url)) { e.preventDefault(); abrirNoNavegador(url); } });
  janela.webContents.session.setPermissionRequestHandler((_wc, permissao, responder) => responder(permissao === 'clipboard-sanitized-write')); // botões de copiar
  void janela.loadURL(paginaDev ?? paginaLocal);
}

app.on('second-instance', () => { if (janela?.isMinimized()) janela.restore(); janela?.focus(); });
void app.whenReady().then(() => {
  try { workspaces = lerJson<Workspace[]>(dados('workspaces.json')) ?? []; } catch { workspaces = []; }
  carregarTabela();
  servirArtefatos(session.defaultSession, (projeto, id) => {
    const w = workspaces.find((x) => x.id === projeto);
    if (!w) return null;
    try {
      const a = new Artefatos(join(w.pasta, '.jonathan', 'artefatos'));
      const achado = a.listar().find((x) => x.id === id);
      return achado ? { caminho: a.caminho(id), tipo: achado.tipo } : null;
    } catch { return null; }
  });
  servirPrancheta(session.defaultSession);
  criarJanela();
  // A leitura do Antigravity não gasta cota. A do Claude chega sozinha a cada uso.
  setInterval(() => { if (janela?.isVisible()) void atualizarCotas(); }, 5 * 60_000).unref();
  app.on('activate', () => { if (!janela) criarJanela(); });
});
// Fechar a janela no Mac mantém os agentes trabalhando; sair do app encerra tudo.
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('will-quit', () => {
  for (const m of motores.values()) try { m.fechar(); } catch { /* o importante é encerrar as CLIs abaixo */ }
  setup.parar();
  recursos.fechar();
  encerrarVerificacoes();
  encerrarServidores();
  encerrarTodos();
  ponte.fechar();
  cofre.fechar();
});
