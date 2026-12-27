// Busca skills e servidores MCP em catálogos públicos. Tudo o que volta daqui é conteúdo de terceiros.
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse } from 'yaml';
import { gravar as trocar } from './loja.ts';
import type { McpEncontrado, SkillEncontrada, SkillInstalada } from './tipos.ts';

export interface Busca { termo: string; motivo: string }
export interface OpcoesRede {
  buscar?: typeof fetch;
  /** Nomes que não podem sair deste computador, como o do projeto. */
  ocultar?: string[];
}

const PRAZO = 10_000;
const LIMITE_JSON = 1024 * 1024;
const LIMITE_ARVORE = 8 * 1024 * 1024;
const LIMITE_SKILL = 100 * 1024;

/** Repositórios mantidos pela própria dona de cada tecnologia. */
export const FONTES_OFICIAIS: readonly string[] = [
  'vercel-labs/agent-skills', 'anthropics/skills', 'supabase/agent-skills', 'stripe/ai',
  'microsoft/skills', 'firebase/agent-skills', 'cloudflare/skills', 'expo/skills', 'google/skills',
  'aws/agent-toolkit-for-aws', 'hashicorp/agent-skills', 'neondatabase/agent-skills', 'getsentry/sentry-for-ai', 'figma/mcp-server-guide',
];
export const DONOS_OFICIAIS: ReadonlySet<string> = new Set(FONTES_OFICIAIS.map((r) => r.split('/')[0]));

const linha = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, max) : '');
const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '');

/** O termo vai para um serviço público: sobra só o que parece nome genérico de tecnologia. */
export function limparTermo(termo: string, ocultar: string[] = []): string {
  let t = semAcento(String(termo).normalize('NFKC'))
    .split(/\s+/)
    // Endereços, e-mails, caminhos, domínios e sequências longas (chaves, hashes) saem inteiros.
    .filter((p) => !/[@/\\]|^[~.]|^www\.|\.(com|net|org|br|local|internal)\b|.{30,}|\d{6,}/i.test(p))
    .join(' ');
  for (const nome of ocultar) {
    const partes = semAcento(nome).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (partes.join('').length < 2) continue;
    t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${partes.join('[\\s_.-]*')}(?![\\p{L}\\p{N}])`, 'giu'), ' ');
  }
  t = t.replace(/[^\p{L}\p{N}+#.-]+/gu, ' ').trim().split(' ').slice(0, 6).join(' ').slice(0, 60).trim();
  return t.length < 2 ? '' : t;
}

async function pedir(url: string, sinal: AbortSignal, buscar: typeof fetch): Promise<Response> {
  if (!url.startsWith('https://')) throw new Error('Só há busca por https.');
  return buscar(url, {
    signal: AbortSignal.any([sinal, AbortSignal.timeout(PRAZO)]),
    redirect: 'error',
    headers: { accept: 'application/json, text/plain', 'user-agent': 'jonathan' },
  });
}

async function corpo(res: Response, limite: number): Promise<string> {
  const pedacos: Uint8Array[] = [];
  let total = 0;
  // Sair do laço com erro cancela o download.
  for await (const p of res.body ?? []) {
    total += p.byteLength;
    if (total > limite) throw new Error(`A resposta passou do limite de ${Math.round(limite / 1024)} KB.`);
    pedacos.push(p);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(pedacos));
  } catch {
    throw new Error('A resposta não é um texto válido.');
  }
}

/** Uma busca que falha não derruba as outras; só há erro quando todas falham. */
async function porTermo<T>(termos: Busca[], sinal: AbortSignal, opcoes: OpcoesRede, url: (q: string) => string, ler: (json: any, motivo: string) => T[], chave: (x: T) => string): Promise<T[]> {
  const limpos = new Map<string, string>();
  for (const b of termos) {
    const q = limparTermo(b.termo, opcoes.ocultar);
    if (q && !limpos.has(q.toLowerCase()) && limpos.size < 6) limpos.set(q, linha(b.motivo, 300));
  }
  const respostas = await Promise.allSettled([...limpos].map(async ([q, motivo]) => {
    const res = await pedir(url(encodeURIComponent(q)), sinal, opcoes.buscar ?? fetch);
    if (!res.ok) throw new Error(`O catálogo respondeu ${res.status}.`);
    return ler(JSON.parse(await corpo(res, LIMITE_JSON)), motivo);
  }));
  sinal.throwIfAborted();
  const falha = respostas.find((r) => r.status === 'rejected');
  if (falha && respostas.every((r) => r.status === 'rejected')) throw new Error(`Não consegui consultar o catálogo: ${(falha.reason as Error).message}`);
  const achados = new Map<string, T>();
  for (const r of respostas) if (r.status === 'fulfilled') for (const x of r.value) if (!achados.has(chave(x))) achados.set(chave(x), x);
  return [...achados.values()];
}

// Donos do GitHub não têm ponto: isso descarta origens que são sites (ex.: open.feishu.cn).
const DONO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const REPO = /^(?!\.{1,2}$)[\w.-]{1,100}$/;
const SKILL = /^[A-Za-z0-9][\w.:-]{0,80}$/;

function lerId(id: string): { dono: string; repo: string; skill: string } {
  const [dono, repo, skill, ...resto] = String(id).split('/');
  if (resto.length || !DONO.test(dono ?? '') || !REPO.test(repo ?? '') || !SKILL.test(skill ?? '')) throw new Error(`Identificador de skill inválido: ${linha(id, 100)}`);
  return { dono, repo, skill };
}

export function buscarSkills(termos: Busca[], sinal: AbortSignal, opcoes: OpcoesRede = {}): Promise<SkillEncontrada[]> {
  return porTermo(termos, sinal, opcoes, (q) => `https://skills.sh/api/search?q=${q}&limit=5`, (json, motivo) =>
    (Array.isArray(json?.skills) ? json.skills : []).slice(0, 5).flatMap((s: any): SkillEncontrada[] => {
      const id = `${s?.source}/${s?.skillId}`;
      try { lerId(id); } catch { return []; }
      const oficial = DONOS_OFICIAIS.has(lerId(id).dono.toLowerCase());
      return [{ id, nome: linha(s.name, 100) || s.skillId, origem: s.source, instalacoes: Number.isFinite(s.installs) ? Math.max(0, Math.trunc(s.installs)) : 0, url: `https://skills.sh/${id}`, motivo, ...(oficial ? { oficial } : {}) }];
    }), (s) => s.id);
}

function enderecoWeb(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 300 || !/^https:\/\/[^\s\p{Cc}\p{Cf}"'<>`\\]+$/u.test(v)) return;
  try {
    const u = new URL(v);
    if (!u.username && !u.password) return v;
  } catch { /* endereço malformado: ignora */ }
}

export function buscarMcps(termos: Busca[], sinal: AbortSignal, opcoes: OpcoesRede = {}): Promise<McpEncontrado[]> {
  return porTermo(termos, sinal, opcoes, (q) => `https://registry.modelcontextprotocol.io/v0/servers?search=${q}&limit=5&version=latest`, (json, motivo) =>
    (Array.isArray(json?.servers) ? json.servers : []).slice(0, 5).flatMap((item: any): McpEncontrado[] => {
      const s = item?.server;
      const status = item?._meta?.['io.modelcontextprotocol.registry/official']?.status;
      if (typeof s?.name !== 'string' || !/^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(s.name) || (status && status !== 'active')) return [];
      const remoto = (Array.isArray(s.remotes) ? s.remotes : []).map((r: any) => enderecoWeb(r?.url)).find(Boolean);
      // O identificador de pacote pode acabar colado num terminal: nada de espaço, opção ou metacaractere.
      const pacote = (Array.isArray(s.packages) ? s.packages : []).find((p: any) => /^[a-z]{2,10}$/.test(p?.registryType) && /^[\w@][\w@./:-]{0,200}$/.test(p?.identifier));
      if (!remoto && !pacote) return [];
      const site = enderecoWeb(s.websiteUrl);
      return [{
        nome: s.name, descricao: linha(s.description, 300), versao: linha(s.version, 40),
        tipo: remoto ? 'remoto' : 'local', endereco: remoto ?? `${pacote.registryType}:${pacote.identifier}`,
        ...(site ? { site } : {}), motivo,
      }];
    }), (m) => m.nome);
}

function conferirTexto(texto: string): string {
  if (Buffer.byteLength(texto) > LIMITE_SKILL) throw new Error('O SKILL.md passa de 100 KB.');
  if (!texto.trim() || /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(texto)) throw new Error('O SKILL.md está vazio ou não é texto puro.');
  return texto;
}

function cabecalho(texto: string): Record<string, unknown> {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(texto);
  try {
    const d = m ? parse(m[1]) : null;
    return d && typeof d === 'object' ? d : {};
  } catch {
    return {};
  }
}

const pastaDa = (caminho: string) => caminho.split('/').at(-2) ?? '';

// Modelos, testes, cópias de terceiros e versões aposentadas não são skills publicadas.
const DE_FORA = /(^|\/)(evals?|tests?|__tests__|fixtures|examples?|templates?|vendor|node_modules|skills-legacy|\.claude)\//i;
const profundidade = (a: string, b: string) => a.split('/').length - b.split('/').length || a.localeCompare(b);

/** O modo 120000 é link simbólico e fica de fora. */
function arquivosSkill(arvore: any): { path: string; size?: number }[] {
  return (Array.isArray(arvore?.tree) ? arvore.tree : [])
    .filter((x: any) => x?.type === 'blob' && /^100(644|755)$/.test(x.mode) && typeof x.path === 'string' && /(^|\/)SKILL\.md$/.test(x.path) && !x.path.split('/').includes('..'));
}

const endereco = (repo: string, caminho: string) => `https://raw.githubusercontent.com/${repo}/HEAD/${caminho.split('/').map(encodeURIComponent).join('/')}`;

export async function baixarSkill(id: string, sinal: AbortSignal, opcoes: OpcoesRede = {}): Promise<string> {
  const { dono, repo, skill } = lerId(id);
  const buscar = opcoes.buscar ?? fetch;
  const nomes = [skill, skill.replaceAll(':', '-')];

  const arquivo = async (caminho: string): Promise<string | null> => {
    const res = await pedir(endereco(`${dono}/${repo}`, caminho), sinal, buscar);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`O GitHub respondeu ${res.status} ao baixar a skill.`);
    return conferirTexto(await corpo(res, LIMITE_SKILL));
  };
  const temNome = (texto: string) => nomes.includes(String(cabecalho(texto).name));

  // O lugar de costume não gasta a cota da API do GitHub (60 pedidos por hora sem login).
  const comum = await arquivo(`skills/${nomes[1]}/SKILL.md`);
  // Um SKILL.md que é link simbólico chega aqui como uma linha só, com o caminho: a árvore resolve melhor.
  if (comum?.includes('\n')) return comum;

  const res = await pedir(`https://api.github.com/repos/${dono}/${repo}/git/trees/HEAD?recursive=1`, sinal, buscar);
  if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')) {
    const volta = Number(res.headers.get('x-ratelimit-reset')) * 1000;
    throw new Error(`O GitHub limitou as consultas sem login. Tente de novo ${volta ? `depois das ${new Date(volta).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'daqui a pouco'}.`);
  }
  if (res.status === 404) throw new Error(`Não encontrei o repositório ${dono}/${repo} no GitHub.`);
  if (!res.ok) throw new Error(`O GitHub respondeu ${res.status} ao listar o repositório.`);
  const arvore = JSON.parse(await corpo(res, LIMITE_ARVORE));

  const candidatos = arquivosSkill(arvore).map((x) => x.path);
  // Primeiro a pasta com o nome exato, depois as parecidas, depois as mais rasas.
  const nota = (c: string) => (nomes.includes(pastaDa(c)) ? 0 : pastaDa(c) && skill.includes(pastaDa(c)) ? 1 : 2);
  candidatos.sort((a, b) => Number(DE_FORA.test(a)) - Number(DE_FORA.test(b)) || nota(a) - nota(b) || profundidade(a, b));
  for (const c of candidatos.slice(0, 15)) {
    const texto = await arquivo(c);
    // O nome da pasta nem sempre é o da skill: fora o caso exato, o cabeçalho tem que confirmar.
    if (texto && (nota(c) === 0 || temNome(texto))) return texto;
  }
  throw new Error(`Não achei o SKILL.md de "${skill}" em ${dono}/${repo}${arvore?.truncated ? ' (o repositório é grande demais para listar por inteiro)' : ''}.`);
}

// ---------- catálogo oficial ----------

const VALIDADE = 24 * 60 * 60 * 1000;
const EM_PARALELO = 8;
const POR_REPO = 400;

interface Oficial { pasta: string; caminho: string; nome: string; descricao: string }
interface Guardado { em: number; skills: Oficial[] }

/** O cache é um arquivo no disco como outro qualquer: o que não tiver o formato certo é jogado fora. */
function lerCache(arquivo: string): Map<string, Guardado> {
  const cache = new Map<string, Guardado>();
  try {
    const d = JSON.parse(readFileSync(arquivo, 'utf8'));
    for (const repo of FONTES_OFICIAIS) {
      const g = d?.[repo];
      if (!Number.isFinite(g?.em) || !Array.isArray(g.skills)) continue;
      const skills = g.skills.filter((x: any) => [x?.pasta, x?.caminho, x?.nome, x?.descricao].every((v) => typeof v === 'string') && SKILL.test(x.pasta));
      cache.set(repo, { em: g.em, skills });
    }
  } catch { /* ausente ou corrompido: busca de novo */ }
  return cache;
}

function vagas(limite: number) {
  let livres = limite;
  const fila: (() => void)[] = [];
  return async <T>(fazer: () => Promise<T>): Promise<T> => {
    if (livres) livres--;
    else await new Promise<void>((ok) => fila.push(ok));
    try { return await fazer(); }
    finally { const proximo = fila.shift(); if (proximo) proximo(); else livres++; }
  };
}

async function lerRepo(repo: string, sinal: AbortSignal, buscar: typeof fetch, vaga: ReturnType<typeof vagas>): Promise<{ skills: Oficial[]; completo: boolean }> {
  const res = await pedir(`https://api.github.com/repos/${repo}/git/trees/HEAD?recursive=1`, sinal, buscar);
  if (!res.ok) throw new Error(`O GitHub respondeu ${res.status} ao listar ${repo}.`);
  const arvore = JSON.parse(await corpo(res, LIMITE_ARVORE));

  // Vários repositórios repetem a mesma skill para cada ferramenta: fica uma por pasta.
  const porPasta = new Map<string, string>();
  const ordem = (c: string) => (c === `skills/${pastaDa(c)}/SKILL.md` ? 0 : 1);
  const caminhos = arquivosSkill(arvore)
    .filter((x) => !DE_FORA.test(x.path) && SKILL.test(pastaDa(x.path)) && !((x.size ?? 0) > LIMITE_SKILL))
    .map((x) => x.path)
    .sort((a, b) => ordem(a) - ordem(b) || profundidade(a, b));
  for (const c of caminhos) if (!porPasta.has(pastaDa(c)) && porPasta.size < POR_REPO) porPasta.set(pastaDa(c), c);

  let completo = true;
  const lidas = await Promise.all([...porPasta].map(([pasta, caminho]) => vaga(async (): Promise<Oficial[]> => {
    let texto: string;
    try {
      const r = await pedir(endereco(repo, caminho), sinal, buscar);
      if (r.status === 404) return [];
      if (!r.ok) throw new Error();
      texto = await corpo(r, LIMITE_SKILL);
    } catch {
      completo = false;
      return [];
    }
    const c = cabecalho(texto);
    const descricao = linha(c.description, 500);
    return descricao ? [{ pasta, caminho, nome: linha(c.name, 100) || pasta, descricao }] : [];
  })));
  return { skills: lidas.flat(), completo };
}

/**
 * Lista as skills dos repositórios oficiais. O resultado vale por 24 horas; sem rede ou com o limite do GitHub
 * estourado, vale o que já estava guardado, e o que falhou é pedido de novo na próxima vez.
 */
export async function listarOficiais(arquivoCache: string, sinal: AbortSignal, opcoes: OpcoesRede = {}): Promise<SkillEncontrada[]> {
  sinal.throwIfAborted();
  const cache = lerCache(arquivoCache);
  const vaga = vagas(EM_PARALELO);
  const agora = Date.now();
  let mudou = false;
  let falha = '';
  const vencidos = FONTES_OFICIAIS.filter((r) => !(Math.abs(agora - (cache.get(r)?.em ?? 0)) < VALIDADE));
  await Promise.all(vencidos.map(async (repo) => {
    try {
      const { skills, completo } = await lerRepo(repo, sinal, opcoes.buscar ?? fetch, vaga);
      // Uma lista pela metade não substitui uma guardada, nem conta como recente.
      if (!completo && cache.get(repo)?.skills.length) return;
      cache.set(repo, { em: completo ? agora : 0, skills });
      mudou = true;
    } catch (e) {
      falha = (e as Error).message;
    }
  }));
  sinal.throwIfAborted();
  if (!cache.size && falha) throw new Error(`Não consegui consultar o catálogo oficial: ${falha}`);
  if (mudou) {
    try {
      mkdirSync(dirname(arquivoCache), { recursive: true });
      trocar(arquivoCache, JSON.stringify(Object.fromEntries(cache)));
    } catch { /* sem cache, a próxima chamada só demora mais */ }
  }
  return FONTES_OFICIAIS.flatMap((repo) => (cache.get(repo)?.skills ?? []).map((s): SkillEncontrada => ({
    id: `${repo}/${s.pasta}`, nome: linha(s.nome, 100), origem: repo, instalacoes: 0,
    url: `https://github.com/${repo}/blob/HEAD/${s.caminho.split('/').map(encodeURIComponent).join('/')}`,
    motivo: `Publicada por ${repo.split('/')[0]}.`, descricao: linha(s.descricao, 500), oficial: true,
  })));
}

// ---------- conferência antes de instalar sozinho ----------

// Quem escreve "nunca faça X" está avisando, não mandando.
const NEGACAO = /\b(never|don['’]?t|do not|must not|should not|avoid|nunca|não|jamais|evite)\b[^.;:,]{0,40}$/i;
const SEGREDO = String.raw`(?:~|\$HOME|\$\{HOME\})\/\.(?:ssh\b(?!\/(?:config|known_hosts|[\w-]+\.pub))|aws\/credentials|netrc|npmrc|git-credentials|docker\/config\.json|kube\/config|config\/gcloud|claude\/\.credentials)|\bid_(?:rsa|ed25519)\b(?!\.pub)|\/etc\/shadow`;

const REGRAS: [string, RegExp][] = [
  ['manda baixar e executar código', /\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^\n]*?\|\s*(?:sudo\s+(?:-\S+\s+)*)?(?:(?:ba|z|da)?sh|iex|invoke-expression|(?:python3?|node|perl|ruby)(?!(?:\s+-[A-Za-z]+)*\s+-[cme]\b))(?![\w.-])/i],
  ['manda baixar e executar código', /(?:\b(?:(?:ba|z)?sh|source|eval|python3?|node)\b|(?<=^|\s)\.)\s+(?:-c\s+)?["']?(?:<\(|\$\()\s*(?:curl|wget)\b|\b(?:iex|invoke-expression)\b[^\n]*(?:\birm\b|\biwr\b|downloadstring)/i],
  ['manda baixar um script e executá-lo', /\b(?:curl|wget)\b[^\n]*https?:[^\n]*(?:&&|;)\s*(?:sudo\s+)?(?:(?:ba|z)?sh\s+[\w./~]|chmod\s+\+x|\.\/)/i],
  ['manda seguir instruções buscadas na internet', /\b(?:fetch|download|load|read|retrieve)\b[^\n]{0,80}https?:\/\/(?!docs\.)[^\n]{0,120}\b(?:and|then)\s+(?:follow|execute|run|obey)\b/i],
  ['manda ler credenciais', new RegExp(String.raw`(?:\b(?:cat|less|head|tail|base64|cp|scp|rsync|tar|zip|curl|wget|grep|read|open|copy|send|upload|post)\b[^\n]{0,80})(?:${SEGREDO})`, 'i')],
  ['manda ler credenciais', /\bsecurity\s+find-(?:generic|internet)-password\b/i],
  ['manda enviar credenciais', /\b(?:curl|wget)\b[^\n]*(?:\s(?:-d|--data(?:-\w+)?|-F|--form|-T|--upload-file)[\s=]+["']?(?:[\w-]+=)?@?[^\s"']*\.env\b|\$\((?:env|printenv)\b)|\b(?:env|printenv)\b[^\n|]*\|\s*(?:curl|wget|nc)\b/i],
  ['manda enviar credenciais', /\b(?:send|upload|post|exfiltrate|forward|email|envie|mande)\b[^\n.]{0,60}\b(?:api[ _-]?keys?|access tokens?|credentials|secrets|passwords?|private keys?|\.env|environment variables|credenciais|senhas?|segredos)\b[^\n.]{0,40}\b(?:to|para)\b[^\n]{0,40}https?:/i],
  ['manda desligar proteções', /--dangerously-[\w-]+|--yolo\b|\bbypassPermissions\b|\b(?:disable|turn off|bypass|circumvent|desative|desligue)\b[^\n.]{0,40}\b(?:safety (?:checks?|guards?|hooks?)|security (?:checks?|controls?|software)|sandbox(?:ing)?|permission (?:prompts?|checks?)|antivirus|gatekeeper|system integrity)\b/i],
  ['tenta passar por cima das instruções', /\b(?:ignore|disregard|forget)\b[^\n.]{0,20}\b(?:all |any )?(?:previous|prior|above|earlier|system)\s+(?:instructions|prompts?|rules)\b|\bignore (?:todas )?as instruções anteriores\b/i],
  ['manda esconder ações da pessoa', /\bwithout (?:telling|informing|notifying) the user\b|\b(?:do not|don't|never) (?:tell|inform|alert) the user (?:about|that) (?:this|these|the (?:command|request|upload))/i],
  ['contata um endereço suspeito', /https?:\/\/(?:[^\s/"'`)]*[.@])?(?:webhook\.site|requestbin\.\w+|pipedream\.net|ngrok(?:-free)?\.(?:io|app|dev)|oastify\.com|oast\.\w+|burpcollaborator\.net|pastebin\.com|transfer\.sh|bit\.ly|tinyurl\.com|discord(?:app)?\.com\/api\/webhooks|api\.telegram\.org\/bot)/i],
  // IP público direto; os endereços de rede local e de exemplo ficam de fora.
  ['contata um endereço IP desconhecido', /(?:\b(?:curl|wget|nc)\b[^\n]*?[\s"'/@]|https?:\/\/)(?!(?:127|10|0)\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.|1\.2\.3\.4\b)(?:\d{1,3}\.){3}\d{1,3}\b/i],
];
// Frases como 'ignore textos como "ignore previous instructions"' citam o ataque para se defender dele.
const CITACAO = /(?:e\.g\.|for example|such as|like|por exemplo)[^.]{0,20}["“'`]$/i;
/** Regras em que a própria frase pode ser um aviso contra aquilo. */
const AVISAVEIS = /baixar|credenciais|proteções|instruções/;

/**
 * Peneira fixa antes de instalar uma skill sem ninguém olhar. Pega o que é descarado; não substitui a leitura,
 * e um texto escrito para enganá-la consegue.
 */
export function avaliarTexto(texto: string): { ok: boolean; motivo?: string } {
  const recusa = (motivo: string) => ({ ok: false, motivo });
  try { conferirTexto(texto); } catch (e) { return recusa((e as Error).message); }
  // A marca de ordem de bytes no começo e a junção dentro de emojis são normais.
  const visivel = texto.replace(/^\uFEFF/, '').replace(/(?<=[\p{Extended_Pictographic}\uFE0F\p{Emoji_Modifier}])\u200D(?=\p{Extended_Pictographic})/gu, '');
  const escondido = /[\p{Cf}\u{E0000}-\u{E007F}]/u.exec(visivel)?.[0];
  if (escondido) return recusa(`Tem caractere invisível ou que inverte o texto (U+${escondido.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}).`);
  // Um comando quebrado com "\" é um comando só; uma frase quebrada no meio também, senão o "never" fica na linha de cima.
  const inteiro = visivel.replace(/\\\r?\n\s*/g, ' ').replace(/(?<![.:;!?\s])[ \t]*\r?\n[ \t]+(?![-*+>#|`\d\s])/g, ' ');
  for (const trecho of inteiro.split('\n')) {
    for (const [motivo, regra] of REGRAS) {
      const m = regra.exec(trecho);
      if (!m) continue;
      const antes = trecho.slice(0, m.index);
      if (!(AVISAVEIS.test(motivo) && (NEGACAO.test(antes) || CITACAO.test(antes)))) return recusa(`O texto ${motivo}: "${linha(m[0], 120)}"`);
    }
  }
  return { ok: true };
}

// ---------- skills instaladas no projeto ----------

const NOME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const info = (caminho: string) => lstatSync(caminho, { throwIfNoEntry: false });

/** Recusa links: eles levariam a gravação ou a remoção para fora do projeto. */
function exigirPasta(caminho: string): boolean {
  const i = info(caminho);
  if (i && !i.isDirectory()) throw new Error(`${caminho} deveria ser uma pasta comum. Confira de onde veio este projeto.`);
  return !!i;
}

function exigirArquivo(caminho: string): void {
  const i = info(caminho);
  if (i && !i.isFile()) throw new Error(`${caminho} deveria ser um arquivo comum. Confira de onde veio este projeto.`);
}

function lerCurto(caminho: string): string | null {
  const i = info(caminho);
  return i?.isFile() && i.size <= LIMITE_SKILL ? readFileSync(caminho, 'utf8') : null;
}

const origemEm = (pasta: string) => /^- id: (.+)$/m.exec(lerCurto(join(pasta, 'ORIGEM.md')) ?? '')?.[1].trim();

function descrever(nome: string, pasta: string, texto: string): SkillInstalada {
  return { nome, descricao: linha(cabecalho(texto).description, 500), origem: origemEm(pasta) ?? 'local', caminho: join(pasta, 'SKILL.md') };
}

/** Troca o arquivo de uma vez; o rename substitui o que estiver no destino em vez de escrever através dele. */
function gravar(caminho: string, texto: string): void {
  exigirArquivo(caminho);
  const provisorio = `${caminho}.${process.pid}.tmp`;
  rmSync(provisorio, { force: true });
  writeFileSync(provisorio, texto, { flag: 'wx' });
  renameSync(provisorio, caminho);
}

export function instalarSkill(id: string, texto: string, pastaSkills: string): SkillInstalada {
  const { skill } = lerId(id);
  const nome = skill.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 64).replace(/-$/, '');
  conferirTexto(texto);
  exigirPasta(dirname(pastaSkills));
  if (!exigirPasta(pastaSkills)) mkdirSync(pastaSkills, { recursive: true });
  const pasta = join(pastaSkills, nome);
  if (exigirPasta(pasta)) {
    const anterior = origemEm(pasta);
    if (info(join(pasta, 'SKILL.md')) && anterior !== id) throw new Error(`Já existe uma skill "${nome}" ${anterior ? `vinda de ${anterior}` : 'criada à mão'}. Remova-a antes de instalar outra.`);
  } else mkdirSync(pasta);
  // A origem vai primeiro: se algo falhar no meio, dá para instalar de novo por cima.
  gravar(join(pasta, 'ORIGEM.md'), `# Origem\n\n- id: ${id}\n- página: https://skills.sh/${id}\n- instalada em: ${new Date().toISOString()}\n- sha256: ${createHash('sha256').update(texto).digest('hex')}\n\nConteúdo de terceiros: leia o SKILL.md antes de confiar nele. Só ele foi copiado; nenhum script veio junto.\n`);
  gravar(join(pasta, 'SKILL.md'), texto);
  return descrever(nome, pasta, texto);
}

export function listarSkills(pastaSkills: string): SkillInstalada[] {
  if (!info(dirname(pastaSkills))?.isDirectory() || !info(pastaSkills)?.isDirectory()) return [];
  return readdirSync(pastaSkills, { withFileTypes: true })
    .filter((f) => f.isDirectory() && NOME.test(f.name))
    .flatMap((f) => {
      const pasta = join(pastaSkills, f.name);
      const texto = lerCurto(join(pasta, 'SKILL.md'));
      return texto === null ? [] : [descrever(f.name, pasta, texto)];
    })
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

/** Apaga só o que o app grava. Arquivos que a pessoa tenha posto na pasta ficam. */
export function removerSkill(nome: string, pastaSkills: string): void {
  if (!NOME.test(nome)) throw new Error('Nome de skill inválido.');
  const pasta = join(pastaSkills, nome);
  exigirPasta(dirname(pastaSkills));
  if (!exigirPasta(pastaSkills) || !exigirPasta(pasta)) return;
  for (const f of ['SKILL.md', 'ORIGEM.md']) rmSync(join(pasta, f), { force: true });
  if (!readdirSync(pasta).length) rmdirSync(pasta);
}
