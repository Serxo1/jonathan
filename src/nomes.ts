const NIVEIS: Record<string, string> = { low: 'baixo', medium: 'médio', high: 'alto', xhigh: 'altíssimo' };
/** claude-opus-5-6 vira "Claude Opus 5.6"; gemini-4-neon-high vira "Gemini 4 Neon, esforço alto". */
export function nomeModelo(id: string): string {
  const partes = id.replace(/-\d{8}$/, '').split('-');
  const nivel = NIVEIS[partes.at(-1)!];
  if (nivel) partes.pop();
  const nome = partes.map((p) => (/^\d/.test(p) ? p : p[0].toUpperCase() + p.slice(1))).join(' ').replace(/(\d) (?=\d)/g, '$1.');
  return nivel ? `${nome}, esforço ${nivel}` : nome;
}
