import { createHash } from 'node:crypto';
import { copyFileSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Agente } from './tipos.ts';

/** Lê um agente em Markdown: cabeçalho simples (name, description) e as instruções no corpo. */
export function lerAgente(texto: string, arquivo: string): Agente {
  const partes = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(texto);
  const campos: Record<string, string> = {};
  for (const linha of partes?.[1].split(/\r?\n/) ?? []) {
    const m = /^([\w-]+):\s*(.*)$/.exec(linha);
    if (m) campos[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return {
    nome: campos.name || basename(arquivo, '.md'),
    descricao: campos.description ?? '',
    instrucoes: (partes ? partes[2] : texto).trim(),
    arquivo,
  };
}

export function carregarAgentes(pasta: string): Agente[] {
  return readdirSync(pasta, { withFileTypes: true }).filter((f) => f.isFile() && f.name.endsWith('.md')).map((f) => f.name).sort()
    .map((f) => lerAgente(readFileSync(join(pasta, f), 'utf8'), join(pasta, f)));
}

/** Muda quando qualquer agente muda. Serve para pedir confirmação antes de seguir instruções novas. */
export function assinatura(agentes: Agente[]): string {
  return createHash('sha256').update(JSON.stringify(agentes.map((a) => [basename(a.arquivo), a.nome, a.descricao, a.instrucoes]))).digest('hex');
}

/** Copia a equipe inicial para um projeto que ainda não tem uma. Devolve se copiou. */
export function semearAgentes(origem: string, destino: string): boolean {
  if (readdirSync(destino).some((f) => f.endsWith('.md'))) return false;
  for (const f of readdirSync(origem).filter((n) => n.endsWith('.md'))) copyFileSync(join(origem, f), join(destino, f));
  return true;
}
