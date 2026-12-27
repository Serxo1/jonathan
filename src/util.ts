import { useState } from 'react';
import type { Ponte } from '../core/api.ts';
import type { StatusDotVariant } from '@astryxdesign/core/StatusDot';
import type { Atividade, Tarefa } from '../core/tipos.ts';
import type { ChatToolCallItem } from '@astryxdesign/core/Chat';

/** Textos ainda não enviados. Ficam fora dos componentes para sobreviver à troca de tela. */
const rascunhos = new Map<string, string>();
/** Soma ao que a pessoa já tinha escrito, sem repetir se ela clicar duas vezes. */
export function somarAoRascunho(chave: string, texto: string) {
  const atual = rascunhos.get(chave) ?? '';
  if (!atual.endsWith(texto)) rascunhos.set(chave, atual ? `${atual}\n${texto}` : texto);
}
/** Resultado da última entrega de cada projeto, para não se perder se a pessoa trocar de tela durante o envio. */
export const entregas = new Map<string, string>();
export const lerRascunho = (chave: string) => rascunhos.get(chave) ?? '';
export function useRascunho(chave: string): [string, (v: string) => void] {
  const [valor, setValor] = useState(() => rascunhos.get(chave) ?? '');
  return [valor, (v) => { rascunhos.set(chave, v); setValor(v); }];
}

/** Anexos ainda não enviados, por projeto. */
const pendentes = new Map<string, string[]>();
export function useAnexos(chave: string): [string[], (f: (v: string[]) => string[]) => void] {
  const [valor, setValor] = useState(() => pendentes.get(chave) ?? []);
  return [valor, (f) => setValor((v) => { const n = f(v); pendentes.set(chave, n); return n; })];
}

declare global { interface Window { jonathan: Ponte } }
export const api = window.jonathan;

export const FASES = { ideia: 'Ideia', mvp: 'MVP', validado: 'Validado', escala: 'Escala', manutencao: 'Manutenção' } as const;
export const ABORDAGENS = { padrao_de_mercado: 'Padrão de mercado', servico_gerenciado: 'Serviço gerenciado', construir: 'Construir' } as const;
export const TIPOS = { arquitetura: 'Arquitetura', implementacao: 'Implementação', revisao: 'Revisão', pesquisa: 'Pesquisa', escrita: 'Escrita', simples: 'Simples' } as const;
export const GRUPOS: Record<string, string> = { claude: 'Assinatura Claude', 'agy-gemini': 'Antigravity: Gemini', 'agy-3p': 'Antigravity: Claude' };

export const STATUS: Record<Tarefa['status'], { nome: string; cor: StatusDotVariant }> = {
  aguardando: { nome: 'Na fila', cor: 'neutral' },
  rodando: { nome: 'Rodando', cor: 'accent' },
  atencao: { nome: 'Precisa de você', cor: 'warning' },
  concluida: { nome: 'Concluída', cor: 'success' },
  cancelada: { nome: 'Cancelada', cor: 'neutral' },
};

const NOMES: Record<string, string> = {
  Read: 'Lendo', read_file: 'Lendo', view_file: 'Lendo', Glob: 'Procurando arquivos', Grep: 'Procurando no código', grep_search: 'Procurando no código',
  list_dir: 'Listando pasta', Edit: 'Editando', Write: 'Escrevendo', write_file: 'Escrevendo', replace_file_content: 'Editando',
  WebSearch: 'Pesquisando', search_web: 'Pesquisando', WebFetch: 'Abrindo página', read_url: 'Abrindo página', read_url_content: 'Abrindo página',
};
/** Nome em português do que a ferramenta da CLI está fazendo. */
export const verbo = (ferramenta: string) => NOMES[ferramenta] ?? 'Trabalhando';
export function chamadas(lista: Atividade[], ativo: boolean): ChatToolCallItem[] {
  return lista.map((a, i) => ({
    key: String(i), name: NOMES[a.ferramenta] ?? a.ferramenta, target: a.alvo,
    status: a.erro ? 'error' : ativo && i === lista.length - 1 ? 'running' : 'complete', errorMessage: a.erro,
  }));
}
export const horario = (ms: number) => new Date(ms).toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

export { nomeModelo } from './nomes.ts';
