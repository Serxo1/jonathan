import { spawn, type ChildProcess } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

export type TipoErro = 'cota' | 'login' | 'tempo' | 'cancelado' | 'modelo' | 'falha';

export class ErroProvedor extends Error {
  tipo: TipoErro;
  liberaEm?: number;
  constructor(tipo: TipoErro, mensagem: string, liberaEm?: number) {
    super(mensagem);
    this.tipo = tipo;
    this.liberaEm = liberaEm;
  }
}

/** Apps abertos pelo Finder não herdam o PATH do terminal, então somamos os lugares usuais. */
export function caminhosDeBusca(): string[] {
  const extras = [join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin'];
  return [...new Set([...(process.env.PATH ?? '').split(delimiter), ...extras])].filter(Boolean);
}

export function acharComando(nome: string): string | null {
  for (const pasta of caminhosDeBusca()) {
    const caminho = join(pasta, nome);
    try { accessSync(caminho, constants.X_OK); return caminho; } catch { /* tenta a próxima */ }
  }
  return null;
}

const vivos = new Set<ChildProcess>();

/** Encerra a CLI e tudo o que ela tiver aberto (o processo lidera o próprio grupo). */
function encerrar(filho: ChildProcess, sinal: NodeJS.Signals = 'SIGTERM') {
  if (filho.pid === undefined) return;
  try { process.kill(-filho.pid, sinal); } catch { /* já terminou */ }
}

export function encerrarTodos() {
  for (const filho of vivos) encerrar(filho, 'SIGKILL');
}

export interface OpcoesProcesso {
  comando: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  entrada: string;
  sinal: AbortSignal;
  /** Recebe cada linha JSON. Devolve true quando a resposta final chegou. */
  aoReceber: (dado: any) => boolean;
  ociosoMs?: number;
  totalMs?: number;
}

/**
 * Roda uma CLI que fala NDJSON. As CLIs às vezes travam depois (ou no lugar) da
 * resposta final, então há limite de silêncio, limite total e uma folga curta
 * para sair sozinha depois do resultado.
 */
export function rodarNdjson(o: OpcoesProcesso): Promise<{ codigo: number | null; stderr: string; terminou: boolean }> {
  const ociosoMs = o.ociosoMs ?? 10 * 60_000;
  const totalMs = o.totalMs ?? 40 * 60_000;
  return new Promise((resolve, reject) => {
    if (o.sinal.aborted) return reject(new ErroProvedor('cancelado', 'Cancelado.'));
    const filho = spawn(o.comando, o.args, { cwd: o.cwd, env: o.env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
    vivos.add(filho);
    let resto = '';
    let stderr = '';
    let terminou = false;
    let erro: ErroProvedor | null = null;
    let forcar: NodeJS.Timeout | undefined;
    let folga: NodeJS.Timeout | undefined;

    const parar = (e: ErroProvedor | null) => {
      if (e && !erro && !terminou) erro = e;
      encerrar(filho);
      forcar ??= setTimeout(() => encerrar(filho, 'SIGKILL'), 3_000);
    };
    const abortar = () => parar(new ErroProvedor('cancelado', 'Cancelado.'));
    const total = setTimeout(() => parar(new ErroProvedor('tempo', 'A tarefa passou do tempo máximo.')), totalMs);
    let ocioso = setTimeout(silencio, ociosoMs);
    function silencio() { parar(new ErroProvedor('tempo', 'A CLI ficou sem responder.')); }

    const linha = (texto: string) => {
      if (!texto.trim()) return;
      let dado: unknown;
      try { dado = JSON.parse(texto); } catch { return; } // avisos fora do protocolo
      let fim = false;
      try { fim = o.aoReceber(dado); } catch (e) { return parar(e instanceof ErroProvedor ? e : new ErroProvedor('falha', (e as Error).message)); }
      if (fim && !terminou) {
        terminou = true;
        folga = setTimeout(() => parar(null), 5_000);
      }
    };

    o.sinal.addEventListener('abort', abortar, { once: true });
    filho.stdout.setEncoding('utf8').on('data', (parte: string) => {
      clearTimeout(ocioso);
      ocioso = setTimeout(silencio, ociosoMs);
      const linhas = (resto + parte).split('\n');
      resto = linhas.pop() ?? '';
      linhas.forEach(linha);
    });
    filho.stderr.setEncoding('utf8').on('data', (parte: string) => { stderr = (stderr + parte).slice(-8_000); });
    filho.stdin.on('error', () => { /* a CLI saiu antes de ler tudo; o código de saída explica */ });
    filho.stdin.end(o.entrada);

    const limpar = () => {
      vivos.delete(filho);
      for (const t of [total, ocioso, forcar, folga]) clearTimeout(t);
      o.sinal.removeEventListener('abort', abortar);
    };
    filho.on('error', (e) => { limpar(); reject(new ErroProvedor('falha', `Não consegui abrir ${o.comando}: ${e.message}`)); });
    filho.on('close', (codigo) => {
      linha(resto);
      limpar();
      if (erro) reject(erro);
      else resolve({ codigo, stderr, terminou });
    });
  });
}
