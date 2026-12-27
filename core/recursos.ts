import { execFile } from 'node:child_process';
import { availableParallelism, cpus, freemem, totalmem } from 'node:os';
import { promisify } from 'node:util';
import { ErroProvedor } from './processo.ts';
import type { EstadoMaquina, Ritmo } from './tipos.ts';

const rodar = promisify(execFile);

export type TipoTrabalho = 'agente' | 'verificacao';
export interface Medida {
  /** Uso de CPU de 0 a 1 desde a medida anterior. */
  cpu: number;
  /** Memória disponível de 0 a 1, contando o que o sistema consegue liberar. */
  memoriaLivre: number;
  /** Alerta do próprio macOS, que enxerga compressão e troca com o disco. */
  pressao?: 'alerta' | 'critica';
  /** Carga da bateria de 0 a 1, só quando fora da tomada. */
  bateria?: number;
  /** O sistema reduziu a velocidade por calor. */
  quente?: boolean;
}

/** Medidor do sistema. No Mac, `freemem()` ignora a memória que pode ser liberada, então usamos o índice do próprio sistema. */
export function criarMedidor(): () => Promise<Medida> {
  let antes = cpus();
  return async () => {
    const agora = cpus();
    let total = 0, parado = 0;
    agora.forEach((c, i) => {
      for (const [k, v] of Object.entries(c.times)) {
        const d = v - (antes[i]?.times[k as keyof typeof c.times] ?? v);
        total += d;
        if (k === 'idle') parado += d;
      }
    });
    antes = agora;
    const medida: Medida = { cpu: total > 0 ? 1 - parado / total : 0, memoriaLivre: freemem() / totalmem() };
    if (process.platform !== 'darwin') return medida;
    const ler = (cmd: string, args: string[]) => rodar(cmd, args, { timeout: 2_000 }).then((r) => r.stdout, () => '');
    const [nivel, pressao, bateria, calor] = await Promise.all([
      ler('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_level']), ler('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level']),
      ler('/usr/bin/pmset', ['-g', 'batt']), ler('/usr/bin/pmset', ['-g', 'therm']),
    ]);
    if (/^\d+\s*$/.test(nivel)) medida.memoriaLivre = Number(nivel) / 100;
    medida.pressao = ({ 2: 'alerta', 4: 'critica' } as const)[Number(pressao) as 2 | 4];
    if (/Battery Power/.test(bateria)) { const m = /(\d+)%/.exec(bateria); if (m) medida.bateria = Number(m[1]) / 100; }
    const limite = /CPU_Speed_Limit\s*=\s*(\d+)/.exec(calor);
    medida.quente = !!limite && Number(limite[1]) < 80;
    return medida;
  };
}

/**
 * Até onde cada ritmo deixa ir. Um agente ocupa menos de 200 MB e passa quase todo o tempo esperando a internet;
 * testes e builds usam memória e processador de verdade. Por isso cada um tem o próprio freio.
 */
const RITMOS: Record<Ritmo, { cpu: number; memoria: number; memoriaAgente: number; agentes: number; porNucleo: number; gbPorAgente: number; gbPorVerificacao: number }> = {
  leve: { cpu: 0.5, memoria: 0.4, memoriaAgente: 0.25, agentes: 2, porNucleo: 0.15, gbPorAgente: 4, gbPorVerificacao: 8 },
  equilibrado: { cpu: 0.75, memoria: 0.25, memoriaAgente: 0.15, agentes: 6, porNucleo: 0.35, gbPorAgente: 2, gbPorVerificacao: 4 },
  maximo: { cpu: 0.9, memoria: 0.15, memoriaAgente: 0.12, agentes: 12, porNucleo: 0.6, gbPorAgente: 1.3, gbPorVerificacao: 2.7 },
};
/** Abaixo disto o Mac começa a travar: além de não abrir nada, soltamos o que for mais recente. */
const MEMORIA_CRITICA = 0.08;
const BATERIA_BAIXA = 0.2;

interface Pedido { tipo: TipoTrabalho; abrir: () => void; desistir: (e: Error) => void }
interface Vaga { tipo: TipoTrabalho; controle: AbortController }

/** Lançado quando o app interrompe um trabalho para o computador respirar. Quem chamou deve pôr de volta na fila. */
export class SemFolego extends Error {
  constructor() { super('Interrompido para aliviar o computador.'); }
}

/**
 * Decide quantos agentes e verificações rodam ao mesmo tempo. Abre um por vez e mede
 * o efeito antes do próximo, em vez de adivinhar um número que sirva para todo computador.
 */
export class Recursos {
  ritmo: Ritmo;
  private medir: () => Promise<Medida>;
  private avisar: () => void;
  private nucleos: number;
  private memoriaGb: number;
  private intervalo: number;
  private medida: Medida = { cpu: 0, memoriaLivre: 1 };
  private vagas = new Set<Vaga>();
  private fila: Pedido[] = [];
  private relogio: NodeJS.Timeout | undefined;
  private medindo = false;
  private freio: string | undefined;

  constructor(o: { ritmo?: Ritmo; medir?: () => Promise<Medida>; avisar?: () => void; nucleos?: number; memoriaGb?: number; intervalo?: number } = {}) {
    this.ritmo = o.ritmo ?? 'equilibrado';
    this.medir = o.medir ?? criarMedidor();
    this.avisar = o.avisar ?? (() => {});
    this.nucleos = o.nucleos ?? availableParallelism();
    this.memoriaGb = o.memoriaGb ?? totalmem() / 2 ** 30;
    this.intervalo = o.intervalo ?? 2_000;
  }

  private contar(tipo: TipoTrabalho) { return [...this.vagas].filter((v) => v.tipo === tipo).length; }
  teto(tipo: TipoTrabalho): number {
    const r = RITMOS[this.ritmo];
    const cabem = Math.floor(this.memoriaGb / (tipo === 'agente' ? r.gbPorAgente : r.gbPorVerificacao));
    return Math.max(1, Math.min(cabem, tipo === 'agente' ? r.agentes : Math.floor(this.nucleos * r.porNucleo)));
  }
  estado(): EstadoMaquina {
    return {
      ritmo: this.ritmo, cpu: this.medida.cpu, memoriaLivre: this.medida.memoriaLivre,
      agentes: this.contar('agente'), verificacoes: this.contar('verificacao'), esperando: this.fila.length,
      ...(this.fila.length && this.freio && { freio: this.freio }),
    };
  }
  mudarRitmo(ritmo: Ritmo) { this.ritmo = ritmo; this.avisar(); void this.ciclo(); }

  private critica() { return this.medida.pressao === 'critica' || this.medida.memoriaLivre < MEMORIA_CRITICA; }
  /** Motivo para não abrir mais um agora, ou undefined se pode. */
  private impedimento(tipo: TipoTrabalho): string | undefined {
    const m = this.medida;
    const r = RITMOS[this.ritmo];
    if (this.critica()) return 'Memória quase no fim';
    if (this.contar(tipo) >= this.teto(tipo)) return tipo === 'agente' ? 'Limite de agentes deste ritmo' : 'Limite de verificações deste ritmo';
    // Sempre deixa um trabalho andar: se outro programa ocupa o computador, a fila anda devagar, mas anda.
    if (this.contar(tipo) === 0) return undefined;
    const leve = tipo === 'agente' && this.ritmo !== 'leve';
    if (m.memoriaLivre < (tipo === 'agente' ? r.memoriaAgente : r.memoria) || (m.pressao === 'alerta' && !leve && this.ritmo !== 'maximo')) return 'Pouca memória livre';
    if (m.cpu > (leve ? 0.95 : r.cpu)) return 'Processador ocupado';
    if (m.quente) return 'O computador está quente';
    if (m.bateria !== undefined && m.bateria < BATERIA_BAIXA) return 'Bateria baixa';
    return undefined;
  }

  /**
   * Espera uma vaga e roda o trabalho. O sinal recebido por `fazer` também dispara se o
   * computador ficar sem memória; nesse caso a promessa rejeita com SemFolego.
   */
  async usar<T>(tipo: TipoTrabalho, sinal: AbortSignal, fazer: (sinal: AbortSignal) => Promise<T>): Promise<T> {
    await this.esperar(tipo, sinal);
    const vaga: Vaga = { tipo, controle: new AbortController() };
    this.vagas.add(vaga);
    this.avisar();
    try {
      const r = await fazer(AbortSignal.any([sinal, vaga.controle.signal]));
      if (vaga.controle.signal.aborted && !sinal.aborted) throw new SemFolego();
      return r;
    } catch (e) {
      if (vaga.controle.signal.aborted && !sinal.aborted) throw new SemFolego();
      throw e;
    } finally {
      this.vagas.delete(vaga);
      this.avisar();
      void this.ciclo();
    }
  }

  private esperar(tipo: TipoTrabalho, sinal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (sinal.aborted) return reject(new ErroProvedor('cancelado', 'Cancelado.'));
      const cancelar = () => {
        this.fila = this.fila.filter((p) => p !== pedido);
        this.avisar();
        reject(new ErroProvedor('cancelado', 'Cancelado.'));
      };
      const pedido: Pedido = { tipo, abrir: () => { sinal.removeEventListener('abort', cancelar); resolve(); }, desistir: reject };
      sinal.addEventListener('abort', cancelar, { once: true });
      this.fila.push(pedido);
      void this.ciclo();
    });
  }

  private async ciclo() {
    if (this.medindo) return;
    this.medindo = true;
    clearTimeout(this.relogio);
    try { this.medida = await this.medir(); } catch { /* sem medida nova, vale a última */ }
    this.medindo = false;

    if (this.critica()) {
      // Solta uma verificação por vez, a mais nova, e só se sobrar outra trabalhando. Agentes não: perderiam cota já gasta.
      const novas = [...this.vagas].filter((v) => v.tipo === 'verificacao' && !v.controle.signal.aborted);
      if (novas.length > 1) novas.at(-1)!.controle.abort();
    }
    // Um de cada tipo por medida: o efeito do que acabou de abrir aparece antes de abrir o próximo.
    let freio: string | undefined;
    for (const tipo of ['verificacao', 'agente'] as const) {
      const pedido = this.fila.find((p) => p.tipo === tipo);
      if (!pedido) continue;
      const motivo = this.impedimento(tipo);
      if (motivo) { freio ??= motivo; continue; }
      this.fila = this.fila.filter((p) => p !== pedido);
      pedido.abrir();
    }
    this.freio = freio;
    this.avisar();
    if (this.fila.length || this.vagas.size) this.relogio = setTimeout(() => void this.ciclo(), this.intervalo);
  }

  fechar() { clearTimeout(this.relogio); }
}
