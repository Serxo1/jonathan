import { relative } from 'node:path';
import { caminhosDeBusca, ErroProvedor, rodarNdjson } from '../processo.ts';
import type { Pedido, Provedor, Resposta } from './tipos.ts';

/** Uma chave de API no ambiente poderia ser usada no lugar da assinatura e gerar cobrança. */
export function ambienteAgy(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(base).filter(([k]) => !/^(GEMINI_API_KEY|GOOGLE_API_KEY|GOOGLE_GEMINI_BASE_URL|AGY_ADC_AUTH|AGY_LLM_GATEWAY_.*)$/.test(k)));
  return { ...env, PATH: caminhosDeBusca().join(':') };
}

/** Permissões só desta execução: nada é gravado nas configurações do usuário. */
export function permissoesAgy(p: Pedido) {
  return {
    allow: [`read_file(${p.cwd})`, ...(p.acesso === 'edicao' ? [`write_file(${p.cwd})`] : []), ],
    deny: [
      // Sem abrir páginas: negar por domínio não dá, e uma negação implícita aborta a execução inteira. Resta a busca.
      'command(*)', 'execute_url(*)', 'mcp(*)', 'read_url(*)',
      ...(p.acesso === 'leitura' ? ['write_file(*)'] : p.protegidos.map((c) => `write_file(${c})`)),
      ...p.segredos.flatMap((c) => [`read_file(${c})`, `write_file(${c})`]),
    ],
  };
}

export function argumentosAgy(p: Pedido): string[] {
  return [
    '--input-format', 'stream-json', '--output-format', 'stream-json', '--sandbox', '--disable-slash-commands',
    '--settings', JSON.stringify({ permissions: permissoesAgy(p) }),
    '--json-schema', JSON.stringify(p.esquema),
    '--model', p.modelo,
    ...(p.acesso === 'edicao' ? ['--mode', 'accept-edits'] : []),
  ];
}

export function classificarErroAgy(texto: string): ErroProvedor['tipo'] {
  if (/quota|exhausted|rate.?limit|limit reached|\b429\b/i.test(texto)) return 'cota';
  if (/authentication required|sign in|log ?in|unauthenticated|\b401\b/i.test(texto)) return 'login';
  if (/(unknown|invalid|unsupported|not found|unavailable).*model|model.*(unknown|invalid|not found|not available|unavailable)/i.test(texto)) return 'modelo';
  return 'falha';
}

async function executar(caminho: string, p: Pedido): Promise<Resposta> {
  let final: any = null;
  // O agy não tem opção de prompt de sistema; o papel vai no começo da mensagem.
  const conteudo = `<papel>\n${p.sistema}\n</papel>\n\n${p.prompt}`;

  const saida = await rodarNdjson({
    comando: caminho, args: argumentosAgy(p), cwd: p.cwd, sinal: p.sinal,
    env: ambienteAgy(),
    entrada: JSON.stringify({ event: 'user', message: { content: conteudo } }) + '\n',
    aoReceber(d) {
      const passo = d.step_update;
      if (d.event === 'init') {
        if (typeof d.init?.model === 'string') p.aoSaberModelo(d.init.model);
      } else if (d.event === 'step_update' && passo?.step_type === 'tool') {
        const par = passo.tool_info?.parameters ?? {};
        const alvo = par.Path ?? par.AbsolutePath ?? par.TargetFile ?? par.Url ?? par.Query ?? Object.values(par).find((v) => typeof v === 'string');
        const nome = passo.tool_name ?? 'ferramenta';
        const erro = passo.tool_info?.error?.message;
        if (passo.state === 'ACTIVE') p.aoAgir({ ferramenta: nome, alvo: typeof alvo === 'string' ? alvo.replace(p.cwd + '/', '') : undefined });
        else if (erro) p.aoAgir({ ferramenta: nome, erro: String(erro).slice(0, 200) });
        else if (/write|edit|replace|create/.test(nome) && typeof alvo === 'string' && alvo.startsWith(p.cwd + '/')) p.aoAlterar(relative(p.cwd, alvo));
      } else if (d.event === 'result') {
        final = d.result;
        const u = d.result?.usage;
        if (u) p.aoGastar?.({ entrada: u.input_tokens, cacheLido: u.cache_read_tokens, cacheEscrito: 0, saida: u.output_tokens });
        return true;
      }
      return false;
    },
  });

  const aviso = saida.stderr.trim().slice(-500);
  if (!final) throw new ErroProvedor(classificarErroAgy(aviso), aviso || `O Antigravity saiu sem responder (código ${saida.codigo}).`);
  if (final.status !== 'SUCCESS') {
    const texto = String(final.error?.message ?? final.error ?? final.response ?? aviso ?? final.status);
    throw new ErroProvedor(classificarErroAgy(texto), texto.slice(0, 500));
  }
  // Ele também diz SUCCESS quando uma permissão negada interrompe tudo: sem dados, é falha.
  if (!final.structured_output) throw new ErroProvedor('falha', aviso || 'O Antigravity terminou sem devolver o formato combinado.');
  return { dados: final.structured_output };
}

export const agy: Provedor = { id: 'agy', nome: 'Antigravity', comando: 'agy', executar };
