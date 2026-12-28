import type { AoVivo, Autonomia, ConfigProjeto, Diferenca, EstadoCota, EstadoProvedor, EstadoSetup, ListaMaquinas, Memoria, Retrato, Ritmo, TabelaModelos, Verificacao, Workspace } from './tipos.ts';

/** O que a interface pode pedir ao processo principal. Nada além disto atravessa a ponte. */
export interface Api {
  listar(): Promise<Workspace[]>;
  escolherPasta(): Promise<Workspace | null>;
  esquecer(id: string): Promise<Workspace[]>;
  abrir(id: string): Promise<Retrato>;
  // arquiteto
  /** O app decide quem responde; `para` força (ex.: pular direto para o plano). */
  conversar(id: string, texto: string, anexos?: string[], para?: 'arquiteto' | 'facilitador'): Promise<void>;
  /** Copia um arquivo para dentro do projeto e devolve o caminho que os agentes leem. */
  anexar(id: string, nome: string, dados: Uint8Array): Promise<string>;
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
  tentarDeNovo(id: string, tarefa: string, orientacao: string): Promise<void>;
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
  aplicarProposta(): Promise<void>;
  mostrarModelos(): Promise<void>;
}
export type Metodo = keyof Api;
export const METODOS = [
  'listar', 'escolherPasta', 'esquecer', 'abrir', 'conversar', 'anexar', 'novaConversa', 'abrirPasta', 'pararConversa', 'decidir', 'aprovarPlano',
  'aceitarResumo', 'proporEquipe', 'criarAgente', 'lerSkill', 'instalarSkill', 'removerSkill',
  'pausar', 'tentarDeNovo', 'aceitarAssim', 'cancelar', 'iniciarGit', 'configurar', 'sugerirVerificacoes', 'verDiferenca', 'entregarPlano', 'descartarPlano',
  'lerArtefato', 'mostrarArtefato', 'removerArtefato', 'aceitarMemoria', 'removerMemoria', 'aceitarTrava', 'removerTrava', 'removerRoteiro', 'definirRitmo',
  'escolherModo', 'aceitarEquipe', 'mostrarAgente', 'mostrarArquivo', 'sistema', 'maquinas', 'avaliarModelos', 'pararAvaliacao', 'aplicarProposta', 'mostrarModelos',
] as const satisfies readonly Metodo[];

export type Ponte = Api & { aoMudar(fn: (r: Retrato) => void): () => void; aoVivo(fn: (v: AoVivo) => void): () => void; aoMudarSetup(fn: (s: EstadoSetup) => void): () => void };
