import { randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { gravar } from './loja.ts';
import { TIPOS_ARTEFATO, type Artefato, type ArtefatoNovo } from './tipos.ts';

const MAX_TEXTO = 400 * 1024;
const MAX_IMAGEM = 8 * 1024 * 1024;
const TIPOS_DE_AGENTE = ['pagina', 'documento', 'diagrama'] as const;

export const ESQUEMA_ARTEFATOS = {
  type: 'array',
  maxItems: 3,
  description: 'Quase sempre vazio. Só crie um artefato quando uma página visual, um relatório ou um diagrama ajudar a pessoa mais do que o texto da resposta. Não repita o resumo nem guarde código do projeto aqui.',
  items: {
    type: 'object', additionalProperties: false, required: ['titulo', 'tipo', 'conteudo'],
    properties: {
      titulo: { type: 'string', description: 'Curto, diz o que a pessoa vai ver.' },
      tipo: { type: 'string', enum: [...TIPOS_DE_AGENTE] },
      conteudo: { type: 'string', description: 'pagina: um único HTML completo, com todo o CSS e JavaScript dentro dele e imagens só como data:, sem nenhum recurso externo (não há rede). documento: Markdown. diagrama: código Mermaid, sem cercas.' },
    },
  },
};

const linha = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim().slice(0, max) : '');
const cabe = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && Buffer.byteLength(v) <= MAX_TEXTO;

/** Descarta o que não serve, em vez de falhar: um artefato ruim não pode derrubar uma tarefa boa. */
export function conferirArtefatos(d: unknown): ArtefatoNovo[] {
  if (!Array.isArray(d)) return [];
  return d.flatMap((x) => {
    const titulo = linha(x?.titulo, 120);
    return titulo && (TIPOS_DE_AGENTE as readonly unknown[]).includes(x?.tipo) && cabe(x?.conteudo)
      ? [{ titulo, tipo: x.tipo as ArtefatoNovo['tipo'], conteudo: x.conteudo as string }] : [];
  }).slice(0, 3);
}

const ID = /^[a-z0-9][a-z0-9-]{0,60}$/;
// O nome do arquivo sai do tipo, nunca do que está escrito no artefato.json: assim ele não aponta para fora.
const ARQUIVOS: Record<Artefato['tipo'], string[]> = { pagina: ['pagina.html'], documento: ['documento.md'], diagrama: ['diagrama.mmd'], imagem: ['imagem.png', 'imagem.svg'] };
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const apelido = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '') || 'artefato';
const info = (caminho: string) => lstatSync(caminho, { throwIfNoEntry: false });

let ultimo = 0;
/** Crescente mesmo dentro do mesmo milissegundo, para a ordem das fotos não embaralhar. */
const agora = () => new Date(ultimo = Math.max(Date.now(), ultimo + 1)).toISOString();

/** Artefatos de um projeto. `pasta` é `<projeto>/.jonathan/artefatos`; cada um fica em `<id>/`. */
export class Artefatos {
  pasta: string;
  constructor(pasta: string) { this.pasta = pasta; }

  /** Falso se ainda não existe. Um link no lugar faria o app ler, gravar ou apagar fora do projeto. */
  private existe(): boolean {
    const pai = dirname(this.pasta);
    for (const c of basename(pai) === '.jonathan' ? [pai, this.pasta] : [this.pasta]) {
      const i = info(c);
      if (!i) return false;
      if (!i.isDirectory()) throw new Error(`${c} deveria ser uma pasta comum. Confira de onde veio este projeto.`);
    }
    return true;
  }

  private carregar(id: string): Artefato | null {
    if (!ID.test(id)) return null;
    const dir = join(this.pasta, id);
    if (!info(dir)?.isDirectory()) return null;
    const ficha = join(dir, 'artefato.json');
    const i = info(ficha);
    if (!i?.isFile() || i.size > 8_192) return null;
    try {
      const x = JSON.parse(readFileSync(ficha, 'utf8'));
      const tipo = x?.tipo as Artefato['tipo'];
      if (!TIPOS_ARTEFATO.includes(tipo) || !ARQUIVOS[tipo].includes(x.arquivo)) return null;
      const conteudo = info(join(dir, x.arquivo));
      if (!conteudo?.isFile() || conteudo.size > (tipo === 'imagem' ? MAX_IMAGEM : MAX_TEXTO)) return null;
      const titulo = linha(x.titulo, 120), em = linha(x.em, 40), tarefa = linha(x.tarefa, 40);
      if (!titulo || Number.isNaN(Date.parse(em))) return null;
      return { id, titulo, tipo, arquivo: x.arquivo, autor: linha(x.autor, 60), ...(tarefa ? { tarefa } : {}), em };
    } catch { return null; }
  }

  private achar(id: string): Artefato {
    const a = this.existe() ? this.carregar(id) : null;
    if (!a) throw new Error('Artefato não encontrado.');
    return a;
  }

  /** Mais novos primeiro. O que estiver estragado ou for link fica de fora. */
  listar(): Artefato[] {
    try {
      if (!this.existe()) return [];
      return readdirSync(this.pasta, { withFileTypes: true }).filter((f) => f.isDirectory())
        .flatMap((f) => this.carregar(f.name) ?? [])
        .sort((a, b) => b.em.localeCompare(a.em) || b.id.localeCompare(a.id));
    } catch { return []; }
  }

  private criar(titulo: string, tipo: Artefato['tipo'], arquivo: string, conteudo: string | Uint8Array, autor: string, tarefa?: string): Artefato {
    const nome = linha(titulo, 120);
    if (!nome) throw new Error('O artefato precisa de um título.');
    if (!this.existe()) { mkdirSync(this.pasta, { recursive: true }); this.existe(); }
    const id = `${apelido(nome)}-${randomBytes(4).toString('hex')}`;
    const dir = join(this.pasta, id);
    mkdirSync(dir); // sem recursive: falha se já houver algo com este nome
    const a: Artefato = { id, titulo: nome, tipo, arquivo, autor: linha(autor, 60), ...(tarefa ? { tarefa: linha(tarefa, 40) } : {}), em: agora() };
    try {
      writeFileSync(join(dir, arquivo), conteudo, { flag: 'wx' });
      gravar(join(dir, 'artefato.json'), JSON.stringify(a, null, 2)); // por último: sem a ficha, nada aparece pela metade
    } catch (e) { rmSync(dir, { recursive: true, force: true }); throw e; }
    return a;
  }

  guardar(novo: ArtefatoNovo, autor: string, tarefa?: string): Artefato {
    const { titulo, tipo, conteudo } = novo;
    if (!TIPOS_ARTEFATO.includes(tipo)) throw new Error('Tipo de artefato desconhecido.');
    if (!cabe(conteudo)) throw new Error('O conteúdo do artefato está vazio ou passa de 400 KB.');
    if (tipo === 'imagem' && !/^\s*(<\?xml|<svg)[\s>]/.test(conteudo)) throw new Error('Imagem em texto precisa ser um SVG.');
    return this.criar(titulo, tipo, ARQUIVOS[tipo].at(-1)!, conteudo, autor, tarefa);
  }

  guardarImagem(titulo: string, png: Uint8Array, autor: string, tarefa?: string): Artefato {
    if (png.length > MAX_IMAGEM) throw new Error('A imagem passa de 8 MB.');
    if (png.length <= PNG.length || PNG.some((b, i) => png[i] !== b)) throw new Error('A imagem não é um PNG.');
    return this.criar(titulo, 'imagem', 'imagem.png', png, autor, tarefa);
  }

  caminho(id: string): string { return join(this.pasta, id, this.achar(id).arquivo); }

  ler(id: string): string {
    const a = this.achar(id);
    if (a.arquivo === 'imagem.png') throw new Error('Este artefato é uma imagem, não um texto.');
    return readFileSync(join(this.pasta, id, a.arquivo), 'utf8');
  }

  /** Apaga também o que estiver estragado; um link com este nome é recusado. */
  remover(id: string) {
    if (!ID.test(id)) throw new Error('Identificador de artefato inválido.');
    if (!this.existe()) return;
    const dir = join(this.pasta, id);
    const i = info(dir);
    if (!i) return;
    if (!i.isDirectory()) throw new Error('Este artefato não é uma pasta comum e não foi apagado.');
    rmSync(dir, { recursive: true, force: true });
  }

  /** Só as fotos (PNG) se acumulam sozinhas; documentos, páginas e desenhos ficam até a pessoa apagar. */
  podar(maxFotos = 200) {
    for (const a of this.listar().filter((x) => x.arquivo === 'imagem.png').slice(Math.max(0, maxFotos))) this.remover(a.id);
  }
}
