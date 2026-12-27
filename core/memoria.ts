import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { gravar } from './loja.ts';
import { TIPOS_MEMORIA, type Memoria } from './tipos.ts';

export const ESQUEMA_APRENDIZADOS = {
  type: 'array',
  description: 'No máximo 3. Só o que outro agente precisaria saber e não descobriria lendo o código: uma armadilha, um fato não óbvio, uma preferência que a pessoa declarou. Quase sempre vazio.',
  items: {
    type: 'object', additionalProperties: false, required: ['texto', 'porque', 'tipo', 'temas'],
    properties: {
      texto: { type: 'string', description: 'Uma frase que se entende sozinha, sem "esta tarefa" nem "acima".' },
      porque: { type: 'string', description: 'O que aconteceu que mostrou isso.' },
      tipo: { type: 'string', enum: [...TIPOS_MEMORIA] },
      temas: { type: 'array', items: { type: 'string' }, description: 'De 1 a 5 palavras para achar depois: arquivo, biblioteca, assunto.' },
    },
  },
};
export type Aprendizado = Pick<Memoria, 'texto' | 'porque' | 'tipo' | 'temas'>;

const PARECE_SEGREDO = /-----BEGIN|\b(sk|pk|rk|ghp|gho|github_pat|xox[abp]|AKIA|AIza|eyJ)[-_A-Za-z0-9]{12,}|(senha|password|secret|token|api[_-]?key)\s*[:=]\s*\S{6,}/i;
const linha = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Descarta o que não serve, em vez de falhar: um aprendizado ruim não pode derrubar uma tarefa boa. */
export function conferirAprendizados(d: unknown): Aprendizado[] {
  if (!Array.isArray(d)) return [];
  return d.map((x) => ({
    texto: linha(x?.texto, 400), porque: linha(x?.porque, 400),
    tipo: TIPOS_MEMORIA.includes(x?.tipo) ? x.tipo as Memoria['tipo'] : 'fato',
    temas: Array.isArray(x?.temas) ? x.temas.map((t: unknown) => linha(t, 40).toLowerCase()).filter(Boolean).slice(0, 5) : [],
  })).filter((x) => x.texto.length >= 15 && !PARECE_SEGREDO.test(x.texto + ' ' + x.porque)).slice(0, 3);
}

// Sem acentos, como as palavras já normalizadas com que serão comparadas.
const VAZIAS = new Set('para com que uma uns umas dos das nos nas por como mas mais menos sem sua seu suas seus ser foi sao tem nao sim tambem ele ela eles elas quando onde esta este estes estas esse essa isso isto aquele aquela cada todo toda todos todas entre sobre ate pelo pela pelos pelas aos deve pode fica ficar fazer usar antes depois ainda apenas sempre nunca the and for with this that from into when are not you'.split(' '));
export function palavras(texto: string): Set<string> {
  return new Set(texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((p) => p.length > 2 && !VAZIAS.has(p)));
}
function parecidas(a: Set<string>, b: Set<string>): number {
  const comuns = [...a].filter((p) => b.has(p)).length;
  return comuns / (a.size + b.size - comuns || 1);
}

const ID = /^[a-z0-9][a-z0-9-]{0,60}$/;
const resumo = (texto: string) => createHash('sha256').update(texto).digest('hex');

function escrever(m: Omit<Memoria, 'aceita' | 'alcance' | 'id'>): string {
  return `---\ntipo: ${m.tipo}\ntemas: ${m.temas.join(', ')}\norigem: ${linha(m.origem, 120)}\nem: ${m.em}\n---\n${m.texto}\n\n**Por quê:** ${m.porque}\n`;
}
function ler(texto: string): Omit<Memoria, 'aceita' | 'alcance' | 'id'> | null {
  const p = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(texto);
  if (!p) return null;
  const c = Object.fromEntries(p[1].split(/\r?\n/).map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
  const [corpo, ...resto] = p[2].split('**Por quê:**');
  const m = { texto: linha(corpo, 1_000), porque: linha(resto.join(' '), 1_000), tipo: (TIPOS_MEMORIA as readonly string[]).includes(c.tipo) ? c.tipo as Memoria['tipo'] : 'fato' as const,
    temas: (c.temas ?? '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 8), origem: c.origem ?? '', em: c.em ?? '' };
  return m.texto ? m : null;
}

/**
 * Memória do app, igual para toda IA: um arquivo Markdown por aprendizado.
 * `aceitas` guarda a assinatura de cada arquivo aceito e mora fora do projeto. Assim, um texto
 * que veio com um repositório, ou que mudou por fora, não vira instrução sem a pessoa ver.
 */
export class Memorias {
  pasta: string;
  alcance: Memoria['alcance'];
  aceitas: Record<string, string>;
  constructor(pasta: string, alcance: Memoria['alcance'], aceitas: Record<string, string>) {
    this.pasta = pasta;
    this.alcance = alcance;
    this.aceitas = aceitas;
  }
  private garantir() {
    mkdirSync(this.pasta, { recursive: true });
    if (!lstatSync(this.pasta).isDirectory()) throw new Error(`${this.pasta} deveria ser uma pasta comum.`);
  }
  private caminho(id: string) {
    if (!ID.test(id)) throw new Error('Identificador de memória inválido.');
    return join(this.pasta, `${id}.md`);
  }
  listar(): Memoria[] {
    this.garantir();
    return readdirSync(this.pasta, { withFileTypes: true }).filter((f) => f.isFile() && f.name.endsWith('.md') && ID.test(f.name.slice(0, -3))).slice(0, 500).flatMap((f) => {
      const id = f.name.slice(0, -3);
      const texto = readFileSync(join(this.pasta, f.name), 'utf8').slice(0, 10_000);
      const m = ler(texto);
      return m ? [{ ...m, id, alcance: this.alcance, aceita: this.aceitas[id] === resumo(texto) }] : [];
    }).sort((a, b) => b.em.localeCompare(a.em));
  }
  /** Guarda ou, se já houver uma quase igual, atualiza aquela. Devolve o id. */
  guardar(a: Aprendizado, origem: string, aceita: boolean): string {
    const alvo = palavras(a.texto);
    // Alto de propósito: "pedidos exige token" e "clientes exige token" são fatos diferentes.
    const igual = this.listar().find((m) => parecidas(alvo, palavras(m.texto)) > 0.85);
    // Uma sugestão ainda não conferida não pode trocar o texto de uma memória que a pessoa já aceitou.
    if (igual?.aceita && !aceita) return igual.id;
    const base = [...alvo].slice(0, 6).join('-').slice(0, 50) || 'memoria';
    const usados = new Set(this.listar().map((m) => m.id));
    let id = igual?.id ?? base;
    for (let n = 2; !igual && usados.has(id); n++) id = `${base}-${n}`;
    const texto = escrever({ ...a, origem, em: new Date().toISOString().slice(0, 10) });
    gravar(this.caminho(id), texto);
    if (aceita) this.aceitas[id] = resumo(texto);
    else delete this.aceitas[id];
    return id;
  }
  aceitar(id: string) { this.aceitas[id] = resumo(readFileSync(this.caminho(id), 'utf8').slice(0, 10_000)); }
  remover(id: string) { rmSync(this.caminho(id), { force: true }); delete this.aceitas[id]; }
}

/**
 * Bloco de memória para o pedido: preferências sempre, e o resto por afinidade com o trabalho.
 * Tem tamanho fixo, porque memória demais custa cota e distrai o agente.
 */
export function blocoDeMemoria(memorias: Memoria[], trabalho: string, limite = 4_000): string {
  const alvo = palavras(trabalho);
  const nota = (m: Memoria) => (m.tipo === 'preferencia' ? 100 : 0) + (m.tipo === 'armadilha' ? 0.5 : 0)
    + 3 * m.temas.filter((t) => [...palavras(t)].some((p) => alvo.has(p))).length + [...palavras(m.texto)].filter((p) => alvo.has(p)).length;
  const escolhidas: string[] = [];
  let tamanho = 0;
  for (const m of memorias.filter((x) => x.aceita).map((m) => ({ m, n: nota(m) })).filter((x) => x.n >= 1).sort((a, b) => b.n - a.n || b.m.em.localeCompare(a.m.em))) {
    const texto = `- ${m.m.texto}${m.m.porque ? ` (${m.m.porque})` : ''}`;
    if (tamanho + texto.length > limite) continue;
    escolhidas.push(texto);
    tamanho += texto.length;
  }
  return escolhidas.length ? `## O que já aprendemos neste projeto\nVale como contexto. Se o código atual contradiz uma destas notas, confie no código e avise.\n${escolhidas.join('\n')}` : '';
}
