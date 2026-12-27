import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

const DEPENDENCIAS = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', 'Pods', 'DerivedData', '.next']);
const GERADOS = new Set([...DEPENDENCIAS, '.jonathan', 'dist', 'build', 'out', 'target', 'vendor']);
const SEGREDO = /^(\.env(\..+)?|\.envrc|\.dev\.vars(\..+)?|\.npmrc|\.netrc|\.pypirc|\.pgpass|\.htpasswd|id_(rsa|ed25519|ecdsa|dsa)|.+\.(pem|p12|pfx|key|keystore|jks|tfvars|tfstate|tfstate\.backup)|(client_)?secrets?\.(json|ya?ml|toml)|credentials(\.json)?|service-?account.*\.json)$/i;
const EXEMPLO = /\.(example|sample|template|dist)$/i;

function percorrer(raiz: string, ignorar: Set<string>, limite: number): { arquivos: string[]; completo: boolean } {
  const arquivos: string[] = [];
  const fila = [raiz];
  for (let i = 0; i < fila.length; i++) {
    let itens;
    try { itens = readdirSync(fila[i], { withFileTypes: true }); } catch { continue; }
    for (const item of itens) {
      if (item.isDirectory()) { if (!ignorar.has(item.name)) fila.push(join(fila[i], item.name)); }
      else if (arquivos.length >= limite) return { arquivos, completo: false };
      else arquivos.push(join(fila[i], item.name));
    }
  }
  return { arquivos, completo: true };
}

/** Arquivos que costumam guardar senhas e chaves; nenhum agente pode lê-los. */
export function acharSegredos(raiz: string): string[] {
  const { arquivos, completo } = percorrer(raiz, DEPENDENCIAS, 200_000);
  if (!completo) throw new Error('Este projeto tem arquivos demais para eu garantir que nenhuma senha seja lida. Abra uma subpasta dele.');
  // Os .env usuais da raiz são negados mesmo antes de existir.
  const comuns = ['.env', '.env.local', '.env.development', '.env.production'].map((n) => join(raiz, n));
  return [...new Set([...comuns, ...arquivos.filter((c) => SEGREDO.test(basename(c)) && !EXEMPLO.test(c))])];
}

/**
 * Lê o histórico direto dos arquivos do Git. Rodar `git` obedeceria à configuração
 * do repositório, que pode mandar executar programas.
 */
function lerGit(raiz: string): string {
  const pasta = join(raiz, '.git');
  if (!existsSync(pasta)) return 'Git: não usa';
  try {
    if (!statSync(pasta).isDirectory()) return 'Git: usa (cópia de trabalho ligada a outro repositório)';
    const registro = join(pasta, 'logs', 'HEAD');
    if (!existsSync(registro)) return 'Git: usa, sem histórico local';
    const linhas = readFileSync(registro, 'utf8').trim().split('\n').filter(Boolean);
    const ultima = / (\d{9,}) [+-]\d{4}\t/.exec(linhas.at(-1) ?? '');
    const quando = ultima ? new Date(Number(ultima[1]) * 1000).toISOString().slice(0, 10) : 'data desconhecida';
    return `Git: usa; ${linhas.length} movimento(s) no histórico local desta máquina, o último em ${quando}`;
  } catch { return 'Git: usa, mas não consegui ler o histórico'; }
}

/** Fatos objetivos sobre o projeto. Servem de ponto de partida para o arquiteto, não de veredito. */
export function lerSinais(raiz: string): string {
  const { arquivos, completo } = percorrer(raiz, GERADOS, 6_000);
  const rel = arquivos.map((c) => relative(raiz, c));
  const tem = (re: RegExp) => rel.filter((c) => re.test(c)).slice(0, 5);
  const grupos: [string, string[]][] = [
    ['Manifestos', tem(/(^|\/)(package\.json|pyproject\.toml|requirements\.txt|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|composer\.json|Gemfile|pubspec\.yaml|.+\.csproj)$/)],
    ['Testes', tem(/(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.\w+$/)],
    ['CI/CD', tem(/^\.github\/workflows\/|^\.gitlab-ci|(^|\/)Jenkinsfile$/)],
    ['Contêiner e infra', tem(/(^|\/)(Dockerfile|docker-compose.*|compose\.ya?ml|.+\.tf|vercel\.json|netlify\.toml|fly\.toml|wrangler\.(toml|jsonc?)|serverless\.ya?ml)$/)],
    ['Banco e migrações', tem(/migrations?\/|(^|\/)schema\.(prisma|sql)$/)],
    ['Observabilidade', tem(/sentry|opentelemetry|prometheus|grafana/i)],
    ['Instruções para agentes', tem(/(^|\/)(AGENTS|CLAUDE|GEMINI)\.md$/)],
  ];
  return [
    `Arquivos: ${rel.length}${completo ? '' : ' ou mais'}`, lerGit(raiz),
    ...grupos.map(([nome, achados]) => `${nome}: ${achados.length ? achados.join(', ') : 'nada encontrado'}`),
    `Primeiros arquivos: ${rel.slice(0, 40).join(', ') || 'pasta vazia'}`,
  ].join('\n');
}
