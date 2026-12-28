import { execFile } from 'node:child_process';
import { relative } from 'node:path';
import { promisify } from 'node:util';
import { janelasDoClaude, restanteDe } from '../cotas.ts';
import { DOMINIOS } from '../dominios.ts';
import { caminhosDeBusca, ErroProvedor, rodarNdjson } from '../processo.ts';
import type { Pedido, Provedor, Resposta } from './tipos.ts';

const rodar = promisify(execFile);

/**
 * Uma chave de API no ambiente venceria a assinatura sem avisar e geraria cobrança.
 * Tiramos tudo o que muda o login e deixamos só a pasta de configuração.
 */
export function ambienteClaude(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [chave, valor] of Object.entries(base)) {
    if (/^(ANTHROPIC_|CLAUDE)/.test(chave) && chave !== 'CLAUDE_CONFIG_DIR') continue;
    env[chave] = valor;
  }
  return { ...env, PATH: caminhosDeBusca().join(':'), ENABLE_CLAUDEAI_MCP_SERVERS: 'false', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' };
}

export function argumentosClaude(p: Pedido): string[] {
  const ferramentas = ['Read', 'Glob', 'Grep', ...(p.acesso === 'edicao' ? ['Edit', 'Write'] : []), ...(p.web ? ['WebSearch', 'WebFetch'] : [])];
  // Regras são relativas à pasta do projeto, que é o diretório de trabalho da CLI.
  // Elas seguem a sintaxe do gitignore, então colchetes e asteriscos no nome precisam de escape.
  const rel = (c: string) => relative(p.cwd, c).replace(/[\\[\]*?]/g, '\\$&');
  const negadas = [
    ...p.segredos.flatMap((c) => [`Read(${rel(c)})`, `Edit(${rel(c)})`]),
    ...p.protegidos.flatMap((c) => [`Edit(${rel(c)})`, `Edit(${rel(c)}/**)`]),
  ];
  return [
    '-p', '--output-format', 'stream-json', '--verbose',
    '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence',
    '--permission-mode', p.acesso === 'edicao' ? 'acceptEdits' : 'dontAsk',
    '--tools', ferramentas.join(','),
    ...(p.web ? ['--allowedTools', ['WebSearch', ...DOMINIOS.map((d) => `WebFetch(domain:${d})`)].join(',')] : []),
    ...(negadas.length ? ['--disallowedTools', negadas.join(',')] : []),
    '--append-system-prompt', p.sistema,
    '--json-schema', JSON.stringify(p.esquema),
    '--model', p.modelo,
    ...(p.esforco ? ['--effort', p.esforco] : []),
  ];
}

export function classificarErroClaude(texto: string): ErroProvedor['tipo'] {
  if (/usage limit|rate.?limit|hit your .*limit|limit reached|out of .*usage|\b429\b/i.test(texto)) return 'cota';
  if (/log ?in|authenticat|unauthori[sz]ed|oauth|\b401\b/i.test(texto)) return 'login';
  if (/model.*(not (found|exist|available)|may not exist|access)/i.test(texto)) return 'modelo';
  return 'falha';
}

let loginConferido = 0;
/** Só segue com login de assinatura: uma conta Console cobraria por uso sem avisar. */
export async function exigirAssinatura(caminho: string) {
  if (Date.now() - loginConferido < 5 * 60_000) return;
  let metodo: unknown;
  try {
    const { stdout } = await rodar(caminho, ['auth', 'status'], { timeout: 15_000, env: ambienteClaude() });
    metodo = JSON.parse(stdout).authMethod;
  } catch { /* deslogado: a CLI sai com erro */ }
  if (metodo !== 'claude.ai') throw new ErroProvedor('login', 'Sem login de assinatura no Claude. Rode "claude auth login" no terminal.');
  loginConferido = Date.now();
}

async function executar(caminho: string, p: Pedido): Promise<Resposta> {
  await exigirAssinatura(caminho);
  const escritas = new Map<string, string>(); // só conta como alterado o que a CLI confirmou
  let final: any = null;
  let bloqueio: { liberaEm?: number } | null = null;

  const saida = await rodarNdjson({
    comando: caminho, args: argumentosClaude(p), cwd: p.cwd, env: ambienteClaude(), entrada: p.prompt, sinal: p.sinal,
    aoReceber(d) {
      if (d.type === 'system' && d.subtype === 'init') {
        // Segunda trava contra cobrança: com login de assinatura, a CLI não usa chave nenhuma.
        if (d.apiKeySource && d.apiKeySource !== 'none') throw new ErroProvedor('login', 'O Claude está configurado com chave de API, que é cobrada à parte. Rode "claude auth login" e entre com a sua assinatura.');
        if (typeof d.model === 'string') p.aoSaberModelo(d.model);
      } else if (d.type === 'assistant') {
        for (const b of d.message?.content ?? []) {
          if (b.type !== 'tool_use' || b.name === 'StructuredOutput') continue;
          const i = b.input ?? {};
          const alvo = i.file_path ?? i.path ?? i.pattern ?? i.query ?? i.url;
          if ((b.name === 'Edit' || b.name === 'Write') && i.file_path) escritas.set(b.id, relative(p.cwd, i.file_path));
          p.aoAgir({ ferramenta: b.name, alvo: typeof alvo === 'string' ? alvo.replace(p.cwd + '/', '') : undefined });
        }
      } else if (d.type === 'user' && Array.isArray(d.message?.content)) {
        for (const b of d.message.content) {
          const arquivo = b.type === 'tool_result' && !b.is_error ? escritas.get(b.tool_use_id) : undefined;
          if (arquivo) p.aoAlterar(arquivo);
        }
      } else if (d.type === 'rate_limit_event') {
        const info = d.rate_limit_info ?? {};
        const liberaEm = info.resetsAt ? info.resetsAt * 1000 : undefined;
        if (info.status === 'rejected') bloqueio = { liberaEm };
        const janelas = janelasDoClaude(info.unifiedWindows);
        p.aoSaberCota({ grupo: 'claude', ...(janelas.length && { janelas, restante: restanteDe(janelas) }) });
      } else if (d.type === 'result') {
        final = d;
        const usos: any[] = Object.values(d.modelUsage ?? {});
        const soma = (k: string) => usos.reduce((n, u) => n + (Number(u?.[k]) || 0), 0);
        if (usos.length) p.aoGastar?.({ entrada: soma('inputTokens'), cacheLido: soma('cacheReadInputTokens'), cacheEscrito: soma('cacheCreationInputTokens'), saida: soma('outputTokens'), usd: d.total_cost_usd });
        return true;
      }
      return false;
    },
  });

  if (!final) throw new ErroProvedor(classificarErroClaude(saida.stderr), saida.stderr.trim().slice(-500) || `O Claude saiu sem responder (código ${saida.codigo}).`);
  if (final.is_error || !final.structured_output) {
    const texto = String(final.result ?? final.errors?.join('; ') ?? 'O Claude não devolveu o formato combinado.');
    // O subtype pode dizer "success" mesmo com erro de API; is_error é o que vale.
    const tipo = final.is_error && bloqueio ? 'cota' : classificarErroClaude(final.is_error ? texto : '');
    throw new ErroProvedor(tipo, texto.slice(0, 500), (bloqueio as { liberaEm?: number } | null)?.liberaEm);
  }
  return { dados: final.structured_output };
}

export const claude: Provedor = { id: 'claude', nome: 'Claude', comando: 'claude', executar };
