import type { Vista } from './ordens.ts';
import type { TelaNaPrancheta } from './prancheta.ts';
import type { AoVivo, Autonomia, ConfigProjeto, Diferenca, EstadoCofre, EstadoCota, EstadoProvedor, EstadoSetup, ListaMaquinas, Memoria, NovoSegredo, Retrato, Ritmo, TabelaModelos, Verificacao, Workspace } from './tipos.ts';

/** O que a interface pode pedir ao processo principal. Nada além disto atravessa a ponte. */
export interface Api {
  listar(): Promise<Workspace[]>;
  escolherPasta(): Promise<Workspace | null>;
  esquecer(id: string): Promise<Workspace[]>;
  abrir(id: string): Promise<Retrato>;
  // arquiteto
  /** O app decide quem responde; `para` força (ex.: pular direto para o plano). */
  conversar(id: string, texto: string, anexos?: string[], para?: 'arquiteto' | 'facilitador', /** A pessoa viu o aviso e disse que não é uma chave. */ assim?: boolean, /** O que está aberto na prancheta ao lado. */ vista?: Vista): Promise<void>;
  /** Copia um arquivo para dentro do projeto e devolve o caminho que os agentes leem. */
  anexar(id: string, nome: string, dados: Uint8Array, assim?: boolean): Promise<string>;
  /** Guarda a conversa em um arquivo e começa outra. */
  novaConversa(id: string): Promise<void>;
  pararConversa(id: string): Promise<void>;
  decidir(id: string, mensagem: string, indice: number, aceita: boolean): Promise<void>;
  aprovarPlano(id: string, mensagem: string): Promise<void>;
  // equipe
  /** Grava o resumo em .jonathan/projeto.md e chama o arquiteto. */
  aceitarResumo(id: string, mensagem: string): Promise<void>;
  /** Propõe agentes sob medida e procura skills e MCPs úteis. */
  proporEquipe(id: string): Promise<void>;
  criarAgente(id: string, nome: string): Promise<void>;
  lerSkill(id: string, skill: string): Promise<string>;
  instalarSkill(id: string, skill: string): Promise<void>;
  removerSkill(id: string, nome: string): Promise<void>;
  // quadro
  pausar(id: string, pausado: boolean): Promise<void>;
  tentarDeNovo(id: string, tarefa: string, orientacao: string, assim?: boolean): Promise<void>;
  aceitarAssim(id: string, tarefa: string): Promise<void>;
  cancelar(id: string, tarefa: string): Promise<void>;
  // código
  iniciarGit(id: string): Promise<void>;
  configurar(id: string, mudancas: Partial<ConfigProjeto>): Promise<void>;
  sugerirVerificacoes(id: string): Promise<Verificacao[]>;
  verDiferenca(id: string, alvo: { tarefa: string } | { plano: string }): Promise<Diferenca>;
  entregarPlano(id: string, plano: string, como: 'juntar' | 'pr'): Promise<string>;
  descartarPlano(id: string, plano: string): Promise<void>;
  // artefatos
  /** Texto de um documento ou diagrama. Páginas e imagens são abertas por artefato://<projeto>/<id>. */
  lerArtefato(id: string, artefato: string): Promise<string>;
  mostrarArtefato(id: string, artefato: string): Promise<void>;
  removerArtefato(id: string, artefato: string): Promise<void>;
  // cofre
  /** Nomes, sites e usos. Nenhum método devolve um valor. */
  cofre(): Promise<EstadoCofre>;
  guardarSegredo(dados: NovoSegredo, segredo?: string): Promise<void>;
  removerSegredo(segredo: string): Promise<void>;
  /** Seguir sem a chave que um agente pediu. */
  recusarPedido(id: string, pedido: string): Promise<void>;
  /** Volta a deixar os agentes pedirem o que foi dispensado. */
  reabrirPedido(id: string, pedido: string): Promise<void>;
  // prancheta
  telasDoDesenho(id: string, desenho: string): Promise<TelaNaPrancheta[]>;
  /** O que a pessoa mudou com a mão. */
  editarDesenho(id: string, desenho: string, tela: string, jsx: string): Promise<void>;
  /** Miniatura de uma versão, como data:. */
  fotoDoDesenho(id: string, desenho: string, versao: string): Promise<string | null>;
  voltarDesenho(id: string, desenho: string, versao: string): Promise<void>;
  refazerDesenho(id: string, desenho: string, versao: string): Promise<void>;
  pararDesenho(id: string, desenho: string): Promise<void>;
  removerDesenho(id: string, desenho: string): Promise<void>;
  /** Leva o desenho escolhido ao quadro como tarefa de tela. */
  aprovarDesenho(id: string, desenho: string, versao: string): Promise<void>;
  // memória e travas
  aceitarMemoria(id: string, alcance: Memoria['alcance'], memoria: string): Promise<void>;
  removerMemoria(id: string, alcance: Memoria['alcance'], memoria: string): Promise<void>;
  aceitarTrava(id: string, trava: string): Promise<void>;
  removerTrava(id: string, trava: string): Promise<void>;
  /** Deixa de repetir um teste na tela. */
  removerRoteiro(id: string, roteiro: string): Promise<void>;
  definirRitmo(ritmo: Ritmo): Promise<void>;
  escolherModo(id: string, autonomia: Autonomia): Promise<void>;
  // equipe e modelos
  aceitarEquipe(id: string): Promise<void>;
  mostrarAgente(id: string, agente: string): Promise<void>;
  mostrarArquivo(id: string, qual: 'arquitetura' | 'projeto' | 'pasta'): Promise<void>;
  /** Este computador e os que aparecem no Tailscale da pessoa. Só lista: não entra em nenhum. */
  maquinas(): Promise<ListaMaquinas>;
  /** Sem editor, mostra no Finder. */
  abrirPasta(id: string, editor?: string): Promise<void>;
  sistema(): Promise<{ editores: string[]; provedores: EstadoProvedor[]; cotas: EstadoCota[]; tabela: TabelaModelos; versoes: Record<string, string>; setup: EstadoSetup }>;
  avaliarModelos(comTeste: boolean): Promise<void>;
  pararAvaliacao(): Promise<void>;
  /** A tela que um modelo fez na prova de visual (provedor/modelo), como data:. */
  provaVisual(modelo: string, qual: 'computador' | 'celular'): Promise<string | null>;
  aplicarProposta(): Promise<void>;
  mostrarModelos(): Promise<void>;
}
export type Metodo = keyof Api;
export const METODOS = [
  'listar', 'escolherPasta', 'esquecer', 'abrir', 'conversar', 'anexar', 'novaConversa', 'abrirPasta', 'pararConversa', 'decidir', 'aprovarPlano',
  'aceitarResumo', 'proporEquipe', 'criarAgente', 'lerSkill', 'instalarSkill', 'removerSkill',
  'pausar', 'tentarDeNovo', 'aceitarAssim', 'cancelar', 'iniciarGit', 'configurar', 'sugerirVerificacoes', 'verDiferenca', 'entregarPlano', 'descartarPlano',
  'lerArtefato', 'mostrarArtefato', 'removerArtefato', 'aceitarMemoria', 'removerMemoria', 'aceitarTrava', 'removerTrava', 'removerRoteiro', 'definirRitmo',
  'escolherModo', 'aceitarEquipe', 'mostrarAgente', 'mostrarArquivo', 'sistema', 'maquinas', 'avaliarModelos', 'pararAvaliacao', 'provaVisual', 'aplicarProposta', 'mostrarModelos',
  'telasDoDesenho', 'editarDesenho', 'fotoDoDesenho', 'voltarDesenho', 'refazerDesenho', 'pararDesenho', 'removerDesenho', 'aprovarDesenho',
  'cofre', 'guardarSegredo', 'removerSegredo', 'recusarPedido', 'reabrirPedido',
] as const satisfies readonly Metodo[];

export type Ponte = Api & { aoMudar(fn: (r: Retrato) => void): () => void; aoVivo(fn: (v: AoVivo) => void): () => void; aoMudarCotas(fn: (c: EstadoCota[]) => void): () => void; aoMudarCofre(fn: (c: EstadoCofre) => void): () => void; aoMudarSetup(fn: (s: EstadoSetup) => void): () => void };
