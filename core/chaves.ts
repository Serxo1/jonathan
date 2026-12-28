// Reconhece chaves pelo formato. Sem nada do Node: a janela também usa.

interface Conhecida { formato: RegExp; servico: string; nome: string; site: string; /** Mexe com dados ou dinheiro de verdade. */ producao?: boolean }
const CONHECIDAS: Conhecida[] = [
  { formato: /\b[sr]k_live_[A-Za-z0-9]{16,}/, servico: 'Stripe', nome: 'STRIPE_SECRET_KEY', site: 'api.stripe.com', producao: true },
  { formato: /\b[sr]k_test_[A-Za-z0-9]{16,}/, servico: 'Stripe', nome: 'STRIPE_SECRET_KEY', site: 'api.stripe.com' },
  { formato: /\bsk-ant-[A-Za-z0-9_-]{20,}/, servico: 'Claude (Anthropic)', nome: 'ANTHROPIC_API_KEY', site: 'api.anthropic.com' },
  { formato: /\bsk-or-[A-Za-z0-9_-]{20,}/, servico: 'OpenRouter', nome: 'OPENROUTER_API_KEY', site: 'openrouter.ai' },
  { formato: /\bsk-(?:proj-|svcacct-)[A-Za-z0-9_-]{20,}|\bsk-[A-Za-z0-9]{40,}/, servico: 'OpenAI', nome: 'OPENAI_API_KEY', site: 'api.openai.com' },
  { formato: /\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{40,}/, servico: 'GitHub', nome: 'GITHUB_TOKEN', site: 'api.github.com' },
  { formato: /\bAIza[A-Za-z0-9_-]{35}/, servico: 'Google', nome: 'GOOGLE_API_KEY', site: 'generativelanguage.googleapis.com' },
  { formato: /\bxox[abprs]-[A-Za-z0-9-]{20,}/, servico: 'Slack', nome: 'SLACK_TOKEN', site: 'slack.com' },
  { formato: /\bre_[A-Za-z0-9]{6,}_[A-Za-z0-9]{12,}/, servico: 'Resend', nome: 'RESEND_API_KEY', site: 'api.resend.com' },
  { formato: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{30,}/, servico: 'SendGrid', nome: 'SENDGRID_API_KEY', site: 'api.sendgrid.com' },
  { formato: /\bsb_secret_[A-Za-z0-9_-]{16,}/, servico: 'Supabase', nome: 'SUPABASE_SECRET_KEY', site: '', producao: false },
];
/** Têm cara de segredo, mas não dizem de qual serviço. */
const GENERICAS = [
  /\bA(?:KIA|SIA)[A-Z0-9]{16}\b/, /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/,
  // Limites curtos: sem eles, um arquivo cheio de endereços levaria segundos. Porta depois de ":" não é senha, e banco local de teste não é segredo.
  /\b[a-z][a-z0-9+.-]{0,30}:\/\/[^\s:/@"'<>]{0,100}:(?!\d{1,5}[/"'?#,])[^\s@"'<>]{6,200}@(?!localhost|127\.|\[::1|(?:db|postgres|mysql|redis|mongo)[:/])[^\s"'<>]{1,300}/i,
  /\bwhsec_[A-Za-z0-9+/=]{16,}/, /\bnpm_[A-Za-z0-9]{30,}/, /\bglpat-[A-Za-z0-9_-]{18,}/, /\bhf_[A-Za-z0-9]{28,}/,
];
/** `NOME=valor` ou "senha: valor". O valor precisa parecer sorteado: letras e números juntos. */
const PALAVRA = '(?:SECRET|TOKEN|PASSWORD|PASSWD|SENHA|API_?KEY|ACCESS_KEY)(?:_[A-Z0-9_]{1,30})?';
const ATRIBUICAO = new RegExp(`(?:\\b[A-Z0-9_]{0,60}?${PALAVRA}|\\b(senha)\\b[^\\n:=]{0,30})["']?\\s{0,4}[=:]\\s{0,4}["']?([^\\s"'\`,;<>()[\\]{}$]{8,300})`, 'gi');
/** `config.stripe.key` é código, não um valor. */
const PROPRIEDADE = /^[A-Za-z_]\w*(\.\w+)+$/;

/** Endereços que o próprio app conhece: não dependem do que um agente sugeriu. */
export const SITES_CONHECIDOS = new Set(CONHECIDAS.flatMap((c) => c.site || []));

/** Endereços de banco e chaves privadas o cofre ainda não sabe usar. */
export const cabeNoCofre = (valor: string) => /^[\x21-\x7e]{8,}$/.test(valor) && !/:\/\/|PRIVATE KEY/.test(valor);

export interface Achada { valor: string; servico?: string; nome?: string; site?: string; producao?: boolean }
/** A primeira coisa no texto que parece uma chave ou senha. */
export function acharChave(texto: string, soConhecidas = false): Achada | null {
  for (const { formato, ...c } of CONHECIDAS) { const m = formato.exec(texto); if (m) return { valor: m[0], servico: c.servico, nome: c.nome, ...(c.site && { site: c.site }), ...(c.producao && { producao: true }) }; }
  if (soConhecidas) return null;
  for (const g of GENERICAS) { const m = g.exec(texto); if (m) return { valor: m[0] }; }
  for (const [, frase, v] of texto.matchAll(ATRIBUICAO)) {
    if (!/\d/.test(v) || !/[a-z]/i.test(v) || PROPRIEDADE.test(v) || /^(https?:|cofre)/i.test(v)) continue;
    if (frase && !/[A-Z]|[^\w]/.test(v) && v.length < 12) continue; // "senha: 8caracteres"
    return { valor: v };
  }
  return null;
}
