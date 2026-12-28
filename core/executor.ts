import { join } from 'node:path';
import type { Roteador } from './modelos.ts';
import { acharComando, ErroProvedor } from './processo.ts';
import { gastoDe } from './precos.ts';
import { acharSegredos } from './projeto.ts';
import type { Provedor } from './provedores/tipos.ts';
import type { Atividade, Familia, Gasto, IdProvedor, OpcaoModelo, Tentativa, TipoTarefa } from './tipos.ts';

export interface Trabalho {
  tipo: TipoTarefa;
  autores?: Familia[];
  sistema: string;
  prompt: string;
  esquema: object;
  projeto: string;
  acesso: 'leitura' | 'edicao';
  web: boolean;
  sinal: AbortSignal;
  /** Confere e normaliza os dados. Se lançar erro, o próximo modelo é tentado. */
  conferir: (dados: any) => unknown;
  aoAgir?: (a: Atividade) => void;
  aoAlterar?: (arquivo: string) => void;
  aoFalhar?: (t: Tentativa) => void;
  /** `modelo` começa como a última versão conhecida e é corrigido quando a CLI informa a real. */
  aoTentar?: (o: OpcaoModelo, modelo: string) => void;
  /** Id da tarefa que paga a conta. Sem ele, é do projeto. */
  conta?: string;
  aoGastar?: (g: Gasto) => void;
  /** Força estes modelos, nesta ordem, em vez da tabela. */
  opcoes?: OpcaoModelo[];
}
export interface Feito { dados: any; opcao: OpcaoModelo; modelo: string; inicio: string }

export class SemModelo extends Error {
  /** Preenchido quando só falta cota: a tarefa pode esperar e tentar de novo sozinha. */
  liberaEm?: number;
  constructor(mensagem: string, liberaEm?: number) {
    super(mensagem);
    this.liberaEm = liberaEm;
  }
}

/** Configurações que mandam em outras ferramentas: um agente não deve poder alterá-las. */
const PROTEGIDOS = ['.jonathan', '.git', '.claude', '.agents', '.gemini', '.vscode', '.husky', '.mcp.json'];

/** Roda um trabalho no melhor modelo livre e passa para o próximo quando um falha. */
export class Executor {
  provedores: Record<IdProvedor, Provedor>;
  roteador: Roteador;
  localizar: (comando: string) => string | null;
  /** Último problema de login visto em cada provedor, para mostrar na tela. */
  semLogin = new Map<IdProvedor, string>();
  constructor(provedores: Record<IdProvedor, Provedor>, roteador: Roteador, localizar = acharComando) {
    this.provedores = provedores;
    this.roteador = roteador;
    this.localizar = localizar;
  }

  /** O mesmo executor, que avisa quanto cada trabalho gastou. */
  contando(anotar: (g: Gasto, conta?: string) => void): Executor {
    const outro: Executor = Object.create(this);
    outro.executar = (t) => this.executar({ ...t, aoGastar: (g) => { anotar(g, t.conta); t.aoGastar?.(g); } });
    return outro;
  }

  async executar(t: Trabalho): Promise<Feito> {
    const segredos = acharSegredos(t.projeto);
    const fora = new Set<IdProvedor>();
    let tentou = false;
    let soCota = true;
    let ultimoErro = '';

    for (const opcao of t.opcoes ?? this.roteador.opcoes(t.tipo, t.autores)) {
      // A cota pode ter acabado durante a tentativa anterior, inclusive em outra tarefa.
      if (fora.has(opcao.provedor) || !this.roteador.disponivel(opcao.cota)) continue;
      const provedor = this.provedores[opcao.provedor];
      const caminho = this.localizar(provedor.comando);
      if (!caminho) { ultimoErro = `${provedor.nome} não está instalado.`; fora.add(opcao.provedor); continue; }

      const inicio = new Date().toISOString();
      let modelo = this.roteador.versoes[opcao.modelo] ?? opcao.modelo;
      t.aoTentar?.(opcao, modelo);
      const retomada = tentou && t.acesso === 'edicao'
        ? '\n\nATENÇÃO: outro agente começou esta tarefa e foi interrompido. Confira o estado atual dos arquivos antes de alterar e continue de onde ele parou.' : '';
      tentou = true;
      try {
        const r = await provedor.executar(caminho, {
          sistema: t.sistema, prompt: t.prompt + retomada, modelo: opcao.modelo, esforco: opcao.esforco, cwd: t.projeto,
          acesso: t.acesso, web: t.web, esquema: t.esquema, segredos, protegidos: PROTEGIDOS.map((c) => join(t.projeto, c)),
          sinal: t.sinal,
          aoSaberModelo: (real) => {
            if (real === modelo) return;
            if (opcao.provedor === 'claude' && opcao.modelo !== real) this.roteador.versoes[opcao.modelo] = real;
            modelo = real;
            t.aoTentar?.(opcao, real);
          },
          aoAlterar: (a) => t.aoAlterar?.(a),
          aoAgir: (a) => t.aoAgir?.(a),
          aoSaberCota: (cota) => this.roteador.anotarCota(cota),
          aoGastar: (u) => t.aoGastar?.(gastoDe(modelo, u)),
        });
        const dados = t.conferir(r.dados);
        this.semLogin.delete(opcao.provedor);
        return { dados, opcao, modelo, inicio };
      } catch (e) {
        if (t.sinal.aborted) throw new ErroProvedor('cancelado', 'Cancelado.');
        const erro = e instanceof ErroProvedor ? e : new ErroProvedor('falha', (e as Error).message);
        ultimoErro = erro.message;
        t.aoFalhar?.({ modelo, inicio, fim: new Date().toISOString(), desfecho: `${erro.tipo}: ${erro.message}` });
        if (erro.tipo === 'cota') this.roteador.esgotar(opcao.cota, erro.liberaEm);
        else if (erro.tipo === 'login') { fora.add(opcao.provedor); this.semLogin.set(opcao.provedor, erro.message); }
        else soCota = false;
      }
    }
    const liberaEm = soCota ? this.roteador.proximaLiberacao(t.tipo, (o) => !fora.has(o.provedor)) : undefined;
    if (liberaEm) throw new SemModelo(`As cotas dos modelos desta tarefa acabaram. A próxima libera às ${new Date(liberaEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`, liberaEm);
    throw new SemModelo(ultimoErro || 'Nenhum modelo disponível para esta tarefa.');
  }
}
