// O que o app e a página da prancheta dizem um ao outro. Sem nada do Node: os dois lados importam daqui.

/** Uma tela na prancheta. `jsx` é o que o editor exportou, conferido por `soDados`: a página que o escreveu rodou código de IA. */
export interface TelaNaPrancheta { id: string; nome: string; jsx: string; x: number; y: number }
export interface CursorNaPrancheta { id: string; nome: string; cor: string; /** Tela em que ele está. */ tela?: string; x?: number; y?: number; /** Lugar de uma tela que ainda está sendo desenhada. */ contorno?: { x: number; y: number; width: number; height: number } }
/** Caminho de um pedaço: a posição de cada camada dentro da anterior, a partir da tela. Vale em qualquer cópia do mesmo desenho. */
export interface Pedaco { tela: string; caminho: number[]; nome: string }

export interface Medida { jsx: string; largura: number; altura: number; avisos: string[]; erros: string[]; /** PNG em base64. */ foto: string }
export interface Acoes {
  carregar(telas: TelaNaPrancheta[], tema: 'claro' | 'escuro'): Promise<void>;
  /** Mostra a tela sendo montada peça por peça, com o cursor de quem fez. */
  revelar(tela: string, cursor: CursorNaPrancheta): Promise<void>;
  cursores(lista: CursorNaPrancheta[]): Promise<void>;
  /** Mostra estas telas, ou uma área em que elas ainda vão aparecer. */
  enquadrar(telas: string[], area?: { width: number; height: number }): Promise<void>;
  /** Tira a seleção. */
  soltar(): Promise<void>;
  /** Avisa já o que a pessoa mudou, sem esperar a pausa entre um gesto e outro. */
  descarregar(): Promise<void>;
  // só na janela oculta
  /** Transforma o React que um agente escreveu em camadas editáveis. */
  importar(codigo: string, tela: 'Computador' | 'Celular', largura: number, altura: number, /** Nome de cada foto e o código dela. */ fotos: Record<string, string>): Promise<Medida>;
  medir(jsx: string, largura: number, altura: number): Promise<Medida>;
  pedaco(jsx: string, caminho: number[]): Promise<{ jsx: string; nome: string; foto: string }>;
  trocarPedaco(jsx: string, caminho: number[], nome: string, novo: string): Promise<Medida>;
  html(jsx: string): Promise<string>;
}
export type Aviso =
  | { tipo: 'pronto' } | { tipo: 'falhou'; motivo: string }
  | { tipo: 'mudou'; tela: string; jsx: string } | { tipo: 'dica'; texto: string }
  | { tipo: 'selecao'; pedaco: Pedaco | null };
export type ParaPrancheta = { n: number; acao: keyof Acoes; args: unknown[] };
export type DaPrancheta = { n: number; valor?: unknown; erro?: string } | { aviso: Aviso };
/** O que a janela oculta faz para os agentes. */
export type Medidor = Pick<Acoes, 'importar' | 'medir' | 'pedaco' | 'trocarPedaco' | 'html'>;
export const TELAS = { computador: [1280, 800], celular: [390, 844] } as const;
export type NomeTela = keyof typeof TELAS;
/** Uma linha por versão: computador à esquerda, celular à direita. */
export const lugar = (linha: number, tela: NomeTela) => ({ x: tela === 'computador' ? 0 : TELAS.computador[0] + 80, y: linha * (TELAS.celular[1] + 160) });
