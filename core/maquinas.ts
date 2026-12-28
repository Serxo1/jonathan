// Quais computadores a pessoa tem. Só lista: nada aqui entra em outra máquina nem lê chaves.
import { execFile } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { connect } from 'node:net';
import { arch, cpus, totalmem } from 'node:os';
import { promisify } from 'node:util';
import { acharComando } from './processo.ts';
import type { ListaMaquinas, Maquina } from './tipos.ts';

const rodar = promisify(execFile);
const NO_APP = '/Applications/Tailscale.app/Contents/MacOS/Tailscale';
const SISTEMAS: Record<string, string> = { macos: 'macOS', linux: 'Linux', windows: 'Windows', freebsd: 'FreeBSD', openbsd: 'OpenBSD' };

/** O app da loja não instala o comando no terminal; o programa dentro dele faz o mesmo papel. */
function comandoTailscale(): string | null {
  const achado = acharComando('tailscale');
  if (achado) return achado;
  try { accessSync(NO_APP, constants.X_OK); return NO_APP; } catch { return null; }
}

/** Só pergunta se a porta atende; fecha antes de qualquer troca. */
function atende(ip: string, porta: number, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = connect({ host: ip, port: porta });
    const fim = (r: boolean) => { s.destroy(); resolve(r); };
    s.setTimeout(ms, () => fim(false));
    s.once('connect', () => fim(true));
    s.once('error', () => fim(false));
  });
}

const limpo = (v: unknown, max = 60) => (typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, max) : '');

/** Celulares e TVs aparecem na rede, mas não servem para trabalhar. */
export function lerTailscale(d: any): { maquina: Maquina; ip?: string }[] {
  return Object.values<any>(d?.Peer ?? {}).flatMap((p) => {
    const sistema = SISTEMAS[limpo(p?.OS).toLowerCase()];
    // Máquinas que outra pessoa compartilhou não são da pessoa para usar.
    if (!sistema || p.ShareeNode || (d.Self?.UserID !== undefined && p.UserID !== d.Self.UserID && !p.Tags?.length)) return [];
    const nome = limpo(p.HostName) || limpo(p.DNSName).split('.')[0];
    const id = limpo(p.ID) || limpo(p.PublicKey);
    if (!nome || !id) return [];
    const ip = (Array.isArray(p.TailscaleIPs) ? p.TailscaleIPs : []).find((x: unknown) => typeof x === 'string' && /^100\.\d+\.\d+\.\d+$/.test(x));
    const comChave = Array.isArray(p.sshHostKeys) && p.sshHostKeys.length > 0;
    return [{ maquina: { id, nome, sistema, origem: 'tailscale' as const, ligada: p.Online === true, ...(comChave && { ssh: true, detalhe: 'Tailscale SSH' }) }, ip }];
  }).sort((a, b) => Number(b.maquina.ligada) - Number(a.maquina.ligada) || a.maquina.nome.localeCompare(b.maquina.nome));
}

export async function listarMaquinas(comando = comandoTailscale()): Promise<ListaMaquinas> {
  const esta: Maquina = {
    id: 'esta', nome: 'Este Mac', sistema: 'macOS', origem: 'esta', ligada: true,
    detalhe: `${Math.round(totalmem() / 2 ** 30)} GB de memória, ${cpus().length} núcleos${arch() === 'arm64' ? ', Apple Silicon' : ''}`,
  };
  if (!comando) return { maquinas: [esta], tailscale: 'ausente' };
  try {
    const { stdout } = await rodar(comando, ['status', '--json'], { timeout: 8_000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, TAILSCALE_BE_CLI: '1' } });
    const d = JSON.parse(stdout);
    if (d.BackendState !== 'Running') return { maquinas: [esta], tailscale: 'desligado' };
    const outras = await Promise.all(lerTailscale(d).slice(0, 50).map(async ({ maquina, ip }) => (
      maquina.ssh || !maquina.ligada || !ip ? maquina : { ...maquina, ssh: await atende(ip, 22, 1_500) })));
    return { maquinas: [esta, ...outras], tailscale: 'ativo' };
  } catch { return { maquinas: [esta], tailscale: 'desligado' }; }
}
