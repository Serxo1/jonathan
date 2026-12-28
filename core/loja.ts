import { randomBytes } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { DecisaoProposta, Estado, Mensagem, Tarefa } from './tipos.ts';

/** Troca atômica com nome imprevisível: nem uma queda no meio nem um link plantado estragam o arquivo. */
export function gravar(caminho: string, conteudo: string) {
  const provisorio = join(dirname(caminho), `.${randomBytes(8).toString('hex')}.tmp`);
  try {
    writeFileSync(provisorio, conteudo, { flag: 'wx' });
    renameSync(provisorio, caminho);
  } catch (e) { rmSync(provisorio, { force: true }); throw e; }
}

export function lerJson<T>(caminho: string): T | null {
  return existsSync(caminho) ? JSON.parse(readFileSync(caminho, 'utf8')) as T : null;
}

const lista = (itens: string[]) => (itens.length ? itens.map((i) => `- ${i}`).join('\n') : '- nenhuma');
const apelido = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'decisao';

/** Planos aprovados antes de a conversa mostrar o andamento não diziam quais tarefas criaram. Os títulos dizem. */
function ligarPlanos(estado: Estado) {
  const usadas = new Set(estado.mensagens.flatMap((m) => m.plano?.criadas ?? []));
  // Do mais novo para o mais antigo: um título repetido pertence ao plano mais recente.
  for (const { plano } of [...estado.mensagens].reverse()) {
    if (plano?.estado !== 'aprovado' || plano.criadas) continue;
    const criadas = plano.tarefas.flatMap(({ titulo }) => { const t = estado.tarefas.findLast((x) => x.titulo === titulo && !usadas.has(x.id)); if (t) usadas.add(t.id); return t ? [t.id] : []; });
    if (criadas.length) plano.criadas = criadas;
  }
}

/** O facilitador tinha a própria conversa. Junta as duas pela hora, sem perder nenhuma mensagem. */
function juntarConversas(estado: Estado) {
  const dele = estado.brainstorm ?? [];
  const ultima = estado.mensagens.at(-1)?.em ?? '';
  if (dele.length && !estado.resumo && (dele.at(-1)!.em ?? '') > ultima) estado.conduz = 'facilitador';
  estado.mensagens = [...estado.mensagens, ...dele].map((m, i) => ({ m, i })).sort((a, b) => a.m.em.localeCompare(b.m.em) || a.i - b.i).map(({ m }) => m);
  delete estado.brainstorm;
}

/**
 * No projeto (`.jonathan/`) ficam só os textos que outras ferramentas podem ler: agentes, decisões e relatórios.
 * A conversa e o quadro ficam na pasta do app. Assim, um repositório baixado não traz tarefas prontas para rodar.
 */
export class Loja {
  projeto: string;
  pasta: string;
  arquivoEstado: string;
  constructor(projeto: string, arquivoEstado: string) {
    this.projeto = projeto;
    this.pasta = join(projeto, '.jonathan');
    this.arquivoEstado = arquivoEstado;
    if (!existsSync(projeto)) throw new Error(`A pasta ${projeto} não existe mais.`);
    for (const p of ['', 'agentes', 'decisoes', 'tarefas', 'artefatos', 'roteiros', 'anexos', 'conversas']) this.subpasta(p);
    // Fotos de teste encheriam o repositório da pessoa.
    const ignorar = join(this.pasta, '.gitignore');
    const existe = lstatSync(ignorar, { throwIfNoEntry: false });
    if (!existe || existe.isFile()) {
      const antes = existe ? readFileSync(ignorar, 'utf8') : '';
      const falta = ['artefatos/', 'anexos/', 'conversas/', 'desenhos/'].filter((l) => !antes.split('\n').includes(l));
      if (falta.length) gravar(ignorar, `${antes && !antes.endsWith('\n') ? `${antes}\n` : antes}${falta.join('\n')}\n`);
    }
    mkdirSync(dirname(arquivoEstado), { recursive: true });
  }
  /** Um link no lugar de uma destas pastas faria o app gravar fora do projeto. */
  private subpasta(nome: string): string {
    const caminho = join(this.pasta, nome);
    for (const c of new Set([this.pasta, caminho])) {
      if (lstatSync(c, { throwIfNoEntry: false }) === undefined) mkdirSync(c);
      if (!lstatSync(c).isDirectory()) throw new Error(`${c} deveria ser uma pasta comum. Confira de onde veio este projeto.`);
    }
    return caminho;
  }
  get pastaAgentes() { return this.subpasta('agentes'); }
  get pastaArtefatos() { return this.subpasta('artefatos'); }
  get pastaDesenhos() { return this.subpasta('desenhos'); }
  get pastaRoteiros() { return this.subpasta('roteiros'); }

  anexar(nome: string, dados: Uint8Array): string {
    const ext = /\.(png|jpe?g|webp|gif|pdf|txt|md|csv|json|log)$/i.exec(nome)?.[0].toLowerCase();
    if (!ext) throw new Error('Este tipo de arquivo não dá para anexar. Use imagem, PDF ou texto.');
    if (!dados.byteLength || dados.byteLength > 15_000_000) throw new Error('O arquivo está vazio ou passa de 15 MB.');
    const final = `${randomBytes(4).toString('hex')}-${apelido(nome.slice(0, -ext.length))}${ext}`;
    writeFileSync(join(this.subpasta('anexos'), final), dados, { flag: 'wx' });
    return `.jonathan/anexos/${final}`;
  }
  /** Só aceita o que `anexar` devolveu e ainda existe. */
  temAnexo(caminho: string): boolean {
    const nome = /^\.jonathan\/anexos\/([0-9a-f]{8}-[a-z0-9-]+\.[a-z]+)$/.exec(caminho)?.[1];
    return !!nome && !!lstatSync(join(this.subpasta('anexos'), nome), { throwIfNoEntry: false })?.isFile();
  }
  guardarConversa(mensagens: Mensagem[]) {
    const quem = { usuario: 'Você', arquiteto: 'Arquiteto', facilitador: 'Facilitador', app: 'Jonathan' };
    const nome = `${new Date().toISOString().slice(0, 19).replace('T', '-').replaceAll(':', '')}-${randomBytes(2).toString('hex')}.md`;
    gravar(join(this.subpasta('conversas'), nome), mensagens.map((m) => [
      `## ${quem[m.autor]}, ${m.em.slice(0, 16).replace('T', ' ')}`, m.texto,
      ...(m.anexos?.length ? [`Anexos: ${m.anexos.join(', ')}`] : []),
      ...(m.perguntas?.map((p) => `Pergunta: ${p.pergunta}`) ?? []),
      ...(m.decisoes?.map((d) => `Decisão ${d.estado}: ${d.titulo}, ${d.escolha}`) ?? []),
      ...(m.plano ? [`Plano ${m.plano.estado}: ${m.plano.objetivo}\n${m.plano.tarefas.map((t) => `- ${t.id}: ${t.titulo}`).join('\n')}`] : []),
    ].join('\n\n')).join('\n\n') + '\n');
  }

  carregar(): Estado {
    const estado = lerJson<Estado>(this.arquivoEstado) ?? { versao: 1, mensagens: [], tarefas: [], pausado: false };
    if (estado.brainstorm) juntarConversas(estado);
    ligarPlanos(estado);
    for (const t of estado.tarefas) {
      if (t.status !== 'rodando') continue;
      t.status = 'atencao';
      t.motivo = 'O app foi fechado no meio desta tarefa. Ela pode ter alterado arquivos.';
    }
    return estado;
  }
  salvar(estado: Estado) { gravar(this.arquivoEstado, JSON.stringify(estado, null, 2)); }

  salvarDecisao(d: DecisaoProposta, numero: number): string {
    const nome = `${String(numero).padStart(4, '0')}-${apelido(d.titulo)}.md`;
    gravar(join(this.subpasta('decisoes'), nome), [
      `# ${numero}. ${d.titulo}`, `Data: ${new Date().toISOString().slice(0, 10)}`, `Estado: aceita`,
      `## Necessidade\n${d.necessidade}`, `## Escolha\n**${d.escolha}** (${d.abordagem.replaceAll('_', ' ')})\n\n${d.motivo}`,
      `## Alternativas\n${lista(d.alternativas.map((a) => `**${a.nome}**: ${a.quando}`))}`,
      `## Custo\n${d.custo}`, `## Quando rever\n${d.quandoRever}`, `## Fontes\n${lista(d.fontes)}`,
    ].join('\n\n') + '\n');
    return nome;
  }
  /** Caminhos relativos ao projeto; os agentes não conseguem listar pastas em toda CLI. */
  decisoes(): string[] {
    return readdirSync(this.subpasta('decisoes'), { withFileTypes: true }).filter((f) => f.isFile() && f.name.endsWith('.md'))
      .map((f) => `.jonathan/decisoes/${f.name}`).sort();
  }
  salvarRelatorio(t: Tarefa) {
    if (!t.resultado) return;
    if (!/^T-\d+$/.test(t.id)) throw new Error(`Identificador de tarefa inválido: ${t.id}`);
    gravar(join(this.subpasta('tarefas'), `${t.id}.md`), [
      `# ${t.id}: ${t.titulo}`, `Agente: ${t.agente} (${t.modelo})`, `## Resumo\n${t.resultado.resumo}`,
      `## Entregas\n${lista(t.resultado.entregas)}`, `## Pendências\n${lista(t.resultado.pendencias)}`,
      `## Arquivos alterados\n${lista(t.arquivos)}`,
    ].join('\n\n') + '\n');
  }
}
