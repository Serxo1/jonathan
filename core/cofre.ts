// Cofre: guarda chaves e senhas cifradas. O valor só sai daqui para a ponte (core/ponte.ts), nunca para a janela nem para uma IA.
import { randomUUID } from 'node:crypto';
import { chmodSync } from 'node:fs';
import { acharChave } from './chaves.ts';
import { gravar, lerJson } from './loja.ts';
import type { EstadoCofre, NovoSegredo, PedidoSegredo, Segredo, UsoSegredo } from './tipos.ts';

/** Quem cifra é o sistema: no app, as Chaves do macOS. */
export interface Cifra { disponivel(): Promise<boolean>; cifrar(texto: string): Promise<Uint8Array>; decifrar(dados: Uint8Array): Promise<string> }

interface Guardado extends Omit<Segredo, 'usos' | 'ultimoUso'> { cifrado: string }
interface Arquivo { versao: 1; segredos: Guardado[]; usos: UsoSegredo[]; contagem: Record<string, number> }

const MAX_VALOR = 16 * 1024;
const MIN_VALOR = 8;
const MAX_USOS = 200;

/** Nomes que mudam como um programa roda, em vez de só entregar um dado a ele. */
const PROIBIDOS = /^(PATH|HOME|SHELL|USER|LOGNAME|PWD|TMPDIR|TERM|LANG|LC_.*|IFS|ENV|CI|PORT|HOST|BROWSER|EDITOR|PAGER|ZDOTDIR|BASH_.*|FPATH|NODE_.*|NPM_CONFIG_.*|DYLD_.*|LD_.*|PYTHON.*|RUBY.*|PERL.*|JAVA_TOOL_OPTIONS|_JAVA_OPTIONS|GIT_.*|SSH_.*|SSL_.*|CURL_.*|REQUESTS_CA_BUNDLE|(HTTPS?|ALL|NO|FTP)_PROXY|JONATHAN_.*|ELECTRON_.*)$/;

export function conferirNome(nome: unknown): string {
  const n = String(nome ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{1,63}$/.test(n)) throw new Error('O nome só pode ter letras, números e _, começando por uma letra. Exemplo: STRIPE_SECRET_KEY.');
  if (PROIBIDOS.test(n)) throw new Error(`${n} é um nome reservado do sistema. Escolha outro.`);
  return n;
}

/** Aceita o endereço colado inteiro e fica só com o domínio. Nada de curinga, IP ou máquina local. */
export function conferirSite(site: unknown): string {
  const cru = String(site ?? '').trim().toLowerCase();
  let host = '';
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(cru) ? cru : `https://${cru}`);
    if (u.protocol === 'https:' && (u.port === '' || u.port === '443') && !u.username && !u.password) host = u.hostname.replace(/\.$/, '');
  } catch { /* cai na mensagem abaixo */ }
  const ok = host.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host) && !/\.(local|localhost|internal|lan|home|test|invalid|example)$/.test(host);
  if (!ok) throw new Error(`“${cru.slice(0, 80)}” não é um endereço de site válido. Exemplo: api.stripe.com.`);
  return host;
}

const linha = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim().slice(0, max) : '');

/** Pedidos vindos de uma IA: o que não serve é descartado, sem derrubar a resposta dela. */
export function conferirPedidos(lista: unknown): PedidoSegredo[] {
  if (!Array.isArray(lista)) return [];
  const feitos = new Map<string, PedidoSegredo>();
  for (const p of lista.slice(0, 8)) {
    try {
      const nome = conferirNome(p?.nome);
      let site = '';
      try { if (p?.site) site = conferirSite(p.site); } catch { /* a pessoa preenche */ }
      feitos.set(nome, { nome, servico: linha(p.servico, 60) || nome, site, paraQue: linha(p.paraQue, 240), onde: linha(p.onde, 240) });
    } catch { /* nome que não serve */ }
  }
  return [...feitos.values()];
}

export const ESQUEMA_PEDIDOS = {
  type: 'array', description: 'Chaves e senhas que faltam no cofre e que o código precisa ler. Vazio na maioria das vezes. Nunca escreva um valor aqui.',
  items: {
    type: 'object', additionalProperties: false, required: ['nome', 'servico', 'site', 'paraQue', 'onde'],
    properties: {
      nome: { type: 'string', description: 'Variável de ambiente que o código lê, em maiúsculas. Ex.: STRIPE_SECRET_KEY.' },
      servico: { type: 'string', description: 'Nome do serviço. Ex.: Stripe.' },
      site: { type: 'string', description: 'Domínio exato da API que recebe a chave. Ex.: api.stripe.com. Vazio se não for um site.' },
      paraQue: { type: 'string', description: 'Para que serve no projeto, em uma frase simples.' },
      onde: { type: 'string', description: 'Onde a pessoa consegue, passo a passo curto. Prefira chave de teste ou com permissão limitada.' },
    },
  },
};

const CABECALHO = /^[a-z][a-z0-9-]{1,62}$/;
/** Levam mais do que uma chave ou mudam para onde o pedido vai. */
const CABECALHO_NAO = /^(host|cookie|connection|content-.*|transfer-encoding|upgrade|te|trailer|expect|range|referer|origin|user-agent|accept.*|proxy-.*|x-forwarded-.*|forwarded)$/;
const raiz = (host: string) => host.split('.').slice(-2).join('.');

/** Um valor pronto para a ponte. */
export interface Aberto { id: string; nome: string; sites: string[]; cabecalho?: string; valor: string }

export class Cofre {
  private arquivo: string;
  private cifra: Cifra;
  private avisar: () => void;
  private dados: Arquivo;
  /** O arquivo existe mas não abriu: gravar por cima apagaria tudo. */
  private quebrado = false;
  /** O macOS negou as Chaves. Só volta a pedir quando a pessoa mexer no cofre. */
  private trancado = false;
  private fechados = new Set<string>();
  /** Abertos nesta execução do app: perguntar às Chaves a cada pedido travaria os programas. */
  private abertos = new Map<string, { cifrado: string; valor: string }>();
  private marcado: NodeJS.Timeout | undefined;

  constructor(arquivo: string, cifra: Cifra, avisar: () => void = () => {}) {
    this.arquivo = arquivo;
    this.cifra = cifra;
    this.avisar = avisar;
    let lido: Arquivo | null = null;
    try { lido = lerJson<Arquivo>(arquivo); } catch { this.quebrado = true; }
    if (lido && (lido.versao !== 1 || !Array.isArray(lido.segredos))) { this.quebrado = true; lido = null; }
    this.dados = { versao: 1, segredos: lido?.segredos ?? [], usos: lido?.usos ?? [], contagem: lido?.contagem ?? {} };
  }

  private salvar() {
    gravar(this.arquivo, JSON.stringify(this.dados, null, 2));
    chmodSync(this.arquivo, 0o600);
    this.avisar();
  }

  estado(): EstadoCofre {
    const problema = this.quebrado ? 'O arquivo do cofre está danificado. Nada foi apagado: restaure uma cópia de cofre.json, ou apague-o para recomeçar.'
      : this.trancado ? 'O macOS negou o acesso às Chaves. Se aparecer uma janela pedindo a senha do Mac para “Jonathan Safe Storage”, escolha Sempre Permitir.' : undefined;
    return {
      segredos: this.dados.segredos.map(({ cifrado: _, ...s }) => {
        const ultimoUso = this.dados.usos.findLast((u) => u.id === s.id);
        return { ...s, usos: this.dados.contagem[s.id] ?? 0, ...(ultimoUso && { ultimoUso }), ...((this.fechados.has(s.id) || (this.trancado && !this.abertos.has(s.id))) && { fechado: true }) };
      }),
      usos: this.dados.usos, ...(problema && { problema }),
    };
  }

  /** `id`: muda um que já existe; sem valor novo, o atual continua. */
  async guardar(novo: NovoSegredo, id?: string): Promise<void> {
    if (this.quebrado) throw new Error(this.estado().problema);
    const antigo = id ? this.dados.segredos.find((s) => s.id === id) : undefined;
    if (id && !antigo) throw new Error('Este segredo não está mais no cofre.');
    const nome = conferirNome(novo.nome);
    const sites = [...new Set((Array.isArray(novo.sites) ? novo.sites : []).filter((s) => String(s).trim()).map(conferirSite))].slice(0, 10);
    if (!sites.length) throw new Error('Diga qual site recebe esta chave. É só para ele que o app vai entregá-la.');
    const cabecalho = linha(novo.cabecalho, 63).toLowerCase();
    if (cabecalho && (!CABECALHO.test(cabecalho) || CABECALHO_NAO.test(cabecalho))) throw new Error(`“${cabecalho}” não serve como cabeçalho de chave. Exemplo: x-minha-api-key.`);
    const projetos = novo.projetos === 'todos' ? 'todos' as const : [...new Set((Array.isArray(novo.projetos) ? novo.projetos : []).filter((p) => typeof p === 'string' && p.length > 0 && p.length <= 64))];
    if (projetos !== 'todos' && !projetos.length) throw new Error('Escolha em qual projeto esta chave pode ser usada.');

    const valor = typeof novo.valor === 'string' ? novo.valor.trim() : '';
    if (!valor) {
      if (!antigo) throw new Error('Cole o valor da chave.');
      // Um clique, ou uma falha na janela, não pode mandar para outro endereço uma chave que já está aqui.
      if (sites.some((s) => !antigo.sites.includes(s)) || (cabecalho && cabecalho !== antigo.cabecalho)) throw new Error('Para mudar aonde a chave vai, cole o valor dela de novo.');
    } else {
      // Curto demais apareceria por acaso em qualquer texto, e escondê-lo estragaria as saídas.
      if (valor.length < MIN_VALOR) throw new Error(`O valor precisa ter pelo menos ${MIN_VALOR} caracteres.`);
      if (valor.length > MAX_VALOR) throw new Error('O valor é longo demais para o cofre.');
      if (/[^\x21-\x7e]/.test(valor)) throw new Error('Há espaços, acentos ou quebras de linha no valor. Confira se copiou só a chave.');
      const achada = acharChave(valor);
      if (achada?.site && sites.some((s) => raiz(s) !== raiz(achada.site!))) throw new Error(`Esta chave parece ser de ${achada.servico}, que usa ${achada.site}. Não vou entregá-la a outro site.`);
      if (achada?.producao && novo.aceitaProducao !== true) throw new Error('Esta é uma chave de produção. Use a de teste, ou confirme que quer usar esta.');
    }

    let cifrado = antigo?.cifrado ?? '';
    if (valor) {
      this.trancado = false;
      try {
        if (!await this.cifra.disponivel()) throw new Error();
        cifrado = Buffer.from(await this.cifra.cifrar(valor)).toString('base64');
      } catch { this.trancado = true; this.avisar(); throw new Error('Não guardei: o macOS negou o acesso às Chaves, que é onde fica a proteção do cofre.'); }
    }
    // Daqui em diante não há espera: dois pedidos ao mesmo tempo não se atropelam.
    const agora = id ? this.dados.segredos.find((s) => s.id === id) : undefined;
    if (id && !agora) throw new Error('Este segredo não está mais no cofre.');
    if (this.dados.segredos.some((s) => s.id !== id && s.nome === nome && (s.projetos === 'todos' ? projetos === 'todos' : projetos !== 'todos' && s.projetos.some((p) => projetos.includes(p))))) throw new Error(`${nome} já está no cofre. Mude o valor dele em vez de criar outro.`);
    const guardado: Guardado = {
      id: id ?? randomUUID(), nome, servico: linha(novo.servico, 60) || nome, sites, projetos, ...(cabecalho && { cabecalho }),
      criadoEm: valor || !agora ? new Date().toISOString() : agora.criadoEm, cifrado,
    };
    if (valor) { this.abertos.set(guardado.id, { cifrado, valor }); this.fechados.delete(guardado.id); }
    this.dados.segredos = agora ? this.dados.segredos.map((s) => (s.id === id ? guardado : s)) : [...this.dados.segredos, guardado];
    this.salvar();
  }
  remover(id: string) {
    if (this.quebrado) throw new Error(this.estado().problema);
    this.dados.segredos = this.dados.segredos.filter((s) => s.id !== id);
    this.dados.usos = this.dados.usos.filter((u) => u.id !== id);
    delete this.dados.contagem[id];
    this.abertos.delete(id);
    this.fechados.delete(id);
    if (!this.dados.segredos.length) this.trancado = false;
    this.salvar();
  }

  /** O que vale neste projeto, sem os valores. O do projeto vence o que vale para todos. */
  doProjeto(projeto: string): Pick<Segredo, 'id' | 'nome' | 'servico' | 'sites' | 'cabecalho'>[] {
    const achados = new Map<string, Guardado>();
    for (const s of this.dados.segredos) if (s.projetos === 'todos') achados.set(s.nome, s);
    for (const s of this.dados.segredos) if (s.projetos !== 'todos' && s.projetos.includes(projeto)) achados.set(s.nome, s);
    return [...achados.values()].map(({ id, nome, servico, sites, cabecalho }) => ({ id, nome, servico, sites, ...(cabecalho && { cabecalho }) }));
  }
  /** Lido a cada pedido: apagar ou mudar no meio de um teste vale na hora. */
  async abrir(id: string, projeto: string): Promise<Aberto | null> {
    const s = this.doProjeto(projeto).find((x) => x.id === id);
    const guardado = this.dados.segredos.find((x) => x.id === id);
    if (!s || !guardado) return null;
    const valor = await this.valorDe(guardado);
    return valor === null ? null : { ...s, valor };
  }
  private async valorDe(g: Guardado): Promise<string | null> {
    const pronto = this.abertos.get(g.id);
    if (pronto?.cifrado === g.cifrado) return pronto.valor;
    if (this.trancado) return null;
    try {
      const valor = await this.cifra.decifrar(Buffer.from(g.cifrado, 'base64'));
      this.abertos.set(g.id, { cifrado: g.cifrado, valor });
      this.fechados.delete(g.id);
      return valor;
    } catch { this.trancado = true; this.fechados.add(g.id); this.avisar(); return null; }
  }
  /** A pessoa abriu a tela do cofre: vale perguntar ao macOS de novo. */
  destrancar() { this.trancado = false; }

  /** Tira de um texto os valores guardados. Vale para tudo o que a pessoa escreve ou anexa: vai para uma IA e para o disco. */
  async limpar(texto: string): Promise<string> {
    if (!texto.trim()) return texto;
    let limpo = texto;
    const fechados: string[] = [];
    for (const g of this.dados.segredos) {
      const valor = await this.valorDe(g);
      if (valor) limpo = limpo.replaceAll(valor, `[cofre: ${g.nome}]`);
      else fechados.push(g.nome);
    }
    // Sem abrir o cofre não dá para saber se o texto tem um dos valores.
    if (fechados.length) throw new Error(`O cofre está trancado, e não consigo conferir se este texto tem uma das suas chaves. Abra Ajustes, Cofre, e tente de novo permitindo o acesso às Chaves. Se não der, apague e guarde de novo: ${fechados.join(', ')}.`);
    return limpo;
  }

  anotar(uso: UsoSegredo) {
    this.dados.contagem[uso.id] = (this.dados.contagem[uso.id] ?? 0) + 1;
    this.dados.usos = [...this.dados.usos, uso].slice(-MAX_USOS);
    // Um programa pode fazer centenas de pedidos: grava no máximo uma vez por segundo.
    this.marcado ??= setTimeout(() => this.fechar(), 1_000);
  }
  /** Grava os usos que ainda estavam só na memória. */
  fechar() {
    if (!this.marcado) return;
    clearTimeout(this.marcado);
    this.marcado = undefined;
    if (!this.quebrado) try { this.salvar(); } catch { /* o registro não pode derrubar o uso */ }
  }
}

/** O que as IAs sabem do cofre: nomes e regras, nunca valores. */
export function blocoDoCofre(tem: { nome: string; servico: string; sites: string[]; cabecalho?: string }[], recusados: string[]): string {
  return [
    '## Cofre de chaves e senhas',
    tem.length ? `Guardadas para este projeto (só o nome; ninguém da equipe vê o valor):\n${tem.map((s) => `- ${s.nome}: ${s.servico}, só para ${s.sites.join(', ')}${s.cabecalho ? `, no cabeçalho ${s.cabecalho}` : ''}`).join('\n')}` : 'Nada guardado para este projeto.',
    'Regras: o código lê cada uma da variável de ambiente com esse nome (ex.: process.env.STRIPE_SECRET_KEY), sempre no lado do servidor. Nunca escreva, invente, registre nem mostre um valor; em `.env.example` vai só o nome. Durante os testes do app, a variável traz um código provisório, que vira a chave real só em um pedido HTTPS ao site dela, no cabeçalho de autenticação (Authorization ou o próprio do serviço): não confira o formato do valor. Não funciona em Go, WebSocket, nem para banco de dados ou outros protocolos.',
    'Se a tarefa precisa de uma chave que não está na lista, peça em `segredos`; ela chega depois que a pessoa guardar. Não peça a que já existe, nem para banco de dados: nesses casos, use um substituto local nos testes e diga nas pendências.',
    ...(recusados.length ? [`A pessoa preferiu seguir sem: ${recusados.join(', ')}. Não peça de novo; use um substituto falso nos testes e explique nas pendências como ligar o serviço depois.`] : []),
  ].join('\n');
}

/** Um agente parou porque falta uma chave. Não é erro: a tarefa volta sozinha quando a pessoa resolver. */
export class EsperaCofre extends Error {
  nomes: string[];
  constructor(nomes: string[]) { super(`Falta guardar no cofre: ${nomes.join(', ')}.`); this.nomes = nomes; }
}
