import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gastoDe, somar, tokensDe } from '../core/precos.ts';

test('gasto: usa o valor da CLI quando existe; senão, a tabela; sem preço, avisa', () => {
  assert.deepEqual(gastoDe('claude-opus-5-6', { entrada: 10, cacheLido: 100, cacheEscrito: 5, saida: 20, usd: 0.5 }), { entrada: 15, cache: 100, saida: 20, usd: 0.5 });
  const g = gastoDe('gemini-helium-medium', { entrada: 1_000_000, cacheLido: 1_000_000, cacheEscrito: 0, saida: 100_000 });
  assert.equal(g.usd.toFixed(4), (1.5 + 0.075 + 0.75).toFixed(4));
  assert.equal(gastoDe('claude-opus-5-5-medium', { entrada: 1e6, cacheLido: 0, cacheEscrito: 0, saida: 0 }).usd, 4);
  assert.deepEqual(gastoDe('gpt-novo', { entrada: 10, cacheLido: 0, cacheEscrito: 0, saida: 5 }), { entrada: 10, cache: 0, saida: 5, usd: 0, semPreco: 15 });
  assert.deepEqual(gastoDe('x', { entrada: NaN, cacheLido: undefined as any, cacheEscrito: 0, saida: -3 }), { entrada: 0, cache: 0, saida: 0, usd: 0, semPreco: 0 });
});
test('soma: junta tarefas e conversa', () => {
  assert.equal(somar(undefined), undefined);
  const s = somar({ entrada: 1, cache: 2, saida: 3, usd: 0.1 }, undefined, { entrada: 1, cache: 0, saida: 0, usd: 0.2, semPreco: 1 })!;
  assert.deepEqual([tokensDe(s), s.usd.toFixed(2), s.semPreco], [7, '0.30', 1]);
});
