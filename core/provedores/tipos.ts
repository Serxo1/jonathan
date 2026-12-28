import type { Uso } from '../precos.ts';
import type { Atividade, EstadoCota, IdProvedor } from '../tipos.ts';

export interface Pedido {
  sistema: string;
  prompt: string;
  modelo: string;
  esforco?: string;
  cwd: string;
  /** leitura: só lê a pasta do projeto. edicao: também cria e altera arquivos nela. */
  acesso: 'leitura' | 'edicao';
  web: boolean;
  esquema: object;
  /** Caminhos absolutos que o agente não pode ler nem alterar (ex.: .env). */
  segredos: string[];
  /** Arquivos ou pastas (caminhos absolutos) que o agente pode ler, mas não alterar. */
  protegidos: string[];
  sinal: AbortSignal;
  /** Versão exata que a CLI está usando (pedimos "opus", ela responde "claude-opus-5-6"). */
  aoSaberModelo: (modelo: string) => void;
  /** Chamado a cada arquivo que a CLI confirmou ter alterado, mesmo que a tarefa falhe depois. */
  aoAlterar: (arquivo: string) => void;
  aoAgir: (a: Atividade) => void;
  aoSaberCota: (c: EstadoCota) => void;
  /** Chamado no fim, inclusive quando a resposta não serve: os tokens já foram. */
  aoGastar?: (u: Uso) => void;
}

export interface Resposta { dados: unknown }

/** Para somar um provedor novo (Codex, DeepSeek, Ollama), basta implementar isto. */
export interface Provedor {
  id: IdProvedor;
  nome: string;
  comando: string;
  executar: (caminho: string, pedido: Pedido) => Promise<Resposta>;
}
