import { janelasDoAgy } from './cotas.ts';
import type { EstadoCota, Familia, OpcaoModelo, TabelaModelos, TipoTarefa } from './tipos.ts';

const c = (modelo: string, esforco?: OpcaoModelo['esforco']): OpcaoModelo => ({ provedor: 'claude', modelo, familia: 'claude', cota: 'claude', ...(esforco && { esforco }) });
const g = (modelo: string): OpcaoModelo => ({ provedor: 'agy', modelo, familia: 'gemini', cota: 'agy-gemini' });
// O Antigravity também oferece Claude, em uma cota separada da do Gemini e da assinatura Claude.
const gc = (modelo: string): OpcaoModelo => ({ provedor: 'agy', modelo, familia: 'claude', cota: 'agy-3p' });

/**
 * No Claude pedimos pelo apelido ("opus"), que a CLI troca sozinha pela versão mais nova.
 * Aqui fica a última versão que cada apelido usou, só para mostrar na tela.
 */
export const VERSOES_CONHECIDAS: Record<string, string> = { opus: 'claude-opus-5-6', sonnet: 'claude-sonnet-5-6', haiku: 'claude-haiku-5-5' };

/** Ponto de partida escolhido à mão. A fase 2 vai pesquisar e medir para preencher isto. */
export const TABELA_PADRAO: TabelaModelos = {
  arquitetura: [c('opus', 'high'), gc('claude-opus-5-5-high'), g('gemini-4-neon-high')],
  implementacao: [c('sonnet', 'medium'), g('gemini-4-neon-medium'), gc('claude-sonnet-5-5-medium')],
  // O que a pessoa vê: até a sua própria avaliação dizer outra coisa, o Claude vem primeiro.
  interface: [c('opus', 'medium'), gc('claude-opus-5-5-medium'), c('sonnet', 'medium'), g('gemini-4-neon-high')],
  revisao: [g('gemini-4-neon-high'), c('opus', 'medium'), gc('claude-opus-5-5-medium')],
  pesquisa: [g('gemini-4-hydrogen-medium'), c('sonnet', 'low'), gc('claude-sonnet-5-5-low')],
  escrita: [c('sonnet', 'low'), g('gemini-4-neon-low'), gc('claude-sonnet-5-5-low')],
  simples: [g('gemini-4-hydrogen-low'), c('haiku'), gc('claude-sonnet-5-5-low')],
};

/** Guarda o que sabemos das cotas e decide a ordem dos modelos para cada tarefa. */
export class Roteador {
  tabela: TabelaModelos;
  cotas = new Map<string, EstadoCota>();
  /** Chamado a cada leitura nova, para a tela acompanhar. */
  aoMudar?: () => void;
  versoes: Record<string, string> = { ...VERSOES_CONHECIDAS };
  constructor(tabela: TabelaModelos = TABELA_PADRAO) { this.tabela = tabela; }

  anotarCota(nova: EstadoCota) {
    this.cotas.set(nova.grupo, { ...this.cotas.get(nova.grupo), ...nova });
    this.aoMudar?.();
  }
  /** Sem horário informado, tenta o grupo de novo em 15 minutos. */
  esgotar(grupo: string, liberaEm?: number, agora = Date.now()) {
    this.anotarCota({ grupo, esgotadaAte: liberaEm && liberaEm > agora ? liberaEm : agora + 15 * 60_000 });
  }
  disponivel(grupo: string, agora = Date.now()) {
    return (this.cotas.get(grupo)?.esgotadaAte ?? 0) <= agora;
  }

  /**
   * Modelos a tentar, em ordem. Em revisões, quem não escreveu o trabalho vem
   * primeiro: outra família de modelo tende a enxergar erros diferentes.
   */
  opcoes(tipo: TipoTarefa, autores: Familia[] = [], agora = Date.now()): OpcaoModelo[] {
    const livres = this.tabela[tipo].filter((o) => this.disponivel(o.cota, agora));
    if (tipo !== 'revisao' || !autores.length) return livres;
    return [...livres.filter((o) => !autores.includes(o.familia)), ...livres.filter((o) => autores.includes(o.familia))];
  }
  proximaLiberacao(tipo: TipoTarefa, serve: (o: OpcaoModelo) => boolean = () => true, agora = Date.now()): number | undefined {
    const horarios = this.tabela[tipo].filter(serve).map((o) => this.cotas.get(o.cota)?.esgotadaAte).filter((n): n is number => !!n && n > agora);
    return horarios.length ? Math.min(...horarios) : undefined;
  }
}

/** Interpreta a resposta de `agy usage --json`. */
export function cotasDoAgy(json: any): EstadoCota[] {
  return (json?.command?.data?.groups ?? []).map((grupo: any): EstadoCota => {
    const baldes = (grupo.buckets ?? []).filter((b: any) => typeof b.remaining_fraction === 'number');
    const vazios = baldes.filter((b: any) => b.remaining_fraction <= 0.005).map((b: any) => Date.parse(b.reset_time)).filter(Number.isFinite);
    return {
      grupo: /gemini/i.test(grupo.name) ? 'agy-gemini' : 'agy-3p',
      janelas: janelasDoAgy(baldes),
      restante: baldes.length ? Math.min(...baldes.map((b: any) => b.remaining_fraction)) : undefined,
      // Sem balde vazio a chave não existe, para não apagar um bloqueio que a própria CLI acabou de informar.
      ...(vazios.length && { esgotadaAte: Math.max(...vazios) }),
    };
  });
}
