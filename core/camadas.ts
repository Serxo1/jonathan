// O JSX que a prancheta devolve é avaliado de novo quando o desenho abre. A página que o escreveu rodou código de IA, então ele só é aceito se for dado puro.

const FUNCOES = new Set(['dropShadow', 'innerShadow', 'layerBlur', 'backgroundBlur', 'foregroundBlur', 'glass', 'noise', 'texture', 'solid', 'gradient', 'linearGradient', 'radialGradient', 'angularGradient', 'diamondGradient']);
const PALAVRAS = new Set(['true', 'false', 'null', 'undefined']);
const NOME = /[A-Za-z_$][\w$]*/y, NUMERO = /(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iy, ETIQUETA = /<(\/?)([A-Z][A-Za-z]*|)/y;

/** Verdadeiro se o texto só tem elementos, atributos com valores escritos por extenso e as funções de cor e efeito. */
export function soDados(jsx: string): boolean {
  let i = 0;
  const fim = jsx.length;
  const casa = (r: RegExp) => { r.lastIndex = i; const m = r.exec(jsx); if (m) i = r.lastIndex; return m; };
  const espacos = () => { while (i < fim && /\s/.test(jsx[i]!)) i++; };
  const aspas = () => { const a = jsx[i++]; for (; i < fim; i++) { if (jsx[i] === '\\') i++; else if (jsx[i] === a) { i++; return true; } else if (jsx[i] === '\n') return false; } return false; };
  /** Dentro de chaves: textos, números, listas, objetos e chamadas conhecidas. Nada de ponto, crase, seta, operador ou outro nome. */
  const valor = (): boolean => {
    const abertos = ['}'];
    let antes = '';
    while (i < fim) {
      espacos();
      const c = jsx[i];
      if (c === '"' || c === "'") { if (antes === 'v' || !aspas()) return false; antes = 'v'; continue; }
      if (c === '}' || c === ']' || c === ')') { if (abertos.pop() !== c) return false; i++; if (!abertos.length) return true; antes = 'v'; continue; }
      if (c === '{' || c === '[') { if (antes === 'v') return false; abertos.push(c === '{' ? '}' : ']'); i++; antes = ''; continue; }
      if (c === ',' || c === ':' || c === '-') { i++; antes = ''; continue; }
      if (casa(NUMERO)) { if (antes === 'v') return false; antes = 'v'; continue; }
      const nome = casa(NOME)?.[0];
      if (!nome || antes === 'v') return false;
      espacos();
      if (jsx[i] === ':' && abertos.at(-1) === '}' && abertos.length > 1) { antes = ''; continue; }
      if (jsx[i] === '(' && FUNCOES.has(nome)) { i++; abertos.push(')'); antes = ''; continue; }
      if (!PALAVRAS.has(nome)) return false;
      antes = 'v';
    }
    return false;
  };
  let fundo = 0;
  while (i < fim) {
    if (jsx[i] === '{') { i++; if (!fundo || !valor()) return false; continue; }
    if (jsx[i] !== '<') { if (!fundo && /\S/.test(jsx[i]!)) return false; i++; continue; }
    const m = casa(ETIQUETA);
    if (!m) return false;
    for (;;) {
      espacos();
      if (jsx[i] === '>') { i++; fundo += m[1] ? -1 : 1; break; }
      if (jsx[i] === '/' && jsx[i + 1] === '>') { i += 2; break; }
      if (m[1] || !casa(NOME)) return false;
      while (jsx[i] === '-') { i++; if (!casa(NOME)) return false; }
      espacos();
      if (jsx[i] !== '=') continue;
      i++; espacos();
      if (jsx[i] === '"' || jsx[i] === "'") { if (!aspasDeAtributo()) return false; } else if (jsx[i] === '{') { i++; if (!valor()) return false; } else return false;
    }
    if (fundo < 0) return false;
  }
  return fundo === 0;
  /** Atributo entre aspas não tem escape: vai até a próxima aspa. */
  function aspasDeAtributo() { const f = jsx.indexOf(jsx[i]!, i + 1); if (f < 0) return false; i = f + 1; return true; }
}
